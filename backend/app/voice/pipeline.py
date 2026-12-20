"""wakeword -> STT -> agente -> TTS, como task asyncio."""

import asyncio
import logging
import time
import uuid

from ..events import EventBus
from . import audio
from .stt import SpeechToText
from .tts import TextToSpeech
from .wakeword import WakeWord

log = logging.getLogger(__name__)

IDLE_RESET = 300  # conversa nova após 5 min parado


class VoicePipeline:
    def __init__(
        self,
        *,
        wakeword: WakeWord,
        stt: SpeechToText,
        tts: TextToSpeech,
        agent,
        bus: EventBus,
        input_device: str = "",
        output_device: str = "",
    ) -> None:
        self.wakeword, self.stt, self.tts, self.agent, self.bus = wakeword, stt, tts, agent, bus
        self.input_device, self.output_device = input_device, output_device
        self.status = "idle"
        self.error: str | None = None
        self._task: asyncio.Task | None = None
        self._conversation = ""
        self._last = 0.0
        self._stopping = False

    def start(self) -> None:
        self._task = asyncio.create_task(self._run())

    async def stop(self) -> None:
        self._stopping = True
        if self._task:
            # Não cancela: a thread de áudio precisa terminar antes de fechar o stream.
            await asyncio.wait([self._task], timeout=15)
            self._task.cancel()

    def _set(self, status: str) -> None:
        self.status = status
        self.bus.publish("voice_status", {"status": status})

    async def _run(self) -> None:
        while not self._stopping:
            stream = None
            try:
                stream = await asyncio.to_thread(audio.open_input, self.input_device)
                self.error = None
                await self._listen(stream)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                self.error = str(exc)
                log.warning("voz local indisponível: %s", exc)
                self._set("idle")
                await asyncio.sleep(10)
            finally:
                if stream is not None:
                    stream.close()

    async def _listen(self, stream) -> None:
        while not self._stopping:
            frame = await asyncio.to_thread(audio.read_frame, stream)
            if not await asyncio.to_thread(self.wakeword.detect, frame):
                continue
            await asyncio.to_thread(audio.beep, self.output_device)
            self._set("listening")
            recording = await asyncio.to_thread(audio.record_until_silence, stream)
            self._set("transcribing")
            text = await asyncio.to_thread(self.stt.transcribe, recording)
            if text:
                await self._answer(text)
            # Descarta o que entrou no microfone enquanto falava (inclusive a própria voz).
            stream.stop()
            stream.start()
            self.wakeword.reset()
            self._set("idle")

    async def _answer(self, text: str) -> None:
        if time.monotonic() - self._last > IDLE_RESET:
            self._conversation = f"voice-{uuid.uuid4().hex}"
        self.bus.publish("voice_transcript", {"conversation_id": self._conversation, "text": text})
        self._set("thinking")
        result = await self.agent.run(text, conversation_id=self._conversation, source="voice")
        self._last = time.monotonic()
        self._set("speaking")
        wav = await asyncio.to_thread(self.tts.synthesize, result.text)
        await asyncio.to_thread(audio.play_wav, wav, self.output_device)
