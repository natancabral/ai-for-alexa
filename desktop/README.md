# AI for Alexa — desktop

Janela Electron para o painel. O servidor continua rodando no Docker.

```bash
pnpm install
```

```bash
pnpm start
```

Para gerar o instalador de um sistema específico (saída em `dist.noindex/`; os mesmos comandos funcionam na raiz do projeto):

| Comando | Gera |
|---|---|
| `pnpm build:mac` | `.dmg` para a arquitetura do Mac em uso |
| `pnpm build:linux:debian` | `.deb` x64 |
| `pnpm build:linux:rpm` | `.rpm` x64 (no macOS precisa do `rpmbuild`: `brew install rpm`) |
| `pnpm build:win64` | instalador `.exe` x64 |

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
Se o Docker Desktop estiver fechado, o app o abre (macOS e Windows). O endereço temporário é gravado
em **URL pública** no painel; depois de um reinício, instale de novo para atualizá-lo.

## Checklist

**Conta → Verificar instalação…** confere Docker, painel, Home Assistant, IA, túnel, endereço público,
skill e se algum pedido da Alexa já chegou, com a orientação para o que faltar.
