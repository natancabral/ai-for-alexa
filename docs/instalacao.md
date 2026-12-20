# Instalação

## Um comando (Linux)

```bash
curl -fsSL https://raw.githubusercontent.com/natancabraldev/ai-for-alexa/main/install.sh | bash
```

Opções: `--yes`, `--no-ha`, `--dir <pasta>`, `--version <X.Y.Z>`, `--uninstall`. Rodar de novo atualiza.

## Manual

```bash
git clone https://github.com/natancabraldev/ai-for-alexa && cd ai-for-alexa
cp backend/.env.example .env
mkdir -p data/app && sudo chown -R 1000:1000 data/app
COMPOSE_PROFILES=ha docker compose up -d
```

Com placa de som, acrescente `-f docker-compose.yml -f docker-compose.audio.yml`.

## macOS / Windows

Só Docker Desktop e sem voz local. Como não há `network_mode: host` completo, publique a porta:

```bash
docker run -d -p 9979:9979 -v afa-data:/data ghcr.io/natancabraldev/ai-for-alexa
```

No assistente use `http://host.docker.internal:8123` como URL do Home Assistant.
