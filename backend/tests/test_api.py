import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(Settings(data_dir=tmp_path), env={})) as test_client:
        yield test_client


def make_admin(client):
    return client.post("/setup/admin", json={"username": "admin", "password": "senha-forte-1"})


def test_setup_mode_and_auth(client):
    assert client.get("/api/health").json()["setup_completed"] is False
    assert client.get("/api/settings").status_code == 401
    assert client.post("/setup/ha/test", json={"url": "http://x", "token": "y"}).status_code == 401
    assert make_admin(client).status_code == 200
    assert client.get("/api/settings").status_code == 200
    assert (
        client.post("/setup/admin", json={"username": "outro", "password": "senha-forte-2"}).status_code
        == 409
    )
    assert client.get("/api/entities").status_code == 503


def test_secrets_are_masked_and_encrypted(client, tmp_path):
    make_admin(client)
    token = "segredo-super-longo-abcd"
    body = client.put("/api/settings", json={"ha_token": token}).json()
    assert body["ha_token"] == "••••abcd"
    assert token.encode() not in b"".join(p.read_bytes() for p in tmp_path.glob("ai-for-alexa.db*"))
    assert (tmp_path / "secret.key").stat().st_mode & 0o777 == 0o600
    # devolver o valor mascarado não altera o segredo
    client.put("/api/settings", json={"ha_token": "••••abcd"})
    assert client.app.state.rt.settings.ha_token == token
    assert client.put("/api/settings", json={"ha_url": "http://evil"}).status_code == 400
    assert client.put("/api/settings", json={"setup_completed": True}).status_code == 400


def test_login_lockout(client):
    make_admin(client)
    client.cookies.clear()
    for _ in range(5):
        assert (
            client.post("/api/auth/login", json={"username": "admin", "password": "errada"}).status_code
            == 401
        )
    assert (
        client.post("/api/auth/login", json={"username": "admin", "password": "senha-forte-1"}).status_code
        == 429
    )


def test_tunnel_only_reaches_alexa(client):
    headers = {"cf-connecting-ip": "1.2.3.4"}
    assert client.get("/api/health", headers=headers).status_code == 403
    assert client.post("/alexa", headers=headers, content=b"{}").status_code == 404  # skill desligada
    make_admin(client)
    client.put("/api/settings", json={"alexa_enabled": True, "alexa_skill_id": "amzn1.ask.skill.x"})
    body = {
        "version": "1.0",
        "request": {"type": "LaunchRequest", "requestId": "r", "timestamp": "2026-12-19T00:00:00Z"},
    }
    assert client.post("/alexa", json=body).status_code == 400  # sem assinatura


def test_static_path_traversal(client):
    response = client.get("/..%2F..%2Fpyproject.toml")
    assert "dependencies" not in response.text


def test_history_requires_login(tmp_path):
    with TestClient(create_app(Settings(data_dir=tmp_path), env={})) as anonymous:
        assert anonymous.get("/api/history").status_code == 401


def test_history_lists_questions_and_answers(tmp_path):
    from app.store.db import Database

    db = Database(tmp_path / "h.db")
    db.add_message("a", "alexa", "user", "me fale sobre blumenau")
    db.add_message("a", "alexa", "assistant", "Fica em Santa Catarina.")
    db.add_message("b", "web", "user", "oi")
    rows = db.transcript(source="alexa")
    assert [r["role"] for r in rows] == ["assistant", "user"]
    assert rows[0]["created_at"].endswith("+00:00")
    assert len(db.transcript()) == 3


def test_restart_requires_login(client, monkeypatch):
    killed = []
    monkeypatch.setattr("os.kill", lambda *args: killed.append(args))
    assert client.post("/api/system/restart").status_code == 401
    assert not killed


def test_set_password_replaces_it_and_ends_sessions(tmp_path):
    from app.auth import Auth
    from app.store.db import Database

    db = Database(tmp_path)
    auth = Auth(db)
    with pytest.raises(ValueError):
        auth.set_password("sem-admin-ainda")
    auth.create_admin("admin", "senha-antiga-1")
    session = auth.login("admin", "senha-antiga-1", "t")
    assert auth.set_password("senha-nova-22") == "admin"
    assert not auth.validate(session, "session")
    assert auth.login("admin", "senha-nova-22", "t")
    db.close()


