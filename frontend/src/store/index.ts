import { create } from "zustand";
import type { ActionLog, AgentResult, Entity, PendingAction, VoiceStatus, WsEvent } from "../types";

export interface ChatMessage {
  role: "user" | "assistant";
  text: string;
  actions?: ActionLog[];
}

interface State {
  entities: Record<string, Entity>;
  messages: ChatMessage[];
  logs: ActionLog[];
  pending: PendingAction | null;
  thinking: boolean;
  voice: VoiceStatus;
  conversationId: string;
  setEntities: (list: Entity[]) => void;
  setLogs: (list: ActionLog[]) => void;
  addMessage: (message: ChatMessage) => void;
  addResult: (result: AgentResult) => void;
  setThinking: (value: boolean) => void;
  setPending: (pending: PendingAction | null) => void;
  handle: (event: WsEvent) => void;
}

// crypto.randomUUID só existe em HTTPS/localhost; na rede local usamos getRandomValues.
export const randomId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

export const useStore = create<State>((set, get) => ({
  entities: {},
  messages: [],
  logs: [],
  pending: null,
  thinking: false,
  voice: "idle",
  conversationId: `web-${randomId()}`,
  setEntities: (list) => set({ entities: Object.fromEntries(list.map((e) => [e.entity_id, e])) }),
  setLogs: (logs) => set({ logs }),
  addMessage: (message) => set((s) => ({ messages: [...s.messages, message] })),
  addResult: (result) => {
    get().addMessage({ role: "assistant", text: result.text, actions: result.actions });
    set({ thinking: false });
    if (result.pending_confirmation) set({ pending: result.pending_confirmation });
  },
  setThinking: (thinking) => set({ thinking }),
  setPending: (pending) => set({ pending }),
  handle: (event) => {
    switch (event.type) {
      case "state_changed": {
        const { entity_id, state, attributes } = event.payload;
        const current = get().entities[entity_id];
        if (current) set((s) => ({ entities: { ...s.entities, [entity_id]: { ...current, state, attributes } } }));
        break;
      }
      case "agent_action":
        set((s) => ({ logs: [event.payload, ...s.logs].slice(0, 50) }));
        break;
      case "agent_thinking":
        if (event.payload.conversation_id === get().conversationId) set({ thinking: true });
        break;
      case "voice_status":
        set({ voice: event.payload.status });
        break;
      case "confirmation_required":
        set({ pending: event.payload });
        break;
    }
  },
}));
