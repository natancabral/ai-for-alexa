# Provedores de IA

| Provedor | Chave |
|---|---|
| Anthropic (recomendado) | console.anthropic.com |
| OpenAI | platform.openai.com |
| Azure OpenAI | portal.azure.com (use o nome do *deployment* como modelo) |
| Google Gemini | aistudio.google.com |
| OpenRouter, Groq, DeepSeek, Mistral, xAI | site do provedor |
| Ollama, LM Studio | locais; precisam de máquina forte |
| Personalizado | qualquer `/v1/chat/completions` |

- **Principal**: chat e comandos. **Rápido**: voz e Alexa. **Reserva**: usada em timeout, 429, 5xx ou erro de rede (chave inválida não aciona a reserva).
- O "Testar" faz uma chamada real e exige que o modelo use uma ferramenta.
- Informe o preço por milhão de tokens em Configurações para ver o custo estimado.

Ollama no Docker: `COMPOSE_PROFILES=ha,ollama docker compose up -d` e `docker compose exec ollama ollama pull <modelo com tools>`.
