import type { IdGenerator } from "../../interfaces/id-generator";

/**
 * Mock implementation of IdGenerator for testing.
 * Allows predictable ID generation.
 */
export class MockIdGenerator implements IdGenerator {
  private uuidQueue: string[] = [];
  private roomCodeQueue: string[] = [];
  private uuidCounter = 0;
  private roomCodeCounter = 0;

  uuid(): string {
    if (this.uuidQueue.length > 0) {
      return this.uuidQueue.shift()!;
    }
    return `uuid-${++this.uuidCounter}`;
  }

  roomCode(): string {
    if (this.roomCodeQueue.length > 0) {
      return this.roomCodeQueue.shift()!;
    }
    // Generate predictable room codes
    const code = String(++this.roomCodeCounter).padStart(4, "0");
    return `R${code.slice(0, 3)}`;
  }

  /**
   * Queue specific UUIDs to be returned.
   */
  queueUuids(...uuids: string[]): void {
    this.uuidQueue.push(...uuids);
  }

  /**
   * Queue specific room codes to be returned.
   */
  queueRoomCodes(...codes: string[]): void {
    this.roomCodeQueue.push(...codes);
  }

  /**
   * Set the next UUID to be returned.
   */
  set nextUuid(uuid: string) {
    this.uuidQueue.unshift(uuid);
  }

  /**
   * Set the next room code to be returned.
   */
  set nextRoomCode(code: string) {
    this.roomCodeQueue.unshift(code);
  }

  /**
   * Reset the generator to initial state.
   */
  reset(): void {
    this.uuidQueue = [];
    this.roomCodeQueue = [];
    this.uuidCounter = 0;
    this.roomCodeCounter = 0;
  }
}
