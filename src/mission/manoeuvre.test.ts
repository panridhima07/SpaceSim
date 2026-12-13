import { describe, it, expect } from 'vitest';
import { MU_EARTH, R_EARTH } from '../types';
import { hohmannDv, planBurns, visVivaSpeed, type ManoeuvreInput, type PlannedBurn } from './manoeuvre';

const circ = (alt: number): ManoeuvreInput => ({
  apoapsis: alt,
  periapsis: alt,
  timeToApoapsisS: 100,
  timeToPeriapsisS: 200,
});
const find = (b: PlannedBurn[], id: PlannedBurn['id']): PlannedBurn | undefined => b.find((x) => x.id === id);

describe('hohmannDv', () => {
  it('200 km circular to GEO matches the textbook numbers', () => {
    const h = hohmannDv(R_EARTH + 200e3, R_EARTH + 35786e3);
    expect(Math.abs(h.dv1 - 2455)).toBeLessThan(10);
    expect(Math.abs(h.dv2 - 1478)).toBeLessThan(10);
    expect(h.total).toBeCloseTo(h.dv1 + h.dv2, 6);
    expect(h.transferTimeS).toBeGreaterThan(5 * 3600);
  });
});

describe('planBurns', () => {
  it('returns nothing for null or non-finite input', () => {
    expect(planBurns({ apoapsis: null, periapsis: null, timeToApoapsisS: null, timeToPeriapsisS: null })).toEqual([]);
    expect(planBurns({ apoapsis: NaN, periapsis: 100e3, timeToApoapsisS: 1, timeToPeriapsisS: 1 })).toEqual([]);
  });

  it('returns nothing below 80 km', () => {
    expect(planBurns(circ(79e3))).toEqual([]);
    expect(planBurns({ ...circ(60e3), periapsis: -3e6 })).toEqual([]);
  });

  it('circularises a 170 x 36500 km orbit at apoapsis', () => {
    const burns = planBurns({ apoapsis: 36500e3, periapsis: 170e3, timeToApoapsisS: 4000, timeToPeriapsisS: 10000 });
    const c = find(burns, 'circularise')!;
    const ra = R_EARTH + 36500e3;
    const a = (ra + R_EARTH + 170e3) / 2;
    expect(c.dv).toBeCloseTo(Math.sqrt(MU_EARTH / ra) - Math.sqrt(MU_EARTH * (2 / ra - 1 / a)), 3);
    expect(c.dv).toBeGreaterThan(1300);
    expect(c.dv).toBeLessThan(1700);
    expect(c.at).toBe('apoapsis');
    expect(c.direction).toBe('prograde');
    expect(c.timeToBurnS).toBe(4000);
    expect(c.resultPeriapsis).toBe(36500e3);
  });

  it('deorbits from 400 km circular for about 100 m/s', () => {
    const d = find(planBurns(circ(400e3)), 'deorbit')!;
    expect(Math.abs(d.dv - 100)).toBeLessThan(10);
    expect(d.direction).toBe('retrograde');
    expect(d.resultPeriapsis).toBe(50e3);
    expect(d.resultApoapsis).toBe(400e3);
  });

  it('gives a big circularise burn and no deorbit for a suborbital path', () => {
    const burns = planBurns({ apoapsis: 150e3, periapsis: -6000e3, timeToApoapsisS: 60, timeToPeriapsisS: null });
    const c = find(burns, 'circularise')!;
    expect(c.dv).toBeGreaterThan(2000);
    expect(Number.isFinite(c.dv)).toBe(true);
    expect(find(burns, 'deorbit')).toBeUndefined();
    expect(find(burns, 'raise-apoapsis')).toBeUndefined();
  });

  it('survives a periapsis below the centre of the Earth', () => {
    const burns = planBurns({ apoapsis: 150e3, periapsis: -9e6, timeToApoapsisS: null, timeToPeriapsisS: null });
    const c = find(burns, 'circularise')!;
    expect(c.dv).toBeGreaterThan(0);
    expect(c.timeToBurnS).toBeNull();
  });

  it('offers no circularise burn on an already circular orbit', () => {
    expect(find(planBurns(circ(300e3)), 'circularise')).toBeUndefined();
  });

  it('LVM3 targets from a 170 km circular orbit give a raise-apoapsis burn of about 2.4 km/s', () => {
    const burns = planBurns({ ...circ(170e3), targetApoapsis: 170e3 + 36330e3, targetPeriapsis: 170e3 });
    const r = find(burns, 'raise-apoapsis')!;
    expect(r.dv).toBeGreaterThan(2300);
    expect(r.dv).toBeLessThan(2500);
    expect(r.at).toBe('periapsis');
    expect(r.timeToBurnS).toBe(200);
    expect(find(burns, 'raise-periapsis')).toBeUndefined();
  });

  it('raises periapsis to the target and skips it when it duplicates circularise', () => {
    const input: ManoeuvreInput = {
      apoapsis: 500e3,
      periapsis: 150e3,
      timeToApoapsisS: 10,
      timeToPeriapsisS: 20,
      targetPeriapsis: 400e3,
    };
    const r = find(planBurns(input), 'raise-periapsis')!;
    expect(r.resultPeriapsis).toBe(400e3);
    expect(r.dv).toBeGreaterThan(0);
    const dup = planBurns({ ...input, targetPeriapsis: 500e3 });
    expect(find(dup, 'circularise')).toBeDefined();
    expect(find(dup, 'raise-periapsis')).toBeUndefined();
  });

  it('orders circularise, raise-periapsis, raise-apoapsis, deorbit', () => {
    const burns = planBurns({
      apoapsis: 600e3,
      periapsis: 200e3,
      timeToApoapsisS: 1,
      timeToPeriapsisS: 2,
      targetPeriapsis: 400e3,
      targetApoapsis: 900e3,
    });
    expect(burns.map((b) => b.id)).toEqual(['circularise', 'raise-periapsis', 'raise-apoapsis', 'deorbit']);
    const b2 = planBurns({ ...circ(300e3), targetApoapsis: 800e3 });
    expect(b2.map((b) => b.id)).toEqual(['raise-apoapsis', 'deorbit']);
  });

  it('never returns NaN or negative dv', () => {
    const cases: ManoeuvreInput[] = [
      circ(200e3),
      { apoapsis: 5e6, periapsis: -2e6, timeToApoapsisS: 1, timeToPeriapsisS: 1, targetApoapsis: 1e6, targetPeriapsis: 3e5 },
      { apoapsis: 100e3, periapsis: 100e3, timeToApoapsisS: null, timeToPeriapsisS: null, targetApoapsis: 100e3 },
    ];
    for (const c of cases) for (const b of planBurns(c)) expect(b.dv >= 0 && Number.isFinite(b.dv)).toBe(true);
  });

  it('applying dv at the apsis reproduces the stated result orbit (energy check)', () => {
    const input: ManoeuvreInput = {
      apoapsis: 900e3,
      periapsis: 250e3,
      timeToApoapsisS: 1,
      timeToPeriapsisS: 2,
      targetApoapsis: 1500e3,
      targetPeriapsis: 600e3,
    };
    const ra = R_EARTH + 900e3;
    const rp = R_EARTH + 250e3;
    const a = (ra + rp) / 2;
    for (const b of planBurns(input)) {
      const atApo = b.at === 'apoapsis';
      const r = atApo ? ra : rp;
      const v0 = visVivaSpeed(r, a);
      const v1 = b.direction === 'prograde' ? v0 + b.dv : v0 - b.dv;
      // New semi-major axis from energy, then the far apsis from r.
      const aNew = 1 / (2 / r - (v1 * v1) / MU_EARTH);
      const other = 2 * aNew - r;
      const hi = Math.max(r, other) - R_EARTH;
      const lo = Math.min(r, other) - R_EARTH;
      expect(hi).toBeCloseTo(Math.max(b.resultApoapsis, b.resultPeriapsis), 0);
      expect(lo).toBeCloseTo(Math.min(b.resultApoapsis, b.resultPeriapsis), 0);
    }
  });
});
