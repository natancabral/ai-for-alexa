import assert from "node:assert/strict";
import test from "node:test";
import { isOurServer, normalizeUrl, sameOrigin } from "../src/main/url";

test("aceita endereço com ou sem http", () => {
  assert.equal(normalizeUrl(" localhost:9979/painel "), "http://localhost:9979");
  assert.equal(normalizeUrl("https://casa.exemplo.com/"), "https://casa.exemplo.com");
});

test("recusa o que não é um servidor web", () => {
  for (const bad of ["", "file:///etc/passwd", "javascript:alert(1)", "http://a:b@casa"]) {
    assert.equal(normalizeUrl(bad), null, bad);
  }
});

test("só o servidor configurado navega na janela", () => {
  assert.ok(sameOrigin("http://127.0.0.1:9979/x", "http://127.0.0.1:9979"));
  assert.ok(!sameOrigin("http://127.0.0.1:9979.evil.test", "http://127.0.0.1:9979"));
});

test("não abre outro serviço que esteja na mesma porta", async () => {
  const answer = (body: unknown) => async () => ({ ok: true, json: async () => body });
  assert.ok(await isOurServer("http://x", answer({ setup_completed: false, llm: null })));
  assert.ok(!(await isOurServer("http://x", answer({ status: "OK" }))));
  assert.ok(!(await isOurServer("http://x", async () => ({ ok: true, json: async () => JSON.parse("<html>") }))));
});
