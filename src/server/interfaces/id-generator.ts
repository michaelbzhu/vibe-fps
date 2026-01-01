/**
 * Interface for generating unique identifiers.
 * Allows injection of mock implementations for testing.
 */
export interface IdGenerator {
  /** Generate a UUID v4 string */
  uuid(): string;
  /** Generate a room code (4 uppercase letters) */
  roomCode(): string;
}
