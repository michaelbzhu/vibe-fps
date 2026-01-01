import {
  EVENT_DAMAGE,
  EVENT_GAME_END,
  EVENT_GAME_START,
  EVENT_KILL,
  EVENT_NOTICE,
  EVENT_RESPAWN,
  EVENT_SHOT,
  MSG_EVENT,
  MSG_INPUT,
  MSG_PING,
  MSG_PONG,
  MSG_SNAPSHOT,
  PROTOCOL_VERSION,
} from "./constants";
import {
  i16CmsToMps,
  i16CmToMeters,
  i16PitchToRad,
  metersToI16Cm,
  mpsToI16Cms,
  radToI16Pitch,
  radToU16Yaw,
  u16YawToRad,
} from "./math";
import type { GameEvent, InputFrame, PlayerState, Snapshot } from "./types";

import type { WeaponType } from "./weapons";

// Header size: msgType(1) + version(1) + payloadBytes(2) = 4 bytes
const HEADER_SIZE = 4;
const INPUT_FRAME_SIZE = 16;
const PLAYER_STATE_SIZE = 30; // 24 + 6 bytes for new fields
const SNAPSHOT_PAYLOAD_SIZE = 72; // Header + 2 * PLAYER_STATE_SIZE = 12 + 60 -> 12 + 60? No.
// Header is 16 bytes. Payload is 2 players * 30 = 60 bytes. Total 76?
// Wait, SNAPSHOT_PAYLOAD_SIZE is just payload.
// Old: 60? Wait. 16 (header in snapshot encode) + 2*24 = 16+48 = 64. Why 60?
// check encodeSnapshot: writeHeader(..., SNAPSHOT_PAYLOAD_SIZE)
// view.setUint32(4...) -> offset 4 to 15 is 12 bytes.
// players start at 16.
// So payload is 12 (tick, time, sek, slot, res) + 2 * PLAYER_STATE_SIZE.
// Old: 12 + 2*24 = 60. Correct.
// New: 12 + 2*30 = 72.

// ============ ENCODING ============

function writeHeader(view: DataView, msgType: number, payloadBytes: number): void {
  view.setUint8(0, msgType);
  view.setUint8(1, PROTOCOL_VERSION);
  view.setUint16(2, payloadBytes, true);
}

export function encodeInput(frames: InputFrame[]): ArrayBuffer {
  const frameCount = Math.min(frames.length, 3);
  const payloadSize = 4 + frameCount * INPUT_FRAME_SIZE;
  const buffer = new ArrayBuffer(HEADER_SIZE + payloadSize);
  const view = new DataView(buffer);

  writeHeader(view, MSG_INPUT, payloadSize);

  // Payload header
  view.setUint8(4, frameCount);
  view.setUint8(5, 0); // reserved
  view.setUint16(6, 0, true); // reserved

  // Write frames
  for (let i = 0; i < frameCount; i++) {
    const frame = frames[i]!;
    const offset = 8 + i * INPUT_FRAME_SIZE;

    view.setUint16(offset, frame.seq & 0xffff, true);
    view.setUint16(offset + 2, frame.buttons, true);
    view.setUint16(offset + 4, radToU16Yaw(frame.yaw), true);
    view.setInt16(offset + 6, radToI16Pitch(frame.pitch), true);
    view.setUint8(offset + 8, frame.weapon);
    view.setUint8(offset + 9, 0); // reserved
    view.setUint32(offset + 10, frame.clientTimeMs >>> 0, true);
    view.setUint16(offset + 14, 0, true); // reserved
  }

  return buffer;
}

