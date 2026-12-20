"""Captura/reprodução e detecção de fim de fala. PortAudio é importado sob demanda."""

import io
import wave

import numpy as np

SAMPLE_RATE = 16000
FRAME = 1280  # 80 ms


class AudioUnavailable(Exception):
    pass


def _sd():
    try:
        import sounddevice
    except (ImportError, OSError) as exc:
        raise AudioUnavailable(f"áudio indisponível neste servidor: {exc}") from None
    return sounddevice


def _device(value: str) -> int | str | None:
    if not value:
        return None
    return int(value) if value.isdigit() else value


def list_devices() -> dict[str, list[dict]]:
    devices = _sd().query_devices()
    out: dict[str, list[dict]] = {"inputs": [], "outputs": []}
    for index, device in enumerate(devices):
        item = {"id": str(index), "name": device["name"]}
        if device["max_input_channels"]:
            out["inputs"].append(item)
        if device["max_output_channels"]:
            out["outputs"].append(item)
    return out


def open_input(device: str):
    sd = _sd()
    try:
        stream = sd.InputStream(
            samplerate=SAMPLE_RATE, channels=1, dtype="int16", blocksize=FRAME, device=_device(device)
        )
        stream.start()
    except Exception as exc:
        raise AudioUnavailable(f"não foi possível abrir o microfone: {exc}") from None
    return stream


def read_frame(stream) -> np.ndarray:
    data, _ = stream.read(FRAME)
    return data[:, 0].copy()


def record(seconds: float, device: str) -> np.ndarray:
    stream = open_input(device)
    try:
        return np.concatenate([read_frame(stream) for _ in range(int(seconds * SAMPLE_RATE / FRAME))])
    finally:
        stream.close()


def record_until_silence(stream, silence_ms: int = 800, max_seconds: float = 10.0) -> np.ndarray:
    import webrtcvad

    vad = webrtcvad.Vad(2)
    window = SAMPLE_RATE // 50  # 20 ms
    frames: list[np.ndarray] = []
    silent, heard = 0, False
    for _ in range(int(max_seconds * SAMPLE_RATE / FRAME)):
        frame = read_frame(stream)
        frames.append(frame)
        for start in range(0, len(frame) - window + 1, window):
            if vad.is_speech(frame[start : start + window].tobytes(), SAMPLE_RATE):
                silent, heard = 0, True
            else:
                silent += 20
        # Antes da primeira fala espera um pouco mais.
        if silent >= (silence_ms if heard else 3000):
            break
    return np.concatenate(frames)


def play(samples: np.ndarray, rate: int, device: str) -> None:
    sd = _sd()
    try:
        sd.play(samples, rate, device=_device(device))
        sd.wait()
    except Exception as exc:
        raise AudioUnavailable(f"não foi possível tocar o áudio: {exc}") from None


def play_wav(data: bytes, device: str) -> None:
    with wave.open(io.BytesIO(data)) as handle:
        samples = np.frombuffer(handle.readframes(handle.getnframes()), dtype=np.int16)
        play(samples, handle.getframerate(), device)


def beep(device: str) -> None:
    t = np.linspace(0, 0.15, int(SAMPLE_RATE * 0.15), endpoint=False)
    play((np.sin(2 * np.pi * 880 * t) * 8000).astype(np.int16), SAMPLE_RATE, device)
