import type { WsMessage } from "../../shared/types";

export type WsMessageHandler = (message: WsMessage) => void;

export class SessionWebSocket {
  private ws: WebSocket | null = null;
  private sessionId: string;
  private playerId: string;
  private handlers: WsMessageHandler[] = [];
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 3;
  private shouldReconnect = true;

  constructor(sessionId: string, playerId: string) {
    this.sessionId = sessionId;
    this.playerId = playerId;
  }

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const url = `${protocol}//${window.location.host}/ws/session/${this.sessionId}?playerId=${this.playerId}`;

      this.ws = new WebSocket(url);

      this.ws.onopen = () => {
        console.log("[WS] Connected");
        this.reconnectAttempts = 0;
        resolve();
      };

      this.ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data) as WsMessage;
          this.handlers.forEach((handler) => {
            handler(message);
          });
        } catch (e) {
          console.error("[WS] Failed to parse message:", e);
        }
      };

      this.ws.onerror = (error) => {
        console.error("[WS] Error:", error);
        reject(error);
      };

      this.ws.onclose = () => {
        console.log("[WS] Disconnected");
        if (this.shouldReconnect) {
          this.attemptReconnect();
        }
      };
    });
  }

  private attemptReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.log("[WS] Max reconnect attempts reached");
      return;
    }

    this.reconnectAttempts++;
    console.log(`[WS] Reconnecting (attempt ${this.reconnectAttempts})...`);

    setTimeout(() => {
      this.connect().catch(() => {
        // Reconnect failed, will be handled by onclose
      });
    }, 1000 * this.reconnectAttempts);
  }

  onMessage(handler: WsMessageHandler): void {
    this.handlers.push(handler);
  }

  offMessage(handler: WsMessageHandler): void {
    this.handlers = this.handlers.filter((h) => h !== handler);
  }

  send(message: WsMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    }
  }

  disconnect(): void {
    this.shouldReconnect = false;
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  get isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }
}