def test_reset_needs_password_and_returns_to_setup(client, monkeypatch):
    monkeypatch.setattr("os.kill", lambda *args: None)
    assert client.post("/api/system/reset", json={"password": "x"}).status_code == 401
    client.post("/setup/admin", json={"username": "admin", "password": "senha-de-teste-1"})
    assert client.post("/api/system/reset", json={"password": "errada"}).status_code == 403
    assert client.post("/api/system/reset", json={"password": "senha-de-teste-1"}).status_code == 200
    status = client.get("/setup/status").json()
    assert status["completed"] is False and status["steps"]["admin"] is False


def test_ha_connect_creates_account_once_and_keeps_it(client, monkeypatch):
    from app.setup import routes

    state = {"new": True}
    used = []

    async def resolve(url):
        return url

    async def needs(url):
        return state["new"]

    async def token(url, username, password, language):
        used.append((username, password))
        state["new"] = False
        return "token-de-longa-duracao"

    async def test(body, rt):
        return {"ok": True, "entities": [], "areas": []}

    monkeypatch.setattr(routes, "resolve_url", resolve)
    monkeypatch.setattr(routes, "needs_account", needs)
    monkeypatch.setattr(routes, "create_token", token)
    monkeypatch.setattr(routes, "ha_test", test)
    monkeypatch.setattr("app.api.routes_settings.os.kill", lambda *_: None)
    make_admin(client)

    first = client.post("/setup/ha/connect", json={"url": "http://ha:8123"}).json()
    assert first["ok"] and first["username"] == "admin" and len(first["password"]) >= 12
    again = client.post("/setup/ha/connect", json={"url": "http://ha:8123"}).json()
    assert again["password"] == first["password"] and used[0] == used[1]

    assert client.get("/api/ha/account").json()["password"] == first["password"]
    assert "ha_password" not in client.get("/api/settings").json()
    assert client.put("/api/settings", json={"ha_password": "x"}).status_code == 400

    client.post("/api/system/reset", json={"password": "senha-forte-1"})
    assert client.app.state.rt.settings.ha_password == first["password"]


def test_ha_connect_asks_login_for_account_it_did_not_create(client, monkeypatch):
    from app.setup import routes

    async def resolve(url):
        return url

    async def needs(url):
        return False

    monkeypatch.setattr(routes, "resolve_url", resolve)
    monkeypatch.setattr(routes, "needs_account", needs)
    make_admin(client)
    assert client.post("/setup/ha/connect", json={"url": "http://ha:8123"}).json()["login"] is True


def test_change_password(client):
    make_admin(client)
    bad = {"current": "errada", "new": "outra-senha-1"}
    assert client.post("/api/auth/password", json=bad).status_code == 403
    ok = {"current": "senha-forte-1", "new": "outra-senha-1"}
    assert client.post("/api/auth/password", json=ok).status_code == 200
    assert client.get("/api/settings").status_code == 200
    assert client.app.state.rt.auth.check_password("outra-senha-1")


def test_checklist_requires_login(client):
    assert client.get("/api/checklist").status_code == 401
    make_admin(client)
    items = {item["id"]: item for item in client.get("/api/checklist").json()}
    assert items["ha"]["status"] == "fail" and items["alexa"]["status"] == "warn"


def test_alexa_button_opens_tunnel_and_saves_address(client, monkeypatch):
    from app.tunnel import Tunnel, parse_token

    async def fake_open(self, token=""):
        return "https://abc-def.trycloudflare.com"

    monkeypatch.setattr(Tunnel, "open", fake_open)
    assert client.post("/api/alexa/tunnel", json={}).status_code == 401
    make_admin(client)
    body = client.post("/api/alexa/tunnel", json={}).json()
    assert body == {"ok": True, "url": "https://abc-def.trycloudflare.com"}
    assert client.app.state.rt.settings.alexa_public_url == body["url"]
    assert client.post("/api/alexa/tunnel", json={"token": "nada"}).json()["ok"] is False
    token = "eyJ" + "a" * 30
    assert parse_token(f"cloudflared service install {token}") == token