export function encodeSnapshot(snapshot: Snapshot): ArrayBuffer {
  const buffer = new ArrayBuffer(HEADER_SIZE + SNAPSHOT_PAYLOAD_SIZE);
  const view = new DataView(buffer);

  writeHeader(view, MSG_SNAPSHOT, SNAPSHOT_PAYLOAD_SIZE);

  view.setUint32(4, snapshot.serverTick, true);
  view.setUint32(8, snapshot.serverTimeMs >>> 0, true);
  view.setUint16(12, snapshot.lastAckedSeq & 0xffff, true);
  view.setUint8(14, snapshot.localSlot);
  view.setUint8(15, 0); // reserved

  // Write player states
  for (let i = 0; i < 2; i++) {
    const p = snapshot.players[i]!;
    const offset = 16 + i * PLAYER_STATE_SIZE;

    view.setInt16(offset, metersToI16Cm(p.pos.x), true);
    view.setInt16(offset + 2, metersToI16Cm(p.pos.y), true);
    view.setInt16(offset + 4, metersToI16Cm(p.pos.z), true);
    view.setUint16(offset + 6, radToU16Yaw(p.yaw), true);
    view.setInt16(offset + 8, radToI16Pitch(p.pitch), true);
    view.setInt16(offset + 10, mpsToI16Cms(p.vel.x), true);
    view.setInt16(offset + 12, mpsToI16Cms(p.vel.y), true);
    view.setInt16(offset + 14, mpsToI16Cms(p.vel.z), true);
    view.setUint8(offset + 16, p.health);
    view.setUint8(offset + 17, p.lifeState);
    view.setUint8(offset + 18, p.weapon);
    view.setUint8(offset + 19, (p.isGrounded ? 1 : 0) | (p.isReloading ? 2 : 0));
    view.setUint8(offset + 20, p.ammo[0]);
    view.setUint8(offset + 21, p.ammo[1]);
    view.setUint8(offset + 22, p.ammo[2]);
    view.setUint8(offset + 23, p.kills);
    view.setUint8(offset + 24, p.deaths);
    view.setUint8(offset + 25, p.mode);
    view.setUint16(offset + 26, Math.min(65535, p.modeTime), true); // clamp to u16
    view.setUint8(offset + 28, Math.floor(p.stamina));
    view.setUint8(offset + 29, p.jumpCount);
  }

  return buffer;
}

export function encodePing(clientSendTimeMs: number): ArrayBuffer {
  const buffer = new ArrayBuffer(HEADER_SIZE + 4);
  const view = new DataView(buffer);

  writeHeader(view, MSG_PING, 4);
  view.setUint32(4, clientSendTimeMs >>> 0, true);

  return buffer;
}

export function encodePong(
  clientSendTimeMs: number,
  serverRecvTimeMs: number,
  serverSendTimeMs: number
): ArrayBuffer {
  const buffer = new ArrayBuffer(HEADER_SIZE + 12);
  const view = new DataView(buffer);

  writeHeader(view, MSG_PONG, 12);
  view.setUint32(4, clientSendTimeMs >>> 0, true);
  view.setUint32(8, serverRecvTimeMs >>> 0, true);
  view.setUint32(12, serverSendTimeMs >>> 0, true);

  return buffer;
}

function encodeEventHeader(buffer: ArrayBuffer, eventType: number, eventSeq: number): DataView {
  const view = new DataView(buffer);
  // Event payload starts after message header
  view.setUint8(4, eventType);
  view.setUint8(5, 0); // reserved
  view.setUint16(6, eventSeq & 0xffff, true);
  return view;
}

