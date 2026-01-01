import { beforeEach, describe, expect, test } from "bun:test";
import type { Player } from "../../../shared/types";
import { PlayerStore } from "../../session/player-store";

describe("PlayerStore", () => {
  let store: PlayerStore;

  beforeEach(() => {
    store = new PlayerStore();
  });

  describe("add", () => {
    test("adds a player to the store", () => {
      const player: Player = {
        playerId: "player-1",
        sessionId: "session-1",
        slot: 0,
      };

      store.add(player);

      expect(store.size).toBe(1);
      expect(store.getById("player-1")).toEqual(player);
    });

    test("adds multiple players", () => {
      const player1: Player = {
        playerId: "player-1",
        sessionId: "session-1",
        slot: 0,
      };
      const player2: Player = {
        playerId: "player-2",
        sessionId: "session-1",
        slot: 1,
      };

      store.add(player1);
      store.add(player2);

      expect(store.size).toBe(2);
    });

    test("adds player without sessionId", () => {
      const player: Player = {
        playerId: "player-1",
        sessionId: null,
        slot: 0,
      };

      store.add(player);

      expect(store.size).toBe(1);
    });
  });

  describe("getById", () => {
    test("returns player by ID", () => {
      const player: Player = {
        playerId: "player-1",
        sessionId: "session-1",
        slot: 0,
      };
      store.add(player);

      const result = store.getById("player-1");

      expect(result).toEqual(player);
    });

    test("returns undefined for non-existent player", () => {
      const result = store.getById("non-existent");

      expect(result).toBeUndefined();
    });
  });

  describe("getBySession", () => {
    test("returns all players in a session", () => {
      const player1: Player = {
        playerId: "player-1",
        sessionId: "session-1",
        slot: 0,
      };
      const player2: Player = {
        playerId: "player-2",
        sessionId: "session-1",
        slot: 1,
      };
      store.add(player1);
      store.add(player2);

      const result = store.getBySession("session-1");

      expect(result.length).toBe(2);
      expect(result).toContainEqual(player1);
      expect(result).toContainEqual(player2);
    });

    test("returns empty array for non-existent session", () => {
      const result = store.getBySession("non-existent");

      expect(result).toEqual([]);
    });

    test("returns only players from specified session", () => {
      const player1: Player = {
        playerId: "player-1",
        sessionId: "session-1",
        slot: 0,
      };
      const player2: Player = {
        playerId: "player-2",
        sessionId: "session-2",
        slot: 0,
      };
      store.add(player1);
      store.add(player2);

      const result = store.getBySession("session-1");

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual(player1);
    });

    test("handles players without sessionId", () => {
      const player1: Player = {
        playerId: "player-1",
        sessionId: null,
        slot: 0,
      };
      store.add(player1);

      const result = store.getBySession("session-1");

      expect(result).toEqual([]);
    });
  });

  describe("update", () => {
    test("updates player properties", () => {
      const player: Player = {
        playerId: "player-1",
        sessionId: "session-1",
        slot: 0,
      };
      store.add(player);

      const success = store.update("player-1", { slot: 1 });

      expect(success).toBe(true);
      expect(store.getById("player-1")?.slot).toBe(1);
    });

    test("returns false for non-existent player", () => {
      const success = store.update("non-existent", { slot: 1 });

      expect(success).toBe(false);
    });

    test("handles session change", () => {
      const player: Player = {
        playerId: "player-1",
        sessionId: "session-1",
        slot: 0,
      };
      store.add(player);

      store.update("player-1", { sessionId: "session-2" });

      expect(store.getBySession("session-1")).toEqual([]);
      expect(store.getBySession("session-2")).toHaveLength(1);
    });

    test("handles moving player from session to null", () => {
      const player: Player = {
        playerId: "player-1",
        sessionId: "session-1",
        slot: 0,
      };
      store.add(player);

      store.update("player-1", { sessionId: null });

      expect(store.getBySession("session-1")).toEqual([]);
      expect(store.getById("player-1")?.sessionId).toBeNull();
    });

    test("handles moving player from null to session", () => {
      const player: Player = {
        playerId: "player-1",
        sessionId: null,
        slot: 0,
      };
      store.add(player);

      store.update("player-1", { sessionId: "session-1" });

      expect(store.getBySession("session-1")).toHaveLength(1);
    });
  });

  describe("delete", () => {
    test("deletes a player by ID", () => {
      const player: Player = {
        playerId: "player-1",
        sessionId: "session-1",
        slot: 0,
      };
      store.add(player);

      const deleted = store.delete("player-1");

      expect(deleted).toEqual(player);
      expect(store.size).toBe(0);
    });

    test("removes player from session index", () => {
      const player: Player = {
        playerId: "player-1",
        sessionId: "session-1",
        slot: 0,
      };
      store.add(player);

      store.delete("player-1");

      expect(store.getBySession("session-1")).toEqual([]);
    });

    test("returns undefined for non-existent player", () => {
      const deleted = store.delete("non-existent");

      expect(deleted).toBeUndefined();
    });

    test("handles deleting player without sessionId", () => {
      const player: Player = {
        playerId: "player-1",
        sessionId: null,
        slot: 0,
      };
      store.add(player);

      const deleted = store.delete("player-1");

      expect(deleted).toEqual(player);
      expect(store.size).toBe(0);
    });
  });

  describe("deleteBySession", () => {
    test("deletes all players in a session", () => {
      const player1: Player = {
        playerId: "player-1",
        sessionId: "session-1",
        slot: 0,
      };
      const player2: Player = {
        playerId: "player-2",
        sessionId: "session-1",
        slot: 1,
      };
      store.add(player1);
      store.add(player2);

      const deleted = store.deleteBySession("session-1");

      expect(deleted).toHaveLength(2);
      expect(store.size).toBe(0);
    });

    test("returns empty array for non-existent session", () => {
      const deleted = store.deleteBySession("non-existent");

      expect(deleted).toEqual([]);
    });

    test("only deletes players from specified session", () => {
      const player1: Player = {
        playerId: "player-1",
        sessionId: "session-1",
        slot: 0,
      };
      const player2: Player = {
        playerId: "player-2",
        sessionId: "session-2",
        slot: 0,
      };
      store.add(player1);
      store.add(player2);

      store.deleteBySession("session-1");

      expect(store.size).toBe(1);
      expect(store.getById("player-2")).toBeDefined();
    });
  });

  describe("clear", () => {
    test("clears all players", () => {
      const player1: Player = {
        playerId: "player-1",
        sessionId: "session-1",
        slot: 0,
      };
      const player2: Player = {
        playerId: "player-2",
        sessionId: "session-1",
        slot: 1,
      };
      store.add(player1);
      store.add(player2);

      store.clear();

      expect(store.size).toBe(0);
      expect(store.all()).toEqual([]);
    });
  });

  describe("all", () => {
    test("returns all players", () => {
      const player1: Player = {
        playerId: "player-1",
        sessionId: "session-1",
        slot: 0,
      };
      const player2: Player = {
        playerId: "player-2",
        sessionId: "session-1",
        slot: 1,
      };
      store.add(player1);
      store.add(player2);

      const result = store.all();

      expect(result).toHaveLength(2);
      expect(result).toContainEqual(player1);
      expect(result).toContainEqual(player2);
    });

    test("returns empty array when empty", () => {
      const result = store.all();

      expect(result).toEqual([]);
    });
  });

  describe("size", () => {
    test("tracks the number of players", () => {
      expect(store.size).toBe(0);

      store.add({
        playerId: "player-1",
        sessionId: "session-1",
        slot: 0,
      });

      expect(store.size).toBe(1);

      store.add({
        playerId: "player-2",
        sessionId: "session-1",
        slot: 1,
      });

      expect(store.size).toBe(2);
    });
  });
});
