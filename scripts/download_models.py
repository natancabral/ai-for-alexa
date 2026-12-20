#!/usr/bin/env python3
"""Baixa antecipadamente os modelos de voz para DATA_DIR/models."""

import sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(root), str(root / "backend")]

from app.config import get_settings  # noqa: E402
from app.voice.models import download_all  # noqa: E402

if __name__ == "__main__":
    download_all(
        get_settings().data_dir / "models",
        wakeword="hey_jarvis",
        voice="pt_BR-faber-medium",
        whisper="base",
        progress=lambda name, p: print(f"\r{name}: {p}%  ", end="", flush=True),
    )
    print("\nPronto.")
