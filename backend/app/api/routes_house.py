"""Leitura da casa e controle manual pelo painel (sem IA)."""

import time
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from ..agent import tools
from ..agent.policy import PolicyError
from ..auth import require_auth
from ..ha.client import HAError
from ..ha.models import Area, Entity
from ..runtime import Runtime
from .deps import ready

router = APIRouter(prefix="/api", dependencies=[Depends(require_auth)])


class ControlIn(BaseModel):
    action: Literal["toggle", "brightness", "temperature", "hvac_mode", "turn_on", "turn_off", "volume"]
    value: float | str | None = None


@router.get("/areas")
async def areas(rt: Runtime = Depends(ready)) -> list[Area]:
    return rt.ha.list_areas()  # type: ignore[union-attr]


@router.get("/entities")
async def entities(
    area: str | None = None, domain: str | None = None, rt: Runtime = Depends(ready)
) -> list[Entity]:
    found = rt.ha.list_entities(domain=domain, area=area)  # type: ignore[union-attr]
    return [e for e in found if rt.agent.policy.is_visible(e.entity_id)]  # type: ignore[union-attr]


def _plan(entity: Entity, body: ControlIn) -> tools.Plan:
    eid, value = entity.entity_id, body.value
    if body.action in ("toggle", "turn_on", "turn_off"):
        if entity.domain not in {
            "light",
            "switch",
            "fan",
            "media_player",
            "climate",
            "cover",
            "lock",
            "scene",
            "script",
        }:
            raise HTTPException(400, "este dispositivo é somente leitura")
        service: str = body.action
        if entity.domain == "lock":
            if service == "toggle":
                service = "unlock" if entity.state == "locked" else "lock"
            else:
                service = "lock" if service == "turn_on" else "unlock"
        if entity.domain == "scene":
            service = "turn_on"
        return tools.plan("call_service", {"domain": entity.domain, "service": service, "entity_ids": [eid]})
    if body.action == "brightness":
        return tools.plan("set_light", {"entity_ids": [eid], "on": True, "brightness_pct": value})
    if body.action == "temperature":
        return tools.plan("set_climate", {"entity_id": eid, "temperature": value})
    if body.action == "hvac_mode":
        return tools.plan("set_climate", {"entity_id": eid, "hvac_mode": value})
    return tools.plan("media_control", {"entity_id": eid, "action": "volume_set", "value": value})


async def _control(rt: Runtime, entity_id: str, body: ControlIn) -> Entity:
    entity = rt.ha.get_state(entity_id)  # type: ignore[union-attr]
    if entity is None:
        raise HTTPException(404, "entidade desconhecida")
    agent = rt.agent
    assert agent is not None
    started = time.monotonic()
    try:
        plan = _plan(entity, body)
        # Clique manual já é uma confirmação; a policy ainda valida bloqueios e faixas.
        agent.policy.check(plan)
        result = await tools.execute(plan, rt.ha)  # type: ignore[arg-type]
    except PolicyError as exc:
        raise HTTPException(403, str(exc)) from None
    except tools.ToolInputError as exc:
        raise HTTPException(400, str(exc)) from None
    except HAError as exc:
        raise HTTPException(502, str(exc)) from None
    agent._log(
        "manual", "web", body.action, {"entity_id": entity_id, "value": body.value}, result, "ok", started
    )
    return rt.ha.get_state(entity_id) or entity  # type: ignore[union-attr]


@router.post("/entities/{entity_id}/toggle")
async def toggle(entity_id: str, rt: Runtime = Depends(ready)) -> Entity:
    return await _control(rt, entity_id, ControlIn(action="toggle"))


@router.post("/entities/{entity_id}/control")
async def control(entity_id: str, body: ControlIn, rt: Runtime = Depends(ready)) -> Entity:
    return await _control(rt, entity_id, body)
