import { describe, expect, it } from 'vitest';
import { EXTRA_MOTORS } from './motorsExtra';
import motorData from './motorData.json';

const LIMITS: [string, number][] = [
  ['A', 2.5], ['B', 5], ['C', 10], ['D', 20], ['E', 40], ['F', 80], ['G', 160],
  ['H', 320], ['I', 640], ['J', 1280], ['K', 2560], ['L', 5120],
];

function classOf(impulse: number): string {
  for (const [letter, max] of LIMITS) if (impulse <= max) return letter;
  return '?';
}

function integral(curve: [number, number][]): number {
  let s = 0;
  for (let i = 0; i < curve.length - 1; i++) {
    s += ((curve[i][1] + curve[i + 1][1]) / 2) * (curve[i + 1][0] - curve[i][0]);
  }
  return s;
}

describe('EXTRA_MOTORS', () => {
  it('is not empty', () => {
    expect(EXTRA_MOTORS.length).toBeGreaterThan(0);
  });

  it('has unique designations not in the built-in list', () => {
    const builtIn = new Set((motorData as { designation: string }[]).map((m) => m.designation));
    const seen = new Set<string>();
    for (const m of EXTRA_MOTORS) {
      expect(builtIn.has(m.designation), m.designation).toBe(false);
      expect(seen.has(m.designation), m.designation).toBe(false);
      seen.add(m.designation);
    }
  });

  for (const m of EXTRA_MOTORS) {
    describe(m.designation, () => {
      it('has a valid curve', () => {
        const c = m.curve;
        expect(c.length).toBeGreaterThanOrEqual(3);
        expect(c.length).toBeLessThanOrEqual(24);
        expect(c[0][0]).toBeLessThanOrEqual(0.05);
        expect(c[c.length - 1][1]).toBe(0);
        for (let i = 1; i < c.length; i++) expect(c[i][0]).toBeGreaterThan(c[i - 1][0]);
        for (const [, f] of c) expect(f).toBeGreaterThanOrEqual(0);
        expect(m.burnTime).toBeCloseTo(c[c.length - 1][0], 6);
      });

      it('has sane masses and sizes', () => {
        expect(m.propellantMass).toBeGreaterThan(0);
        expect(m.totalMass).toBeGreaterThan(m.propellantMass);
        expect(m.diameter).toBeGreaterThan(0);
        expect(m.length).toBeGreaterThan(0);
        expect(m.approximate).toBe(false);
      });

      it('integral matches stated total impulse', () => {
        expect(Math.abs(integral(m.curve) / m.totalImpulse - 1)).toBeLessThan(0.02);
      });

      it('impulse class letter matches the designation', () => {
        expect(m.designation[0]).toBe(classOf(m.totalImpulse));
      });
    });
  }
});
