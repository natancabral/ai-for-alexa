<p align="center"><img src="docs/img/logo.svg" alt="" width="96"></p>
<h1 align="center">AI for Alexa</h1>
<p align="center"><em>Dale a tu Alexa un cerebro de IA de verdad.</em></p>
<p align="center"><a href="README.md">🇬🇧 English</a> · <a href="README.pt-BR.md">🇧🇷 Português</a> · <b>🇪🇸 Español</b> · <a href="README.fr.md">🇫🇷 Français</a></p>

[![CI](https://github.com/natancabral/ai-for-alexa/actions/workflows/ci.yml/badge.svg)](https://github.com/natancabral/ai-for-alexa/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/natancabral/ai-for-alexa)](https://github.com/natancabral/ai-for-alexa/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Controla tu casa inteligente con Claude, ChatGPT, Gemini u OpenRouter a través de Home Assistant: con la voz en tu Echo, con un micrófono local, desde un panel web o una app de escritorio. Pregúntale también lo que quieras.

## Capturas de pantalla

<table>
<tr>
<td width="50%" align="center"><img src="docs/img/screens/es/chat.png" alt="Chat"><br><sub>Chat</sub></td>
<td width="50%" align="center"><img src="docs/img/screens/es/history.png" alt="Historial"><br><sub>Historial</sub></td>
</tr>
<tr>
<td width="50%" align="center"><img src="docs/img/screens/es/guide.png" alt="Manual de Alexa"><br><sub>Manual de Alexa</sub></td>
<td width="50%" align="center"><img src="docs/img/screens/es/settings.png" alt="Ajustes"><br><sub>Ajustes</sub></td>
</tr>
</table>

## Qué hace (y qué no)

- Entiende el contexto: "hace calor aquí", "me voy a dormir", "modo cine".
- Responde preguntas generales, con búsqueda en internet opcional (Anthropic).
- Pide confirmación antes de abrir cerraduras o portones, desarmar alarmas o crear automatizaciones.
- Guarda el historial de preguntas y respuestas.
- **No** sustituye a Alexa: las órdenes normales siguen igual. La IA responde a "Alexa, pergunte ao Jarvis…".

## Requisitos

| Recurso | Mínimo |
|---|---|
| CPU | x86_64 con 4 hilos, o ARM64 (sin GPU) |
| RAM | 8 GB |
| Disco | 20 GB libres |
| Sistema | Ubuntu Server / Debian 12+ o cualquier Linux con Docker |

## Instalación

```bash
curl -fsSL https://raw.githubusercontent.com/natancabral/ai-for-alexa/main/install.sh | bash
```

Abre `http://<ip-del-servidor>:9979` **enseguida** y sigue el asistente: cuenta de administrador, token de Home Assistant, proveedor de IA, dispositivos expuestos, voz y Alexa. Sin editar archivos (el túnel opcional de Alexa necesita un token en `.env`).

Instalación manual y macOS/Windows: [docs/instalacao.md](docs/instalacao.md). Funciona cualquier dispositivo compatible con Home Assistant: ver [docs/home-assistant.md](docs/home-assistant.md).

## App de escritorio

Una app Electron (TypeScript) instala el servidor con Docker, muestra el panel y restablece la contraseña. Necesita Docker Desktop. Para ejecutarla desde el código:

```bash
cd desktop && pnpm install && pnpm start
```

`pnpm dist` genera un instalador sin firma digital. Detalles: [desktop/README.md](desktop/README.md).

### Generar los instaladores

Desde la raíz del proyecto. Cada comando instala las dependencias de la app y deja el instalador en `desktop/dist.noindex/`.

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

| | Genera |
|---|---|
| `build:mac` | `.dmg` para la arquitectura de tu Mac (firmado si hay un certificado en el llavero) |
| `build:linux:debian` | `.deb` x64 |
| `build:linux:rpm` | `.rpm` x64 (en macOS, antes: `brew install rpm`) |
| `build:win64` | instalador `.exe` x64 |

La primera compilación de cada sistema descarga Electron y las herramientas de empaquetado.

## Idiomas

El panel y la app de escritorio están en inglés (predeterminado), portugués, español y francés: haz clic en una bandera. El idioma de las respuestas de la IA y de Alexa es otra opción, portugués de Brasil o inglés. El modelo de interacción de Alexa incluido está en portugués de Brasil.

## Proveedores de IA y coste

Anthropic (recomendado), OpenAI, Azure OpenAI, Google Gemini, OpenRouter, Groq, DeepSeek, Mistral, xAI, Ollama, LM Studio/vLLM/llama.cpp y cualquier endpoint compatible con OpenAI. Detalles en [docs/llm.md](docs/llm.md).

**Las suscripciones ChatGPT Plus, Claude Pro y Gemini Advanced no incluyen acceso a la API.** La API se cobra por token y depende del modelo y de cuántos dispositivos expongas; el panel registra los tokens. Opciones más baratas: planes gratuitos, modelos pequeños con OpenRouter o un modelo 100% local en un equipo potente.

## Privacidad

Se envía al proveedor de IA: tu orden, la conversación reciente y un resumen de los dispositivos expuestos y sus estados. Con la búsqueda activada, la pregunta también va al buscador. Con voz local, el audio no sale de casa. Amazon transcribe las peticiones de Alexa, como siempre.

## Preguntas frecuentes

- **¿Necesito una GPU?** No.
- **El micrófono del navegador está desactivado.** Los navegadores solo lo permiten con HTTPS o en `localhost`.
- **Más ayuda** (en portugués): [problemas](docs/troubleshooting.md) · [voz](docs/voz.md) · [Alexa](docs/alexa.md) · [portátil 24h](docs/laptop.md) · [desarrollo](docs/desenvolvimento.md) · [cómo contribuir](CONTRIBUTING.md)

## Licencia

MIT para el código de este proyecto. La voz local usa [Piper](https://github.com/OHF-Voice/piper1-gpl) (GPL-3.0), incluido en la imagen Docker; los modelos de palabra de activación de openWakeWord tienen licencia CC BY-NC-SA 4.0 (no comercial).

---

*AI for Alexa is an independent open-source project. It is not affiliated with, endorsed by, or sponsored by Amazon. Alexa and all related marks are trademarks of Amazon.com, Inc. or its affiliates.*
