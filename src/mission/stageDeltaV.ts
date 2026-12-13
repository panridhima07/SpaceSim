// Per-stage delta-v budget for a mission vehicle. Pure: no DOM, no physics engine calls.
//
// Ideal (Tsiolkovsky) delta-v, no gravity, drag or steering losses, so it reads higher than
// what a real ascent delivers. The vehicle is flown through a short event-driven timeline:
// stages light (on the pad, at a fixed time, or after the stage below separates), burn at a
// constant mass flow, and drop away. In every phase the whole stack is the starting mass and
// the propellant of every burning stage leaves it, so strap-on boosters that burn alongside
// the core count as one phase with a mass-flow (thrust) weighted effective Isp, and the core's
// propellant is counted once. A phase's delta-v goes to the stage that burns out first in it.
//
// Fairing: carried by the first two serial stages (one for a two-stage vehicle), dropped when
// the last of those separates. A single-stage vehicle keeps it.

import type { VehicleSpec } from './engine';
type StageSpec = VehicleSpec['stages'][number];

export const STANDARD_G = 9.80665;
const SEA_LEVEL_PRESSURE = 101325;
/** Stages that light before this time are assumed to light at sea level (thrust for the TWR). */
const SEA_LEVEL_UNTIL = 60;

export type StageStatus = 'spent' | 'burning' | 'waiting';

/** The parts of a flight sample this needs; a FlightSnapshot or FlightSample fits as is. */
export interface StageBudgetState {
  /** kg remaining per vehicle stage (per booster for strap-ons), as FlightSample.propellant. */
  propellant?: readonly number[];
  /** 0..1 per vehicle stage; above 0 marks a stage as lit even if its tanks are still full. */
  stageThrottle?: readonly number[];
  /** Seconds since liftoff; decides whether an air-lit stage has lit yet. Default 0. */
  t?: number;
}

export interface StageBudgetEntry {
  /** Index into vehicle.stages. */
  index: number;
  name: string;
  /** Identical units burning together (strap-on count), 1 for a core stage. */
  count: number;
  status: StageStatus;
  /** Burnable propellant left, summed over all units, kg. */
  propellantKg: number;
  /** Burnable propellant left as a share of the full load, 0..1. */
  propellantFraction: number;
  /** Delta-v this stage still has, vacuum Isp, m/s. */
  dvVac: number;
  /** Same with sea-level Isp, m/s. */
  dvSeaLevel: number;
  /** Seconds left at full throttle. */
  burnTimeLeft: number;
  /** Nominal thrust over weight of the stack when this stage lights. */
  twrIgnition: number;
}

export interface StageBudget {
  /** In firing order: first to light first. A list shown top of the stack first reverses it. */
  stages: StageBudgetEntry[];
  totalDvVac: number;
  totalDvSeaLevel: number;
}

interface Unit {
  index: number;
  spec: StageSpec;
  n: number;
  dryEach: number;
  residualEach: number;
  ispVac: number;
  ispSl: number;
  thrustVac: number;
  mdot: number;
  fullUsable: number;
  usable: number;
  lit: boolean;
  gone: boolean;
  burnedOut: boolean;
  igniteAt: number;
  igniteKind: 'time' | 'stack';
  prevSerial: number;
  jettisonAt: number;
  tLit: number;
  tOut: number;
  twr: number;
  dvVac: number;
  dvSl: number;
  burnLeft0: number;
  usable0: number;
  status0: StageStatus;
}

function ispSeaLevel(spec: StageSpec): number {
  const e = spec.engine;
  if (e.ispSL !== undefined) return e.ispSL;
  if (e.exitArea !== undefined && e.thrustVac > 0) {
    return e.ispVac * Math.max(0, 1 - (SEA_LEVEL_PRESSURE * e.exitArea) / e.thrustVac);
  }
  return e.ispVac;
}

/** Seconds of burn left on a solid motor with this thrust curve and this share of grain left. */
function solidTimeLeft(curve: ReadonlyArray<readonly [number, number]>, fractionLeft: number): number | null {
  if (curve.length < 2) return null;
  const cum: number[] = [0];
  for (let k = 1; k < curve.length; k++) {
    cum.push(cum[k - 1] + 0.5 * (curve[k][1] + curve[k - 1][1]) * (curve[k][0] - curve[k - 1][0]));
  }
  const total = cum[cum.length - 1];
  const end = curve[curve.length - 1][0];
  if (!(total > 0)) return null;
  const target = (1 - Math.min(1, Math.max(0, fractionLeft))) * total;
  for (let k = 1; k < curve.length; k++) {
    if (target <= cum[k]) {
      const span = cum[k] - cum[k - 1];
      const f = span > 0 ? (target - cum[k - 1]) / span : 0;
      const te = curve[k - 1][0] + f * (curve[k][0] - curve[k - 1][0]);
      return Math.max(0, end - te);
    }
  }
  return 0;
}

