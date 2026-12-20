from datetime import datetime
from typing import Any

from pydantic import BaseModel


class Area(BaseModel):
    area_id: str
    name: str


class Entity(BaseModel):
    entity_id: str
    domain: str
    name: str
    area: str | None = None
    state: str
    attributes: dict[str, Any]
    last_changed: datetime


class ServiceCall(BaseModel):
    domain: str
    service: str
    entity_ids: list[str]
    data: dict[str, Any] | None = None
