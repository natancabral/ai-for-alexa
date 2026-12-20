"""Download dos modelos de voz para /data/models (ficam fora da imagem)."""

from collections.abc import Callable
from pathlib import Path

import httpx

WAKEWORD_BASE = "https://github.com/dscripka/openWakeWord/releases/download/v0.5.1/"
PIPER_BASE = "https://huggingface.co/rhasspy/piper-voices/resolve/main/"
WAKEWORDS = ["hey_jarvis", "alexa", "hey_mycroft", "hey_rhasspy"]

Progress = Callable[[str, int], None]


def wakeword_files(models_dir: Path, name: str) -> dict[str, Path]:
    if name not in WAKEWORDS:
        raise ValueError(f"palavra de ativação desconhecida: {name}")
    folder = models_dir / "wakeword"
    return {
        "model": folder / f"{name}_v0.1.onnx",
        "melspec": folder / "melspectrogram.onnx",
        "embedding": folder / "embedding_model.onnx",
    }


def piper_files(models_dir: Path, voice: str) -> tuple[Path, Path]:
    model = models_dir / "piper" / f"{voice}.onnx"
    return model, model.with_suffix(".onnx.json")


def whisper_dir(models_dir: Path) -> Path:
    return models_dir / "whisper"


def _fetch(url: str, target: Path, report: Callable[[int], None]) -> None:
    if target.exists():
        return
    target.parent.mkdir(parents=True, exist_ok=True)
    partial = target.with_suffix(target.suffix + ".part")
    with httpx.stream("GET", url, follow_redirects=True, timeout=60) as response:
        response.raise_for_status()
        total, done = int(response.headers.get("content-length", 0)), 0
        with partial.open("wb") as handle:
            for chunk in response.iter_bytes(1 << 16):
                handle.write(chunk)
                done += len(chunk)
                if total:
                    report(done * 100 // total)
    partial.rename(target)


def download_all(
    models_dir: Path, *, wakeword: str, voice: str, whisper: str, progress: Progress = lambda *_: None
) -> None:
    def reporter(name: str) -> Callable[[int], None]:
        return lambda percent: progress(name, percent)

    for path in wakeword_files(models_dir, wakeword).values():
        _fetch(WAKEWORD_BASE + path.name, path, reporter(path.name))
    lang_region, speaker, quality = voice.split("-")
    base = f"{PIPER_BASE}{lang_region.split('_')[0]}/{lang_region}/{speaker}/{quality}/"
    for path in piper_files(models_dir, voice):
        _fetch(base + path.name, path, reporter(path.name))
    progress(f"whisper-{whisper}", 0)
    from faster_whisper.utils import download_model

    download_model(whisper, cache_dir=str(whisper_dir(models_dir)))
    progress(f"whisper-{whisper}", 100)


def downloaded(models_dir: Path, wakeword: str, voice: str) -> bool:
    files = [*wakeword_files(models_dir, wakeword).values(), *piper_files(models_dir, voice)]
    return all(f.exists() for f in files)
