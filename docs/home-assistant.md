# Home Assistant

1. Abra `http://<ip>:8123` e crie o usuário administrador.
2. **Configurações → Dispositivos e serviços → Adicionar integração**: Tuya/Smart Life, LG webOS, Samsung, Android TV, Roku, Broadlink (IR), SmartThings, Hue, eWeLink (via HACS)…
3. **Organize** (a IA usa isso para entender a casa): crie Áreas, dê nomes em português (`Luz da Sala`) e oculte entidades inúteis.
4. **Token**: seu perfil → Segurança → Tokens de acesso de longa duração → Criar. Cole no assistente.

## Teste manual

```bash
curl -H "Authorization: Bearer $HA_TOKEN" http://localhost:8123/api/states
```

Antes de começar, liste no app da Alexa cada dispositivo com cômodo, tipo e skill do fabricante: isso diz quais integrações adicionar.

Dispositivos Zigbee pareados direto no Echo precisam de um dongle (ex.: Sonoff ZBDongle) e da linha `devices:` no serviço `homeassistant`.
