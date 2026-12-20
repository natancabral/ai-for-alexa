# Skill da Alexa

1. [developer.amazon.com](https://developer.amazon.com/alexa/console/ask) → nova skill **Custom**, **Português (BR)**. Nome público sugerido: "Jarvis Casa" (evite "Alexa", "Amazon" e "Echo").
2. *JSON Editor* → cole [`alexa/interaction-model.pt-BR.json`](../alexa/interaction-model.pt-BR.json) → *Build*.
3. Cloudflare Zero Trust → Tunnels → criar túnel. Em *Public Hostname*: **Path** `^/alexa$`, serviço `http://localhost:9979`. Publique **somente** esse caminho.
4. Skill → Endpoint → HTTPS `https://seu-dominio/alexa`, certificado: com o seu domínio na Cloudflare, escolha a opção de **subdomínio de um domínio com certificado wildcard**.
5. No assistente ou em Configurações: ative a skill e informe o Skill ID.
6. No servidor, coloque `CLOUDFLARE_TUNNEL_TOKEN=...` em `~/ai-for-alexa/.env`, acrescente `alexa` em `COMPOSE_PROFILES` e rode `docker compose up -d`.

## Por que o Skill ID precisa ser salvo

O Skill ID identifica a sua skill (começa com `amzn1.ask.skill.`). Ele aparece na lista de skills do [Alexa Developer Console](https://developer.amazon.com/alexa/console/ask), em *Copy Skill ID*.

O servidor usa esse ID para aceitar apenas pedidos da sua skill. **Com o campo vazio, ou sem clicar em Salvar, todos os pedidos são recusados** ("skill desativada") e a Alexa não responde, mesmo com o túnel e o endpoint certos.

Uso: "Alexa, pede pro Jarvis deixar a sala pronta pra filme".

A Alexa espera cerca de 8 s: se o agente passar de 7 s, o Jarvis pede para você perguntar "qual a resposta" e termina em segundo plano.
