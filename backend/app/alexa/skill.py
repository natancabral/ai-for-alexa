"""Skill da Alexa: mesma lógica do agente, autenticada pela assinatura da Amazon."""

import asyncio
import json
import logging

import httpx
from ask_sdk_model import RequestEnvelope
from ask_sdk_webservice_support.verifier import RequestVerifier, TimestampVerifier, VerificationException
from fastapi import APIRouter, Depends, HTTPException, Request

from ..api.deps import runtime
from ..runtime import Runtime

log = logging.getLogger(__name__)
router = APIRouter()

AGENT_TIMEOUT = 7.0  # a Alexa desiste por volta de 8 s
MAX_STEPS = 4
MAX_BODY = 64 * 1024

# Começo da frase que a Alexa remove antes de entregar o texto, por intent.
PREFIXES = {
    "ComandoIntent": "",
    "PesquiseIntent": "pesquise",
    "QuantosIntent": "quantos",
    "QuantasIntent": "quantas",
    "QuemIntent": "quem",
    "OQueIntent": "o que",
    "AOndeIntent": "aonde",
    "SeraIntent": "será que",
    "ExisteIntent": "existe",
    "PossoIntent": "posso",
    "PodeIntent": "pode",
    "TemIntent": "tem",
    "DaParaIntent": "dá para",
    "PrecisoIntent": "preciso",
    "MeAjudeIntent": "me ajude",
    "MeEnsineIntent": "me ensine",
    "CrieIntent": "crie",
    "EscrevaIntent": "escreva",
    "TraduzaIntent": "traduza",
    "ResumaIntent": "resuma",
    "RecomendeIntent": "recomende",
    "CalculeIntent": "calcule",
    "ListeIntent": "liste",
    "CompareIntent": "compare",
    "DigaIntent": "diga",
    "DescrevaIntent": "descreva",
    "AumentarIntent": "aumente",
    "DiminuirIntent": "diminua",
    "AbrirCoisaIntent": "abra",
    "FecharIntent": "feche",
    "TrancarIntent": "tranque",
    "DestrancarIntent": "destranque",
    "AtivarIntent": "ative",
    "DesativarIntent": "desative",
    "QuaisIntent": "quais",
    "LigarIntent": "liga",
    "DesligarIntent": "desliga",
    "AcenderIntent": "acende",
    "ApagarIntent": "apaga",
    "FaleSobreIntent": "me fale sobre",
    "OQueEIntent": "o que é",
    "QuemEIntent": "quem é",
    "QuemFoiIntent": "quem foi",
    "QualIntent": "qual",
    "ComoIntent": "como",
    "OndeIntent": "onde",
    "QuandoIntent": "quando",
    "PorQueIntent": "por que",
    "QuantoIntent": "quanto",
    "ExpliqueIntent": "me explique",
    "PerguntaIntent": "",
}
# Respostas que passaram do tempo, por usuário, para buscar com "qual a resposta".
late: dict[str, asyncio.Task] = {}

SPEECH = {
    "pt-BR": {
        "launch": "Oi! Pode perguntar o que quiser.",
        "help": "Diga, por exemplo: me explica o que é uma API. Ou: apaga a luz da cozinha.",
        "bye": "Até mais.",
        "working": "Deixa comigo…",
        "slow": "Ainda estou pensando. Daqui a pouco, diga: qual a resposta?",
        "none": "Não tenho nenhuma resposta guardada.",
        "fallback": "Não entendi. Comece com: me diga, como, o que é, ou me fale sobre.",
        "not_ready": "A casa ainda não está configurada.",
    },
    "en": {
        "launch": "Hi! Ask me anything.",
        "help": "Try: to get the living room ready for a movie.",
        "bye": "Bye.",
        "working": "On it…",
        "slow": "I'm still thinking. In a moment, ask: what is the answer?",
        "none": "I have no answer waiting.",
        "fallback": "I didn't get that.",
        "not_ready": "The home is not set up yet.",
    },
}

request_verifier = RequestVerifier()
timestamp_verifier = TimestampVerifier()


def reply(text: str, end: bool = True) -> dict:
    return {
        "version": "1.0",
        "response": {"outputSpeech": {"type": "PlainText", "text": text}, "shouldEndSession": end},
    }


def verify(headers: dict[str, str], body: str, envelope: RequestEnvelope) -> None:
    """Assinatura do certificado da Amazon + timestamp. Levanta VerificationException."""
    request_verifier.verify(headers, body, envelope)
    timestamp_verifier.verify(headers, body, envelope)


