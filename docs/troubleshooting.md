# Problemas comuns

| Sintoma | O que fazer |
|---|---|
| Painel não abre | `docker compose logs ai-for-alexa` |
| "token do Home Assistant inválido" | Gere outro token de longa duração |
| Dispositivo não aparece | Verifique se o domínio está exposto e se a entidade não está oculta ou bloqueada |
| IA diz que não conseguiu falar | Veja o erro no topo do painel (chave, saldo, limite) |
| Voz indisponível | Confira `/dev/snd` e o arquivo `docker-compose.audio.yml` |
| Permissão negada em `/data` | `sudo chown -R 1000:1000 ~/ai-for-alexa/data/app` |
| Esqueci a senha | Pare o app, apague a linha do admin: `sqlite3 data/app/ai-for-alexa.db "delete from admin_user; delete from auth_token; delete from setting where key='setup_completed';"` e rode o assistente de novo |

Logs: `data/app/logs/ai-for-alexa.log`.
