import type { WsEvent } from "../types";

/** WebSocket com reconexão exponencial. Retorna a função que encerra. */
export function connectEvents(onEvent: (e: WsEvent) => void, onOpen: () => void): () => void {
  let socket: WebSocket | null = null;
  let timer: number | undefined;
  let delay = 1000;
  let closed = false;

  const open = () => {
    socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
    socket.onopen = () => {
      delay = 1000;
      onOpen();
    };
    socket.onmessage = (message) => onEvent(JSON.parse(message.data) as WsEvent);
    socket.onclose = () => {
      if (closed) return;
      timer = window.setTimeout(open, delay);
      delay = Math.min(delay * 2, 30000);
    };
  };
  open();

  return () => {
    closed = true;
    window.clearTimeout(timer);
    socket?.close();
  };
}
