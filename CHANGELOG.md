# Changelog

Formato: [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) · [SemVer](https://semver.org/lang/pt-BR/).

## [0.2.0]

### Adicionado
- Opção **Meu domínio** na instalação: endereço fixo para a Alexa com um túnel da Cloudflare no seu domínio. Passo a passo em `docs/dominio-proprio`.
- Instaladores do app desktop em cada release: macOS (Apple Silicon e Intel), Windows, Linux (AppImage, deb e rpm) e `SHA256SUMS.txt`.
- Script `scripts/bump-version.mjs`, que atualiza a versão em todos os arquivos antes do build.

### Alterado
- App desktop com assinatura ad-hoc no macOS e fuses do Electron ativos (sem `ELECTRON_RUN_AS_NODE` nem `--inspect`; asar com checagem de integridade).
- Ícones do Linux em vários tamanhos.
- Os builds vão para `desktop/dist.noindex/`, que o Spotlight não indexa.

## [0.1.1]

### Corrigido
- Ícone do app desktop no Linux (janela, barra de tarefas e menu do AppImage).
- Instalação e setup no Windows e em sistemas Unix.
- Versões alinhadas entre backend, painel e app desktop.

## [0.1.0]

### Adicionado
- Agente com tool calling sobre o Home Assistant, com confirmação para ações sensíveis.
- Provedores: Anthropic, OpenAI, Azure OpenAI, Gemini, OpenRouter, Groq, DeepSeek, Mistral, xAI, Ollama, LM Studio e personalizados, com fallback.
- Painel React, assistente de configuração, login e tokens de API.
- Voz local (openWakeWord, faster-whisper, Piper) e voz pelo navegador.
- Skill da Alexa, Docker, instalador e CI.
