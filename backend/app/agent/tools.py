"""Tools em formato neutro e sua tradução para ações do Home Assistant.

Fluxo: `plan()` converte a chamada da IA em um plano (sem efeitos), a policy valida o plano,
e `execute()` o executa. Assim o que é confirmado é exatamente o que roda.
"""

import json
import uuid
from typing import Any

from pydantic import BaseModel, Field

from ..ha.client import HAClient
from ..ha.models import Entity, ServiceCall
from .providers.base import ToolSpec

READ_TOOLS = {"list_entities", "get_state", "get_history"}
RELEVANT_ATTRIBUTES = (
    "brightness",
    "color_temp_kelvin",
    "rgb_color",
    "temperature",
    "current_temperature",
    "current_humidity",
    "hvac_modes",
    "fan_mode",
    "fan_modes",
    "volume_level",
    "is_volume_muted",
    "source",
    "source_list",
    "media_title",
    "percentage",
    "current_position",
    "unit_of_measurement",
    "device_class",
)


class ToolInputError(Exception):
    pass


class Plan(BaseModel):
    calls: list[ServiceCall] = Field(default_factory=list)
    automation: dict[str, Any] | None = None


def _obj(properties: dict, required: list[str] | None = None) -> dict:
    return {"type": "object", "properties": properties, "required": required or []}


STR = {"type": "string"}
IDS = {"type": "array", "items": STR, "description": "entity_id(s) do contexto"}

SEARCH_TOOL = ToolSpec(
    name="search_web",
    description="Pesquisa na internet para informações atuais (clima, notícias, filmes, preços, horários). "
    "Passe a pergunta completa; a resposta vai direto para o usuário.",
    parameters={"type": "object", "properties": {"query": {"type": "string"}}, "required": ["query"]},
)

WEATHER_TOOL = ToolSpec(
    name="get_weather",
    description="Tempo e temperatura de uma cidade, hoje ou amanhã. Use para qualquer pergunta sobre clima.",
    parameters=_obj({"city": STR, "tomorrow": {"type": "boolean"}}, ["city"]),
)

TOOLS: list[ToolSpec] = [
    ToolSpec(
        name="list_entities",
        description="Lista entidades (id, nome, área, estado).",
        parameters=_obj({"area": STR, "domain": STR}),
    ),
    ToolSpec(
        name="get_state",
        description="Estado e atributos relevantes de uma entidade.",
        parameters=_obj({"entity_id": STR}, ["entity_id"]),
    ),
    ToolSpec(
        name="call_service",
        description="Executa um serviço do Home Assistant.",
        parameters=_obj(
            {"domain": STR, "service": STR, "entity_ids": IDS, "data": {"type": "object"}},
            ["domain", "service", "entity_ids"],
        ),
    ),
    ToolSpec(
        name="set_light",
        description="Liga/desliga e ajusta luzes.",
        parameters=_obj(
            {
                "entity_ids": IDS,
                "on": {"type": "boolean"},
                "brightness_pct": {"type": "number", "description": "0-100"},
                "color_temp_kelvin": {"type": "number", "description": "2000-6500"},
                "rgb_color": {"type": "array", "items": {"type": "integer"}},
            },
            ["entity_ids", "on"],
        ),
    ),
    ToolSpec(
        name="set_climate",
        description="Ajusta ar-condicionado/aquecedor.",
        parameters=_obj(
            {
                "entity_id": STR,
                "hvac_mode": {"type": "string", "enum": ["off", "cool", "heat", "dry", "fan_only", "auto"]},
                "temperature": {"type": "number", "description": "16-30 °C"},
                "fan_mode": STR,
            },
            ["entity_id"],
        ),
    ),
    ToolSpec(
        name="media_control",
        description="Controla TV e mídia.",
        parameters=_obj(
            {
                "entity_id": STR,
                "action": {
                    "type": "string",
                    "enum": [
                        "turn_on",
                        "turn_off",
                        "volume_set",
                        "volume_up",
                        "volume_down",
                        "mute",
                        "select_source",
                        "play_pause",
                    ],
                },
                "value": {
                    "type": "string",
                    "description": "volume 0-100 (volume_set) ou nome da fonte (select_source)",
                },
            },
            ["entity_id", "action"],
        ),
    ),
    ToolSpec(
        name="activate_scene", description="Ativa uma cena.", parameters=_obj({"scene_id": STR}, ["scene_id"])
    ),
    ToolSpec(
        name="get_history",
        description="Histórico resumido (mín/máx/último).",
        parameters=_obj({"entity_id": STR, "hours": {"type": "integer"}}, ["entity_id"]),
    ),
    ToolSpec(
        name="create_automation",
        description="Cria uma automação (sempre pede confirmação).",
        parameters=_obj(
            {
                "alias": STR,
                "trigger": {"type": "object"},
                "condition": {"type": "array", "items": {"type": "object"}},
                "action": {"type": "array", "items": {"type": "object"}},
            },
            ["alias", "trigger", "action"],
        ),
    ),
]


def _require(args: dict, name: str) -> Any:
    if args.get(name) in (None, "", []):
        raise ToolInputError(f"parâmetro obrigatório ausente: {name}")
    return args[name]


def _ids(value: Any) -> list[str]:
    values = [value] if isinstance(value, str) else value
    if not isinstance(values, list) or not values or not all(isinstance(v, str) for v in values):
        raise ToolInputError("entity_ids deve ser uma lista de textos")
    return values


