"""Regras aplicadas ANTES de qualquer tool que altera estado."""

import time
import uuid
from collections import deque
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

from pydantic import BaseModel

from ..ha.client import HAClient
from ..settings_store import UserSettings
from .tools import Plan, ToolInputError

BLOCKED_DOMAINS = {"homeassistant", "hassio", "shell_command", "rest_command", "python_script"}
# Serviços que alteram entidades arbitrárias através de `data`.
BLOCKED_SERVICES = {("scene", "apply"), ("scene", "create")}
TARGET_KEYS = {"entity_id", "device_id", "area_id", "floor_id", "label_id", "entities", "snapshot_entities"}
RATE_LIMIT = 20
CONFIRM_TTL = 60


class PolicyError(Exception):
    pass


class PendingAction(BaseModel):
    id: str
    conversation_id: str
    source: str
    tool: str
    args: dict[str, Any]
    plan: Plan
    description: str
    expires_at: datetime

    @property
    def expired(self) -> bool:
        return datetime.now(UTC) >= self.expires_at


class Policy:
    def __init__(
        self, ha: HAClient, settings: Callable[[], UserSettings], clock: Callable[[], float] = time.monotonic
    ) -> None:
        self.ha, self.settings, self.clock = ha, settings, clock
        self._calls: deque[float] = deque()

    def is_visible(self, entity_id: str) -> bool:
        settings = self.settings()
        return (
            entity_id.split(".", 1)[0] in settings.exposed_domains
            and entity_id not in settings.blocked_entities
        )

    def check_entity(self, entity_id: str) -> None:
        if self.ha.get_state(entity_id) is None:
            raise PolicyError(f"entidade desconhecida: {entity_id}")
        if not self.is_visible(entity_id):
            raise PolicyError(f"o acesso a {entity_id} não é permitido")

    def check(self, plan: Plan) -> bool:
        """Valida o plano. Retorna True se precisa de confirmação; levanta PolicyError se negado."""
        if plan.automation is not None:
            self._check_automation(plan.automation)
            return True
        confirm = False
        for call in plan.calls:
            if call.domain in BLOCKED_DOMAINS or (call.domain, call.service) in BLOCKED_SERVICES:
                raise PolicyError(f"o serviço {call.domain}.{call.service} não é permitido")
            if not call.service.replace("_", "").isalnum():
                raise PolicyError("nome de serviço inválido")
            if TARGET_KEYS & set(call.data or {}):
                raise PolicyError("data não pode definir o alvo do serviço")
            for entity_id in call.entity_ids:
                self.check_entity(entity_id)
                domain = entity_id.split(".", 1)[0]
                if domain != call.domain:
                    raise PolicyError(f"{entity_id} não pertence ao domínio {call.domain}")
                confirm |= domain in self.settings().confirm_domains
            self._check_ranges(call.data or {})
        return confirm

    @staticmethod
    def _check_ranges(data: dict) -> None:
        for key, low, high in (
            ("temperature", 16, 30),
            ("brightness_pct", 0, 100),
            ("brightness", 0, 255),
            ("volume_level", 0, 1),
            ("percentage", 0, 100),
            ("position", 0, 100),
        ):
            if key in data:
                try:
                    valid = low <= float(data[key]) <= high
                except (TypeError, ValueError):
                    valid = False
                if not valid:
                    raise PolicyError(f"{key} fora da faixa {low}-{high}")

    def _check_automation(self, node: Any) -> None:
        if isinstance(node, list):
            for item in node:
                self._check_automation(item)
            return
        if not isinstance(node, dict):
            return
        for key, value in node.items():
            if key in ("service", "action") and isinstance(value, str):
                if "{" in value or value.split(".", 1)[0] in BLOCKED_DOMAINS:
                    raise PolicyError(f"a automação usa um serviço não permitido: {value}")
                if tuple(value.split(".", 1)) in BLOCKED_SERVICES:
                    raise PolicyError(f"a automação usa um serviço não permitido: {value}")
            elif key in ("service_template", "device_id", "area_id", "floor_id", "label_id"):
                raise PolicyError(f"a automação não pode usar {key}; use entity_id")
            elif key == "entity_id":
                for entity_id in [value] if isinstance(value, str) else value:
                    self.check_entity(str(entity_id))
            else:
                self._check_automation(value)

    def consume_rate(self, amount: int = 1) -> None:
        now = self.clock()
        while self._calls and now - self._calls[0] > 60:
            self._calls.popleft()
        if len(self._calls) + amount > RATE_LIMIT:
            raise PolicyError("limite de ações por minuto atingido; aguarde um pouco")
        self._calls.extend([now] * amount)


class PendingStore:
    def __init__(self) -> None:
        self._items: dict[str, PendingAction] = {}

    def add(self, **kwargs: Any) -> PendingAction:
        pending = PendingAction(
            id=uuid.uuid4().hex, expires_at=datetime.now(UTC) + timedelta(seconds=CONFIRM_TTL), **kwargs
        )
        self._items[pending.id] = pending
        return pending

    def pop(self, pending_id: str) -> PendingAction | None:
        pending = self._items.pop(pending_id, None)
        return None if pending is None or pending.expired else pending

    def for_conversation(self, conversation_id: str) -> list[PendingAction]:
        self._items = {k: v for k, v in self._items.items() if not v.expired}
        return [p for p in self._items.values() if p.conversation_id == conversation_id]


__all__ = ["Policy", "PolicyError", "PendingAction", "PendingStore", "ToolInputError"]