export function encodeEvent(event: GameEvent, eventSeq: number): ArrayBuffer {
  let buffer: ArrayBuffer;
  let view: DataView;

  switch (event.type) {
    case "game_start": {
      // 4 (header) + 28 (payload) = 32 bytes
      buffer = new ArrayBuffer(HEADER_SIZE + 28);
      view = new DataView(buffer);
      writeHeader(view, MSG_EVENT, 28);
      encodeEventHeader(buffer, EVENT_GAME_START, eventSeq);

      view.setUint8(8, event.yourSlot);
      view.setUint8(9, event.scoreLimit);
      view.setUint16(10, event.respawnDelayMs, true);
      view.setUint16(12, event.interpolationDelayMs, true);
      view.setUint16(14, event.stateHistoryMs, true);
      view.setUint32(16, event.serverTimeMs >>> 0, true);
      view.setInt16(20, metersToI16Cm(event.spawns[0].pos.x), true);
      view.setInt16(22, metersToI16Cm(event.spawns[0].pos.y), true);
      view.setInt16(24, metersToI16Cm(event.spawns[0].pos.z), true);
      view.setInt16(26, metersToI16Cm(event.spawns[1].pos.x), true);
      view.setInt16(28, metersToI16Cm(event.spawns[1].pos.y), true);
      view.setInt16(30, metersToI16Cm(event.spawns[1].pos.z), true);
      break;
    }

    case "game_end": {
      buffer = new ArrayBuffer(HEADER_SIZE + 16);
      view = new DataView(buffer);
      writeHeader(view, MSG_EVENT, 16);
      encodeEventHeader(buffer, EVENT_GAME_END, eventSeq);

      view.setUint8(8, event.winnerSlot);
      view.setUint8(9, event.endReason);
      view.setUint8(10, event.finalKills[0]);
      view.setUint8(11, event.finalKills[1]);
      view.setUint32(12, event.durationMs, true);
      view.setUint32(16, event.serverTimeMs >>> 0, true);
      break;
    }

    case "kill": {
      buffer = new ArrayBuffer(HEADER_SIZE + 12);
      view = new DataView(buffer);
      writeHeader(view, MSG_EVENT, 12);
      encodeEventHeader(buffer, EVENT_KILL, eventSeq);

      view.setUint8(8, event.killerSlot);
      view.setUint8(9, event.targetSlot);
      view.setUint16(10, 0, true); // reserved
      view.setUint32(12, event.serverTimeMs >>> 0, true);
      break;
    }

    case "damage": {
      buffer = new ArrayBuffer(HEADER_SIZE + 16);
      view = new DataView(buffer);
      writeHeader(view, MSG_EVENT, 16);
      encodeEventHeader(buffer, EVENT_DAMAGE, eventSeq);

      view.setUint8(8, event.targetSlot);
      view.setUint8(9, event.fromSlot);
      view.setUint8(10, event.amount);
      view.setUint8(11, event.bodyPart);
      view.setUint8(12, event.remainingHealth);
      view.setUint8(13, 0); // reserved
      view.setUint16(14, 0, true); // reserved
      view.setUint32(16, event.serverTimeMs >>> 0, true);
      break;
    }

    case "respawn": {
      buffer = new ArrayBuffer(HEADER_SIZE + 8);
      view = new DataView(buffer);
      writeHeader(view, MSG_EVENT, 8);
      encodeEventHeader(buffer, EVENT_RESPAWN, eventSeq);

      view.setUint32(8, event.serverTimeMs >>> 0, true);
      break;
    }

    case "notice": {
      buffer = new ArrayBuffer(HEADER_SIZE + 12);
      view = new DataView(buffer);
      writeHeader(view, MSG_EVENT, 12);
      encodeEventHeader(buffer, EVENT_NOTICE, eventSeq);

      view.setUint16(8, event.code, true);
      view.setUint16(10, 0, true); // reserved
      view.setUint32(12, event.serverTimeMs >>> 0, true);
      break;
    }

    case "shot": {
      // 4 (header) + 32 (payload) = 36 bytes
      // Payload: eventType(1) + reserved(1) + eventSeq(2) + shooterSlot(1) + reserved(3)
      //          + origin(6) + direction(6) + hitDistance(2) + serverTimeMs(4) + reserved(6) = 32
      buffer = new ArrayBuffer(HEADER_SIZE + 32);
      view = new DataView(buffer);
      writeHeader(view, MSG_EVENT, 32);
      encodeEventHeader(buffer, EVENT_SHOT, eventSeq);

      view.setUint8(8, event.shooterSlot);
      // Origin as i16 cm
      view.setInt16(10, metersToI16Cm(event.origin.x), true);
      view.setInt16(12, metersToI16Cm(event.origin.y), true);
      view.setInt16(14, metersToI16Cm(event.origin.z), true);
      // Direction as i16 scaled by 10000 for precision
      view.setInt16(16, Math.round(event.direction.x * 10000), true);
      view.setInt16(18, Math.round(event.direction.y * 10000), true);
      view.setInt16(20, Math.round(event.direction.z * 10000), true);
      // Hit distance as u16 cm
      view.setUint16(22, Math.round(event.hitDistance * 100), true);
      view.setUint32(24, event.serverTimeMs >>> 0, true);
      // Reserved padding to 32 bytes
      view.setUint32(28, 0, true);
      view.setUint32(32, 0, true);
      break;
    }
  }

  return buffer!;
}

