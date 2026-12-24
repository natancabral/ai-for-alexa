# Endereço fixo para a Alexa com o seu domínio

A Alexa precisa de um endereço HTTPS para mandar os pedidos ao seu servidor. O app oferece dois jeitos:

| | Endereço temporário | Meu domínio |
|---|---|---|
| Endereço | `https://xxxx-yyyy.trycloudflare.com/alexa`, sorteado | `https://alexa.seudominio.com.br/alexa`, sempre o mesmo |
| Precisa de | nada | um domínio seu com o DNS na Cloudflare (o plano Free basta) |
| Quando muda | toda vez que o túnel reinicia (Docker fechou, Mac reiniciou, instalação de novo) | nunca |
| Console da Alexa | atualizar o endpoint a cada mudança | configurar uma vez só |

O endereço temporário é bom para testar. Para uso no dia a dia, use o seu domínio.

## O que você precisa

- Um domínio seu, por exemplo `gnnc.com.br` ou `seunome.com`. Ele pode continuar registrado onde já está (Registro.br, GoDaddy, Hostinger…).
- Uma conta grátis na [Cloudflare](https://dash.cloudflare.com/sign-up).

Você **não** precisa de um domínio só para isso. Vamos usar um subdomínio, como `alexa.gnnc.com.br`, e o resto do domínio continua funcionando como antes.

## 1. Colocar o domínio na Cloudflare

> Se o domínio já aparece como **Active** na sua conta Cloudflare, pule para o passo 2.

1. Em [dash.cloudflare.com](https://dash.cloudflare.com), clique em **Add a domain** (ou *Adicionar um domínio*), digite o domínio (ex.: `gnnc.com.br`) e escolha o plano **Free**.
2. A Cloudflare lê os registros DNS que já existem. **Confira a lista antes de continuar**, principalmente:
   - os de e-mail (`MX` e os `TXT` com `v=spf1`, DKIM, DMARC);
   - o do site (`A`, `AAAA` ou `CNAME` do `@` e do `www`).

   Se faltar algum, adicione agora. Com isso o e-mail e o site não param quando você trocar os nameservers.
3. A Cloudflare mostra **dois nameservers**, algo como `ana.ns.cloudflare.com` e `bob.ns.cloudflare.com`. Troque-os onde o domínio foi registrado:
   - **`.com.br`**: [registro.br](https://registro.br) → entrar → clique no domínio → **DNS** → *Alterar servidores DNS* → cole os dois → salvar. Se o DNSSEC estiver ligado no Registro.br, desligue antes da troca.
   - **`.com` e outros**: no painel de quem vende o domínio para você, na parte de *Nameservers* / *DNS*, escolha "personalizado" e cole os dois.
4. Espere a Cloudflare mostrar o domínio como **Active**. Costuma levar de alguns minutos a poucas horas, e a Cloudflare manda um e-mail quando terminar.

## 2. Criar o túnel

1. Na Cloudflare, abra **Zero Trust**. Na primeira vez, ela pede um nome para a equipe e um plano: escolha o **Free**. Ela pode pedir um cartão, mas o plano Free não cobra.
2. Vá em **Networks → Tunnels** → **Create a tunnel** → tipo **Cloudflared** → dê um nome (ex.: `ai-for-alexa`) → **Save tunnel**.
3. Na tela *Install and run a connector*, escolha **Docker**. Aparece um comando como:

   ```
   docker run cloudflare/cloudflared:latest tunnel --no-autoupdate run --token eyJhIjoi...
   ```

   **Não rode o comando.** O app já roda o túnel. Copie o comando inteiro ou só o trecho que começa com `eyJ`: esse é o **token**. O app aceita qualquer um dos dois.
4. Clique em **Next**. Em **Public Hostname** (ou *Published application routes*):
   - **Subdomain**: `alexa`
   - **Domain**: o seu domínio (ex.: `gnnc.com.br`)
   - **Path**: deixe vazio
   - **Service → Type**: `HTTP`
   - **Service → URL**: `alexa-proxy:8080`
5. Clique em **Save tunnel**.

> Por que `alexa-proxy:8080`? O app roda um pequeno proxy que só deixa passar o caminho `/alexa`. O túnel enxerga apenas esse proxy, então o painel e o resto do computador ficam fora do alcance da internet.

## 3. Configurar o app

1. No app, abra **Conta → Instalar ou ligar o servidor…**.
2. Marque **Permitir o acesso da Alexa**.
3. Escolha **Meu domínio (endereço fixo)**.
4. Cole o **token** e digite o **endereço**: `alexa.gnnc.com.br`.
5. Clique em **Instalar**. Ao terminar, o app mostra o endpoint: `https://alexa.gnnc.com.br/alexa`.

O token fica guardado e criptografado no banco do servidor. Nas próximas instalações você pode deixar o campo do token vazio: o app usa o que já está salvo.

Para voltar ao endereço temporário, escolha **Endereço temporário** e instale de novo. O token salvo é apagado.

## 4. Configurar a skill no console da Alexa

1. No [Alexa Developer Console](https://developer.amazon.com/alexa/console/ask), abra a sua skill → **Build** → **Endpoint**.
2. Em **HTTPS → Default Region**, cole `https://alexa.gnnc.com.br/alexa`.
3. Em certificado, escolha **My development endpoint is a sub-domain of a domain that has a wildcard certificate from a certificate authority**.
4. Clique em **Save Endpoints**.

Pronto. A partir daqui, o endereço não muda mais.

## Conferir se está funcionando

- No app: **Conta → Verificar instalação…**. "Túnel da Alexa" e "Endereço público" devem aparecer com **OK**.
- No navegador, `https://alexa.gnnc.com.br/alexa` deve responder **404**. Isso é o esperado: o proxy só aceita `POST` vindo da Alexa. Um erro da Cloudflare (502, 1033, 530) quer dizer que o túnel não está ligado ou que o *Service* não é `HTTP` → `alexa-proxy:8080`.
- Na Cloudflare, em **Networks → Tunnels**, o túnel deve aparecer como **Healthy**.

## Problemas comuns

| Sintoma | O que fazer |
|---|---|
| "Token do túnel inválido" no app | Copie de novo da Cloudflare: precisa ter o trecho que começa com `eyJ`. |
| Túnel **Inactive/Down** na Cloudflare | O Docker Desktop está fechado ou o computador está dormindo. Abra o Docker e rode a instalação de novo. |
| Erro **1033** ou **530** no navegador | O túnel não está conectado: mesma solução da linha acima. |
| Erro **502** no navegador | O *Service* do hostname está errado. Deve ser `HTTP` → `alexa-proxy:8080`. |
| O site ou o e-mail do domínio pararam | Faltou algum registro DNS no passo 1.2. Adicione-o em **DNS → Records** na Cloudflare. |
| A Alexa diz que a skill não respondeu | Confira a opção de certificado (passo 4.3) e se o Skill ID está salvo no painel, na aba Alexa. |
| Quero o túnel ligado mesmo com o app fechado | Ele já fica: o túnel roda no Docker, não no app. Deixe o Docker Desktop abrindo no login do computador. |
