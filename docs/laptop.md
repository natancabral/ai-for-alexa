# Laptop ligado 24h

Rode `scripts/prepare_laptop.sh` (pergunta item por item) ou faça à mão:

1. Instale **Ubuntu Server** (sem interface gráfica).
2. Tampa fechada sem suspender (`HandleLidSwitch=ignore` no logind).
3. Desative suspensão (`systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target`).
4. Apague a tela (`consoleblank=60`).
5. Limite a carga da bateria a ~80% se o fabricante permitir.
6. Ative "Power on AC" na BIOS.
7. Reserve um IP no roteador.
8. Ative `unattended-upgrades`.
9. Deixe em superfície dura e limpe a ventoinha.
