import pytest

from app.agent.agent import Agent
from app.events import EventBus
from app.ha.client import HAClient
from app.settings_store import UserSettings
from app.store.db import Database
from tests.fakes import TOKEN, FakeHA, FakeRouter


@pytest.fixture
async def fake_ha():
    async with FakeHA() as server:
        yield server


@pytest.fixture
async def ha(fake_ha):
    client = HAClient(fake_ha.url, TOKEN, max_backoff=0.05)
    await client.connect()
    yield client
    await client.close()


@pytest.fixture
def settings():
    return UserSettings(
        blocked_entities=["light.oculta"],
        exposed_domains=["light", "climate", "lock", "media_player", "sensor"],
    )


@pytest.fixture
def make_agent(ha, settings, tmp_path):
    db = Database(tmp_path)

    def factory(*script):
        router = FakeRouter(*script)
        return Agent(ha, router, db, EventBus(), lambda: settings), router, db

    yield factory
    db.close()
