#!/usr/bin/env bash
# Instalador do AI for Alexa. Rodar de novo atualiza sem perder dados.
set -euo pipefail

REPO="natancabraldev/ai-for-alexa"
DIR="${HOME}/ai-for-alexa"
VERSION="latest"
YES=0
NO_HA=0
UNINSTALL=0

info() { printf '\033[1;35m==>\033[0m %s\n' "$*"; }
die() { printf '\033[1;31mErro:\033[0m %s\n' "$*" >&2; exit 1; }

# Com "curl | bash" o stdin é o próprio script: pergunte sempre pelo terminal.
ask() { # ask "pergunta" "default"
  local answer=""
  if [ "$YES" -eq 0 ] && { : </dev/tty; } 2>/dev/null; then
    read -r -p "$1 [$2] " answer </dev/tty || true
  fi
  printf '%s' "${answer:-$2}"
}

parse_args() {
  while [ $# -gt 0 ]; do
    case "$1" in
      --yes) YES=1 ;;
      --no-ha) NO_HA=1 ;;
      --dir) DIR="${2:?--dir precisa de um caminho}"; shift ;;
      --version) VERSION="${2:?--version precisa de um número}"; shift ;;
      --uninstall) UNINSTALL=1 ;;
      *) die "opção desconhecida: $1" ;;
    esac
    shift
  done
  VERSION="${VERSION#v}"
}

env_get() { grep -E "^$1=" .env 2>/dev/null | tail -n1 | cut -d= -f2- || true; }

env_set() {
  local tmp
  tmp="$(mktemp)"
  grep -vE "^$1=" .env 2>/dev/null >"$tmp" || true
  printf '%s=%s\n' "$1" "$2" >>"$tmp"
  cat "$tmp" >.env
  rm -f "$tmp"
}

download() { # download arquivo
  local url
  if [ "$VERSION" = "latest" ]; then
    url="https://github.com/${REPO}/releases/latest/download/$1"
  else
    url="https://github.com/${REPO}/releases/download/v${VERSION}/$1"
  fi
  curl -fsSL "$url" -o "$1.tmp" || die "não consegui baixar $url (já existe uma release publicada?)"
  mv "$1.tmp" "$1"
}

docker_cmd() {
  if docker info >/dev/null 2>&1; then docker "$@"; else sudo docker "$@"; fi
}

uninstall() {
  [ -f "$DIR/docker-compose.yml" ] || die "nada instalado em $DIR"
  cd "$DIR"
  docker_cmd compose --profile ha --profile alexa --profile ollama down
  if [ "$(ask 'Apagar também os dados (configurações, chaves e Home Assistant)? s/N' 'n')" = "s" ]; then
    sudo rm -rf "$DIR/data"
    info "Dados apagados."
  else
    info "Dados preservados em $DIR/data."
  fi
}

check_system() {
  [ "$(uname -s)" = "Linux" ] || die "o instalador é para Linux. No macOS/Windows use Docker Desktop (veja docs/instalacao.md)."
  case "$(uname -m)" in x86_64 | aarch64 | arm64) ;; *) die "arquitetura não suportada: $(uname -m)" ;; esac
  command -v curl >/dev/null || die "instale o curl"
  [ "$(id -u)" -eq 0 ] || command -v sudo >/dev/null || die "preciso do sudo"
  if ! command -v sudo >/dev/null; then sudo() { "$@"; }; fi
}

install_docker() {
  if ! command -v docker >/dev/null; then
    info "Instalando Docker (script oficial get.docker.com)…"
    curl -fsSL https://get.docker.com | sudo sh
    sudo usermod -aG docker "$(id -un)"
  fi
  docker_cmd compose version >/dev/null 2>&1 || die "Docker Compose v2 não encontrado"
}

configure() {
  local profiles tz has_ha
  touch .env
  chmod 600 .env
  profiles="$(env_get COMPOSE_PROFILES)"
  if ! grep -q '^COMPOSE_PROFILES=' .env; then
    if [ "$NO_HA" -eq 1 ]; then
      has_ha="s"
    else
      has_ha="$(ask 'Você já tem um Home Assistant rodando? s/N' 'n')"
    fi
    if [ "$has_ha" = "s" ]; then profiles=""; else profiles="ha"; fi
    env_set COMPOSE_PROFILES "$profiles"
  fi
  if [ -z "$(env_get TZ)" ]; then
    tz="$(timedatectl show -p Timezone --value 2>/dev/null || echo America/Sao_Paulo)"
    env_set TZ "$(ask 'Fuso horário' "$tz")"
  fi
  env_set AFA_VERSION "$VERSION"
  if [ -e /dev/snd ]; then
    env_set COMPOSE_FILE "docker-compose.yml:docker-compose.audio.yml"
  else
    env_set COMPOSE_FILE "docker-compose.yml"
  fi
}

wait_healthy() {
  local port="$1"
  info "Aguardando o painel responder…"
  for _ in $(seq 1 90); do
    if curl -fs "http://localhost:${port}/api/health" >/dev/null 2>&1; then return 0; fi
    sleep 2
  done
  die "o painel não respondeu. Veja: cd $DIR && docker compose logs ai-for-alexa"
}

main() {
  parse_args "$@"
  check_system
  if [ "$UNINSTALL" -eq 1 ]; then uninstall; return; fi
  install_docker

  mkdir -p "$DIR/data/app"
  cd "$DIR"
  info "Baixando os arquivos da release ${VERSION}…"
  download docker-compose.yml
  download docker-compose.audio.yml
  download install.sh
  chmod +x install.sh
  configure
  # O container roda como uid 1000.
  sudo chown -R 1000:1000 data/app

  info "Baixando imagens e subindo os serviços…"
  docker_cmd compose pull
  docker_cmd compose up -d

  local port ip
  port="$(env_get AFA_PORT)"
  port="${port:-9979}"
  wait_healthy "$port"
  ip="$(hostname -I 2>/dev/null | awk '{print $1}')"
  echo
  echo "✅ AI for Alexa instalado!"
  echo "Abra no navegador: http://${ip:-localhost}:${port}"
  if [ "$(env_get COMPOSE_PROFILES)" != "" ]; then
    echo "Home Assistant:    http://${ip:-localhost}:8123"
  fi
}

# Tudo dentro de main: um download interrompido não executa metade do script.
main "$@"
