"""faster-whisper, carregado uma única vez."""

import os
import threading
from pathlib import Path

import numpy as np

from .models import whisper_dir


class SpeechToText:
    def __init__(
        self,
        models_dir: Path,
        model: str,
        device: str = "auto",
        compute: str = "int8",
        language: str = "pt-BR",
    ) -> None:
        self.models_dir, self.model_name, self.compute = models_dir, model, compute
        self.device, self.language = device, language.split("-")[0]
        self._model = None
        self._lock = threading.Lock()

    def load(self) -> None:
        with self._lock:
            if self._model is not None:
                return
            import ctranslate2
            from faster_whisper import WhisperModel

            device, compute = self.device, self.compute
            if device == "auto":
                device = "cuda" if ctranslate2.get_cuda_device_count() else "cpu"
                if device == "cuda":
                    compute = "int8_float16"
            self._model = WhisperModel(
                self.model_name,
                device=device,
                compute_type=compute,
                cpu_threads=max(1, (os.cpu_count() or 2) - 1),
                download_root=str(whisper_dir(self.models_dir)),
            )

    def transcribe(self, audio: np.ndarray) -> str:
        """Recebe PCM int16 16 kHz mono."""
        self.load()
        assert self._model is not None
        segments, _ = self._model.transcribe(
            audio.astype(np.float32) / 32768.0, language=self.language, beam_size=1, vad_filter=True
        )
        return " ".join(s.text.strip() for s in segments).strip()
