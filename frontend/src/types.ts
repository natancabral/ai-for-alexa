export interface Entity {
  entity_id: string;
  domain: string;
  name: string;
  area: string | null;
  state: string;
  attributes: Record<string, unknown>;
  last_changed: string;
}

export interface Area { area_id: string; name: string }

export interface ActionLog {
  id: number;
  conversation_id: string;
  source: "web" | "voice" | "alexa";
  tool: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
  status: "ok" | "error" | "denied" | "pending" | "confirmed" | "cancelled";
  latency_ms: number;
  created_at: string;
}

export interface PendingAction {
  id: string;
  conversation_id: string;
  tool: string;
  description: string;
  expires_at: string;
}

export interface AgentResult {
  text: string;
  conversation_id: string;
  actions: ActionLog[];
  pending_confirmation: PendingAction | null;
  provider: string | null;
  model: string | null;
  transcript?: string;
  audio_url?: string | null;
}

export type VoiceStatus = "idle" | "listening" | "transcribing" | "thinking" | "speaking";

export type WsEvent =
  | { type: "state_changed"; payload: { entity_id: string; state: string; attributes: Record<string, unknown> } }
  | { type: "agent_thinking"; payload: { conversation_id: string } }
  | { type: "agent_action"; payload: ActionLog }
  | { type: "agent_reply"; payload: { conversation_id: string; text: string } }
  | { type: "voice_status"; payload: { status: VoiceStatus } }
  | { type: "voice_transcript"; payload: { conversation_id: string; text: string } }
  | { type: "confirmation_required"; payload: PendingAction }
  | { type: "ha_status"; payload: { connected: boolean } };

export interface Health {
  setup_completed: boolean;
  ha: "connected" | "disconnected";
  llm: string | null;
  voice: boolean;
  version: string;
}

export interface SetupStatus {
  alexa_public_url?: string;
  completed: boolean;
  authenticated: boolean;
  language: Lang;
  steps: Record<"admin" | "ha" | "llm" | "exposure" | "voice" | "alexa", boolean>;
}

export type Lang = "pt-BR" | "en";

export interface Preset {
  id: string;
  label: string;
  kind: string;
  base_url: string | null;
  needs_api_key: boolean;
  key_url: string;
  suggested_model: string | null;
  local: boolean;
}

export interface Provider {
  id: number;
  preset_id: string;
  label: string;
  base_url: string | null;
  api_key: string;
  extra: Record<string, string>;
  enabled: boolean;
}

export interface ModelInfo { id: string; label: string; supports_tools: boolean | null }
export interface Slot { provider_id: number; model: string }
export interface Routing { main: Slot | null; fast: Slot | null; fallback: Slot[] }
