#!/usr/bin/env bash
# Ajustes opcionais para um laptop ficar ligado 24h. Cada item pede confirmação.
set -euo pipefail

confirm() {
  local answer
  read -r -p "$1 [s/N] " answer </dev/tty
  [ "$answer" = "s" ]
}

if confirm "Continuar ligado com a tampa fechada?"; then
  sudo mkdir -p /etc/systemd/logind.conf.d
  printf '[Login]\nHandleLidSwitch=ignore\nHandleLidSwitchExternalPower=ignore\nHandleLidSwitchDocked=ignore\n' |
    sudo tee /etc/systemd/logind.conf.d/ai-for-alexa.conf >/dev/null
  echo "Vale após reiniciar."
fi

if confirm "Desativar suspensão e hibernação?"; then
  sudo systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target
fi

if confirm "Apagar a tela após 60s (GRUB)?"; then
  if grep -q consoleblank /etc/default/grub; then
    echo "consoleblank já configurado."
  else
    sudo cp /etc/default/grub /etc/default/grub.bak
    sudo sed -i 's/^GRUB_CMDLINE_LINUX_DEFAULT="/&consoleblank=60 /' /etc/default/grub
    sudo update-grub
  fi
fi

limit=/sys/class/power_supply/BAT0/charge_control_end_threshold
if [ -e "$limit" ] && confirm "Limitar a carga da bateria a 80%?"; then
  printf 'w %s - - - - 80\n' "$limit" | sudo tee /etc/tmpfiles.d/ai-for-alexa-battery.conf >/dev/null
  sudo systemd-tmpfiles --create /etc/tmpfiles.d/ai-for-alexa-battery.conf
fi

if confirm "Ativar atualizações de segurança automáticas?"; then
  sudo apt-get update
  sudo apt-get install -y unattended-upgrades
  sudo dpkg-reconfigure -plow unattended-upgrades
fi

echo "Feito. Lembre de reservar um IP fixo no roteador e ativar 'Power on AC' na BIOS, se houver."
