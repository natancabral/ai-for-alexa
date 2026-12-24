<p align="center"><img src="docs/img/logo.svg" alt="" width="96"></p>
<h1 align="center">AI for Alexa</h1>
<p align="center"><em>Give your Alexa a real AI brain.</em></p>
<p align="center"><b>🇬🇧 English</b> · <a href="README.pt-BR.md">🇧🇷 Português</a> · <a href="README.es.md">🇪🇸 Español</a> · <a href="README.fr.md">🇫🇷 Français</a></p>

[![CI](https://github.com/natancabral/ai-for-alexa/actions/workflows/ci.yml/badge.svg)](https://github.com/natancabral/ai-for-alexa/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/natancabral/ai-for-alexa)](https://github.com/natancabral/ai-for-alexa/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Control your smart home with Claude, ChatGPT, Gemini or OpenRouter through Home Assistant: by voice on your Echo, a local microphone, a web dashboard or a desktop app. Ask it anything else too.

## Screenshots

<table>
<tr>
<td width="50%" align="center"><img src="docs/img/screens/en/chat.png" alt="Chat"><br><sub>Chat</sub></td>
<td width="50%" align="center"><img src="docs/img/screens/en/history.png" alt="History"><br><sub>History</sub></td>
</tr>
<tr>
<td width="50%" align="center"><img src="docs/img/screens/en/guide.png" alt="Alexa guide"><br><sub>Alexa guide</sub></td>
<td width="50%" align="center"><img src="docs/img/screens/en/settings.png" alt="Settings"><br><sub>Settings</sub></td>
</tr>
</table>

## What it does (and doesn't)

- Understands context: "it's stuffy in here", "I'm going to bed", "movie mode".
- Answers general questions, with optional web search (Anthropic).
- Asks before unlocking doors, disarming alarms, opening gates or creating automations.
- Keeps a history of questions and answers.
- Does **not** replace Alexa: plain commands keep working as before. The AI answers to "Alexa, ask Jarvis…".

## Requirements

| Resource | Minimum |
|---|---|
| CPU | x86_64 with 4 threads, or ARM64 (no GPU needed) |
| RAM | 8 GB |
| Disk | 20 GB free |
| OS | Ubuntu Server / Debian 12+ or any Linux with Docker |

## Install

```bash
curl -fsSL https://raw.githubusercontent.com/natancabral/ai-for-alexa/main/install.sh | bash
```

Then open `http://<server-ip>:9979` **right away** and follow the wizard: admin account, Home Assistant token, AI provider, exposed devices, voice and Alexa. No files to edit (the optional Alexa tunnel needs one token in `.env`).

Manual install and macOS/Windows: [docs/instalacao.md](docs/instalacao.md). Any device Home Assistant supports works: see [docs/home-assistant.md](docs/home-assistant.md).

## Desktop app (macOS, Windows or Linux)

The app installs and starts the server with Docker, opens the dashboard, sets up Alexa access and checks the installation.

### 1. Install the tools

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (on Linux, a running Docker Engine)
- [Git](https://git-scm.com/downloads) and [Node.js 22](https://nodejs.org/)
- [Ollama](https://ollama.com/download), only for an AI running on your computer. Pull a model, e.g. `ollama pull gemma4`, and keep Ollama open.

### 2. Download and start

```bash
git clone https://github.com/natancabral/ai-for-alexa.git
cd ai-for-alexa/desktop
corepack enable
pnpm install
pnpm start
```

Next time just run `pnpm start`, always **inside the `desktop` folder**. Closing the window only hides it; use **Quit** in the tray icon.

### 3. Install the server

On the first screen click **Install on this computer** (or **Account → Install or start the server…**). Tick Home Assistant if you don't have one, tick **Allow access from Alexa** if you use an Echo, and click **Install**. Then follow the dashboard wizard.

### 4. Set up Alexa

In the [Alexa Developer Console](https://developer.amazon.com/alexa/console/ask), with the same Amazon account as your Echo:

1. Create a **Custom** skill in **Portuguese (BR)**.
2. On the **Build** tab, in the left menu under **Interaction Model → JSON Editor**, paste [`alexa/interaction-model.pt-BR.json`](alexa/interaction-model.pt-BR.json) and save.
3. In the same left menu click **Endpoint**; under **HTTPS → Default Region**, paste the address the app showed (ends in `/alexa`), choose the **wildcard** certificate option and click **Save Endpoints**.
4. Click **Build skill**.
5. Copy the **Skill ID**. In the dashboard, under **Settings → Alexa**, turn the skill on, paste the ID and save.
6. Test in the **Test** tab, in **Development**.

### 5. Check

**Account → Check installation…** shows what works and what is missing.

The temporary address changes when the tunnel restarts: install again from the app and update the endpoint. For a fixed address, create a Cloudflare tunnel on your own domain pointing to `http://alexa-proxy:8080` and choose **My domain** in the install screen. Step by step (Portuguese): [docs/dominio-proprio](docs/dominio-proprio/README.md).

`pnpm dist` builds an unsigned installer. Details: [desktop/README.md](desktop/README.md).

### Build the installers

From the project root. Each command installs the desktop dependencies and writes the installer to `desktop/dist.noindex/`.

```bash
pnpm build:mac
```

```bash
pnpm build:linux:debian
```

```bash
pnpm build:linux:rpm
```

```bash
pnpm build:win64
```

| | Output |
|---|---|
| `build:mac` | `.dmg` for your Mac's architecture (signed if a signing certificate is in your keychain) |
| `build:linux:debian` | x64 `.deb` |
| `build:linux:rpm` | x64 `.rpm` (on macOS, first `brew install rpm`) |
| `build:win64` | x64 `.exe` installer |

The first build of each system downloads Electron and the packaging tools.

## Languages

The dashboard and desktop app come in English (default), Portuguese, Spanish and French: click a flag. The AI and Alexa replies are a separate setting, in Brazilian Portuguese or English. The bundled Alexa interaction model is in Brazilian Portuguese.

## AI providers and cost

Anthropic (recommended), OpenAI, Azure OpenAI, Google Gemini, OpenRouter, Groq, DeepSeek, Mistral, xAI, Ollama, LM Studio/vLLM/llama.cpp and any OpenAI-compatible endpoint. Details in [docs/llm.md](docs/llm.md).

**ChatGPT Plus, Claude Pro and Gemini Advanced subscriptions do not include API access.** API use is billed per token and depends on the model and how many devices you expose; the dashboard records the tokens. Cheaper options: provider free tiers, small models via OpenRouter, or a 100% local model on a strong machine.

## Privacy

Sent to the AI provider: your command, recent conversation and a summary of exposed devices and states. With web search on, the question also goes to the search engine. With local voice, audio never leaves your home. Alexa requests are transcribed by Amazon, as usual.

## FAQ

- **Do I need a GPU?** No.
- **The browser microphone is disabled.** Browsers only allow it on HTTPS or `localhost`.
- **More help** (in Portuguese): [troubleshooting](docs/troubleshooting.md) · [voice](docs/voz.md) · [Alexa](docs/alexa.md) · [24/7 laptop](docs/laptop.md) · [development](docs/desenvolvimento.md) · [contributing](CONTRIBUTING.md)

## License

MIT for this project's code. Local voice uses [Piper](https://github.com/OHF-Voice/piper1-gpl) (GPL-3.0), included in the Docker image; wake word models from openWakeWord are licensed CC BY-NC-SA 4.0 (non-commercial).

---

*AI for Alexa is an independent open-source project. It is not affiliated with, endorsed by, or sponsored by Amazon. Alexa and all related marks are trademarks of Amazon.com, Inc. or its affiliates.*
