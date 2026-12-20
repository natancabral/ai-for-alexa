# Segurança

## Reportar uma falha

Use **Security → Report a vulnerability** no GitHub (relato privado). Não abra issue pública.

## Modelo de segurança

- Segredos criptografados (Fernet) em `/data`; a chave fica em `/data/secret.key` (600).
- Senha do admin com argon2; bloqueio de 5 minutos após 5 erros.
- Só `/alexa` deve ser publicado no túnel; o app também recusa outras rotas vindas da Cloudflare.
- A IA não acessa `homeassistant`, `hassio`, `shell_command`, `rest_command` nem `python_script`; fechaduras, alarmes, portões e automações pedem confirmação.
- **Scripts e cenas** do seu HA rodam sem confirmação. Se algum destranca ou abre algo, bloqueie-o em "O que a IA pode controlar".
- Entre instalar e criar o admin, qualquer pessoa na sua rede pode criá-lo: conclua o assistente logo.
- O painel usa HTTP na rede local. Para acesso externo use Tailscale; nunca abra a porta 9979 no roteador.
