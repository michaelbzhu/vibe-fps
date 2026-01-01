import { describe, expect, it } from "bun:test";
import { vec3 } from "../math";
import { createPlayerState } from "../physics";
import { decodeHeader, decodeSnapshot, encodeSnapshot } from "../protocol";
import { MovementMode, type PlayerState, type Snapshot } from "../types";

describe("protocol serialization", () => {
  it("correctly serializes and deserializes movement fields", () => {
    const originalState: PlayerState = {
      ...createPlayerState(0),
      pos: vec3(10, 2, 5),
      mode: MovementMode.SPRINT,
      modeTime: 1234,
      stamina: 75.5,
      jumpCount: 2,
    };

    const snapshot: Snapshot = {
      serverTick: 100,
      serverTimeMs: 5000,
      lastAckedSeq: 10,
      localSlot: 0,
      players: [originalState, createPlayerState(1)],
    };

    const encoded = encodeSnapshot(snapshot);
    const header = decodeHeader(encoded);
    if (!header) throw new Error("Failed to decode header");

    const decoded = decodeSnapshot(header.payload);

    const decodedPlayer = decoded.players[0];

    expect(decodedPlayer.mode).toBe(MovementMode.SPRINT);
    expect(decodedPlayer.modeTime).toBe(1234);
    // Stamina is serialized as u8 (0-100), so 75.5 -> 75
    expect(decodedPlayer.stamina).toBe(75);
    expect(decodedPlayer.jumpCount).toBe(2);

    // Check positions too just in case
    expect(decodedPlayer.pos.x).toBeCloseTo(10, 1);
  });
});
