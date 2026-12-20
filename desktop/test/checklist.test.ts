import assert from "node:assert/strict";
import test from "node:test";
import { evaluate, type Facts } from "../src/main/checklist";
import { STRINGS } from "../src/main/strings";

const ready: Facts = {
  installed: true, docker: true, panel: true, ha: true, alexa: true, tunnel: true,
  endpoint: "https://x.example/alexa", probe: { status: 400, body: "" },
  server: { setup: true, providers: 1, localAi: true, skillEnabled: true, skillId: true, publicUrl: "https://x.example", request: null },
};

test("sem pedido da Alexa, avisa sem marcar o resto como erro", () => {
  const items = evaluate(ready);
  assert.deepEqual(items.filter((i) => i.status !== "ok").map((i) => [i.id, i.note]), [["request", "fixNoRequest"]]);
});

test("aponta o endereço morto e todo texto usado existe", () => {
  const items = [
    ...evaluate({ ...ready, probe: { status: 530, body: "" } }),
    ...evaluate({ ...ready, installed: false, docker: false }),
    ...evaluate({ ...ready, alexa: false }),
  ];
  assert.equal(items.find((i) => i.id === "public")?.status, "fail");
  for (const { id, note } of items) assert.ok(STRINGS.en[`check_${id}`] && STRINGS.en[note], `${id} ${note}`);
});
