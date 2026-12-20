import asyncio
import io

import numpy as np
from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
from pydantic import BaseModel, Field

from ..agent.agent import AgentResult
from ..auth import require_auth
from ..runtime import Runtime
from .deps import ready, runtime

router = APIRouter(prefix="/api", dependencies=[Depends(require_auth)])

MAX_AUDIO = 10 * 1024 * 1024
CONVERSATION = Field(min_length=1, max_length=100)


class ChatIn(BaseModel):
    conversation_id: str = CONVERSATION
    text: str = Field(min_length=1, max_length=2000)


class ConfirmIn(BaseModel):
    pending_id: str
    approved: bool


class VoiceResult(AgentResult):
    transcript: str = ""
    audio_url: str | None = None


@router.post("/chat")
async def chat(body: ChatIn, rt: Runtime = Depends(ready)) -> AgentResult:
    return await rt.agent.run(body.text, conversation_id=body.conversation_id, source="web")  # type: ignore[union-attr]


@router.post("/confirm")
async def confirm(body: ConfirmIn, rt: Runtime = Depends(ready)) -> AgentResult:
    return await rt.agent.confirm(body.pending_id, body.approved, "web")  # type: ignore[union-attr]


def decode_audio(data: bytes, max_seconds: int = 30) -> np.ndarray:
    """webm/ogg/mp4/wav do navegador -> PCM int16 16 kHz mono (PyAV, que já traz o FFmpeg)."""
    import av

    # Só formatos de áudio conhecidos: listas de reprodução poderiam apontar para URLs.
    if not (data.startswith((b"\x1a\x45\xdf\xa3", b"OggS", b"RIFF")) or data[4:8] == b"ftyp"):
        raise ValueError("formato de áudio não suportado")
    resampler = av.AudioResampler(format="s16", layout="mono", rate=16000)
    chunks: list[np.ndarray] = []
    total = 0
    with av.open(io.BytesIO(data), mode="r") as container:
        for frame in container.decode(audio=0):
            for out in resampler.resample(frame):
                chunks.append(out.to_ndarray()[0])
                total += len(chunks[-1])
            if total >= max_seconds * 16000:
                break
    if not chunks:
        raise ValueError("áudio vazio")
    return np.concatenate(chunks)[: max_seconds * 16000]


async def to_pcm(data: bytes) -> np.ndarray:
    try:
        return await asyncio.to_thread(decode_audio, data)
    except Exception:
        raise HTTPException(400, "não consegui ler o áudio enviado") from None


@router.post("/voice")
async def voice(
    audio: UploadFile = File(...),
    conversation_id: str = Form(..., max_length=100),
    rt: Runtime = Depends(ready),
) -> VoiceResult:
    data = await audio.read(MAX_AUDIO + 1)
    if len(data) > MAX_AUDIO:
        raise HTTPException(413, "áudio grande demais")
    pcm = await to_pcm(data)
    try:
        transcript = await asyncio.to_thread(rt.stt().transcribe, pcm)
    except Exception as exc:
        raise HTTPException(503, f"transcrição indisponível: {exc}") from None
    if not transcript:
        raise HTTPException(422, "não entendi o áudio")
    result = await rt.agent.run(transcript, conversation_id=conversation_id, source="voice")  # type: ignore[union-attr]
    audio_url = None
    if rt.tts().available:
        wav = await asyncio.to_thread(rt.tts().synthesize, result.text)
        audio_url = f"/api/tts/{rt.keep_audio(wav)}.wav"
    return VoiceResult(**result.model_dump(), transcript=transcript, audio_url=audio_url)


@router.get("/tts/{audio_id}.wav")
async def tts_audio(audio_id: str, rt: Runtime = Depends(runtime)) -> Response:
    data = rt.get_audio(audio_id)
    if data is None:
        raise HTTPException(404, "áudio expirado")
    return Response(data, media_type="audio/wav")
