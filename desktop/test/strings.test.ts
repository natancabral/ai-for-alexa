import assert from "node:assert/strict";
import test from "node:test";
import { STRINGS, UI_LANGS } from "../src/main/strings";

test("todos os idiomas têm os mesmos textos", () => {
  for (const lang of UI_LANGS) assert.deepEqual(Object.keys(STRINGS[lang]), Object.keys(STRINGS.en), lang);
});
