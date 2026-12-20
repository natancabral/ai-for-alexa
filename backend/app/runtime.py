"""Monta e recarrega os componentes conforme as configurações."""

import asyncio
import logging
import time
import uuid
from typing import Any

from .agent.agent import Agent
from .agent.providers.router import Router
from .auth import Auth
from .config import Settings
from .crypto import Crypto
from .events import EventBus
from .ha.client import HAClient
from .settings_store import SettingsStore, UserSettings
from .store.db import Database
from .tunnel import Tunnel, TunnelError
from .update_check import check_update
from .voice.models import downloaded
from .voice.stt import SpeechToText
from .voice.tts import TextToSpeech

log = logging.getLogger(__name__)

HA_KEYS = {"ha_url", "ha_token"}
VOICE_KEYS = {
    "voice_enabled",
    "audio_input_device",
    "audio_output_device",
    "wakeword_model",
    "wakeword_threshold",
    "whisper_model",
    "whisper_device",
    "whisper_compute",
    "piper_voice",
    "language",
}
TTS_TTL = 600


class Runtime:
    def __init__(self, config: Settings, env: dict[str, str] | None = None) -> None:
        self.config = config
        self.models_dir = config.data_dir / "models"
        self.db = Database(config.data_dir)
        self.crypto = Crypto(config.data_dir, config.afa_secret_key)
        self.store = SettingsStore(self.db, self.crypto, env)
        self.auth = Auth(self.db)
        self.bus = EventBus()
        self.router = Router(self.db, self.crypto, self.store)
        self.router.seed_from_env()
        self.started_at = time.time()
        self.update_available: str | None = None
        self.ha: HAClient | None = None
        self.agent: Agent | None = None
        self.voice: Any = None
        self.voice_error: str | None = None
        self._stt: SpeechToText | None = None
        self._tts: TextToSpeech | None = None
        self._audio: dict[str, tuple[float, bytes]] = {}
        self._tasks: set[asyncio.Task] = set()
        self.tunnel = Tunnel(config.afa_port)

    @property
    def settings(self) -> UserSettings:
        return self.store.load()

    @property
    def setup_completed(self) -> bool:
        # Em desenvolvimento, um .env completo dispensa o assistente (exceto o admin).
        s = self.settings
        return s.setup_completed or bool(
            self.store.env.get("HA_TOKEN") and s.routing.main and self.auth.has_admin()
        )

    def spawn(self, coro) -> asyncio.Task:
        task = asyncio.create_task(coro)
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)
        return task

    async def open_tunnel(self) -> str:
        """Liga o acesso da Alexa e guarda o endereço. Vazio: domínio próprio, informado à parte."""
        url = await self.tunnel.open(self.settings.cloudflare_tunnel_token)
        self.store.update({"alexa_tunnel": True, **({"alexa_public_url": url} if url else {})})
        return url

    async def _resume_tunnel(self) -> None:
        try:
            await self.open_tunnel()
        except TunnelError as exc:
            log.warning("acesso da Alexa não abriu: %s", exc)

    async def start(self) -> None:
        s = self.settings
        if s.alexa_tunnel and (s.alexa_enabled or not s.setup_completed):
            self.spawn(self._resume_tunnel())
        if not self.setup_completed:
            log.info("modo setup: abra o painel no navegador para configurar")
            return
        await self.start_ha()
        self.spawn(self.apply_voice())
        self.spawn(self._daily())

    async def start_ha(self) -> None:
        if self.ha:
            await self.ha.close()
        settings = self.settings
        self.ha = HAClient(settings.ha_url, settings.ha_token, on_event=self.bus.publish)
        self.agent = Agent(self.ha, self.router, self.db, self.bus, lambda: self.settings, tz=self.config.tz)
        await self.ha.start()

    async def apply_changes(self, keys: set[str]) -> None:
        """Recarrega só o componente afetado, sem reiniciar o container."""
        if "routing" in keys:
            self.router.reload()
        if keys & {"alexa_enabled", "setup_completed"} and self.settings.alexa_tunnel:
            if not self.settings.alexa_enabled:
                await self.tunnel.close()
            elif not self.tunnel.url:
                self.spawn(self._resume_tunnel())
        if "setup_completed" in keys and self.ha is None:
            await self.start()
            return
        if not self.setup_completed:
            return
        if keys & HA_KEYS:
            await self.start_ha()
        if keys & (VOICE_KEYS | HA_KEYS):
            self._stt = self._tts = None
            self.spawn(self.apply_voice())

    # --- voz ---------------------------------------------------------------

    def stt(self) -> SpeechToText:
        if self._stt is None:
            s = self.settings
            self._stt = SpeechToText(
                self.models_dir, s.whisper_model, s.whisper_device, s.whisper_compute, s.language
            )
        return self._stt

    def tts(self) -> TextToSpeech:
        if self._tts is None:
            self._tts = TextToSpeech(self.models_dir, self.settings.piper_voice)
        return self._tts

    async def apply_voice(self) -> None:
        if self.voice:
            voice, self.voice = self.voice, None
            await voice.stop()
        self.voice_error = None
        s = self.settings
        if not s.voice_enabled or self.agent is None:
            return
        try:
            from .voice import audio
            from .voice.models import download_all
            from .voice.pipeline import VoicePipeline
            from .voice.wakeword import WakeWord

            await asyncio.to_thread(audio.list_devices)
            if not downloaded(self.models_dir, s.wakeword_model, s.piper_voice):
                await asyncio.to_thread(
                    download_all,
                    self.models_dir,
                    wakeword=s.wakeword_model,
                    voice=s.piper_voice,
                    whisper=s.whisper_model,
                )
            await asyncio.to_thread(self.stt().load)
            wakeword = await asyncio.to_thread(
                WakeWord, self.models_dir, s.wakeword_model, s.wakeword_threshold
            )
            self.voice = VoicePipeline(
                wakeword=wakeword,
                stt=self.stt(),
                tts=self.tts(),
                agent=self.agent,
                bus=self.bus,
                input_device=s.audio_input_device,
                output_device=s.audio_output_device,
            )
            self.voice.start()
        except Exception as exc:
            self.voice_error = str(exc)
            log.warning("voz local não iniciada: %s", exc)

    def keep_audio(self, data: bytes) -> str:
        now = time.monotonic()
        self._audio = {k: v for k, v in self._audio.items() if now - v[0] < TTS_TTL}
        audio_id = uuid.uuid4().hex
        self._audio[audio_id] = (now, data)
        return audio_id

    def get_audio(self, audio_id: str) -> bytes | None:
        item = self._audio.get(audio_id)
        return item[1] if item else None

    # --- diversos ----------------------------------------------------------

    async def _daily(self) -> None:
        while True:
            self.update_available = await check_update()
            await asyncio.sleep(86400)

    async def close(self) -> None:
        await self.tunnel.close()
        if self.voice:
            await self.voice.stop()
        for task in list(self._tasks):
            task.cancel()
        if self.ha:
            await self.ha.close()
        self.db.close()