async def progressive(envelope: dict, text: str) -> None:
    system = envelope.get("context", {}).get("System", {})
    endpoint, token = system.get("apiEndpoint", ""), system.get("apiAccessToken")
    host = httpx.URL(endpoint).host if endpoint else ""
    if not token or not host.endswith(".amazonalexa.com"):
        return
    try:
        async with httpx.AsyncClient(timeout=2) as client:
            await client.post(
                f"{endpoint}/v1/directives",
                headers={"Authorization": f"Bearer {token}"},
                json={
                    "header": {"requestId": envelope["request"]["requestId"]},
                    "directive": {"type": "VoicePlayer.Speak", "speech": text},
                },
            )
    except httpx.HTTPError as exc:
        log.info("progressive response falhou: %s", exc)


async def handle(rt: Runtime, envelope: dict) -> dict:
    speech = SPEECH[rt.settings.language]
    request = envelope["request"]
    kind = request["type"]
    session_id = envelope.get("session", {}).get("sessionId", "alexa")
    if kind == "SessionEndedRequest":
        return {"version": "1.0", "response": {}}
    if rt.agent is None:
        return reply(speech["not_ready"])
    if kind == "LaunchRequest":
        return reply(speech["launch"], end=False)
    if kind != "IntentRequest":
        return reply(speech["fallback"])

    intent = request["intent"]["name"]
    if intent in ("AMAZON.StopIntent", "AMAZON.CancelIntent"):
        for pending in rt.agent.pending.for_conversation(session_id):
            await rt.agent.confirm(pending.id, False, "alexa")
        return reply(speech["bye"])
    user = envelope.get("context", {}).get("System", {}).get("user", {}).get("userId") or session_id
    if intent == "RespostaIntent":
        task = late.get(user)
        if task is None:
            return reply(speech["none"], end=False)
        if not task.done():
            return reply(speech["slow"], end=False)
        del late[user]
        return reply(task.result().text, end=False)
    if intent == "AMAZON.HelpIntent":
        return reply(speech["help"], end=False)
    if intent in ("AMAZON.YesIntent", "AMAZON.NoIntent"):
        waiting = rt.agent.pending.for_conversation(session_id)
        if not waiting:
            return reply(speech["fallback"], end=False)
        result = await rt.agent.confirm(waiting[-1].id, intent == "AMAZON.YesIntent", "alexa")
        return reply(result.text, end=False)
    command = request["intent"].get("slots", {}).get("comando", {}).get("value")
    if intent not in PREFIXES or not command:
        return reply(speech["fallback"], end=False)

    command = f"{PREFIXES[intent]} {command}".strip()
    rt.spawn(progressive(envelope, speech["working"]))
    task = rt.spawn(rt.agent.run(command, conversation_id=session_id, source="alexa", max_steps=MAX_STEPS))
    done, _ = await asyncio.wait([task], timeout=AGENT_TIMEOUT)
    if not done:  # continua em background; a resposta fica guardada
        late[user] = task
        return reply(speech["slow"], end=False)
    result = task.result()
    # Continua ouvindo para a próxima pergunta, sem precisar chamar a skill de novo.
    return reply(result.text, end=False)


@router.post("/alexa")
async def alexa(request: Request, rt: Runtime = Depends(runtime)) -> dict:
    settings = rt.settings
    if not settings.alexa_enabled or not settings.alexa_skill_id:
        raise HTTPException(404, "skill desativada")
    raw = await request.body()
    if len(raw) > MAX_BODY:
        raise HTTPException(413, "requisição grande demais")
    try:
        body = raw.decode()
        envelope = json.loads(body)
        from ask_sdk_core.serialize import DefaultSerializer

        model = DefaultSerializer().deserialize(body, RequestEnvelope)
        headers = dict(request.headers)  # o verificador ignora maiúsculas/minúsculas
        await asyncio.to_thread(verify, headers, body, model)
    except (VerificationException, ValueError, KeyError, AttributeError) as exc:
        # Só os nomes dos cabeçalhos (sem valores) e a origem, para diagnosticar.
        log.warning(
            "requisição da Alexa rejeitada: %s (user-agent=%s, cabeçalhos=%s)",
            exc,
            request.headers.get("user-agent", "-")[:80],
            ",".join(sorted(request.headers)),
        )
        raise HTTPException(400, "requisição inválida") from None
    app_id = envelope.get("context", {}).get("System", {}).get("application", {}).get("applicationId")
    if app_id != settings.alexa_skill_id:
        raise HTTPException(400, "skill desconhecida")
    response = await handle(rt, envelope)
    info = envelope.get("request", {})
    log.info(
        "alexa: %s %s %s -> %s",
        info.get("type"),
        info.get("intent", {}).get("name", ""),
        info.get("reason") or info.get("error", {}).get("message", ""),
        response.get("response", {}).get("outputSpeech", {}).get("text", "(sem fala)"),
    )
    return response