// ============ DECODING ============

export interface DecodedMessage {
  msgType: number;
  version: number;
  payload: ArrayBuffer;
}

export function decodeHeader(buffer: ArrayBuffer): DecodedMessage | null {
  if (buffer.byteLength < HEADER_SIZE) return null;

  const view = new DataView(buffer);
  const msgType = view.getUint8(0);
  const version = view.getUint8(1);
  const payloadBytes = view.getUint16(2, true);

  if (version !== PROTOCOL_VERSION) return null;
  if (buffer.byteLength < HEADER_SIZE + payloadBytes) return null;

  return {
    msgType,
    version,
    payload: buffer.slice(HEADER_SIZE, HEADER_SIZE + payloadBytes),
  };
}

export function decodeInput(payload: ArrayBuffer): InputFrame[] {
  const view = new DataView(payload);
  const frameCount = view.getUint8(0);
  const frames: InputFrame[] = [];

  for (let i = 0; i < frameCount && i < 3; i++) {
    const offset = 4 + i * INPUT_FRAME_SIZE;
    if (offset + INPUT_FRAME_SIZE > payload.byteLength) break;

    frames.push({
      seq: view.getUint16(offset, true),
      buttons: view.getUint16(offset + 2, true),
      yaw: u16YawToRad(view.getUint16(offset + 4, true)),
      pitch: i16PitchToRad(view.getInt16(offset + 6, true)),
      weapon: view.getUint8(offset + 8) as WeaponType,
      clientTimeMs: view.getUint32(offset + 10, true),
    });
  }

  return frames;
}

function decodePlayerState(view: DataView, offset: number): PlayerState {
  return {
    pos: {
      x: i16CmToMeters(view.getInt16(offset, true)),
      y: i16CmToMeters(view.getInt16(offset + 2, true)),
      z: i16CmToMeters(view.getInt16(offset + 4, true)),
    },
    yaw: u16YawToRad(view.getUint16(offset + 6, true)),
    pitch: i16PitchToRad(view.getInt16(offset + 8, true)),
    vel: {
      x: i16CmsToMps(view.getInt16(offset + 10, true)),
      y: i16CmsToMps(view.getInt16(offset + 12, true)),
      z: i16CmsToMps(view.getInt16(offset + 14, true)),
    },
    health: view.getUint8(offset + 16),
    lifeState: view.getUint8(offset + 17),
    weapon: view.getUint8(offset + 18) as WeaponType,
    isGrounded: (view.getUint8(offset + 19) & 1) !== 0,
    isReloading: (view.getUint8(offset + 19) & 2) !== 0,
    ammo: [view.getUint8(offset + 20), view.getUint8(offset + 21), view.getUint8(offset + 22)],
    kills: view.getUint8(offset + 23),
    deaths: view.getUint8(offset + 24),
    mode: view.getUint8(offset + 25),
    modeTime: view.getUint16(offset + 26, true),
    stamina: view.getUint8(offset + 28),
    jumpCount: view.getUint8(offset + 29),
  };
}

