import { describe, expect, it } from 'vitest';
import { G0, MU_M, R_MOON, cross, norm, unit, type LanderSpec } from './core';
import { RE } from '../mission/engine';
import { brakeDistance, eclToEq, orbitAbout, vikramSpec } from './cruise';

const DEG = Math.PI / 180;
const rel = (a: number, b: number): number => Math.abs(a - b) / Math.abs(b);

// cruise.ts keeps the Earth gravitational parameter private (MU_E), so it is recovered here from
// orbitAbout itself. For a state at r with velocity perpendicular to r, the eccentricity is
// |v^2 r / mu - 1|, so the apsis gap (apo - peri) is zero exactly at the circular speed
// sqrt(mu / r) and grows on either side. Ternary search on that gap finds the speed; mu = v^2 r.
function earthMuFromCircular(): number {
  const r = RE + 400e3;
  const gap = (v: number): number => {
    const o = orbitAbout([r, 0, 0], [0, v, 0], 'earth');
    return o.apo - o.peri;
  };
  let lo = 6000, hi = 9000;
  for (let i = 0; i < 200; i++) {
    const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3;
    if (gap(m1) < gap(m2)) hi = m2;
    else lo = m1;
  }
  const vc = (lo + hi) / 2;
  return vc * vc * r;
}
const MU_EARTH = earthMuFromCircular();

describe('eclToEq', () => {
  it('leaves the x axis unchanged at any epoch', () => {
    for (const jd of [2451545, 2460000, 2470000]) {
      expect(eclToEq([1, 0, 0], jd)).toEqual([1, 0, 0]);
      const out = eclToEq([5, 0, 0], jd);
      expect(out[0]).toBeCloseTo(5, 12);
      expect(out[1]).toBeCloseTo(0, 12);
      expect(out[2]).toBeCloseTo(0, 12);
    }
  });

  it('preserves vector length', () => {
    const p = [0.3, -1.2, 2.5];
    const q = eclToEq(p, 2460000);
    expect(norm(q)).toBeCloseTo(norm(p), 12);
  });

  it('tilts the ecliptic pole by an obliquity between 23.3 and 23.6 degrees near JD 2460000', () => {
    const z = eclToEq([0, 0, 1], 2460000)[2];
    const obliquityDeg = Math.acos(z) / DEG;
    expect(obliquityDeg).toBeGreaterThan(23.3);
    expect(obliquityDeg).toBeLessThan(23.6);
  });

  it('maps the pole to cos(obliquity) at J2000 with the IAU 2000 value 23.439291 degrees', () => {
    const q = eclToEq([0, 0, 1], 2451545);
    expect(q[2]).toBeCloseTo(Math.cos(23.439291 * DEG), 12);
    expect(q[1]).toBeCloseTo(-Math.sin(23.439291 * DEG), 12);
  });

  it('keeps two orthogonal vectors orthogonal', () => {
    const a = [1, 2, 3], b = [2, -1, 0];
    const dotBefore = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    expect(dotBefore).toBe(0);
    const qa = eclToEq(a, 2460000), qb = eclToEq(b, 2460000);
    const dotAfter = qa[0] * qb[0] + qa[1] * qb[1] + qa[2] * qb[2];
    expect(Math.abs(dotAfter)).toBeLessThan(1e-12);
  });
});