function buildUnits(vehicle: VehicleSpec, state: StageBudgetState | undefined, tNow: number): Unit[] {
  const stages = vehicle.stages;
  const live = state?.propellant;
  const units: Unit[] = stages.map((spec, index) => {
    const n = spec.parallel?.count ?? 1;
    const initialEach = spec.tanks.reduce((s, t) => s + t.propellantMass, 0);
    const residualEach = initialEach * (spec.residualFraction ?? 0.005);
    const fullUsable = n * (initialEach - residualEach);
    const left = live ? live[index] : undefined;
    const usableEach = left === undefined ? initialEach - residualEach : Math.max(0, Math.min(initialEach, left) - residualEach);
    let usable = n * usableEach;
    const spent = left !== undefined && usable <= Math.max(1, fullUsable * 1e-6);
    if (spent) usable = 0;
    const throttle = state?.stageThrottle?.[index] ?? 0;
    const lit = left !== undefined && (spent || usable < fullUsable * (1 - 1e-9) || throttle > 0);
    const e = spec.engine;
    const thrustVac = n * spec.engineCount * e.thrustVac;
    const fraction = fullUsable > 0 ? usable / fullUsable : 0;
    let burnLeft0 = e.thrustVac > 0 && e.ispVac > 0 ? usable / (thrustVac / (e.ispVac * STANDARD_G)) : 0;
    if (e.thrustCurve && usable > 0) {
      const t = solidTimeLeft(e.thrustCurve, fraction);
      if (t !== null && t > 0) burnLeft0 = t;
    }
    return {
      index,
      spec,
      n,
      dryEach: spec.dryMass,
      residualEach,
      ispVac: e.ispVac,
      ispSl: ispSeaLevel(spec),
      thrustVac,
      mdot: burnLeft0 > 0 ? usable / burnLeft0 : 0,
      fullUsable,
      usable,
      lit,
      gone: spent,
      burnedOut: spent,
      igniteAt: Infinity,
      igniteKind: 'time',
      prevSerial: -1,
      jettisonAt: Infinity,
      tLit: lit ? -Infinity : Infinity,
      tOut: Infinity,
      twr: 0,
      dvVac: 0,
      dvSl: 0,
      burnLeft0,
      usable0: usable,
      status0: spent ? 'spent' : lit ? 'burning' : 'waiting',
    };
  });

  let lastSerial = -1;
  for (const u of units) {
    const parallel = u.spec.parallel !== undefined;
    const ign = u.spec.ignition;
    const firstSerial = !parallel && lastSerial < 0;
    if (typeof ign === 'object') {
      u.igniteAt = Math.max(tNow, ign.afterLiftoff);
    } else if (parallel || firstSerial || ign === 'liftoff') {
      u.igniteAt = tNow;
    } else {
      u.igniteKind = 'stack';
      u.prevSerial = lastSerial;
      const prev = units[lastSerial];
      u.igniteAt = prev.gone ? tNow : Infinity;
    }
    if (!parallel) lastSerial = u.index;
  }
  return units;
}

