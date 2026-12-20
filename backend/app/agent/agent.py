"""Um único agente, várias entradas: loop de tool calling."""

import asyncio
import logging
import re
import time
import unicodedata
from collections.abc import Callable
from datetime import datetime
from typing import Any, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import httpx
from pydantic import BaseModel

from ..events import EventBus
from ..ha.client import HAClient, HAError
from ..logs import conversation_id_var
from ..settings_store import UserSettings
from ..store.db import Database
from ..store.models import ActionLogRow
from . import tools, web
from .policy import PendingAction, PendingStore, Policy, PolicyError
from .prompts import FORMAT, SEARCH, system_prompt
from .providers.base import Msg, ProviderError, ToolCall

log = logging.getLogger(__name__)

Source = Literal["web", "voice", "alexa"]

TEXT = {
    "pt-BR": {
        "gave_up": "Não consegui concluir.",
        "llm_error": "Não consegui falar com a IA agora. Veja o painel para detalhes.",
        "no_pending": "Não há nada esperando confirmação.",
        "confirmed": "Feito.",
        "cancelled": "Tudo bem, cancelei.",
        "failed": "Não deu certo: {error}",
        "ask": "Quer que eu {what}?",
        "done": "Pronto.",
        "no_results": "Não encontrei essa informação agora.",
    },
    "en": {
        "gave_up": "I couldn't finish that.",
        "llm_error": "I couldn't reach the AI right now. Check the dashboard for details.",
        "no_pending": "There is nothing waiting for confirmation.",
        "confirmed": "Done.",
        "cancelled": "Okay, cancelled.",
        "failed": "That didn't work: {error}",
        "ask": "Do you want me to {what}?",
        "done": "Done.",
        "no_results": "I couldn't find that right now.",
    },
}
VERBS = {
    "pt-BR": {
        "unlock": "destranque",
        "lock": "tranque",
        "open_cover": "abra",
        "close_cover": "feche",
        "open": "abra",
        "alarm_disarm": "desarme",
        "turn_on": "ligue",
        "turn_off": "desligue",
    },
    "en": {
        "unlock": "unlock",
        "lock": "lock",
        "open_cover": "open",
        "close_cover": "close",
        "open": "open",
        "alarm_disarm": "disarm",
        "turn_on": "turn on",
        "turn_off": "turn off",
    },
}
YES = {
    "sim",
    "pode",
    "confirma",
    "confirmo",
    "confirmar",
    "claro",
    "ok",
    "isso",
    "manda",
    "yes",
    "confirm",
    "sure",
    "yeah",
}
NO = {"nao", "cancela", "cancelar", "cancele", "negativo", "deixa", "no", "cancel", "nope"}
FILLER = {"por", "favor", "ser", "pra", "la", "please", "it", "do"}


class AgentResult(BaseModel):
    text: str
    conversation_id: str
    actions: list[dict] = []
    pending_confirmation: PendingAction | None = None
    provider: str | None = None
    model: str | None = None


def yes_or_no(text: str) -> bool | None:
    """Só reconhece respostas curtas e inequívocas ("pode apagar a luz" não confirma nada)."""
    plain = unicodedata.normalize("NFKD", text.lower()).encode("ascii", "ignore").decode()
    words = re.findall(r"[a-z]+", plain)
    if not words or len(words) > 4:
        return None
    rest = set(words) - FILLER
    if words[0] in NO and rest <= NO | YES:
        return False
    if rest and rest <= YES:
        return True
    return None


