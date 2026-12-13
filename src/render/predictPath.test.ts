import { describe, expect, it } from 'vitest';
import { predictPath, type V3 } from './predictPath';

const MU = 3.986004418e14;
const R = 6_371_000;
const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const circ = (r: number): number => Math.sqrt(MU / r);

describe('predictPath', () => {
  it('circular 400 km orbit is closed with constant radius', () => {
    const r0 = R + 400_000;
    const pos: V3 = [r0, 0, 0];
    const out = predictPath(pos, [0, circ(r0), 0]);
    expect(out.closed).toBe(true);
    expect(len([out.points[0][0] - pos[0], out.points[0][1] - pos[1], out.points[0][2] - pos[2]])).toBeLessThan(1e-3);
    for (const q of out.points) expect(Math.abs(len(q) - r0) / r0).toBeLessThan(1e-6);
    const last = out.points[out.points.length - 1];
    expect(len([last[0] - pos[0], last[1] - pos[1], last[2] - pos[2]])).toBeLessThan(1);
  });

  it('elliptical 200 x 36000 km from perigee', () => {
    const rp = R + 200_000;
    const ra = R + 36_000_000;
    const a = (rp + ra) / 2;
    const vp = Math.sqrt(MU * (2 / rp - 1 / a));
    const out = predictPath([0, rp, 0], [vp, 0, 0]);
    expect(out.closed).toBe(true);
    expect(Math.abs(out.apoapsisAltitude! - 36_000_000)).toBeLessThan(1000);
    expect(Math.abs(out.periapsisAltitude! - 200_000)).toBeLessThan(1000);
    expect(Math.abs(len(out.apoapsis!) - ra)).toBeLessThan(1000);
    expect(Math.abs(len(out.periapsis!) - rp)).toBeLessThan(1000);
  });

  const lob = (radial: number): PredictedPath2 => predictPath([R + 100_000, 0, 0], [radial, 3000, 0]);
  type PredictedPath2 = ReturnType<typeof predictPath>;

  it('suborbital lob ends on the surface and has an apoapsis ahead', () => {
    const out = lob(2000);
    expect(out.closed).toBe(false);
    expect(out.points.length).toBeLessThanOrEqual(182);
    expect(Math.abs(len(out.points[out.points.length - 1]) - R)).toBeLessThan(100);
    for (const q of out.points) expect(len(q)).toBeGreaterThanOrEqual(R - 100);
    expect(out.apoapsis).not.toBeNull();
    expect(out.apoapsisAltitude!).toBeGreaterThan(100_000);
  });

  it('same lob descending has no apoapsis', () => {
    const out = lob(-2000);
    expect(out.closed).toBe(false);
    expect(out.apoapsis).toBeNull();
    expect(out.points.length).toBeGreaterThan(1);
    expect(Math.abs(len(out.points[out.points.length - 1]) - R)).toBeLessThan(100);
  });

  it('on the pad at rest does not throw or produce NaN', () => {
    const out = predictPath([R, 0, 0], [0, 400, 0]);
    expect(out.points.length).toBeLessThanOrEqual(182);
    for (const q of out.points) for (const c of q) expect(Number.isFinite(c)).toBe(true);
  });

  it('degenerate inputs give an empty result', () => {
    expect(predictPath([0, 0, 0], [1, 2, 3]).points).toEqual([]);
    expect(predictPath([R, 0, 0], [0, 0, 0]).points).toEqual([]);
    expect(predictPath([R, 0, 0], [5000, 0, 0]).points).toEqual([]);
    expect(predictPath([NaN, 0, 0], [0, 7000, 0]).points).toEqual([]);
    expect(predictPath([R + 400_000, 0, 0], [0, 12_000, 0], { maxRadius: 0 }).points.length).toBeGreaterThan(1);
  });

  it('12 km/s tangential at 300 km escapes with an outgoing branch', () => {
    const out = predictPath([R + 300_000, 0, 0], [0, 12_000, 0]);
    expect(out.escapes).toBe(true);
    expect(out.closed).toBe(false);
    expect(out.apoapsis).toBeNull();
    expect(out.apoapsisAltitude).toBeNull();
    expect(out.points.length).toBeGreaterThan(10);
    expect(out.points.length).toBeLessThanOrEqual(182);
    for (const q of out.points) for (const c of q) expect(Number.isFinite(c)).toBe(true);
    for (let i = 1; i < out.points.length; i++) expect(len(out.points[i])).toBeGreaterThan(len(out.points[i - 1]));
    const lastR = len(out.points[out.points.length - 1]);
    expect(Math.abs(lastR - 10 * R) / (10 * R)).toBeLessThan(1e-6);
    expect(out.periapsis).not.toBeNull();
    expect(out.periapsisAltitude!).toBeCloseTo(300_000, -2);
  });

  it('respects a custom maxRadius', () => {
    const out = predictPath([R + 300_000, 0, 0], [0, 12_000, 0], { maxRadius: 3 * R });
    expect(Math.abs(len(out.points[out.points.length - 1]) - 3 * R)).toBeLessThan(10);
  });

  it('near-parabolic paths stay finite', () => {
    const r0 = R + 300_000;
    const vEsc = Math.sqrt((2 * MU) / r0);
    for (const f of [1 - 1e-9, 1, 1 + 1e-9, 1 + 1e-7]) {
      const out = predictPath([r0, 0, 0], [0, vEsc * f, 0]);
      expect(out.points.length).toBeGreaterThan(1);
      expect(out.points.length).toBeLessThanOrEqual(182);
      for (const q of out.points) for (const c of q) expect(Number.isFinite(c)).toBe(true);
    }
    expect(predictPath([r0, 0, 0], [0, vEsc, 0]).escapes).toBe(true);
  });

  it('inbound hyperbola aimed at the planet ends on the surface', () => {
    const out = predictPath([R + 2_000_000, 0, 0], [-11_000, 1500, 0]);
    expect(out.escapes).toBe(true);
    expect(out.periapsis).toBeNull();
    expect(Math.abs(len(out.points[out.points.length - 1]) - R)).toBeLessThan(100);
    for (const q of out.points) expect(len(q)).toBeGreaterThanOrEqual(R - 100);
  });

  it('elliptical results do not escape', () => {
    expect(predictPath([R + 400_000, 0, 0], [0, circ(R + 400_000), 0]).escapes).toBe(false);
    expect(lob(2000).escapes).toBe(false);
  });

  it('inclined orbit in arbitrary axes stays in its plane and matches the conic', () => {
    const r0 = R + 600_000;
    const pos: V3 = [0.48 * r0, 0.6 * r0, Math.sqrt(1 - 0.48 ** 2 - 0.6 ** 2) * r0];
    // velocity perpendicular to pos along an arbitrary direction, slightly elliptical
    const d: V3 = [0.3, -0.5, 0.2];
    const pr = (pos[0] * d[0] + pos[1] * d[1] + pos[2] * d[2]) / (r0 * r0);
    const t: V3 = [d[0] - pr * pos[0], d[1] - pr * pos[1], d[2] - pr * pos[2]];
    const tl = len(t);
    const speed = 1.05 * circ(r0);
    const vel: V3 = [(t[0] / tl) * speed, (t[1] / tl) * speed, (t[2] / tl) * speed];
    const out = predictPath(pos, vel);
    expect(out.closed).toBe(true);
    const h: V3 = [
      pos[1] * vel[2] - pos[2] * vel[1],
      pos[2] * vel[0] - pos[0] * vel[2],
      pos[0] * vel[1] - pos[1] * vel[0],
    ];
    const hl = len(h);
    for (const q of out.points) {
      expect(Math.abs((q[0] * h[0] + q[1] * h[1] + q[2] * h[2]) / hl)).toBeLessThan(1);
    }
    // conic check: r(nu) = p / (1 + e cos nu) with p = h^2/mu, e from the apsides
    const rpv = len(out.periapsis!);
    const rav = len(out.apoapsis!);
    const p = (2 * rpv * rav) / (rpv + rav);
    expect(Math.abs(p - (hl * hl) / MU) / p).toBeLessThan(1e-9);
    const e = (rav - rpv) / (rav + rpv);
    const pHat = out.periapsis!.map((c) => c / rpv) as V3;
    for (const q of out.points) {
      const rr = len(q);
      const cosNu = (q[0] * pHat[0] + q[1] * pHat[1] + q[2] * pHat[2]) / rr;
      expect(Math.abs(rr - p / (1 + e * cosNu)) / rr).toBeLessThan(1e-9);
    }
  });
});
