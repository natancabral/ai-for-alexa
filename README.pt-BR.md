<p align="center"><img src="docs/img/logo.svg" alt="" width="96"></p>
<h1 align="center">AI for Alexa</h1>
<p align="center"><em>Dê um cérebro de IA de verdade à sua Alexa.</em></p>
<p align="center"><a href="README.md">🇬🇧 English</a> · <b>🇧🇷 Português</b> · <a href="README.es.md">🇪🇸 Español</a> · <a href="README.fr.md">🇫🇷 Français</a></p>

[![CI](https://github.com/natancabral/ai-for-alexa/actions/workflows/ci.yml/badge.svg)](https://github.com/natancabral/ai-for-alexa/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/natancabral/ai-for-alexa)](https://github.com/natancabral/ai-for-alexa/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Controle a casa inteligente com Claude, ChatGPT, Gemini ou OpenRouter através do Home Assistant: pelo Echo, pelo microfone do computador, pelo painel web ou pelo app de desktop. Pergunte também o que quiser.

## Telas

<table>
<tr>
<td width="50%" align="center"><img src="docs/img/screens/pt-BR/chat.png" alt="Chat"><br><sub>Chat</sub></td>
<td width="50%" align="center"><img src="docs/img/screens/pt-BR/history.png" alt="Histórico"><br><sub>Histórico</sub></td>
</tr>
<tr>
<td width="50%" align="center"><img src="docs/img/screens/pt-BR/guide.png" alt="Manual Alexa"><br><sub>Manual Alexa</sub></td>
<td width="50%" align="center"><img src="docs/img/screens/pt-BR/settings.png" alt="Configurações"><br><sub>Configurações</sub></td>
</tr>
</table>

## O que faz (e o que não faz)

- Entende contexto: "tá abafado aqui", "vou dormir", "modo cinema".
- Responde perguntas gerais, com busca na internet opcional (Anthropic).
- Pede confirmação antes de destrancar portas, desarmar alarmes, abrir portões ou criar automações.
- Guarda o histórico de perguntas e respostas.
- **Não** substitui a Alexa: os comandos comuns continuam iguais. A IA responde a "Alexa, pergunte ao Jarvis…".

## Requisitos

| Recurso | Mínimo |
|---|---|
| CPU | x86_64 com 4 threads, ou ARM64 (sem GPU) |
| RAM | 8 GB |
| Disco | 20 GB livres |
| Sistema | Ubuntu Server / Debian 12+ ou qualquer Linux com Docker |

## Instalação

```bash
curl -fsSL https://raw.githubusercontent.com/natancabral/ai-for-alexa/main/install.sh | bash
```

Abra `http://<ip-do-servidor>:9979` **logo em seguida** e siga o assistente: conta de administrador, token do Home Assistant, provedor de IA, dispositivos expostos, voz e Alexa. Sem editar arquivos (o túnel opcional da Alexa precisa de um token no `.env`).

Instalação manual e macOS/Windows: [docs/instalacao.md](docs/instalacao.md). Qualquer dispositivo aceito pelo Home Assistant funciona: veja [docs/home-assistant.md](docs/home-assistant.md).

## App de desktop (macOS, Windows ou Linux)

O app instala e liga o servidor com Docker, abre o painel, configura o acesso da Alexa e confere a instalação.

### 1. Instale os programas

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (no Linux, o Docker Engine já ligado)
- [Git](https://git-scm.com/downloads) e [Node.js 22](https://nodejs.org/)
- [Ollama](https://ollama.com/download), só se quiser uma IA rodando no seu computador. Baixe um modelo, por exemplo `ollama pull gemma4`, e deixe o Ollama aberto.

### 2. Baixe e inicie

```bash
git clone https://github.com/natancabral/ai-for-alexa.git
cd ai-for-alexa/desktop
corepack enable
pnpm install
pnpm start
```

Nas próximas vezes, rode só `pnpm start`, sempre **dentro da pasta `desktop`**. Fechar a janela apenas a esconde; para encerrar, use **Sair** no ícone da barra de menus.

### 3. Instale o servidor

Na tela inicial, clique em **Instalar neste computador** (ou menu **Conta → Instalar ou ligar o servidor…**):

- marque o Home Assistant, se você ainda não tiver um;
- marque **Permitir o acesso da Alexa**, se for usar o Echo;
- clique em **Instalar**. A primeira vez leva alguns minutos.

Depois, siga o assistente do painel: senha de administrador, Home Assistant, provedor de IA, dispositivos e voz.

### 4. Configure a Alexa

Esta parte é feita na sua conta Amazon, no [Alexa Developer Console](https://developer.amazon.com/alexa/console/ask), a mesma conta do seu Echo.

1. Crie uma skill **Custom** em **Português (BR)**.
2. Na aba **Build**, no menu da esquerda, em **Interaction Model → JSON Editor**, cole o conteúdo de [`alexa/interaction-model.pt-BR.json`](alexa/interaction-model.pt-BR.json) e salve.
3. No mesmo menu da esquerda, clique em **Endpoint**; em **HTTPS → Default Region**, cole o endereço que o app mostrou (termina em `/alexa`), escolha a opção de certificado **wildcard** e clique em **Save Endpoints**.
4. Clique em **Build skill**.
5. Copie o **Skill ID**. No painel, em **Configurações → Alexa**, ative a skill, cole o ID e salve.
6. Na aba **Test** do console, escolha **Development** e teste. Depois fale com o Echo.

### 5. Confira

Menu **Conta → Verificar instalação…** mostra o que está funcionando e o que falta, inclusive se algum pedido da Alexa já chegou.

### Problemas comuns

| Sintoma | O que fazer |
|---|---|
| `command not found: pnpm` | Rode `corepack enable` |
| `Cannot find module ... pnpm.cjs` | Você está fora da pasta `desktop`. Entre nela e rode de novo |
| "A skill não forneceu uma resposta válida" | Confira o endpoint no console e rode **Verificar instalação** |
| A Alexa parou depois de reiniciar o computador | O endereço temporário mudou. Instale de novo pelo app e atualize o endpoint no console |
| A IA local não responde | Abra o Ollama |

Para um endereço fixo, você precisa de um domínio na Cloudflare: crie um túnel apontando para `http://alexa-proxy:8080` e, na tela de instalação, escolha **Meu domínio**. Passo a passo em [docs/dominio-proprio](docs/dominio-proprio/README.md).

Para gerar o instalador do app, rode `pnpm dist` em `desktop`. Detalhes: [desktop/README.md](desktop/README.md).

### Gerar os instaladores

Na raiz do projeto. Cada comando instala as dependências do app e grava o instalador em `desktop/dist.noindex/`.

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

| | Gera |
|---|---|
| `build:mac` | `.dmg` para a arquitetura do seu Mac (assinado se houver certificado no chaveiro) |
| `build:linux:debian` | `.deb` x64 |
| `build:linux:rpm` | `.rpm` x64 (no macOS, antes: `brew install rpm`) |
| `build:win64` | instalador `.exe` x64 |

O primeiro build de cada sistema baixa o Electron e as ferramentas de empacotamento.

## Idiomas

O painel e o app de desktop estão em inglês (padrão), português, espanhol e francês: clique numa bandeira. O idioma das respostas da IA e da Alexa é outra opção, português do Brasil ou inglês. O modelo de interação da Alexa incluído é em português do Brasil.

## Provedores de IA e custo

Anthropic (recomendado), OpenAI, Azure OpenAI, Google Gemini, OpenRouter, Groq, DeepSeek, Mistral, xAI, Ollama, LM Studio/vLLM/llama.cpp e qualquer endpoint compatível com a OpenAI. Detalhes em [docs/llm.md](docs/llm.md).

**Assinaturas ChatGPT Plus, Claude Pro e Gemini Advanced não incluem acesso à API.** A API é cobrada por token e o valor depende do modelo e de quantos dispositivos você expõe; o painel registra os tokens. Opções mais baratas: planos gratuitos, modelos pequenos via OpenRouter ou um modelo 100% local numa máquina forte.

## Privacidade

Vai para o provedor de IA: o seu comando, a conversa recente e um resumo dos dispositivos expostos e seus estados. Com a busca ligada, a pergunta também vai para o buscador. Com voz local, o áudio não sai de casa. Os pedidos pela Alexa são transcritos pela Amazon, como sempre.

## Perguntas frequentes

- **Preciso de GPU?** Não.
- **O microfone do navegador está desativado.** Os navegadores só permitem em HTTPS ou `localhost`.
- **Mais ajuda**: [problemas](docs/troubleshooting.md) · [voz](docs/voz.md) · [Alexa](docs/alexa.md) · [laptop 24h](docs/laptop.md) · [desenvolvimento](docs/desenvolvimento.md) · [como contribuir](CONTRIBUTING.md)

## Licença

MIT para o código deste projeto. A voz local usa o [Piper](https://github.com/OHF-Voice/piper1-gpl) (GPL-3.0), incluído na imagem Docker; os modelos de palavra de ativação do openWakeWord têm licença CC BY-NC-SA 4.0 (não comercial).

---

*AI for Alexa is an independent open-source project. It is not affiliated with, endorsed by, or sponsored by Amazon. Alexa and all related marks are trademarks of Amazon.com, Inc. or its affiliates.*