class Agent:
    def __init__(
        self,
        ha: HAClient,
        router: Any,
        db: Database,
        bus: EventBus,
        settings: Callable[[], UserSettings],
        policy: Policy | None = None,
        tz: str = "America/Sao_Paulo",
    ) -> None:
        self.ha, self.router, self.db, self.bus, self.settings = ha, router, db, bus, settings
        self.policy = policy or Policy(ha, settings)
        self.pending = PendingStore()
        try:
            self.tz = ZoneInfo(tz)
        except (ZoneInfoNotFoundError, ValueError):
            self.tz = ZoneInfo("UTC")
        self._locks: dict[str, asyncio.Lock] = {}

    # --- entrada -----------------------------------------------------------

    async def run(
        self, user_text: str, *, conversation_id: str, source: Source, max_steps: int | None = None
    ) -> AgentResult:
        conversation_id_var.set(conversation_id)
        async with self._locks.setdefault(conversation_id, asyncio.Lock()):
            waiting = self.pending.for_conversation(conversation_id)
            if waiting and source != "web":
                answer = yes_or_no(user_text)
                if answer is not None:
                    self.db.add_message(conversation_id, source, "user", user_text)
                    return await self._resolve(waiting[-1].id, answer, source)
            return await self._loop(user_text, conversation_id, source, max_steps)

    async def confirm(self, pending_id: str, approved: bool, source: str | None = None) -> AgentResult:
        return await self._resolve(pending_id, approved, source)

    async def _resolve(self, pending_id: str, approved: bool, source: str | None) -> AgentResult:
        text = TEXT[self.settings().language]
        pending = self.pending.pop(pending_id)
        if pending is None:
            return AgentResult(text=text["no_pending"], conversation_id="")
        source = source or pending.source
        started = time.monotonic()
        if not approved:
            result, status, reply = {"ok": False, "error": "cancelado"}, "cancelled", text["cancelled"]
        else:
            try:
                self.policy.check(pending.plan)  # a configuração pode ter mudado
                self.policy.consume_rate(max(1, len(pending.plan.calls)))
                result = await tools.execute(pending.plan, self.ha)
                status, reply = "confirmed", text["confirmed"]
            except (PolicyError, HAError) as exc:
                result, status = {"ok": False, "error": str(exc)}, "error"
                reply = text["failed"].format(error=exc)
        action = self._log(
            pending.conversation_id, source, pending.tool, pending.args, result, status, started
        )
        self.db.add_message(pending.conversation_id, source, "assistant", reply)
        self.bus.publish("agent_reply", {"conversation_id": pending.conversation_id, "text": reply})
        return AgentResult(text=reply, conversation_id=pending.conversation_id, actions=[action])

    # --- loop --------------------------------------------------------------

    async def _loop(
        self, user_text: str, conversation_id: str, source: Source, max_steps: int | None
    ) -> AgentResult:
        settings = self.settings()
        text = TEXT[settings.language]
        history = [
            Msg(role="user" if m.role == "user" else "assistant", content=m.content)
            for m in self.db.history(conversation_id)
        ]
        while history and history[0].role != "user":
            history.pop(0)
        messages = [*history, Msg(role="user", content=user_text)]
        self.db.add_message(conversation_id, source, "user", user_text)
        self.bus.publish("agent_thinking", {"conversation_id": conversation_id})

        entities = [e for e in self.ha.list_entities() if self.policy.is_visible(e.entity_id)]
        internet = settings.web_search
        system = system_prompt(entities, settings.language, source, datetime.now(self.tz), internet)
        offered = [*tools.TOOLS, tools.SEARCH_TOOL, tools.WEATHER_TOOL] if internet else tools.TOOLS
        sources: list[str] = []
        actions: list[dict] = []
        pending: PendingAction | None = None
        response = None
        reply = text["gave_up"]
        tokens_in = tokens_out = 0

        for _ in range(max_steps or settings.agent_max_tool_steps):
            try:
                response = await self.router.chat(source, system, messages, offered)
            except ProviderError as exc:
                log.error("falha no LLM: %s", exc)
                reply = text["llm_error"]
                break
            tokens_in += response.input_tokens
            tokens_out += response.output_tokens
            if not response.tool_calls:
                reply = response.text or (text["done"] if actions else text["gave_up"])
                break
            forecast = next((c.arguments for c in response.tool_calls if c.name == "get_weather"), None)
            if internet and forecast and forecast.get("city"):
                # Frase pronta: não precisa de uma segunda volta no modelo.
                try:
                    found_weather = await web.weather(
                        str(forecast["city"])[:80],
                        forecast.get("tomorrow") in (True, "true"),
                        settings.language,
                    )
                except (httpx.HTTPError, KeyError, ValueError) as exc:
                    log.error("falha no clima: %s", exc)
                    found_weather = None
                reply, sources = found_weather or (text["no_results"], [])
                break
            query = next(
                (c.arguments.get("query") for c in response.tool_calls if c.name == "search_web"), None
            )
            if internet and query:
                # A resposta da busca encerra o turno: conteúdo da internet nunca volta para o
                # modelo que tem as ferramentas da casa.
                style = FORMAT[source != "web"][settings.language]
                system_search = (
                    f"{SEARCH[settings.language]}\n{style}\nData: {datetime.now(self.tz):%Y-%m-%d}"
                )
                try:
                    if self.router.supports_search(source):
                        found = await self.router.search(
                            source, system_search, str(query)[:400], str(self.tz)
                        )
                    else:
                        pages = await web.lookup(str(query)[:400], settings.language)
                        if not pages:
                            reply = text["no_results"]
                            break
                        context = "\n\n".join(snippet for _, snippet in pages)
                        # Sem ferramentas: o que vem da internet não alcança a casa.
                        found = await self.router.chat(
                            source,
                            system_search,
                            [Msg(role="user", content=f"{query}\n\nResultados:\n{context}")],
                            [],
                        )
                        found.sources = [url for url, _ in pages][:3]
                except ProviderError as exc:
                    log.error("falha na busca: %s", exc)
                    reply = text["llm_error"]
                    break
                tokens_in += found.input_tokens
                tokens_out += found.output_tokens
                reply, sources = found.text or text["gave_up"], found.sources
                break
            messages.append(
                Msg(
                    role="assistant",
                    content=response.text or "",
                    tool_calls=response.tool_calls,
                    raw=response.raw,
                    raw_kind=response.raw_kind,
                )
            )
            questions: list[str] = []
            for call in response.tool_calls:
                result, action, new_pending = await self._tool(call, conversation_id, source, response)
                if action:
                    actions.append(action)
                if new_pending:
                    pending = new_pending
                    questions.append(new_pending.description)
                messages.append(
                    Msg(role="tool", content=tools.dumps(result), tool_call_id=call.id, name=call.name)
                )
            if pending:
                # A pergunta é gerada pelo sistema, para descrever exatamente o que será executado.
                reply = text["ask"].format(what=questions[-1])
                break

        meta = {}
        if response is not None:
            meta = {
                "provider": response.provider_label,
                "model": response.model,
                "input_tokens": tokens_in,
                "output_tokens": tokens_out,
            }
        # As fontes ficam no histórico, mas não são faladas.
        stored = "\n".join([reply, "", *sources]) if sources else reply
        self.db.add_message(conversation_id, source, "assistant", stored, **meta)
        self.bus.publish("agent_reply", {"conversation_id": conversation_id, "text": reply})
        return AgentResult(
            text=reply,
            conversation_id=conversation_id,
            actions=actions,
            pending_confirmation=pending,
            provider=meta.get("provider"),
            model=meta.get("model"),
        )

    async def _tool(
        self, call: ToolCall, conversation_id: str, source: str, response: Any
    ) -> tuple[dict, dict | None, PendingAction | None]:
        """Executa uma tool. Erros viram resultado para o LLM explicar ao usuário."""
        started = time.monotonic()
        meta = {"provider": response.provider_label, "model": response.model}
        status, pending = "ok", None
        try:
            if call.error:
                raise tools.ToolInputError(call.error)
            if call.name in tools.READ_TOOLS:
                return await self._read(call), None, None
            plan = tools.plan(call.name, call.arguments)
            if self.policy.check(plan):
                # Só uma confirmação pendente por conversa.
                for old in self.pending.for_conversation(conversation_id):
                    self.pending.pop(old.id)
                pending = self.pending.add(
                    conversation_id=conversation_id,
                    source=source,
                    tool=call.name,
                    args=call.arguments,
                    plan=plan,
                    description=self._describe(plan),
                )
                self.bus.publish("confirmation_required", pending.model_dump(mode="json"))
                result: dict = {"ok": False, "error": "aguardando confirmação do usuário"}
                status = "pending"
            else:
                self.policy.consume_rate(len(plan.calls))
                result = await tools.execute(plan, self.ha)
        except PolicyError as exc:
            result, status = {"ok": False, "error": str(exc)}, "denied"
        except (tools.ToolInputError, HAError) as exc:
            result, status = {"ok": False, "error": str(exc)}, "error"
        except Exception as exc:  # nunca derruba o loop
            log.exception("erro na tool %s", call.name)
            result, status = {"ok": False, "error": f"erro interno: {type(exc).__name__}"}, "error"
        action = self._log(
            conversation_id, source, call.name, call.arguments, result, status, started, **meta
        )
        return result, action, pending

    async def _read(self, call: ToolCall) -> dict:
        args = call.arguments
        if call.name == "list_entities":
            entities = self.ha.list_entities(domain=args.get("domain"), area=args.get("area"))
            return {
                "ok": True,
                "entities": [tools.brief(e) for e in entities if self.policy.is_visible(e.entity_id)],
            }
        entity_id = str(args.get("entity_id", ""))
        self.policy.check_entity(entity_id)
        if call.name == "get_state":
            return {"ok": True, **tools.detail(self.ha.get_state(entity_id))}  # type: ignore[arg-type]
        hours = max(1, min(int(args.get("hours") or 24), 168))
        points = await self.ha.get_history(entity_id, hours)
        return {"ok": True, "entity_id": entity_id, "hours": hours, **tools.summarize_history(points)}

    def _describe(self, plan: tools.Plan) -> str:
        language = self.settings().language

        def name(entity_id: str) -> str:
            entity = self.ha.get_state(entity_id)
            return entity.name if entity else entity_id

        if plan.automation is not None:
            services = sorted(
                {
                    str(a.get("service") or a.get("action"))
                    for a in plan.automation["action"]
                    if a.get("service") or a.get("action")
                }
            )
            label = "crie a automação" if language == "pt-BR" else "create the automation"
            suffix = f" ({', '.join(services)})" if services else ""
            return f"{label} “{plan.automation['alias']}”{suffix}"
        parts = []
        for call in plan.calls:
            verb = VERBS[language].get(call.service)
            targets = ", ".join(name(i) for i in call.entity_ids)
            if verb is None:
                verb = (
                    f"execute {call.domain}.{call.service} em"
                    if language == "pt-BR"
                    else f"run {call.domain}.{call.service} on"
                )
            data = f" {tools.dumps(call.data)}" if call.data else ""
            parts.append(f"{verb} {targets}{data}")
        return (" e " if language == "pt-BR" else " and ").join(parts)

    def _log(
        self,
        conversation_id: str,
        source: str,
        tool: str,
        args: dict,
        result: dict,
        status: str,
        started: float,
        provider: str | None = None,
        model: str | None = None,
    ) -> dict:
        action = self.db.add_action(
            ActionLogRow(
                conversation_id=conversation_id,
                source=source,
                tool=tool,
                args_json=tools.dumps(args),
                result_json=tools.dumps(result),
                status=status,
                latency_ms=int((time.monotonic() - started) * 1000),
                provider=provider,
                model=model,
            )
        )
        self.bus.publish("agent_action", action)
        return action
