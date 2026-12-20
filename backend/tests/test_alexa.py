import asyncio
import json
from pathlib import Path
from types import SimpleNamespace

from app.alexa import skill
from tests.fakes import call, say


def envelope(intent, comando=None):
    slots = {"comando": {"value": comando}} if comando else {}
    return {
        "session": {"sessionId": "s1"},
        "request": {"type": "IntentRequest", "requestId": "r", "intent": {"name": intent, "slots": slots}},
    }


async def test_command_confirmation_and_yes(make_agent, fake_ha, settings):
    agent, _, _ = make_agent(
        call("call_service", domain="lock", service="unlock", entity_ids=["lock.porta"]), say("ok")
    )
    tasks = []

    def spawn(coro):
        tasks.append(asyncio.create_task(coro))
        return tasks[-1]

    rt = SimpleNamespace(agent=agent, settings=settings, spawn=spawn)
    first = await skill.handle(rt, envelope("ComandoIntent", "destrancar a porta"))
    assert first["response"]["shouldEndSession"] is False and not fake_ha.calls
    await skill.handle(rt, envelope("AMAZON.YesIntent"))
    assert fake_ha.calls[0]["service"] == "unlock"


async def test_question_prefix_and_late_answer(make_agent, settings, monkeypatch):
    agent, router, _ = make_agent(say("Blumenau fica em Santa Catarina."))
    original = router.chat

    async def slow(*args):
        await asyncio.sleep(0.05)
        return await original(*args)

    monkeypatch.setattr(router, "chat", slow)
    monkeypatch.setattr(skill, "AGENT_TIMEOUT", 0.01)
    rt = SimpleNamespace(agent=agent, settings=settings, spawn=asyncio.create_task)
    first = await skill.handle(rt, envelope("FaleSobreIntent", "blumenau"))
    assert first["response"]["shouldEndSession"] is False
    await asyncio.sleep(0.2)
    answer = await skill.handle(rt, envelope("RespostaIntent"))
    assert answer["response"]["outputSpeech"]["text"] == "Blumenau fica em Santa Catarina."
    assert router.seen[0][2][-1].content == "me fale sobre blumenau"


def test_model_intents_are_all_handled():
    model = json.loads((Path(__file__).parents[2] / "alexa/interaction-model.pt-BR.json").read_text())
    intents = model["interactionModel"]["languageModel"]["intents"]
    with_slot = {i["name"] for i in intents if i.get("slots")}
    assert with_slot == set(skill.PREFIXES)
