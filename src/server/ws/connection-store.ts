import type { ServerWebSocket } from "bun";
import type { WsMessage } from "../../shared/types";

/**
 * Data attached to each WebSocket connection.
 */
export interface WsData {
  sessionId: string;
  playerId: string;
}

/**
 * Store for WebSocket connections, indexed by session and player.
 */
export class WsConnectionStore {
  private connections = new Map<string, Map<string, ServerWebSocket<WsData>>>();

  /**
   * Add a connection for a player in a session.
   */
  addConnection(sessionId: string, playerId: string, ws: ServerWebSocket<WsData>): void {
    let sessionConnections = this.connections.get(sessionId);
    if (!sessionConnections) {
      sessionConnections = new Map();
      this.connections.set(sessionId, sessionConnections);
    }
    sessionConnections.set(playerId, ws);
  }

  /**
   * Remove a connection for a player in a session.
   */
  removeConnection(sessionId: string, playerId: string): void {
    const sessionConnections = this.connections.get(sessionId);
    if (sessionConnections) {
      sessionConnections.delete(playerId);
      if (sessionConnections.size === 0) {
        this.connections.delete(sessionId);
      }
    }
  }

  /**
   * Get a connection for a player in a session.
   */
  getConnection(sessionId: string, playerId: string): ServerWebSocket<WsData> | undefined {
    return this.connections.get(sessionId)?.get(playerId);
  }

  /**
   * Get all connections for a session.
   */
  getSessionConnections(sessionId: string): Map<string, ServerWebSocket<WsData>> {
    return this.connections.get(sessionId) ?? new Map();
  }

  /**
   * Send a message to a specific player.
   */
  sendToPlayer(sessionId: string, playerId: string, message: WsMessage): void {
    const ws = this.getConnection(sessionId, playerId);
    if (ws) {
      ws.send(JSON.stringify(message));
    }
  }

  /**
   * Broadcast a message to all players in a session.
   */
  broadcastToSession(sessionId: string, message: WsMessage): void {
    const sessionConnections = this.connections.get(sessionId);
    if (!sessionConnections) return;

    const messageStr = JSON.stringify(message);
    for (const ws of sessionConnections.values()) {
      ws.send(messageStr);
    }
  }

  /**
   * Broadcast a message to all players in a session except one.
   */
  broadcastToSessionExcept(sessionId: string, excludePlayerId: string, message: WsMessage): void {
    const sessionConnections = this.connections.get(sessionId);
    if (!sessionConnections) return;

    const messageStr = JSON.stringify(message);
    for (const [playerId, ws] of sessionConnections) {
      if (playerId !== excludePlayerId) {
        ws.send(messageStr);
      }
    }
  }

  /**
   * Clear all connections.
   */
  clear(): void {
    this.connections.clear();
  }
}
