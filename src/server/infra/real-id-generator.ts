import type { IdGenerator } from "../interfaces/id-generator";

// Room code characters (exclude confusing ones like 0, O, I, L)
const ROOM_CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ";
const ROOM_CODE_LENGTH = 4;

/**
 * Production implementation of IdGenerator interface.
 * Uses crypto.randomUUID for UUIDs and random uppercase letters for room codes.
 */
export class RealIdGenerator implements IdGenerator {
  uuid(): string {
    return crypto.randomUUID();
  }

  roomCode(): string {
    let code = "";
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
      const index = Math.floor(Math.random() * ROOM_CODE_CHARS.length);
      code += ROOM_CODE_CHARS[index];
    }
    return code;
  }
}
