import type { Player } from "../../shared/types";

/**
 * Pure data storage for players with no business logic.
 */
export class PlayerStore {
  private byId = new Map<string, Player>();
  private bySession = new Map<string, Set<string>>();

  /**
   * Add a player to the store.
   */
  add(player: Player): void {
    this.byId.set(player.playerId, player);

    if (player.sessionId) {
      let sessionPlayers = this.bySession.get(player.sessionId);
      if (!sessionPlayers) {
        sessionPlayers = new Set();
        this.bySession.set(player.sessionId, sessionPlayers);
      }
      sessionPlayers.add(player.playerId);
    }
  }

  /**
   * Get a player by ID.
   */
  getById(playerId: string): Player | undefined {
    return this.byId.get(playerId);
  }

  /**
   * Get all players in a session.
   */
  getBySession(sessionId: string): Player[] {
    const playerIds = this.bySession.get(sessionId);
    if (!playerIds) return [];

    const players: Player[] = [];
    for (const playerId of playerIds) {
      const player = this.byId.get(playerId);
      if (player) {
        players.push(player);
      }
    }
    return players;
  }

  /**
   * Update a player with partial data.
   * Returns true if the player was found and updated.
   */
  update(playerId: string, updates: Partial<Player>): boolean {
    const player = this.byId.get(playerId);
    if (!player) return false;

    // Handle session change
    if (updates.sessionId !== undefined && updates.sessionId !== player.sessionId) {
      // Remove from old session index
      if (player.sessionId) {
        const oldSessionPlayers = this.bySession.get(player.sessionId);
        if (oldSessionPlayers) {
          oldSessionPlayers.delete(playerId);
          if (oldSessionPlayers.size === 0) {
            this.bySession.delete(player.sessionId);
          }
        }
      }

      // Add to new session index
      if (updates.sessionId) {
        let newSessionPlayers = this.bySession.get(updates.sessionId);
        if (!newSessionPlayers) {
          newSessionPlayers = new Set();
          this.bySession.set(updates.sessionId, newSessionPlayers);
        }
        newSessionPlayers.add(playerId);
      }
    }

    Object.assign(player, updates);
    return true;
  }

  /**
   * Delete a player by ID.
   * Returns the deleted player if found.
   */
  delete(playerId: string): Player | undefined {
    const player = this.byId.get(playerId);
    if (!player) return undefined;

    this.byId.delete(playerId);

    // Remove from session index
    if (player.sessionId) {
      const sessionPlayers = this.bySession.get(player.sessionId);
      if (sessionPlayers) {
        sessionPlayers.delete(playerId);
        if (sessionPlayers.size === 0) {
          this.bySession.delete(player.sessionId);
        }
      }
    }

    return player;
  }

  /**
   * Delete all players in a session.
   * Returns the deleted players.
   */
  deleteBySession(sessionId: string): Player[] {
    const playerIds = this.bySession.get(sessionId);
    if (!playerIds) return [];

    const deletedPlayers: Player[] = [];
    for (const playerId of playerIds) {
      const player = this.byId.get(playerId);
      if (player) {
        deletedPlayers.push(player);
        this.byId.delete(playerId);
      }
    }

    this.bySession.delete(sessionId);
    return deletedPlayers;
  }

  /**
   * Get the number of players in the store.
   */
  get size(): number {
    return this.byId.size;
  }

  /**
   * Get all players (for debugging/admin).
   */
  all(): Player[] {
    return [...this.byId.values()];
  }

  /**
   * Clear all players.
   */
  clear(): void {
    this.byId.clear();
    this.bySession.clear();
  }
}
