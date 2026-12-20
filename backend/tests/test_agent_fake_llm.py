import asyncio

import pytest

from app.agent import web
from app.agent.agent import yes_or_no
from app.agent.providers.base import LLMResponse, ProviderError, ToolCall
from tests.fakes import call, say


async def test_tool_loop_executes_and_persists(make_agent, fake_ha):
    agent, router, db = make_agent(
        call("set_climate", entity_id="climate.ar_sala", hvac_mode="cool", temperature=23),
        say("Liguei o ar da sala em 23 graus."),
    )
    result = await agent.run("tá abafado", conversation_id="c", source="web")
    assert result.text == "Liguei o ar da sala em 23 graus."
    assert [c["service"] for c in fake_ha.calls] == ["set_hvac_mode", "set_temperature"]
    assert result.actions[0]["status"] == "ok" and result.provider == "fake"
    assert [m.role for m in db.history("c")] == ["user", "assistant"]
    system = router.seen[0][1]
    assert "Ar da Sala" in system and "Bloqueada" not in system


async def test_step_limit(make_agent, settings):
    agent, router, _ = make_agent(call("get_state", entity_id="sensor.temp"))
    settings.agent_max_tool_steps = 3
    result = await agent.run("x", conversation_id="c", source="web")
    assert result.text == "Não consegui concluir." and len(router.seen) == 3


async def test_unknown_entity_is_reported_to_model(make_agent, fake_ha):
    agent, router, _ = make_agent(call("set_light", entity_ids=["light.garagem"], on=True), say("Não achei."))
    result = await agent.run("liga a garagem", conversation_id="c", source="web")
    assert result.actions[0]["status"] == "denied" and not fake_ha.calls
    assert "desconhecida" in router.seen[1][2][-1].content


UNLOCK = call("call_service", domain="lock", service="unlock", entity_ids=["lock.porta"])


@pytest.mark.parametrize("answer,expected", [("não", 0), ("sim, pode", 1)])
async def test_voice_confirmation(make_agent, fake_ha, answer, expected):
    agent, _, _ = make_agent(UNLOCK, say("?"))
    first = await agent.run("destranca a porta", conversation_id="v", source="voice")
    assert first.text == "Quer que eu destranque Porta da Frente?" and not fake_ha.calls
    await agent.run(answer, conversation_id="v", source="voice")
    assert len(fake_ha.calls) == expected


async def test_web_confirmation_runs_once(make_agent, fake_ha):
    agent, _, _ = make_agent(UNLOCK)
    first = await agent.run("destranca", conversation_id="w", source="web")
    pending = first.pending_confirmation
    await agent.confirm(pending.id, True)
    again = await agent.confirm(pending.id, True)
    assert len(fake_ha.calls) == 1 and "Não há nada" in again.text


def test_yes_or_no_is_strict():
    assert yes_or_no("Sim!") is True and yes_or_no("pode, por favor") is True
    assert yes_or_no("não, cancela") is False
    assert yes_or_no("pode apagar a luz") is None
    assert yes_or_no("não apague a luz da sala agora") is None


async def test_llm_failure_is_friendly(make_agent):
    agent, _, _ = make_agent(ProviderError("x", 500))
    assert "Não consegui falar" in (await agent.run("oi", conversation_id="c", source="web")).text


async def test_state_changes_and_reconnect(ha, fake_ha):
    assert ha.get_state("climate.ar_sala").area == "Sala"
    await fake_ha.push("light.luz_da_sala", "on")
    await asyncio.sleep(0.1)
    assert ha.get_state("light.luz_da_sala").state == "on"
    fake_ha.states["light.luz_da_sala"]["state"] = "off"
    await fake_ha.sockets[-1].close()
    for _ in range(100):
        await asyncio.sleep(0.05)
        if len(fake_ha.sockets) == 2 and ha.connected:
            break
    assert ha.connected and ha.get_state("light.luz_da_sala").state == "off"


async def test_web_search_ends_turn_without_home_tools(make_agent, settings):
    ask = LLMResponse(tool_calls=[ToolCall(id="1", name="search_web", arguments={"query": "filmes"})])
    agent, router, _ = make_agent(ask)
    settings.web_search = True
    result = await agent.run("que filmes estão passando?", conversation_id="s", source="alexa")
    assert result.text == "Em cartaz: um filme."
    assert router.searched == "filmes" and len(router.seen) == 1
    assert "exemplo.test" in agent.db.transcript()[0]["content"]


async def test_web_search_is_off_by_default(make_agent):
    agent, router, _ = make_agent(LLMResponse(text="oi"))
    await agent.run("oi", conversation_id="s2", source="web")
    assert "search_web" not in router.offered


async def test_busca_gratuita_nao_leva_ferramentas_da_casa(make_agent, settings, monkeypatch):
    async def lookup(query, language):
        return [("https://exemplo.test", "Trecho.")]

    monkeypatch.setattr(web, "lookup", lookup)
    ask = LLMResponse(tool_calls=[ToolCall(id="1", name="search_web", arguments={"query": "x"})])
    settings.web_search = True
    agent, router, _ = make_agent(ask, say("Resumo."))
    router.supports_search = lambda source: False
    result = await agent.run("x?", conversation_id="c1", source="web")
    assert result.text == "Resumo." and router.offered == []


async def test_clima_responde_sem_segunda_volta(make_agent, settings, monkeypatch):
    async def weather(city, tomorrow, language):
        return f"Em {city} faz 20 graus.", []

    monkeypatch.setattr(web, "weather", weather)
    ask = LLMResponse(tool_calls=[ToolCall(id="1", name="get_weather", arguments={"city": "Blumenau"})])
    settings.web_search = True
    agent, router, _ = make_agent(ask)
    result = await agent.run("clima?", conversation_id="c1", source="web")
    assert result.text == "Em Blumenau faz 20 graus." and len(router.seen) == 1
