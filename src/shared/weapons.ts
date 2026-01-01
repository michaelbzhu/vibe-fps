/**
 * Weapon system - centralized weapon definitions, types, and stats
 */

// Weapon IDs
export const WEAPON_PISTOL = 0;
export const WEAPON_RIFLE = 1;
export const WEAPON_SHOTGUN = 2;

// Weapon type - valid weapon indices
export type WeaponType = typeof WEAPON_PISTOL | typeof WEAPON_RIFLE | typeof WEAPON_SHOTGUN;

// All available weapons for iteration/validation
export const ALL_WEAPONS = [WEAPON_PISTOL, WEAPON_RIFLE, WEAPON_SHOTGUN] as const;

// Weapon stats - indexed by weapon ID
export const WEAPON_DAMAGE = {
  [WEAPON_PISTOL]: 25,
  [WEAPON_RIFLE]: 34,
  [WEAPON_SHOTGUN]: 12, // Damage per pellet
} as const;

export const WEAPON_FIRE_RATE_MS = {
  [WEAPON_PISTOL]: 400,
  [WEAPON_RIFLE]: 150,
  [WEAPON_SHOTGUN]: 800,
} as const;

export const WEAPON_MAX_AMMO = {
  [WEAPON_PISTOL]: 12,
  [WEAPON_RIFLE]: 30,
  [WEAPON_SHOTGUN]: 5,
} as const;

export const WEAPON_RELOAD_TIME_MS = {
  [WEAPON_PISTOL]: 1500,
  [WEAPON_RIFLE]: 2500,
  [WEAPON_SHOTGUN]: 3000,
} as const;

export const WEAPON_PELLETS = {
  [WEAPON_PISTOL]: 1,
  [WEAPON_RIFLE]: 1,
  [WEAPON_SHOTGUN]: 8,
} as const;

export const WEAPON_SPREAD = {
  [WEAPON_PISTOL]: 0.02,
  [WEAPON_RIFLE]: 0.01,
  [WEAPON_SHOTGUN]: 0.15,
} as const;

export const WEAPON_RANGE = {
  [WEAPON_PISTOL]: 100,
  [WEAPON_RIFLE]: 150,
  [WEAPON_SHOTGUN]: 20,
} as const;
