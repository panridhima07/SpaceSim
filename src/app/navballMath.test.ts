import { describe, it, expect } from 'vitest';
import { navballAttitude, wrap180, wrap360, type NavballInput, type Vec3 } from './navballMath';

// Local frame: x = east, y = north, z = up.
const UP: Vec3 = [0, 0, 1], NORTH: Vec3 = [0, 1, 0], EAST: Vec3 = [1, 0, 0];

const make = (over: Partial<NavballInput>): NavballInput => ({
  nose: NORTH, rollUp: UP, up: UP, north: NORTH, velocity: null, ...over,
});

describe('navballAttitude', () => {
  it('nose along local up is pitch 90, and keeps the last heading', () => {
    const a = navballAttitude(make({ nose: UP, rollUp: NORTH, lastHeadingDeg: 123 }));
    expect(a.pitchDeg).toBeCloseTo(90, 6);
    expect(a.headingDeg).toBeCloseTo(123, 6);
    expect(navballAttitude(make({ nose: UP, rollUp: NORTH })).headingDeg).toBe(0);
  });

  it('nose north on the horizon is pitch 0 heading 0; east is heading 90', () => {
    const n = navballAttitude(make({ nose: NORTH }));
    expect(n.pitchDeg).toBeCloseTo(0, 6);
    expect(n.headingDeg).toBeCloseTo(0, 6);
    const e = navballAttitude(make({ nose: EAST }));
    expect(e.pitchDeg).toBeCloseTo(0, 6);
    expect(e.headingDeg).toBeCloseTo(90, 6);
    expect(navballAttitude(make({ nose: [-1, 0, 0] })).headingDeg).toBeCloseTo(270, 6);
  });

  it('reads a climbing nose at 34 degrees', () => {
    const t = (34 * Math.PI) / 180;
    const a = navballAttitude(make({ nose: [0, Math.cos(t), Math.sin(t)], rollUp: [0, -Math.sin(t), Math.cos(t)] }));
    expect(a.pitchDeg).toBeCloseTo(34, 6);
    expect(a.rollDeg).toBeCloseTo(0, 6);
  });

  it('puts prograde and retrograde at the velocity and its opposite', () => {
    const a = navballAttitude(make({ nose: EAST, velocity: [250, 0, 0] }));
    expect(a.prograde!.headingDeg).toBeCloseTo(90, 6);
    expect(a.prograde!.pitchDeg).toBeCloseTo(0, 6);
    expect(a.retrograde!.headingDeg).toBeCloseTo(270, 6);
    expect(a.retrograde!.pitchDeg).toBeCloseTo(0, 6);
    const climb = navballAttitude(make({ velocity: [0, 0, 100] }));
    expect(climb.prograde!.pitchDeg).toBeCloseTo(90, 6);
    expect(climb.retrograde!.pitchDeg).toBeCloseTo(-90, 6);
  });

  it('shows no markers without velocity', () => {
    for (const velocity of [null, [0, 0, 0] as Vec3]) {
      const a = navballAttitude(make({ velocity }));
      expect(a.prograde).toBeNull();
      expect(a.retrograde).toBeNull();
    }
  });

  it('measures roll about the nose', () => {
    // Nose north, belly pointing east: rolled a quarter turn.
    expect(Math.abs(navballAttitude(make({ rollUp: EAST })).rollDeg)).toBeCloseTo(90, 6);
    expect(Math.abs(navballAttitude(make({ rollUp: [0, 0, -1] })).rollDeg)).toBeCloseTo(180, 6);
    expect(navballAttitude(make({ rollUp: EAST })).rollDeg).toBeCloseTo(-navballAttitude(make({ rollUp: [-1, 0, 0] })).rollDeg, 6);
  });

  it('does not throw on bad input', () => {
    const bad = [NaN, 0, Infinity] as unknown as Vec3;
    for (const input of [
      make({ nose: bad }), make({ up: bad }), make({ north: bad }), make({ rollUp: bad }),
      make({ velocity: bad }), make({ nose: [0, 0, 0] }), make({ north: UP }),
      make({ lastHeadingDeg: NaN }),
    ]) {
      const a = navballAttitude(input);
      for (const x of [a.pitchDeg, a.headingDeg, a.rollDeg]) expect(Number.isFinite(x)).toBe(true);
    }
    expect(navballAttitude(make({ velocity: bad })).prograde).toBeNull();
  });
});

describe('angle wrapping', () => {
  it('wraps into range', () => {
    expect(wrap360(-90)).toBe(270);
    expect(wrap360(450)).toBe(90);
    expect(wrap180(270)).toBe(-90);
    expect(wrap180(180)).toBe(180);
  });
});
