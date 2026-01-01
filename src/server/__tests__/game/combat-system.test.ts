import { beforeEach, describe, expect, test } from "bun:test";
import { LIFE_ALIVE, LIFE_DEAD } from "../../../shared/constants";
import type { PlayerState, Vec3 } from "../../../shared/types";
import { MovementMode } from "../../../shared/types";
import { CombatSystem, type RaycastProvider } from "../../game/combat-system";

const MOCK_ORIGIN: Vec3 = { x: 0, y: 1.5, z: 0 };
const MOCK_DIRECTION: Vec3 = { x: 1, y: 0, z: 0 };

function createPlayerState(slot: 0 | 1, overrides?: Partial<PlayerState>): PlayerState {
  return {
    pos: { x: slot * 10, y: 0, z: 0 },
    vel: { x: 0, y: 0, z: 0 },
    yaw: 0,
    pitch: 0,
    health: 100,
    weapon: 0,
    ammo: [12, 30, 5],
    isReloading: false,
    isGrounded: true,
    lifeState: LIFE_ALIVE,
    kills: 0,
    deaths: 0,
    mode: MovementMode.IDLE,
    modeTime: 0,
    stamina: 100,
    jumpCount: 0,
    ...overrides,
  };
}

// Mock raycast that always hits player
const alwaysHitRaycast: RaycastProvider = {
  raycastWorld: () => ({ hit: false, distance: Infinity }),
  raycastCapsule: () => ({ hit: true, distance: 5 }),
};

// Mock raycast that always misses (world is closer)
const alwaysMissRaycast: RaycastProvider = {
  raycastWorld: () => ({ hit: true, distance: 3 }),
  raycastCapsule: () => ({ hit: true, distance: 10 }), // World is closer
};

// Mock raycast that doesn't hit player at all
const playerMissRaycast: RaycastProvider = {
  raycastWorld: () => ({ hit: false, distance: Infinity }),
  raycastCapsule: () => ({ hit: false, distance: Infinity }),
};

