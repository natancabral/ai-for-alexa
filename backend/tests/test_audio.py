import io
import wave

import numpy as np
import pytest

from app.api.routes_chat import decode_audio


def test_decodes_wav_to_16k_mono():
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as handle:
        handle.setnchannels(2)
        handle.setsampwidth(2)
        handle.setframerate(48000)
        handle.writeframes(np.zeros(48000 * 2, dtype=np.int16).tobytes())
    pcm = decode_audio(buffer.getvalue())
    assert pcm.dtype == np.int16 and abs(len(pcm) - 16000) < 200


def test_rejects_playlists():
    with pytest.raises(ValueError):
        decode_audio(b"#EXTM3U\nhttp://example.com/a.ts")
