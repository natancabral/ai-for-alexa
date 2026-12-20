"""Piper: texto -> WAV."""

import io
import threading
import wave
from pathlib import Path
from typing import Any

from .models import piper_files


class TextToSpeech:
    def __init__(self, models_dir: Path, voice: str) -> None:
        self.model_path, self.config_path = piper_files(models_dir, voice)
        self._voice: Any = None
        self._lock = threading.Lock()

    @property
    def available(self) -> bool:
        return self.model_path.exists() and self.config_path.exists()

    def synthesize(self, text: str) -> bytes:
        with self._lock:
            if self._voice is None:
                from piper import PiperVoice

                self._voice = PiperVoice.load(self.model_path, self.config_path)
            buffer = io.BytesIO()
            with wave.open(buffer, "wb") as handle:
                self._voice.synthesize_wav(text, handle)
            return buffer.getvalue()
