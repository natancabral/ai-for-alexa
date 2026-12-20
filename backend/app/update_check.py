"""Consulta a última release no GitHub (1x/dia)."""

import httpx

from .version import REPO, VERSION


def _tuple(version: str) -> tuple[int, ...]:
    return tuple(int(p) for p in version.lstrip("v").split("-")[0].split("."))


async def check_update() -> str | None:
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            response = await client.get(f"https://api.github.com/repos/{REPO}/releases/latest")
            response.raise_for_status()
            latest = response.json()["tag_name"].lstrip("v")
        return latest if _tuple(latest) > _tuple(VERSION) else None
    except (httpx.HTTPError, KeyError, ValueError):
        return None
