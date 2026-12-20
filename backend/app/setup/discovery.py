"""Procura o Home Assistant em localhost e via mDNS."""

import asyncio

import httpx
from zeroconf import ServiceStateChange
from zeroconf.asyncio import AsyncServiceBrowser, AsyncServiceInfo, AsyncZeroconf

SERVICE = "_home-assistant._tcp.local."


async def _probe(url: str) -> bool:
    try:
        async with httpx.AsyncClient(timeout=2) as client:
            # Sem token a API responde 401, o que já indica um Home Assistant.
            return (await client.get(f"{url}/api/")).status_code in (200, 401)
    except httpx.HTTPError:
        return False


async def _mdns(seconds: float = 3.0) -> list[str]:
    try:
        zc = AsyncZeroconf()
    except OSError:
        return []
    names: set[str] = set()

    def on_change(zeroconf, service_type, name, state_change) -> None:
        if state_change is ServiceStateChange.Added:
            names.add(name)

    browser = AsyncServiceBrowser(zc.zeroconf, SERVICE, handlers=[on_change])
    urls = []
    try:
        await asyncio.sleep(seconds)
        for name in names:
            info = AsyncServiceInfo(SERVICE, name)
            if await info.async_request(zc.zeroconf, 2000):
                urls += [
                    f"http://{address}:{info.port}"
                    for address in info.parsed_addresses()
                    if ":" not in address
                ]
    finally:
        await browser.async_cancel()
        await zc.async_close()
    return urls


async def discover() -> list[str]:
    local = "http://localhost:8123"
    compose = "http://homeassistant:8123"
    found, in_compose, mdns = await asyncio.gather(_probe(local), _probe(compose), _mdns())
    return list(dict.fromkeys([*([local] if found else []), *([compose] if in_compose else []), *mdns]))
