import type { MapData } from "./types";

export const ARENA_MAP: MapData = {
  name: "Arena",
  version: 1,
  author: "Michael Zhu",
  description: "Classic 1v1 arena with central cover and side obstacles",

  bounds: {
    min: { x: -20, y: 0, z: -20 },
    max: { x: 20, y: 10, z: 20 },
  },

  colliders: [
    {
      collider: {
        type: "aabb",
        min: { x: -20, y: -1, z: -20 },
        max: { x: 20, y: 0, z: 20 },
      },
      tag: "floor",
    },
    {
      collider: {
        type: "aabb",
        min: { x: -20, y: 0, z: -20 },
        max: { x: -19, y: 4, z: 20 },
      },
      tag: "wall-left",
    },
    {
      collider: {
        type: "aabb",
        min: { x: 19, y: 0, z: -20 },
        max: { x: 20, y: 4, z: 20 },
      },
      tag: "wall-right",
    },
    {
      collider: {
        type: "aabb",
        min: { x: -20, y: 0, z: -20 },
        max: { x: 20, y: 4, z: -19 },
      },
      tag: "wall-back",
    },
    {
      collider: {
        type: "aabb",
        min: { x: -20, y: 0, z: 19 },
        max: { x: 20, y: 4, z: 20 },
      },
      tag: "wall-front",
    },
    {
      collider: {
        type: "aabb",
        min: { x: -2, y: 0, z: -2 },
        max: { x: 2, y: 1.5, z: 2 },
      },
      tag: "center-cover",
    },
    {
      collider: {
        type: "aabb",
        min: { x: -10, y: 0, z: -1 },
        max: { x: -8, y: 1.2, z: 1 },
      },
      tag: "cover-left",
    },
    {
      collider: {
        type: "aabb",
        min: { x: 8, y: 0, z: -1 },
        max: { x: 10, y: 1.2, z: 1 },
      },
      tag: "cover-right",
    },
    {
      collider: {
        type: "ramp",
        base: { x: -6, y: 0, z: -6 },
        size: { x: 3, y: 1, z: 2 },
        direction: "x+",
      },
      tag: "ramp-left",
    },
    {
      collider: {
        type: "ramp",
        base: { x: 3, y: 0, z: -6 },
        size: { x: 3, y: 1, z: 2 },
        direction: "x-",
      },
      tag: "ramp-right",
    },
    {
      collider: {
        type: "cylinder",
        center: { x: -6, y: 0, z: 6 },
        radius: 0.8,
        height: 2.2,
      },
      tag: "pillar-left",
    },
    {
      collider: {
        type: "cylinder",
        center: { x: 6, y: 0, z: 6 },
        radius: 0.8,
        height: 2.2,
      },
      tag: "pillar-right",
    },
    {
      collider: {
        type: "cylinder",
        center: { x: 0, y: 0, z: -10 },
        radius: 1.2,
        height: 1.5,
      },
      tag: "barrel-center",
    },
    {
      collider: {
        type: "cylinder",
        center: { x: -15, y: 0, z: -15 },
        radius: 0.24,
        height: 1.8,
      },
      tag: "tree-1",
    },
    {
      collider: {
        type: "cylinder",
        center: { x: 15, y: 0, z: -15 },
        radius: 0.2,
        height: 1.5,
      },
      tag: "tree-2",
    },
    {
      collider: {
        type: "cylinder",
        center: { x: -15, y: 0, z: 15 },
        radius: 0.18,
        height: 1.35,
      },
      tag: "tree-3",
    },
    {
      collider: {
        type: "cylinder",
        center: { x: 15, y: 0, z: 15 },
        radius: 0.22,
        height: 1.65,
      },
      tag: "tree-4",
    },
    {
      collider: {
        type: "aabb",
        min: { x: -2.8, y: 0, z: 4.2 },
        max: { x: -1.2, y: 0.48, z: 5.8 },
      },
      tag: "rock-large",
    },
    {
      collider: {
        type: "aabb",
        min: { x: 2.7, y: 0, z: 7.7 },
        max: { x: 3.3, y: 0.3, z: 8.3 },
      },
      tag: "rock-small-1",
    },
    {
      collider: {
        type: "aabb",
        min: { x: -5.3, y: 0, z: -12.3 },
        max: { x: -4.7, y: 0.3, z: -11.7 },
      },
      tag: "rock-small-2",
    },
    {
      collider: {
        type: "cylinder",
        center: { x: -9, y: 0, z: 3 },
        radius: 0.4,
        height: 1,
      },
      tag: "barrel-left",
    },
    {
      collider: {
        type: "cylinder",
        center: { x: 9, y: 0, z: 3 },
        radius: 0.4,
        height: 1,
      },
      tag: "barrel-right",
    },
    {
      collider: {
        type: "aabb",
        min: { x: -4.5, y: 0, z: -15.5 },
        max: { x: -3.5, y: 1, z: -14.5 },
      },
      tag: "crate-left",
    },
    {
      collider: {
        type: "aabb",
        min: { x: 3.5, y: 0, z: -15.5 },
        max: { x: 4.5, y: 1, z: -14.5 },
      },
      tag: "crate-right",
    },
    {
      collider: {
        type: "aabb",
        min: { x: -7.4, y: 0, z: -3.2 },
        max: { x: -6.6, y: 0.3, z: -2.8 },
      },
      tag: "sandbag-left",
    },
    {
      collider: {
        type: "aabb",
        min: { x: 6.6, y: 0, z: -3.2 },
        max: { x: 7.4, y: 0.3, z: -2.8 },
      },
      tag: "sandbag-right",
    },
  ],

  spawns: [
    {
      team: 0,
      bounds: {
        min: { x: -14, y: 0, z: -2 },
        max: { x: -10, y: 0, z: 2 },
      },
      yaw: 0,
      priority: 1,
    },
    {
      team: 1,
      bounds: {
        min: { x: 10, y: 0, z: -2 },
        max: { x: 14, y: 0, z: 2 },
      },
      yaw: Math.PI,
      priority: 1,
    },
  ],

  visuals: [
    {
      model: "tree",
      position: { x: -15, y: 0, z: -15 },
      scale: 1.2,
    },
    {
      model: "tree",
      position: { x: 15, y: 0, z: -15 },
    },
    {
      model: "tree",
      position: { x: -15, y: 0, z: 15 },
      scale: 0.9,
    },
    {
      model: "tree",
      position: { x: 15, y: 0, z: 15 },
      scale: 1.1,
    },
    {
      model: "rock_large",
      position: { x: -2, y: 0, z: 5 },
      rotation: { x: 0, y: 0.5, z: 0 },
    },
    {
      model: "rock_small",
      position: { x: 3, y: 0, z: 8 },
    },
    {
      model: "rock_small",
      position: { x: -5, y: 0, z: -12 },
      rotation: { x: 0.1, y: 1.2, z: 0 },
    },
    {
      model: "bush",
      position: { x: 6, y: 0, z: -8 },
    },
    {
      model: "bush",
      position: { x: -6, y: 0, z: -8 },
    },
    {
      model: "bush",
      position: { x: 12, y: 0, z: 10 },
      scale: 1.3,
    },
    {
      model: "bush",
      position: { x: -12, y: 0, z: 10 },
      scale: 1.3,
    },
    {
      model: "barrel",
      position: { x: -9, y: 0.5, z: 3 },
    },
    {
      model: "barrel",
      position: { x: 9, y: 0.5, z: 3 },
    },
    {
      model: "crate",
      position: { x: -4, y: 0.5, z: -15 },
    },
    {
      model: "crate",
      position: { x: 4, y: 0.5, z: -15 },
    },
    {
      model: "sandbag",
      position: { x: -7, y: 0.15, z: -3 },
    },
    {
      model: "sandbag",
      position: { x: 7, y: 0.15, z: -3 },
    },
  ],

  lighting: {
    skyColor: 3521535,
    ambientIntensity: 0.6,
    sunIntensity: 1.2,
    sunPosition: { x: 20, y: 40, z: 10 },
  },
};