export function decodeSnapshot(payload: ArrayBuffer): Snapshot {
  const view = new DataView(payload);

  return {
    serverTick: view.getUint32(0, true),
    serverTimeMs: view.getUint32(4, true),
    lastAckedSeq: view.getUint16(8, true),
    localSlot: view.getUint8(10),
    players: [decodePlayerState(view, 12), decodePlayerState(view, 12 + PLAYER_STATE_SIZE)],
  };
}

export function decodePing(payload: ArrayBuffer): { clientSendTimeMs: number } {
  const view = new DataView(payload);
  return { clientSendTimeMs: view.getUint32(0, true) };
}

export function decodePong(payload: ArrayBuffer): {
  clientSendTimeMs: number;
  serverRecvTimeMs: number;
  serverSendTimeMs: number;
} {
  const view = new DataView(payload);
  return {
    clientSendTimeMs: view.getUint32(0, true),
    serverRecvTimeMs: view.getUint32(4, true),
    serverSendTimeMs: view.getUint32(8, true),
  };
}

export function decodeEvent(payload: ArrayBuffer): GameEvent | null {
  const view = new DataView(payload);
  const eventType = view.getUint8(0);
  // eventSeq at offset 2 (u16) for debugging

  switch (eventType) {
    case EVENT_GAME_START: {
      return {
        type: "game_start",
        yourSlot: view.getUint8(4),
        scoreLimit: view.getUint8(5),
        respawnDelayMs: view.getUint16(6, true),
        interpolationDelayMs: view.getUint16(8, true),
        stateHistoryMs: view.getUint16(10, true),
        serverTimeMs: view.getUint32(12, true),
        spawns: [
          {
            pos: {
              x: i16CmToMeters(view.getInt16(16, true)),
              y: i16CmToMeters(view.getInt16(18, true)),
              z: i16CmToMeters(view.getInt16(20, true)),
            },
            yaw: 0,
          },
          {
            pos: {
              x: i16CmToMeters(view.getInt16(22, true)),
              y: i16CmToMeters(view.getInt16(24, true)),
              z: i16CmToMeters(view.getInt16(26, true)),
            },
            yaw: Math.PI,
          },
        ],
      };
    }

    case EVENT_GAME_END: {
      return {
        type: "game_end",
        winnerSlot: view.getUint8(4),
        endReason: view.getUint8(5),
        finalKills: [view.getUint8(6), view.getUint8(7)],
        durationMs: view.getUint32(8, true),
        serverTimeMs: view.getUint32(12, true),
      };
    }

    case EVENT_KILL: {
      return {
        type: "kill",
        killerSlot: view.getUint8(4),
        targetSlot: view.getUint8(5),
        serverTimeMs: view.getUint32(8, true),
      };
    }

    case EVENT_DAMAGE: {
      return {
        type: "damage",
        targetSlot: view.getUint8(4),
        fromSlot: view.getUint8(5),
        amount: view.getUint8(6),
        bodyPart: view.getUint8(7),
        remainingHealth: view.getUint8(8),
        serverTimeMs: view.getUint32(12, true),
      };
    }

    case EVENT_RESPAWN: {
      return {
        type: "respawn",
        serverTimeMs: view.getUint32(4, true),
      };
    }

    case EVENT_NOTICE: {
      return {
        type: "notice",
        code: view.getUint16(4, true),
        serverTimeMs: view.getUint32(8, true),
      };
    }

    case EVENT_SHOT: {
      return {
        type: "shot",
        shooterSlot: view.getUint8(4),
        origin: {
          x: i16CmToMeters(view.getInt16(6, true)),
          y: i16CmToMeters(view.getInt16(8, true)),
          z: i16CmToMeters(view.getInt16(10, true)),
        },
        direction: {
          x: view.getInt16(12, true) / 10000,
          y: view.getInt16(14, true) / 10000,
          z: view.getInt16(16, true) / 10000,
        },
        hitDistance: view.getUint16(18, true) / 100,
        serverTimeMs: view.getUint32(20, true),
      };
    }
  }

  return null;
}
