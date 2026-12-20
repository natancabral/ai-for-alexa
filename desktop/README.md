# AI for Alexa — desktop

Janela Electron para o painel. O servidor continua rodando no Docker.

```bash
pnpm install
```

```bash
pnpm start
```

`pnpm typecheck` e `pnpm test` verificam o código, todo em TypeScript. `pnpm dist` gera o instalador do sistema em que rodar (sem assinatura digital).

O endereço padrão é `http://127.0.0.1:9979`. Para mudar, use a bandeja em "Endereço do servidor…"
ou a variável `AFA_URL`.

## Senha

Numa instalação nova, a janela abre o assistente, e a senha é criada no primeiro passo. Para trocar uma
senha esquecida, use o menu **Conta → Definir senha do painel…** (precisa do Docker nesta máquina).

## Instalar o servidor

Na tela de conexão (ou no menu **Conta**), **Instalar neste computador** cria o contêiner no Docker. Sem
imagem publicada, o app monta o servidor a partir do código que leva junto, o que demora na primeira vez.

## Alexa

Marque **Permitir o acesso da Alexa** na tela de instalação. O app sobe um proxy que só libera o
`/alexa` e o túnel da Cloudflare na frente dele. Sem token, o endereço é temporário e muda quando o
túnel reinicia; com o token de um túnel próprio (serviço `http://alexa-proxy:8080`), ele é fixo.
Para desligar, desmarque a opção e instale de novo.
