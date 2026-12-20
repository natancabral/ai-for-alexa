<p align="center"><img src="docs/img/logo.svg" alt="" width="96"></p>
<h1 align="center">AI for Alexa</h1>
<p align="center"><em>Give your Alexa a real AI brain.</em></p>
<p align="center"><b>🇬🇧 English</b> · <a href="README.pt-BR.md">🇧🇷 Português</a> · <a href="README.es.md">🇪🇸 Español</a> · <a href="README.fr.md">🇫🇷 Français</a></p>

[![CI](https://github.com/natancabraldev/ai-for-alexa/actions/workflows/ci.yml/badge.svg)](https://github.com/natancabraldev/ai-for-alexa/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/natancabraldev/ai-for-alexa)](https://github.com/natancabraldev/ai-for-alexa/releases)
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
curl -fsSL https://raw.githubusercontent.com/natancabraldev/ai-for-alexa/main/install.sh | bash
```

Then open `http://<server-ip>:9979` **right away** and follow the wizard: admin account, Home Assistant token, AI provider, exposed devices, voice and Alexa. No files to edit (the optional Alexa tunnel needs one token in `.env`).

Manual install and macOS/Windows: [docs/instalacao.md](docs/instalacao.md). Any device Home Assistant supports works: see [docs/home-assistant.md](docs/home-assistant.md).

## Desktop app

An Electron app (TypeScript) can install the server with Docker, show the dashboard and reset the password. It needs Docker Desktop. To run it from source:

```bash
cd desktop && pnpm install && pnpm start
```

`pnpm dist` builds an unsigned installer. Details: [desktop/README.md](desktop/README.md).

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
