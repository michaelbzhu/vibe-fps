import { beforeEach, describe, expect, test } from "bun:test";
import { PlayerStore } from "../../session/player-store";
import { SessionService } from "../../session/session-service";
import { SessionStore } from "../../session/session-store";
import { MockClock } from "../mocks/mock-clock";
import { MockEventBus } from "../mocks/mock-event-bus";
import { MockIdGenerator } from "../mocks/mock-id-generator";

describe("SessionService", () => {
  let sessionStore: SessionStore;
  let playerStore: PlayerStore;
  let eventBus: MockEventBus;
  let clock: MockClock;
  let idGenerator: MockIdGenerator;
  let service: SessionService;

  beforeEach(() => {
    sessionStore = new SessionStore();
    playerStore = new PlayerStore();
    eventBus = new MockEventBus();
    clock = new MockClock();
    idGenerator = new MockIdGenerator();

    service = new SessionService(
      sessionStore,
      playerStore,
      eventBus,
      clock,
      idGenerator,
      { expiryMs: 600000 } // 10 minutes
    );
  });

  describe("create", () => {
    test("creates session and player", () => {
      idGenerator.queueUuids("session-1", "player-1");
      idGenerator.nextRoomCode = "ABCD";
      clock.setTime(1000);

      const result = service.create();

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.session.sessionId).toBe("session-1");
        expect(result.value.session.roomCode).toBe("ABCD");
        expect(result.value.session.hostPlayerId).toBe("player-1");
        expect(result.value.session.guestPlayerId).toBeNull();
        expect(result.value.session.state).toBe("waiting");
        expect(result.value.session.createdAt).toBe(1000);
        expect(result.value.session.expiresAt).toBe(601000);
        expect(result.value.player.playerId).toBe("player-1");
        expect(result.value.player.sessionId).toBe("session-1");
        expect(result.value.player.slot).toBe(0);
      }
    });

    test("stores session and player", () => {
      service.create();

      expect(sessionStore.size).toBe(1);
      expect(playerStore.size).toBe(1);
    });

    test("emits session:created event", () => {
      idGenerator.queueUuids("session-1", "player-1");
      service.create();

      expect(eventBus.emittedCount).toBe(1);
      expect(eventBus.lastEmitted?.type).toBe("session:created");
      if (eventBus.lastEmitted?.type === "session:created") {
        expect(eventBus.lastEmitted.sessionId).toBe("session-1");
        expect(eventBus.lastEmitted.playerId).toBe("player-1");
      }
    });

    test("generates unique room codes", () => {
      // First room code is already taken
      idGenerator.queueRoomCodes("AAAA", "BBBB");
      idGenerator.queueUuids("session-1", "player-1");
      sessionStore.add({
        sessionId: "existing",
        roomCode: "AAAA",
        hostPlayerId: "p1",
        guestPlayerId: null,
        state: "waiting",
        createdAt: 0,
        expiresAt: 1000000,
        gameInstanceId: null,
      });

      const result = service.create();

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.session.roomCode).toBe("BBBB");
      }
    });
  });

  describe("join", () => {
    beforeEach(() => {
      // Create a session first
      idGenerator.queueUuids("session-1", "host-1");
      idGenerator.nextRoomCode = "ABCD";
      clock.setTime(1000);
      service.create();
    });

    test("joins session and creates guest player", () => {
      idGenerator.nextUuid = "guest-1";

      const result = service.join("ABCD");

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.player.playerId).toBe("guest-1");
        expect(result.value.player.slot).toBe(1);
        expect(result.value.session.state).toBe("ready");
        expect(result.value.session.guestPlayerId).toBe("guest-1");
        expect(result.value.hostId).toBe("host-1");
      }
    });

    test("returns NOT_FOUND for invalid room code", () => {
      const result = service.join("XXXX");

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("NOT_FOUND");
      }
    });

    test("normalizes room code case", () => {
      idGenerator.nextUuid = "guest-1";

      const result = service.join("abcd");

      expect(result.ok).toBe(true);
    });

    test("returns EXPIRED for expired session", () => {
      clock.setTime(700000); // Past expiry

      const result = service.join("ABCD");

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("EXPIRED");
      }
    });

    test("returns INVALID_STATE when session not waiting", () => {
      // Join first to transition to ready
      idGenerator.nextUuid = "guest-1";
      service.join("ABCD");

      // Try to join again
      const result = service.join("ABCD");

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("INVALID_STATE");
        if (result.error.code === "INVALID_STATE") {
          expect(result.error.currentState).toBe("ready");
        }
      }
    });

    test("emits session:player_joined event", () => {
      idGenerator.nextUuid = "guest-1";
      eventBus.clearEmitted();

      service.join("ABCD");

      expect(eventBus.wasEmitted("session:player_joined")).toBe(true);
      const event = eventBus.lastEmittedOfType("session:player_joined");
      expect(event?.playerId).toBe("guest-1");
      expect(event?.sessionId).toBe("session-1");
    });
  });

  describe("leave", () => {
    beforeEach(() => {
      // Create a session with both players
      idGenerator.queueUuids("session-1", "host-1", "guest-1");
      idGenerator.nextRoomCode = "ABCD";
      clock.setTime(1000);
      service.create();
      service.join("ABCD");
    });

    test("guest leaving resets session to waiting", () => {
      const result = service.leave("session-1", "guest-1");

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.action).toBe("reset");
        if (result.value.action === "reset") {
          expect(result.value.session.state).toBe("waiting");
          expect(result.value.session.guestPlayerId).toBeNull();
        }
      }
    });

    test("host leaving deletes session", () => {
      const result = service.leave("session-1", "host-1");

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.action).toBe("deleted");
      }
      expect(sessionStore.size).toBe(0);
    });

    test("leaving during game is forfeit", () => {
      service.updateSessionState("session-1", "playing");

      const result = service.leave("session-1", "guest-1");

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.action).toBe("forfeit");
        if (result.value.action === "forfeit") {
          expect(result.value.session.state).toBe("finished");
        }
      }
    });

    test("returns NOT_FOUND for invalid session", () => {
      const result = service.leave("invalid", "guest-1");

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("NOT_FOUND");
      }
    });

    test("returns NOT_IN_SESSION for wrong player", () => {
      const result = service.leave("session-1", "wrong-player");

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("NOT_IN_SESSION");
      }
    });

    test("emits session:player_left event", () => {
      eventBus.clearEmitted();

      service.leave("session-1", "guest-1");

      expect(eventBus.wasEmitted("session:player_left")).toBe(true);
      const event = eventBus.lastEmittedOfType("session:player_left");
      expect(event?.playerId).toBe("guest-1");
      expect(event?.wasHost).toBe(false);
    });

    test("emits session:deleted when host leaves", () => {
      eventBus.clearEmitted();

      service.leave("session-1", "host-1");

      expect(eventBus.wasEmitted("session:deleted")).toBe(true);
    });
  });

  describe("cleanupExpired", () => {
    test("removes expired sessions", () => {
      idGenerator.queueUuids("session-1", "player-1");
      idGenerator.nextRoomCode = "ABCD";
      clock.setTime(0);
      service.create();

      // Advance past expiry
      clock.setTime(700000);

      const cleaned = service.cleanupExpired();

      expect(cleaned).toBe(1);
      expect(sessionStore.size).toBe(0);
      expect(playerStore.size).toBe(0);
    });

    test("does not remove sessions in playing state", () => {
      idGenerator.queueUuids("session-1", "player-1");
      idGenerator.nextRoomCode = "ABCD";
      clock.setTime(0);
      service.create();
      service.updateSessionState("session-1", "playing");

      // Advance past expiry
      clock.setTime(700000);

      const cleaned = service.cleanupExpired();

      expect(cleaned).toBe(0);
      expect(sessionStore.size).toBe(1);
    });

    test("emits session:expired event", () => {
      idGenerator.queueUuids("session-1", "player-1");
      idGenerator.nextRoomCode = "ABCD";
      clock.setTime(0);
      service.create();
      eventBus.clearEmitted();

      clock.setTime(700000);
      service.cleanupExpired();

      expect(eventBus.wasEmitted("session:expired")).toBe(true);
    });
  });

  describe("getSession", () => {
    test("returns session by ID", () => {
      idGenerator.queueUuids("session-1", "player-1");
      service.create();

      const session = service.getSession("session-1");

      expect(session).toBeDefined();
      expect(session?.sessionId).toBe("session-1");
    });

    test("returns undefined for invalid ID", () => {
      const session = service.getSession("invalid");

      expect(session).toBeUndefined();
    });
  });

  describe("getSessionByRoomCode", () => {
    test("returns session by room code", () => {
      idGenerator.queueUuids("session-1", "player-1");
      idGenerator.nextRoomCode = "ABCD";
      service.create();

      const session = service.getSessionByRoomCode("ABCD");

      expect(session).toBeDefined();
      expect(session?.roomCode).toBe("ABCD");
    });

    test("normalizes room code case", () => {
      idGenerator.queueUuids("session-1", "player-1");
      idGenerator.nextRoomCode = "ABCD";
      service.create();

      const session = service.getSessionByRoomCode("abcd");

      expect(session).toBeDefined();
    });
  });
});
