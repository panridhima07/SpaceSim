import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../types';
import { orbitTimes } from './orbitTimes';

const MU = 3.986004418e14;
const RE = 6378137;

// Planar elliptic orbit with periapsis on +x, perigee/apogee radii rp, ra.
function ellipse(rp: number, ra: number) {
  const a = (rp + ra) / 2;
  const period = 2 * Math.PI * Math.sqrt((a * a * a) / MU);
  const vp = Math.sqrt(MU * (2 / rp - 1 / a));
  const va = Math.sqrt(MU * (2 / ra - 1 / a));
  return { a, period, vp, va };
}

describe('orbitTimes', () => {
  it('circular LEO has the textbook period and no apsis times', () => {
    const r = 6778137;
    const res = orbitTimes([r, 0, 0], [0, Math.sqrt(MU / r), 0], MU);
    expect(Math.abs(res.periodS! - 5553.6)).toBeLessThan(0.5);
    expect(res.timeToApoapsisS).toBeNull();
    expect(res.timeToPeriapsisS).toBeNull();
  });

  it('starting at periapsis, apoapsis is half a period away', () => {
    const { period, vp } = ellipse(RE + 300e3, RE + 35786e3);
    const res = orbitTimes([RE + 300e3, 0, 0], [0, vp, 0], MU);
    expect(res.periodS!).toBeCloseTo(period, 3);
    expect(res.timeToApoapsisS!).toBeCloseTo(period / 2, 2);
    expect(res.timeToPeriapsisS!).toBeLessThan(1e-3);
  });

  it('1 s after apoapsis, periapsis is half a period minus 1 s away', () => {
    const rp = RE + 300e3;
    const ra = RE + 20000e3;
    const { period, va } = ellipse(rp, ra);
    // Apoapsis on -x moving in -y (counter-clockwise); step 1 s with a fine integrator.
    let r: Vec3 = [-ra, 0, 0];
    let v: Vec3 = [0, -va, 0];
    const h = 0.01;
    const acc = (p: Vec3): Vec3 => {
      const d = Math.hypot(p[0], p[1], p[2]);
      const k = -MU / (d * d * d);
      return [p[0] * k, p[1] * k, p[2] * k];
    };
    for (let i = 0; i < 100; i++) {
      // RK4
      const a1 = acc(r);
      const r2: Vec3 = [r[0] + v[0] * h / 2, r[1] + v[1] * h / 2, r[2] + v[2] * h / 2];
      const v2: Vec3 = [v[0] + a1[0] * h / 2, v[1] + a1[1] * h / 2, v[2] + a1[2] * h / 2];
      const a2 = acc(r2);
      const r3: Vec3 = [r[0] + v2[0] * h / 2, r[1] + v2[1] * h / 2, r[2] + v2[2] * h / 2];
      const v3: Vec3 = [v[0] + a2[0] * h / 2, v[1] + a2[1] * h / 2, v[2] + a2[2] * h / 2];
      const a3 = acc(r3);
      const r4: Vec3 = [r[0] + v3[0] * h, r[1] + v3[1] * h, r[2] + v3[2] * h];
      const v4: Vec3 = [v[0] + a3[0] * h, v[1] + a3[1] * h, v[2] + a3[2] * h];
      const a4 = acc(r4);
      r = [
        r[0] + (h / 6) * (v[0] + 2 * v2[0] + 2 * v3[0] + v4[0]),
        r[1] + (h / 6) * (v[1] + 2 * v2[1] + 2 * v3[1] + v4[1]),
        r[2] + (h / 6) * (v[2] + 2 * v2[2] + 2 * v3[2] + v4[2]),
      ];
      v = [
        v[0] + (h / 6) * (a1[0] + 2 * a2[0] + 2 * a3[0] + a4[0]),
        v[1] + (h / 6) * (a1[1] + 2 * a2[1] + 2 * a3[1] + a4[1]),
        v[2] + (h / 6) * (a1[2] + 2 * a2[2] + 2 * a3[2] + a4[2]),
      ];
    }
    const res = orbitTimes(r, v, MU);
    expect(Math.abs(res.timeToPeriapsisS! - (period / 2 - 1))).toBeLessThan(0.05);
    expect(Math.abs(res.timeToApoapsisS! - (period - 1))).toBeLessThan(0.05);
  });

  it('hyperbolic outbound gives nulls', () => {
    const r = RE + 500e3;
    const vEsc = Math.sqrt((2 * MU) / r);
    const res = orbitTimes([r, 0, 0], [vEsc * 1.2 * 0.6, vEsc * 1.2 * 0.8, 0], MU);
    expect(res.timeToApoapsisS).toBeNull();
    expect(res.timeToPeriapsisS).toBeNull();
    expect(res.periodS).toBeNull();
  });

  it('hyperbolic inbound gives time to periapsis only', () => {
    const r = 3 * RE;
    const vEsc = Math.sqrt((2 * MU) / r);
    const res = orbitTimes([r, 0, 0], [-vEsc * 0.9, vEsc * 0.5, 0], MU);
    expect(res.timeToPeriapsisS!).toBeGreaterThan(0);
    expect(res.timeToApoapsisS).toBeNull();
    expect(res.periodS).toBeNull();
  });

  it('non-finite input gives nulls', () => {
    const res = orbitTimes([NaN, 0, 0], [0, 7000, 0], MU);
    expect(res).toEqual({ timeToApoapsisS: null, timeToPeriapsisS: null, periodS: null });
    expect(orbitTimes([7e6, 0, 0], [0, Infinity, 0], MU).periodS).toBeNull();
  });

  it('a suborbital arc still reports time to apoapsis while climbing', () => {
    // 100 km up, climbing at 1 km/s with 2 km/s sideways: periapsis is underground.
    const r: Vec3 = [RE + 100e3, 0, 0];
    const v: Vec3 = [1000, 2000, 0];
    const res = orbitTimes(r, v, MU);
    expect(res.timeToApoapsisS!).toBeGreaterThan(0);
    expect(res.timeToApoapsisS!).toBeLessThan(res.periodS! / 2);
    // Periapsis is on the far side of the arc, later than apoapsis.
    expect(res.timeToPeriapsisS!).toBeGreaterThan(res.timeToApoapsisS!);
  });
});
