import assert from "node:assert/strict";
import test from "node:test";
import net from "node:net";
import { parseDomain, parseToken, quickTunnelUrl } from "../src/main/alexa";
import { composeFile, freePort } from "../src/main/installer";

test("no Mac publica só na própria máquina; no Linux usa a rede do host", () => {
  const mac = composeFile({ image: "x", port: 8081, haPort: null, platform: "darwin" });
  assert.match(mac, /127\.0\.0\.1:8081:9979/);
  assert.doesNotMatch(mac, /homeassistant:\n/);
  const linux = composeFile({ image: "x", port: 8081, haPort: 8123, platform: "linux" });
  assert.match(linux, /network_mode: host/);
  assert.match(linux, /ha-config/);
});

test("pula a porta ocupada", async () => {
  const busy = net.createServer();
  await new Promise<void>((done) => busy.listen(0, "127.0.0.1", done));
  const { port } = busy.address() as net.AddressInfo;
  assert.notEqual(await freePort(port), port);
  busy.close();
});

test("o túnel da Alexa só alcança o proxy, e o token não vai para o compose", () => {
  const off = composeFile({ image: "x", port: 8081, haPort: null, platform: "darwin" });
  assert.doesNotMatch(off, /cloudflared/);
  const on = composeFile({ image: "x", port: 8081, haPort: null, platform: "darwin", tunnel: "token" });
  assert.match(on, /cloudflared:[\s\S]*networks: \[alexa\]/);
  assert.match(on, /TUNNEL_TOKEN=\$\{CLOUDFLARE_TUNNEL_TOKEN\}/);
  const linux = composeFile({ image: "x", port: 8081, haPort: null, platform: "linux", tunnel: "quick" });
  assert.match(linux, /UPSTREAM=http:\/\/host\.docker\.internal:8081\/alexa/);
});

test("lê o token colado e o endereço do túnel", () => {
  const token = "eyJ" + "a".repeat(40);
  assert.equal(parseToken(`cloudflared service install ${token}`), token);
  assert.equal(parseToken("abc\nX=1"), null);
  assert.equal(quickTunnelUrl("https://api.trycloudflare.com x https://a-b.trycloudflare.com |"), "https://a-b.trycloudflare.com");
});

test("endereço do domínio próprio: só o host, sem esquema nem /alexa", () => {
  assert.equal(parseDomain("alexa.gnnc.com.br"), "alexa.gnnc.com.br");
  assert.equal(parseDomain(" https://Alexa.Exemplo.com/alexa/ "), "alexa.exemplo.com");
  assert.equal(parseDomain("http://alexa.exemplo.com/"), "alexa.exemplo.com");
  assert.equal(parseDomain("exemplo"), null);
  assert.equal(parseDomain("alexa.exemplo.com/outra"), null);
  assert.equal(parseDomain("alexa exemplo.com"), null);
  assert.equal(parseDomain("-x.exemplo.com"), null);
  assert.equal(parseDomain(""), null);
});
