import type { Vec3 } from "./types";

// Vector3 operations
export function vec3(x = 0, y = 0, z = 0): Vec3 {
  return { x, y, z };
}

export function vec3Add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function vec3Sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function vec3Scale(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

export function vec3Length(v: Vec3): number {
  return Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
}

export function vec3LengthSq(v: Vec3): number {
  return v.x * v.x + v.y * v.y + v.z * v.z;
}

export function vec3Normalize(v: Vec3): Vec3 {
  const len = vec3Length(v);
  if (len === 0) return vec3();
  return vec3Scale(v, 1 / len);
}

export function vec3Dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function vec3Cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function vec3Lerp(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  };
}

export function vec3Copy(v: Vec3): Vec3 {
  return { x: v.x, y: v.y, z: v.z };
}

export function vec3Equals(a: Vec3, b: Vec3, epsilon = 0.0001): boolean {
  return (
    Math.abs(a.x - b.x) < epsilon && Math.abs(a.y - b.y) < epsilon && Math.abs(a.z - b.z) < epsilon
  );
}

// Angle utilities
export function normalizeAngle(angle: number): number {
  const TWO_PI = Math.PI * 2;
  angle = angle % TWO_PI;
  if (angle < 0) angle += TWO_PI;
  return angle;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpAngle(a: number, b: number, t: number): number {
  const diff = normalizeAngle(b - a);
  const shortDiff = diff > Math.PI ? diff - Math.PI * 2 : diff;
  return normalizeAngle(a + shortDiff * t);
}

// Quantization for network protocol
export function metersToI16Cm(meters: number): number {
  return Math.round(clamp(meters * 100, -32768, 32767));
}

export function i16CmToMeters(cm: number): number {
  return cm / 100;
}

export function mpsToI16Cms(mps: number): number {
  return Math.round(clamp(mps * 100, -32768, 32767));
}

export function i16CmsToMps(cms: number): number {
  return cms / 100;
}

export function radToU16Yaw(rad: number): number {
  const normalized = normalizeAngle(rad);
  return Math.round((normalized / (Math.PI * 2)) * 65536) & 0xffff;
}

export function u16YawToRad(yaw: number): number {
  return (yaw / 65536) * Math.PI * 2;
}

export function radToI16Pitch(rad: number): number {
  const clamped = clamp(rad / (Math.PI / 2), -1, 1);
  return Math.round(clamped * 32767);
}

export function i16PitchToRad(pitch: number): number {
  return clamp(pitch / 32767, -1, 1) * (Math.PI / 2);
}

// Wrap-safe sequence comparison
export function seqGreaterThan(a: number, b: number): boolean {
  // Handles wrap-around for 16-bit sequence numbers
  const diff = (((a - b) & 0xffff) << 16) >> 16; // Sign extend
  return diff > 0;
}

export function seqLessThanOrEqual(a: number, b: number): boolean {
  return !seqGreaterThan(a, b);
}
