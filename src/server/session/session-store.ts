import type { Session, SessionState } from "../../shared/types";

/**
 * Pure data storage for sessions with no business logic.
 * Provides indexed access by ID and room code.
 */
export class SessionStore {
  private byId = new Map<string, Session>();
  private byRoomCode = new Map<string, Session>();

  /**
   * Add a session to the store.
   */
  add(session: Session): void {
    this.byId.set(session.sessionId, session);
    this.byRoomCode.set(session.roomCode.toUpperCase(), session);
  }

  /**
   * Get a session by its ID.
   */
  getById(sessionId: string): Session | undefined {
    return this.byId.get(sessionId);
  }

  /**
   * Get a session by its room code (case-insensitive).
   */
  getByRoomCode(roomCode: string): Session | undefined {
    return this.byRoomCode.get(roomCode.toUpperCase().trim());
  }

  /**
   * Update a session with partial data.
   * Returns true if the session was found and updated.
   */
  update(sessionId: string, updates: Partial<Session>): boolean {
    const session = this.byId.get(sessionId);
    if (!session) return false;

    // Handle room code change
    if (updates.roomCode && updates.roomCode !== session.roomCode) {
      this.byRoomCode.delete(session.roomCode);
      this.byRoomCode.set(updates.roomCode.toUpperCase(), session);
    }

    Object.assign(session, updates);
    return true;
  }

  /**
   * Delete a session by ID.
   * Returns true if the session was found and deleted.
   */
  delete(sessionId: string): boolean {
    const session = this.byId.get(sessionId);
    if (!session) return false;

    this.byId.delete(sessionId);
    this.byRoomCode.delete(session.roomCode);
    return true;
  }

  /**
   * Check if a room code is in use.
   */
  hasRoomCode(roomCode: string): boolean {
    return this.byRoomCode.has(roomCode.toUpperCase().trim());
  }

  /**
   * Find all sessions matching a predicate.
   */
  findAll(predicate: (session: Session) => boolean): Session[] {
    return [...this.byId.values()].filter(predicate);
  }

  /**
   * Find expired sessions (excludes sessions in "playing" state).
   */
  findExpired(now: number, excludeState: SessionState = "playing"): Session[] {
    return this.findAll((s) => s.expiresAt < now && s.state !== excludeState);
  }

  /**
   * Get the number of sessions in the store.
   */
  get size(): number {
    return this.byId.size;
  }

  /**
   * Get all sessions (for debugging/admin).
   */
  all(): Session[] {
    return [...this.byId.values()];
  }

  /**
   * Clear all sessions.
   */
  clear(): void {
    this.byId.clear();
    this.byRoomCode.clear();
  }
}
