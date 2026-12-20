"""CLI de texto: python -m app.cli

`python -m app.cli senha` troca a senha do painel (lida da entrada padrão).
"""

import asyncio
import getpass
import sys
import uuid

from .auth import Auth
from .config import get_settings
from .ha.client import HAError
from .runtime import Runtime
from .store.db import Database


def change_password() -> int:
    password = getpass.getpass("Nova senha: ") if sys.stdin.isatty() else sys.stdin.readline().rstrip("\n")
    db = Database(get_settings().data_dir)
    try:
        print(Auth(db).set_password(password))  # o nome de usuário, para mostrar a quem trocou
        return 0
    except ValueError as exc:
        print(exc, file=sys.stderr)
        return 1
    finally:
        db.close()


async def main() -> int:
    rt = Runtime(get_settings())
    if not rt.settings.ha_token or not rt.settings.routing.main:
        print("Configure HA_TOKEN e LLM_MAIN no .env (ou use o assistente no navegador).")
        return 1
    await rt.start_ha()
    assert rt.ha and rt.agent
    try:
        await rt.ha.connect()
        print(f"Conectado: {len(rt.ha.list_entities())} entidades. Ctrl+D para sair.")
        conversation = f"cli-{uuid.uuid4().hex}"
        while True:
            try:
                text = (await asyncio.to_thread(input, "> ")).strip()
            except EOFError:
                return 0
            if not text:
                continue
            result = await rt.agent.run(text, conversation_id=conversation, source="web")
            for action in result.actions:
                print(f"  [{action['status']}] {action['tool']} {action['args']}")
            print(result.text)
            if result.pending_confirmation:
                answer = await asyncio.to_thread(input, "confirmar? [s/N] ")
                result = await rt.agent.confirm(result.pending_confirmation.id, answer.lower() == "s")
                print(result.text)
    except HAError as exc:
        print(f"Erro: {exc}")
        return 1
    finally:
        await rt.close()


if __name__ == "__main__":
    sys.exit(change_password() if sys.argv[1:] == ["senha"] else asyncio.run(main()))
