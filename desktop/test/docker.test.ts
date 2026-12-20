import assert from "node:assert/strict";
import test from "node:test";
import { dockerEnv, isLocal, parseUsers, pickContainer, pickHomeAssistant } from "../src/main/docker";

test("acha o contêiner pela porta ou pelo serviço do compose", () => {
  const list = "outro\t0.0.0.0:80->80/tcp\t\nmeu\t127.0.0.1:18080->9979/tcp\t\ncompose-1\t\tai-for-alexa";
  assert.equal(pickContainer(list, "18080"), "meu");
  assert.equal(pickContainer(list, "9979"), "compose-1");
  assert.equal(pickContainer("", "9979"), null);
});

test("só troca a senha de um servidor local", () => {
  assert.ok(isLocal("http://127.0.0.1:9979"));
  assert.ok(!isLocal("http://192.168.0.10:9979"));
});

test("escolhe o Home Assistant e lê os usuários", () => {
  const image = "ghcr.io/home-assistant/home-assistant:stable";
  assert.equal(pickHomeAssistant(`app\tafa\t\nha\t${image}\t`), "ha");
  assert.equal(pickHomeAssistant(`a\t${image}\t\nb\t${image}\t`), null);
  assert.equal(pickHomeAssistant(`a\t${image}\t\nb\t${image}\tai-for-alexa-desktop`), "b");
  assert.deepEqual(parseUsers("aviso qualquer\nmaria\njoao\n\nTotal users: 2"), ["maria", "joao"]);
});

test("o PATH curto do Finder ganha a pasta dos auxiliares do Docker", () => {
  const path = dockerEnv({ PATH: "/usr/bin:/bin" }, "darwin").PATH?.split(":") ?? [];
  assert.deepEqual(path.slice(0, 2), ["/usr/bin", "/bin"]);
  assert.ok(path.includes("/usr/local/bin"));
  assert.equal(dockerEnv({ Path: "x" }, "win32").PATH, undefined);
});