def _number(value: Any, name: str, low: float, high: float) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise ToolInputError(f"{name} deve ser um número") from None
    if not low <= number <= high:
        raise ToolInputError(f"{name} fora da faixa {low:g}-{high:g}")
    return number


def plan(name: str, args: dict[str, Any]) -> Plan:
    if name == "call_service":
        data = args.get("data") or None
        if data is not None and not isinstance(data, dict):
            raise ToolInputError("data deve ser um objeto")
        return Plan(
            calls=[
                ServiceCall(
                    domain=str(_require(args, "domain")),
                    service=str(_require(args, "service")),
                    entity_ids=_ids(_require(args, "entity_ids")),
                    data=data,
                )
            ]
        )
    if name == "set_light":
        ids = _ids(_require(args, "entity_ids"))
        if args.get("on") in (False, "false"):
            return Plan(calls=[ServiceCall(domain="light", service="turn_off", entity_ids=ids)])
        light: dict[str, Any] = {}
        if args.get("brightness_pct") is not None:
            light["brightness_pct"] = round(_number(args["brightness_pct"], "brightness_pct", 0, 100))
        if args.get("color_temp_kelvin") is not None:
            light["color_temp_kelvin"] = round(
                _number(args["color_temp_kelvin"], "color_temp_kelvin", 2000, 6500)
            )
        if args.get("rgb_color") is not None:
            rgb = args["rgb_color"]
            if not isinstance(rgb, list) or len(rgb) != 3:
                raise ToolInputError("rgb_color deve ter 3 valores")
            light["rgb_color"] = [round(_number(v, "rgb_color", 0, 255)) for v in rgb]
        return Plan(
            calls=[ServiceCall(domain="light", service="turn_on", entity_ids=ids, data=light or None)]
        )
    if name == "set_climate":
        ids = [str(_require(args, "entity_id"))]
        calls = []
        for field, service in (
            ("hvac_mode", "set_hvac_mode"),
            ("temperature", "set_temperature"),
            ("fan_mode", "set_fan_mode"),
        ):
            value = args.get(field)
            if value in (None, ""):
                continue
            if field == "temperature":
                value = _number(value, "temperature", 16, 30)
            calls.append(ServiceCall(domain="climate", service=service, entity_ids=ids, data={field: value}))
        if not calls:
            raise ToolInputError("informe hvac_mode, temperature ou fan_mode")
        return Plan(calls=calls)
    if name == "media_control":
        ids = [str(_require(args, "entity_id"))]
        action, value = str(_require(args, "action")), args.get("value")
        data = None
        if action == "volume_set":
            level = round(_number(value, "value", 0, 100) / 100, 2)
            service, data = "volume_set", {"volume_level": level}
        elif action == "mute":
            service, data = "volume_mute", {"is_volume_muted": value not in (False, "false")}
        elif action == "select_source":
            service, data = "select_source", {"source": str(_require(args, "value"))}
        elif action == "play_pause":
            service = "media_play_pause"
        elif action in ("turn_on", "turn_off", "volume_up", "volume_down"):
            service = action
        else:
            raise ToolInputError(f"ação desconhecida: {action}")
        return Plan(calls=[ServiceCall(domain="media_player", service=service, entity_ids=ids, data=data)])
    if name == "activate_scene":
        scene = str(_require(args, "scene_id"))
        return Plan(calls=[ServiceCall(domain="scene", service="turn_on", entity_ids=[scene])])
    if name == "create_automation":
        trigger, action = _require(args, "trigger"), _require(args, "action")
        config = {
            "alias": str(_require(args, "alias")),
            "description": "Criada pelo AI for Alexa",
            "trigger": trigger if isinstance(trigger, list) else [trigger],
            "condition": args.get("condition") or [],
            "action": action if isinstance(action, list) else [action],
            "mode": "single",
        }
        return Plan(automation=config)
    raise ToolInputError(f"ferramenta desconhecida: {name}")


def brief(entity: Entity) -> dict:
    return {"entity_id": entity.entity_id, "name": entity.name, "area": entity.area, "state": entity.state}


def detail(entity: Entity) -> dict:
    attributes = {k: v for k, v in entity.attributes.items() if k in RELEVANT_ATTRIBUTES}
    return {**brief(entity), "attributes": attributes}


def summarize_history(points: list[dict]) -> dict:
    states = [p.get("state") for p in points if p.get("state") not in (None, "unknown", "unavailable")]
    if not states:
        return {"samples": 0}
    out: dict[str, Any] = {"samples": len(states), "last": states[-1]}
    try:
        numbers = [float(str(s)) for s in states]
        out["min"], out["max"] = min(numbers), max(numbers)
    except (TypeError, ValueError):
        out["changes"] = [{"state": p["state"], "at": p.get("last_changed")} for p in points[-10:]]
    return out


async def execute(plan_: Plan, ha: HAClient) -> dict:
    if plan_.automation is not None:
        automation_id = uuid.uuid4().hex
        await ha.create_automation(automation_id, plan_.automation)
        return {"ok": True, "automation_id": automation_id, "alias": plan_.automation["alias"]}
    for call in plan_.calls:
        await ha.call_service(call.domain, call.service, call.entity_ids, call.data)
    ids = plan_.calls[0].entity_ids
    states = {i: entity.state for i in ids if (entity := ha.get_state(i))}
    return {"ok": True, "entity_ids": ids, "states": states}


def dumps(result: Any) -> str:
    return json.dumps(result, ensure_ascii=False, default=str)
