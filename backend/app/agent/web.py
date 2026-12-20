"""Busca gratuita, sem chave: clima pelo Open-Meteo; o resto pela Wikipédia e, se houver, SearXNG."""

import asyncio
import os

import httpx

TIMEOUT = 5.0  # a Alexa espera poucos segundos
HEADERS = {"User-Agent": "ai-for-alexa/0.1"}

# Códigos WMO agrupados: (maior código do grupo, pt-BR, en)
SKY = [
    (0, "céu limpo", "clear sky"),
    (3, "nuvens", "clouds"),
    (48, "neblina", "fog"),
    (67, "chuva", "rain"),
    (77, "neve", "snow"),
    (82, "pancadas de chuva", "rain showers"),
    (86, "pancadas de neve", "snow showers"),
    (99, "temporal", "thunderstorms"),
]


async def _get(client: httpx.AsyncClient, url: str, params: dict) -> dict:
    response = await client.get(url, params=params)
    response.raise_for_status()
    return response.json()


async def weather(city: str, tomorrow: bool, language: str) -> tuple[str, list[str]] | None:
    """Frase pronta para falar; None se a cidade não existe. Levanta httpx.HTTPError."""
    pt = language == "pt-BR"
    async with httpx.AsyncClient(timeout=TIMEOUT, headers=HEADERS) as client:
        found = await _get(
            client,
            "https://geocoding-api.open-meteo.com/v1/search",
            {"name": city.split(",")[0].strip(), "count": 1, "language": language[:2]},
        )
        if not found.get("results"):
            return None
        place = found["results"][0]
        data = await _get(
            client,
            "https://api.open-meteo.com/v1/forecast",
            {
                "latitude": place["latitude"],
                "longitude": place["longitude"],
                "current": "temperature_2m,weather_code",
                "daily": "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code",
                "timezone": "auto",
                "forecast_days": 2,
            },
        )
    day, daily = int(tomorrow), data["daily"]
    code = daily["weather_code"][day] if tomorrow else data["current"]["weather_code"]
    sky = next((p if pt else e) for top, p, e in SKY if code <= top)
    low, high = round(daily["temperature_2m_min"][day]), round(daily["temperature_2m_max"][day])
    rain = daily["precipitation_probability_max"][day]
    name = place["name"]
    if tomorrow:
        text = (
            f"Amanhã em {name}: {sky}, entre {low} e {high} graus."
            if pt
            else f"Tomorrow in {name}: {sky}, between {low} and {high} degrees."
        )
    else:
        now = round(data["current"]["temperature_2m"])
        text = (
            f"Em {name} agora faz {now} graus, com {sky}; a máxima é de {high}."
            if pt
            else f"In {name} it is {now} degrees now with {sky}; the high is {high}."
        )
    if rain is not None and rain >= 30:
        when = ("" if tomorrow else " hoje") if pt else ("" if tomorrow else " today")
        text += f" Chance de chuva{when} de {rain}%." if pt else f" {rain}% chance of rain{when}."
    return text, ["https://open-meteo.com"]


async def _wikipedia(client: httpx.AsyncClient, query: str, language: str) -> list[tuple[str, str]]:
    host = f"https://{language[:2]}.wikipedia.org"
    data = await _get(
        client,
        f"{host}/w/api.php",
        {
            "action": "query",
            "format": "json",
            "generator": "search",
            "gsrsearch": query,
            "gsrlimit": 3,
            "prop": "extracts|info",
            "inprop": "url",
            "exintro": 1,
            "explaintext": 1,
        },
    )
    pages = sorted(data.get("query", {}).get("pages", {}).values(), key=lambda p: p["index"])
    return [(p["fullurl"], f"{p['title']}: {p['extract'][:700]}") for p in pages if p.get("extract")]


async def _searxng(client: httpx.AsyncClient, query: str, language: str) -> list[tuple[str, str]]:
    url = os.environ.get("SEARXNG_URL")
    if not url:
        return []
    data = await _get(
        client, f"{url.rstrip('/')}/search", {"q": query, "format": "json", "language": language}
    )
    hits = [r for r in data["results"] if r.get("content")][:4]
    return [(r["url"], f"{r['title']}: {r['content'][:400]}") for r in hits]


async def lookup(query: str, language: str) -> list[tuple[str, str]]:
    """Trechos (url, texto) sobre a pergunta; fonte que falhar é ignorada."""
    async with httpx.AsyncClient(timeout=TIMEOUT, headers=HEADERS) as client:
        results = await asyncio.gather(
            _searxng(client, query, language),
            _wikipedia(client, query, language),
            return_exceptions=True,
        )
    return [item for found in results if isinstance(found, list) for item in found]