function run(vehicle: VehicleSpec, units: Unit[], tNow: number, fairingGone: boolean, localG: number): { units: Unit[] } {
  const serial = units.filter((u) => u.spec.parallel === undefined);
  const carriers = serial.length > 1 ? Math.min(2, serial.length - 1) : 0;
  const fairingOwner = carriers > 0 ? serial[carriers - 1].index : -1;
  let fairingOn = !!vehicle.fairing && !fairingGone;
  const fairingMass = vehicle.fairing?.mass ?? 0;
  const payload = vehicle.payload.mass;

  const massNow = (): number => {
    let m = payload + (fairingOn ? fairingMass : 0);
    for (const u of units) if (!u.gone) m += u.n * (u.dryEach + u.residualEach) + u.usable;
    return m;
  };
  const sepDelay = (u: Unit): number => u.spec.separationDelay ?? 2;
  const isActive = (u: Unit): boolean => u.lit && !u.gone && u.usable > 0 && u.mdot > 0;

  let t = tNow;
  for (let guard = 0; guard < 400; guard++) {
    // Light whatever is due now.
    const fresh: Unit[] = [];
    for (const u of units) {
      if (!u.lit && !u.gone && u.igniteAt <= t + 1e-9 && u.usable > 0) {
        u.lit = true;
        u.tLit = t;
        fresh.push(u);
      }
    }
    if (fresh.length > 0) {
      const sea = t < SEA_LEVEL_UNTIL;
      let thrust = 0;
      for (const u of units) {
        if (isActive(u)) thrust += sea ? (u.thrustVac * u.ispSl) / u.ispVac : u.thrustVac;
      }
      const weight = massNow() * localG;
      for (const u of fresh) u.twr = weight > 0 ? thrust / weight : 0;
    }

    const active = units.filter(isActive);
    let tNext = Infinity;
    for (const u of active) tNext = Math.min(tNext, t + u.usable / u.mdot);
    for (const u of units) {
      if (!u.lit && !u.gone && u.usable > 0 && Number.isFinite(u.igniteAt) && u.igniteAt > t + 1e-9) {
        tNext = Math.min(tNext, u.igniteAt);
      }
      if (u.burnedOut && !u.gone && Number.isFinite(u.jettisonAt) && u.jettisonAt > t + 1e-9) {
        tNext = Math.min(tNext, u.jettisonAt);
      }
    }
    if (!Number.isFinite(tNext)) break;
    const dt = tNext - t;

    if (active.length > 0 && dt > 0) {
      let flow = 0;
      let ispV = 0;
      let ispS = 0;
      let primary = active[0];
      for (const u of active) {
        flow += u.mdot;
        ispV += u.mdot * u.ispVac;
        ispS += u.mdot * u.ispSl;
        if (u.usable / u.mdot < primary.usable / primary.mdot - 1e-9) primary = u;
      }
      const m0 = massNow();
      const m1 = m0 - flow * dt;
      if (m1 > 0) {
        const ratio = Math.log(m0 / m1);
        primary.dvVac += (ispV / flow) * STANDARD_G * ratio;
        primary.dvSl += (ispS / flow) * STANDARD_G * ratio;
      }
      for (const u of active) {
        u.usable -= u.mdot * dt;
        if (u.usable <= Math.max(1e-6, u.fullUsable * 1e-9)) {
          u.usable = 0;
          u.burnedOut = true;
          u.tOut = tNext;
          u.jettisonAt = tNext + sepDelay(u);
          for (const w of units) {
            if (w.igniteKind === 'stack' && w.prevSerial === u.index && !w.lit) {
              w.igniteAt = u.jettisonAt + (w.spec.ignitionDelay ?? 3);
            }
          }
        }
      }
    }
    t = tNext;
    for (const u of units) {
      if (u.burnedOut && !u.gone && u.jettisonAt <= t + 1e-9) {
        u.gone = true;
        if (u.index === fairingOwner) fairingOn = false;
      }
    }
  }
  return { units };
}

/**
 * Delta-v budget of `vehicle`, optionally from a live state. Without a state it is the full
 * vehicle on the pad. A stage with no burnable propellant left counts as separated.
 * `localG` only feeds the thrust-to-weight figure; Isp always uses standard gravity.
 */
export function stageBudget(
  vehicle: VehicleSpec,
  state?: StageBudgetState | null,
  localG: number = STANDARD_G,
): StageBudget {
  const pad = run(vehicle, buildUnits(vehicle, undefined, 0), 0, false, localG).units;
  let result = pad;
  if (state && state.propellant) {
    const tNow = Math.max(0, state.t ?? 0);
    const units = buildUnits(vehicle, state, tNow);
    // The fairing is gone once the stage that carries it has separated.
    const serial = units.filter((u) => u.spec.parallel === undefined);
    const carriers = serial.length > 1 ? Math.min(2, serial.length - 1) : 0;
    const owner = carriers > 0 ? serial[carriers - 1] : undefined;
    result = run(vehicle, units, tNow, owner?.gone ?? false, localG).units;
  }

  // Firing order and the thrust-to-weight of stages already lit come from the pad plan.
  const order = pad
    .map((u) => ({ i: u.index, t: Number.isFinite(u.tLit) ? u.tLit : Infinity, out: u.tOut }))
    .sort((a, b) => a.t - b.t || a.out - b.out || a.i - b.i);

  const stages: StageBudgetEntry[] = [];
  let totalDvVac = 0;
  let totalDvSeaLevel = 0;
  for (const { i } of order) {
    const u = result[i];
    stages.push({
      index: i,
      name: u.spec.name,
      count: u.n,
      status: u.status0,
      propellantKg: u.usable0,
      propellantFraction: u.fullUsable > 0 ? Math.min(1, u.usable0 / u.fullUsable) : 0,
      dvVac: u.dvVac,
      dvSeaLevel: u.dvSl,
      burnTimeLeft: u.burnLeft0,
      twrIgnition: u.tLit === Infinity || u.tLit === -Infinity ? pad[i].twr : u.twr,
    });
    totalDvVac += u.dvVac;
    totalDvSeaLevel += u.dvSl;
  }
  return { stages, totalDvVac, totalDvSeaLevel };
}