describe('orbitAbout', () => {
  it('gives peri equal to apo for a circular Earth orbit, at the altitude r - RE', () => {
    const r = RE + 400e3;
    const v = Math.sqrt(MU_EARTH / r);
    const o = orbitAbout([r, 0, 0], [0, v, 0], 'earth');
    expect(rel(o.peri, 400e3)).toBeLessThan(1e-6);
    expect(rel(o.apo, 400e3)).toBeLessThan(1e-6);
    expect(rel(o.peri, o.apo)).toBeLessThan(1e-6);
  });

  it('gives peri equal to apo for a circular lunar orbit using the module Moon GM', () => {
    const r = R_MOON + 100e3;
    const v = Math.sqrt(MU_M / r);
    const o = orbitAbout([r, 0, 0], [0, v, 0], 'moon');
    expect(rel(o.peri, 100e3)).toBeLessThan(1e-6);
    expect(rel(o.apo, 100e3)).toBeLessThan(1e-6);
  });

  it('reports an infinite apo for an escape-speed state with a finite peri', () => {
    const r = RE + 300e3;
    const vEsc = Math.sqrt((2 * MU_EARTH) / r);
    const o = orbitAbout([r, 0, 0], [0, vEsc * 1.01, 0], 'earth');
    expect(o.apo).toBe(Infinity);
    expect(Number.isFinite(o.peri)).toBe(true);
  });

  it('returns the unit normal along r x v', () => {
    const r = [7e6, 0, 0], v = [0, 7.5e3, 1e3];
    const o = orbitAbout(r, v, 'earth');
    const n = Math.hypot(7e9, 5.25e10);
    expect(norm(o.normal)).toBeCloseTo(1, 12);
    expect(o.normal[0]).toBeCloseTo(0, 12);
    expect(o.normal[1]).toBeCloseTo(-7e9 / n, 12);
    expect(o.normal[2]).toBeCloseTo(5.25e10 / n, 12);
    const expected = unit(cross(r, v));
    expect(o.normal[1]).toBeCloseTo(expected[1], 12);
  });

  it('recovers periapsis and apoapsis of an Earth ellipse built from vis-viva', () => {
    const rp = RE + 300e3, ra = RE + 3000e3;
    const vp = Math.sqrt(MU_EARTH * (2 / rp - 2 / (rp + ra)));
    const o = orbitAbout([rp, 0, 0], [0, vp, 0], 'earth');
    expect(rel(o.peri, 300e3)).toBeLessThan(1e-6);
    expect(rel(o.apo, 3000e3)).toBeLessThan(1e-6);
  });

  it('recovers periapsis and apoapsis of a lunar ellipse built from vis-viva', () => {
    const rp = R_MOON + 15e3, ra = R_MOON + 100e3;
    const vp = Math.sqrt(MU_M * (2 / rp - 2 / (rp + ra)));
    const o = orbitAbout([rp, 0, 0], [0, vp, 0], 'moon');
    expect(rel(o.peri, 15e3)).toBeLessThan(1e-6);
    expect(rel(o.apo, 100e3)).toBeLessThan(1e-6);
  });
});

describe('brakeDistance', () => {
  it('is zero at zero speed', () => {
    expect(brakeDistance(0, 2000, vikramSpec())).toBe(0);
  });

  it('matches the formula by hand for a fixed spec', () => {
    // frac * tMax = 500; 0.5 * (m + mEnd) with m = 1000 gives X = 1000 / (1000 + mEnd),
    // so d = v^2 / (2 X) = 5 * (1000 + mEnd), with mEnd = m * exp(-(v + 350) / (isp * g0)).
    const spec: LanderSpec = {
      payloadMass: 1000,
      landerProp: 500,
      engine: { tMax: 1000, minThrottle: 0.2, isp: 300, rcsTorque: 0 },
      brakeFrac: 0.5,
    };
    const mEnd = 1000 * Math.exp(-(100 + 350) / (300 * G0));
    expect(brakeDistance(100, 1000, spec)).toBeCloseTo(5 * (1000 + mEnd), 9);
  });

  it('uses 0.7 of full thrust when brakeFrac is omitted', () => {
    const base = vikramSpec();
    const withDefault: LanderSpec = { ...base, brakeFrac: undefined };
    const explicit: LanderSpec = { ...base, brakeFrac: 0.7 };
    expect(brakeDistance(300, 2000, withDefault)).toBeCloseTo(brakeDistance(300, 2000, explicit), 9);
  });

  it('scales as 1 / brakeFrac, since the propellant term does not depend on the fraction', () => {
    const base = vikramSpec();
    const half = brakeDistance(250, 2000, { ...base, brakeFrac: 0.5 });
    const full = brakeDistance(250, 2000, { ...base, brakeFrac: 1.0 });
    expect(half / full).toBeCloseTo(2, 12);
  });

  it('increases strictly with speed over 0 to 1000 m/s', () => {
    const spec = vikramSpec();
    let prev = -Infinity;
    for (let v = 0; v <= 1000; v += 50) {
      const d = brakeDistance(v, 2000, spec);
      expect(d).toBeGreaterThan(prev);
      prev = d;
    }
  });
});
