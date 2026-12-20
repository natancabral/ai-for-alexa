"""openWakeWord com ONNX."""

import time
from pathlib import Path

import numpy as np

from .models import wakeword_files

COOLDOWN = 2.0


class WakeWord:
    def __init__(self, models_dir: Path, name: str, threshold: float) -> None:
        from openwakeword.model import Model

        files = wakeword_files(models_dir, name)
        self.model = Model(
            wakeword_models=[str(files["model"])],
            inference_framework="onnx",
            melspec_model_path=str(files["melspec"]),
            embedding_model_path=str(files["embedding"]),
        )
        self.threshold = threshold
        self._quiet_until = 0.0

    def detect(self, frame: np.ndarray) -> bool:
        scores = self.model.predict(frame)
        if time.monotonic() < self._quiet_until or max(scores.values()) < self.threshold:
            return False
        self.reset()
        return True

    def reset(self) -> None:
        self.model.reset()
        self._quiet_until = time.monotonic() + COOLDOWN
