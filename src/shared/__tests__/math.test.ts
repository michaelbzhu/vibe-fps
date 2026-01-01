import { describe, expect, it } from "bun:test";
import {
  i16CmsToMps,
  i16CmToMeters,
  i16PitchToRad,
  lerpAngle,
  metersToI16Cm,
  mpsToI16Cms,
  normalizeAngle,
  radToI16Pitch,
  radToU16Yaw,
  seqGreaterThan,
  u16YawToRad,
  vec3,
  vec3Add,
  vec3Cross,
  vec3Equals,
  vec3Length,
  vec3Normalize,
  vec3Scale,
} from "../math";

describe("vec3 math utilities", () => {
  it("adds, scales, and normalizes vectors", () => {
    const a = vec3(1, 2, 3);
    const b = vec3(3, 2, 1);

    const sum = vec3Add(a, b);
    expect(sum).toEqual({ x: 4, y: 4, z: 4 });

    const scaled = vec3Scale(sum, 0.5);
    expect(scaled).toEqual({ x: 2, y: 2, z: 2 });

    const normalized = vec3Normalize(scaled);
    const expectedLen = Math.sqrt(12);
    expect(vec3Length(normalized)).toBeCloseTo(1, 6);
    expect(vec3Equals(normalized, vec3Scale(scaled, 1 / expectedLen), 1e-6)).toBeTrue();
  });

  it("returns a zero vector when normalizing the zero vector", () => {
    expect(vec3Normalize(vec3())).toEqual({ x: 0, y: 0, z: 0 });
  });

  it("computes cross products with correct handedness", () => {
    const right = vec3(1, 0, 0);
    const forward = vec3(0, 0, 1);
    const up = vec3Cross(right, forward);

    expect(up).toEqual({ x: 0, y: -1, z: 0 });
  });
});

describe("angle helpers", () => {
  it("wraps and interpolates angles across boundaries", () => {
    const wrapped = normalizeAngle(-Math.PI / 2);
    expect(wrapped).toBeCloseTo(Math.PI * 1.5, 5);

    const start = Math.PI * 1.75;
    const end = Math.PI * 0.25;
    const halfway = lerpAngle(start, end, 0.5);
    expect(halfway).toBeCloseTo(0, 5);
  });

  it("chooses the shortest path when interpolating large deltas", () => {
    // From 10 degrees to 350 degrees should rotate -20 degrees, not +340
    const start = (10 * Math.PI) / 180;
    const end = (350 * Math.PI) / 180;
    const result = lerpAngle(start, end, 0.5);

    expect(normalizeAngle(result)).toBeCloseTo(0, 5); // halfway going the short way
  });
});

describe("quantization helpers", () => {
  it("round-trips position and velocity to network integers", () => {
    expect(metersToI16Cm(1.234)).toBe(123);
    expect(i16CmToMeters(123)).toBeCloseTo(1.23, 2);

    expect(mpsToI16Cms(3.876)).toBe(388);
    expect(i16CmsToMps(388)).toBeCloseTo(3.88, 2);
  });

  it("converts yaw and pitch to packed integers and back", () => {
    const yaw = Math.PI * 1.25;
    const yawPacked = radToU16Yaw(yaw);
    expect(yawPacked).toBeGreaterThan(0);
    expect(u16YawToRad(yawPacked)).toBeCloseTo(yaw, 2);

    const pitch = Math.PI / 4;
    const pitchPacked = radToI16Pitch(pitch);
    expect(pitchPacked).toBeGreaterThan(0);
    expect(i16PitchToRad(pitchPacked)).toBeCloseTo(pitch, 2);
  });

  it("clamps extreme values to their integer limits", () => {
    expect(metersToI16Cm(400)).toBe(32767);
    expect(metersToI16Cm(-400)).toBe(-32768);

    expect(mpsToI16Cms(400)).toBe(32767);
    expect(mpsToI16Cms(-400)).toBe(-32768);

    expect(radToU16Yaw(Math.PI * 10)).toBe(radToU16Yaw(0));
    expect(radToI16Pitch(Math.PI)).toBe(32767);
    expect(radToI16Pitch(-Math.PI)).toBe(-32767);
  });
});

describe("sequence comparison", () => {
  it("compares wrapped 16-bit sequence numbers safely", () => {
    // 0x0001 should be greater than 0xffff after wrap
    expect(seqGreaterThan(0x0001, 0xffff)).toBeTrue();
    expect(seqGreaterThan(0x0001, 0x0002)).toBeFalse();
  });

  it("treats equal sequences and half-range differences as not greater", () => {
    expect(seqGreaterThan(0x1000, 0x1000)).toBeFalse();

    // Difference of 0x8000 should not count as greater due to wrap ambiguity
    expect(seqGreaterThan(0x0000, 0x8000)).toBeFalse();
    expect(seqGreaterThan(0x8000, 0x0000)).toBeFalse();
  });
});
