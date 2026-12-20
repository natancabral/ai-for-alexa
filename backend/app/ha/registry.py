"""Resolve entidade -> área e esconde entidades ocultas/diagnóstico."""

from .models import Area


class Registry:
    def __init__(self) -> None:
        self.areas: dict[str, Area] = {}
        self._entity: dict[str, dict] = {}
        self._device_area: dict[str, str | None] = {}

    def load(self, areas: list[dict], devices: list[dict], entities: list[dict]) -> None:
        self.areas = {a["area_id"]: Area(area_id=a["area_id"], name=a["name"]) for a in areas}
        self._device_area = {d["id"]: d.get("area_id") for d in devices}
        self._entity = {e["entity_id"]: e for e in entities}

    def area_of(self, entity_id: str) -> str | None:
        entry = self._entity.get(entity_id, {})
        area_id = entry.get("area_id") or self._device_area.get(entry.get("device_id") or "")
        area = self.areas.get(area_id or "")
        return area.name if area else None

    def is_hidden(self, entity_id: str) -> bool:
        entry = self._entity.get(entity_id, {})
        return bool(entry.get("hidden_by") or entry.get("disabled_by") or entry.get("entity_category"))
