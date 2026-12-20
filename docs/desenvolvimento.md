# Desenvolvimento

Requisitos: Docker, [uv](https://docs.astral.sh/uv/) (Python 3.12), Node 22.

```bash
cp backend/.env.example backend/.env   # preencha o que quiser sobrescrever
make dev                               # HA + backend :9979 + painel :5173
cd backend && uv run python -m app.cli # agente em modo texto
```

Variáveis do `.env` têm prioridade sobre o que foi salvo pelo painel.

Camadas: `ha/` (cliente), `agent/` (loop, tools, policy, provedores), `api/`, `setup/`, `voice/`, `alexa/`. Toda entrada chama `Agent.run()`.

Mudou o schema do banco? Aumente `SCHEMA_VERSION` e adicione o SQL em `MIGRATIONS` (`app/store/db.py`).
