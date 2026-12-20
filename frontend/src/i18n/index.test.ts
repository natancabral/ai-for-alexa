import { expect, it } from "vitest";
import en from "./en.json";
import es from "./es.json";
import fr from "./fr.json";
import pt from "./pt-BR.json";

it("todos os idiomas têm as mesmas chaves", () => {
  for (const other of [pt, es, fr]) expect(Object.keys(other).sort()).toEqual(Object.keys(en).sort());
});