describe("CombatSystem", () => {
  let combat: CombatSystem;

  beforeEach(() => {
    combat = new CombatSystem(alwaysHitRaycast);
  });

  describe("processShot - target validation", () => {
    test("returns null when historical target is dead", () => {
      const shooter = createPlayerState(0);
      const current = createPlayerState(1);
      const historical = createPlayerState(1, { lifeState: LIFE_DEAD });

      const result = combat.processShot(
        MOCK_ORIGIN,
        MOCK_DIRECTION,
        shooter,
        current,
        historical,
        1,
        25,
        100
      );
      expect(result).toBeNull();
    });

    test("returns null when current target is already dead (double-kill prevention)", () => {
      const shooter = createPlayerState(0);
      const current = createPlayerState(1, { lifeState: LIFE_DEAD, health: 0 });
      const historical = createPlayerState(1); // Was alive historically

      const result = combat.processShot(
        MOCK_ORIGIN,
        MOCK_DIRECTION,
        shooter,
        current,
        historical,
        1,
        25,
        100
      );
      expect(result).toBeNull();
      expect(shooter.kills).toBe(0); // No kill registered
    });
  });

  describe("processShot - hit detection", () => {
    test("applies damage on hit", () => {
      const shooter = createPlayerState(0);
      const current = createPlayerState(1);
      const historical = createPlayerState(1);

      const result = combat.processShot(
        MOCK_ORIGIN,
        MOCK_DIRECTION,
        shooter,
        current,
        historical,
        1,
        25,
        100
      );

      expect(result).not.toBeNull();
      expect(result!.hit).toBe(true);
      expect(result!.damage).toBe(25);
      expect(result!.killed).toBe(false);
      expect(current.health).toBe(75);
    });

    test("returns null when shot misses (world geometry blocks)", () => {
      const missyCombat = new CombatSystem(alwaysMissRaycast);
      const shooter = createPlayerState(0);
      const current = createPlayerState(1);
      const historical = createPlayerState(1);

      const result = missyCombat.processShot(
        MOCK_ORIGIN,
        MOCK_DIRECTION,
        shooter,
        current,
        historical,
        1,
        25,
        100
      );
      expect(result).toBeNull();
      expect(current.health).toBe(100); // No damage
    });

    test("returns null when shot doesn't hit player", () => {
      const noHitCombat = new CombatSystem(playerMissRaycast);
      const shooter = createPlayerState(0);
      const current = createPlayerState(1);
      const historical = createPlayerState(1);

      const result = noHitCombat.processShot(
        MOCK_ORIGIN,
        MOCK_DIRECTION,
        shooter,
        current,
        historical,
        1,
        25,
        100
      );
      expect(result).toBeNull();
      expect(current.health).toBe(100); // No damage
    });

    test("returns null when outside maxRange", () => {
      let rangeProvided = 0;
      const rangeCheckRaycast: RaycastProvider = {
        raycastWorld: (_, __, maxDist) => {
          rangeProvided = maxDist;
          return { hit: false, distance: maxDist };
        },
        raycastCapsule: (_, __, ___, ____, _____, maxDist) => {
          rangeProvided = maxDist;
          if (maxDist >= 50) {
            return { hit: true, distance: 50 };
          }
          return { hit: false, distance: maxDist };
        },
      };
      const rangeCombat = new CombatSystem(rangeCheckRaycast);
      const shooter = createPlayerState(0);
      const current = createPlayerState(1);
      const historical = createPlayerState(1);

      // Range is 20, but hit is at 50
      const result = rangeCombat.processShot(
        MOCK_ORIGIN,
        MOCK_DIRECTION,
        shooter,
        current,
        historical,
        1,
        25,
        20
      );
      expect(result).toBeNull();
      expect(rangeProvided).toBe(20);
    });
  });

  describe("processShot - kill registration", () => {
    test("registers kill when health reaches zero", () => {
      const shooter = createPlayerState(0);
      const current = createPlayerState(1, { health: 25 });
      const historical = createPlayerState(1);

      const result = combat.processShot(
        MOCK_ORIGIN,
        MOCK_DIRECTION,
        shooter,
        current,
        historical,
        1,
        100,
        100
      );

      expect(result!.killed).toBe(true);
      expect(current.health).toBe(0);
      expect(current.lifeState).toBe(LIFE_DEAD);
      expect(shooter.kills).toBe(1);
      expect(current.deaths).toBe(1);
    });

    test("registers kill when health would go negative", () => {
      const shooter = createPlayerState(0);
      const current = createPlayerState(1, { health: 10 });
      const historical = createPlayerState(1);

      const result = combat.processShot(
        MOCK_ORIGIN,
        MOCK_DIRECTION,
        shooter,
        current,
        historical,
        1,
        100,
        100
      );

      expect(result!.killed).toBe(true);
      expect(current.health).toBe(0); // Clamped to 0
      expect(current.lifeState).toBe(LIFE_DEAD);
    });

    test("prevents double-kill on rapid fire", () => {
      const shooter = createPlayerState(0);
      const current = createPlayerState(1, { health: 50 });
      const historical = createPlayerState(1);

      // First shot kills
      const result1 = combat.processShot(
        MOCK_ORIGIN,
        MOCK_DIRECTION,
        shooter,
        current,
        historical,
        1,
        100,
        100
      );
      expect(result1!.killed).toBe(true);
      expect(shooter.kills).toBe(1);

      // Second shot on already-dead target
      const result2 = combat.processShot(
        MOCK_ORIGIN,
        MOCK_DIRECTION,
        shooter,
        current,
        historical,
        1,
        100,
        100
      );
      expect(result2).toBeNull();
      expect(shooter.kills).toBe(1); // Still 1, not 2
    });
  });

  describe("processShot - shotgun specific", () => {
    test("multiple pellet hits work correctly", () => {
      const shooter = createPlayerState(0);
      const current = createPlayerState(1);
      const historical = createPlayerState(1);

      // Simulate 4 pellets hitting
      for (let i = 0; i < 4; i++) {
        if (current.lifeState === LIFE_ALIVE) {
          combat.processShot(MOCK_ORIGIN, MOCK_DIRECTION, shooter, current, historical, 1, 12, 20);
        }
      }

      expect(current.health).toBe(100 - 4 * 12);
      expect(current.lifeState).toBe(LIFE_ALIVE);
    });

    test("shotgun kill with multiple pellets", () => {
      const shooter = createPlayerState(0);
      const current = createPlayerState(1, { health: 30 });
      const historical = createPlayerState(1);

      // Hits 1-2 bring health to 6. Hit 3 kills. Hit 4 ignored.
      for (let i = 0; i < 4; i++) {
        combat.processShot(MOCK_ORIGIN, MOCK_DIRECTION, shooter, current, historical, 1, 12, 20);
      }

      expect(current.health).toBe(0);
      expect(current.lifeState).toBe(LIFE_DEAD);
      expect(shooter.kills).toBe(1);
    });
  });

  describe("processShot - return value", () => {
    test("includes correct targetSlot in result", () => {
      const shooter = createPlayerState(0);
      const current = createPlayerState(1);
      const historical = createPlayerState(1);

      const result = combat.processShot(
        MOCK_ORIGIN,
        MOCK_DIRECTION,
        shooter,
        current,
        historical,
        1,
        25,
        100
      );
      expect(result!.targetSlot).toBe(1);

      // Test with slot 0 as target
      const shooter2 = createPlayerState(1);
      const current2 = createPlayerState(0);
      const historical2 = createPlayerState(0);
      const result2 = combat.processShot(
        MOCK_ORIGIN,
        MOCK_DIRECTION,
        shooter2,
        current2,
        historical2,
        0,
        25,
        100
      );
      expect(result2!.targetSlot).toBe(0);
    });
  });
});
