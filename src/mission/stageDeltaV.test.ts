import { describe, it, expect } from 'vitest';
import type { VehicleSpec } from './engine';
type StageSpec = VehicleSpec['stages'][number];
import { STANDARD_G as G, stageBudget } from './stageDeltaV';
import { MISSIONS } from './vehicles';

interface Opts {
  name: string;
  dry: number;
  prop: number;
  isp: number;
  mdot: number; // kg/s at full throttle, all units of the stage together divided by count
  count?: number;
  parallel?: boolean;
  ignition?: StageSpec['ignition'];
}

function stage(o: Opts): StageSpec {
  const count = o.count ?? 1;
  return {
    name: o.name,
    dryMass: o.dry,
    length: 10,
    radius: 1,
    tanks: [{ propellantMass: o.prop, bottom: 0, length: 5, flowFraction: 1 }],
    engine: { name: 'test', thrustVac: o.mdot * o.isp * G, ispVac: o.isp, ispSL: o.isp * 0.9 },
    engineCount: 1,
    residualFraction: 0,
    separationDelay: 0,
    ignitionDelay: 0,
    ...(o.parallel ? { parallel: { count, radialOffset: 2, attachStation: 0 } } : {}),
    ...(o.ignition ? { ignition: o.ignition } : {}),
  };
}

function vehicle(stages: StageSpec[], payload: number): VehicleSpec {
  return { name: 'test', stages, payload: { mass: payload, length: 1 } };
}

