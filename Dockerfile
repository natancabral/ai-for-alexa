# 1) painel React
FROM node:26-alpine AS web
WORKDIR /web
COPY frontend/package.json frontend/pnpm-lock.yaml frontend/pnpm-workspace.yaml ./
RUN corepack enable && pnpm install --frozen-lockfile
COPY alexa /alexa
COPY frontend/ .
RUN pnpm build

# 2) dependências Python
FROM python:3.12-slim AS deps
RUN pip install --no-cache-dir uv
WORKDIR /app
COPY backend/pyproject.toml backend/uv.lock ./
RUN UV_COMPILE_BYTECODE=1 UV_PYTHON_DOWNLOADS=never uv sync --frozen --no-dev --no-cache

# 3) imagem final
FROM python:3.12-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends libportaudio2 curl \
 && rm -rf /var/lib/apt/lists/* \
 && mkdir /data && chown 1000:1000 /data
WORKDIR /app
COPY --from=deps /app/.venv ./.venv
COPY backend/app ./app
COPY scripts/download_models.py ./scripts/download_models.py
COPY --from=web /web/dist ./app/static
# Para o botão "Ligar a Alexa" abrir o acesso sozinho.
COPY --from=cloudflare/cloudflared:latest /usr/local/bin/cloudflared /usr/local/bin/cloudflared
ENV DATA_DIR=/data AFA_PORT=9979 HOME=/tmp HF_HOME=/data/models/hf PATH=/app/.venv/bin:$PATH
VOLUME /data
EXPOSE 9979
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD curl -fs "http://localhost:${AFA_PORT}/api/health" || exit 1
USER 1000:1000
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${AFA_PORT} --no-proxy-headers"]
