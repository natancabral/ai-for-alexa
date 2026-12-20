# Contribuindo

```bash
make dev    # HA em Docker, backend em :9979, painel em :5173
make lint
make test
```

Testes reais contra provedores ficam marcados com `live` e não rodam por padrão.

## Novo provedor OpenAI-compatível

Adicione uma linha em `PRESETS`, em `backend/app/agent/providers/registry.py`:

```python
_p("meu", "Meu Provedor", "openai_compat", base_url="https://api.exemplo.com/v1", key_url="https://exemplo.com/keys"),
```

## Regras

- Nenhum nome de modelo fixo no código (presets só sugerem).
- Toda tool que altera estado passa pela `policy`.
- O produto se chama sempre "AI for Alexa"; não use logotipos ou cores da Amazon/Alexa.