describe('stageBudget', () => {
  it('one stage, m0 10 t, mf 4 t, Isp 300 s, gives 2695.7 m/s', () => {
    // dv = 300 * 9.80665 * ln(10000 / 4000) = 2695.72 m/s
    const b = stageBudget(vehicle([stage({ name: 'S', dry: 3000, prop: 6000, isp: 300, mdot: 60 })], 1000));
    expect(b.stages).toHaveLength(1);
    expect(b.stages[0].dvVac).toBeCloseTo(2695.7, 0);
    expect(Math.abs(b.stages[0].dvVac - 2695.7)).toBeLessThan(1);
    expect(b.totalDvVac).toBeCloseTo(b.stages[0].dvVac, 6);
    expect(b.stages[0].dvSeaLevel).toBeCloseTo(0.9 * b.stages[0].dvVac, 6);
    expect(b.stages[0].burnTimeLeft).toBeCloseTo(100, 6);
    expect(b.stages[0].status).toBe('waiting');
    expect(b.stages[0].propellantFraction).toBe(1);
  });

  it('two serial stages: the upper stage is the lower stage payload', () => {
    // upper: m0 = 500 payload + 500 dry + 4500 prop = 5500, mf = 1000
    //        dv = 350 g ln(5.5)
    // lower: m0 = 1000 dry + 9000 prop + 5500 = 15500, mf = 6500
    //        dv = 300 g ln(15500 / 6500)
    const b = stageBudget(
      vehicle(
        [
          stage({ name: 'Lower', dry: 1000, prop: 9000, isp: 300, mdot: 90 }),
          stage({ name: 'Upper', dry: 500, prop: 4500, isp: 350, mdot: 45 }),
        ],
        500,
      ),
    );
    const upper = 350 * G * Math.log(5.5);
    const lower = 300 * G * Math.log(15500 / 6500);
    expect(b.stages.map((s) => s.name)).toEqual(['Lower', 'Upper']);
    expect(b.stages[0].dvVac).toBeCloseTo(lower, 6);
    expect(b.stages[1].dvVac).toBeCloseTo(upper, 6);
    expect(b.totalDvVac).toBeCloseTo(lower + upper, 6);
  });

  it('parallel boosters burn with the core as one phase, core propellant counted once', () => {
    // Payload 1000 kg. Core: dry 2000, prop 20000, Isp 300 s, 200 kg/s.
    // Two boosters: dry 500 each, prop 4000 each, Isp 250 s, 100 kg/s each (40 s burn). All light on the pad.
    // Phase 1 (0 to 40 s), stack = 1000 + 2000 + 20000 + 2 x 4500 = 32000 kg.
    //   flow = 2 x 100 + 200 = 400 kg/s, so 16000 kg leave: 8000 booster + 8000 core.
    //   Isp_eff = (200 x 250 + 200 x 300) / 400 = 275 s
    //   dv1 = 275 g ln(32000 / 16000) = 1869.30 m/s  (booster entry)
    // Phase 2, boosters gone: 1000 + 2000 + (20000 - 8000) = 15000 kg, burning 12000 kg.
    //   dv2 = 300 g ln(15000 / 3000) = 4734.96 m/s  (core entry)
    // Total 6604.26 m/s.
    const b = stageBudget(
      vehicle(
        [
          stage({ name: 'Core', dry: 2000, prop: 20000, isp: 300, mdot: 200 }),
          stage({ name: 'Boosters', dry: 500, prop: 4000, isp: 250, mdot: 100, count: 2, parallel: true }),
        ],
        1000,
      ),
    );
    expect(b.stages.map((s) => s.name)).toEqual(['Boosters', 'Core']);
    const [boost, core] = b.stages;
    expect(boost.count).toBe(2);
    expect(boost.propellantKg).toBe(8000);
    expect(boost.burnTimeLeft).toBeCloseTo(40, 6);
    expect(boost.dvVac).toBeCloseTo(1869.3, 1);
    expect(core.dvVac).toBeCloseTo(4734.96, 1);
    expect(b.totalDvVac).toBeCloseTo(6604.26, 1);
    expect(core.burnTimeLeft).toBeCloseTo(100, 6);
  });

  it('a spent stage reports 0 and the rest keep their budget', () => {
    const v = vehicle(
      [
        stage({ name: 'Lower', dry: 1000, prop: 9000, isp: 300, mdot: 90 }),
        stage({ name: 'Upper', dry: 500, prop: 4500, isp: 350, mdot: 45 }),
      ],
      500,
    );
    const b = stageBudget(v, { propellant: [0, 4500], t: 120 });
    expect(b.stages[0].status).toBe('spent');
    expect(b.stages[0].dvVac).toBe(0);
    expect(b.stages[0].propellantFraction).toBe(0);
    expect(b.stages[0].burnTimeLeft).toBe(0);
    expect(b.stages[1].status).toBe('waiting');
    expect(b.stages[1].dvVac).toBeCloseTo(350 * G * Math.log(5.5), 6);
    expect(b.totalDvVac).toBeCloseTo(b.stages[1].dvVac, 6);
  });

  it('a half-burned stage is burning and its delta-v uses the mass left', () => {
    const v = vehicle([stage({ name: 'S', dry: 3000, prop: 6000, isp: 300, mdot: 60 })], 1000);
    const b = stageBudget(v, { propellant: [3000], t: 50 });
    // m0 = 1000 + 3000 + 3000 = 7000, mf = 4000
    expect(b.stages[0].status).toBe('burning');
    expect(b.stages[0].propellantFraction).toBeCloseTo(0.5, 9);
    expect(b.stages[0].burnTimeLeft).toBeCloseTo(50, 6);
    expect(b.stages[0].dvVac).toBeCloseTo(300 * G * Math.log(7000 / 4000), 6);
  });

  it('thrust-to-weight at ignition uses the local g', () => {
    const v = vehicle([stage({ name: 'S', dry: 3000, prop: 6000, isp: 300, mdot: 60 })], 1000);
    const earth = stageBudget(v).stages[0].twrIgnition;
    const moon = stageBudget(v, undefined, 1.62).stages[0].twrIgnition;
    // sea-level thrust = 0.9 x vacuum thrust = 0.9 x 60 x 300 x g over 10000 kg
    expect(earth).toBeCloseTo((0.9 * 60 * 300 * G) / (10000 * G), 6);
    expect(moon / earth).toBeCloseTo(G / 1.62, 6);
  });

  describe('real vehicles on the pad', () => {
    for (const m of MISSIONS) {
      it(`${m.id} has a finite total between 8 and 13 km/s`, () => {
        const b = stageBudget(m.vehicle());
        const line = b.stages.map((s) => `${s.name} ${s.dvVac.toFixed(0)}`).join(', ');
        console.info(`${m.id}: total ${b.totalDvVac.toFixed(0)} m/s (${line})`);
        expect(Number.isFinite(b.totalDvVac)).toBe(true);
        expect(b.totalDvVac).toBeGreaterThan(8000);
        expect(b.totalDvVac).toBeLessThan(13000);
        for (const s of b.stages) {
          expect(Number.isFinite(s.dvVac) && s.dvVac > 0).toBe(true);
          expect(Number.isFinite(s.twrIgnition) && s.twrIgnition > 0).toBe(true);
          expect(s.dvSeaLevel).toBeLessThanOrEqual(s.dvVac + 1e-9);
        }
      });
    }
  });
});
