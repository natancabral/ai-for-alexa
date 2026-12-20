import { beforeEach, describe, expect, it } from "vitest";
import { useStore } from ".";

const entity = { entity_id: "light.a", domain: "light", name: "A", area: null, state: "off", attributes: {}, last_changed: "" };

describe("store", () => {
  beforeEach(() => useStore.setState({ entities: {}, logs: [], pending: null }));

  it("atualiza apenas entidades conhecidas", () => {
    useStore.getState().setEntities([entity]);
    const { handle } = useStore.getState();
    handle({ type: "state_changed", payload: { entity_id: "light.a", state: "on", attributes: {} } });
    handle({ type: "state_changed", payload: { entity_id: "light.b", state: "on", attributes: {} } });
    expect(useStore.getState().entities["light.a"].state).toBe("on");
    expect(Object.keys(useStore.getState().entities)).toEqual(["light.a"]);
  });

  it("abre a confirmação", () => {
    useStore.getState().handle({ type: "confirmation_required", payload: { id: "1", conversation_id: "c", tool: "t", description: "d", expires_at: "" } });
    expect(useStore.getState().pending?.id).toBe("1");
  });
});
