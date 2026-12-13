// Mission objectives: a short list of milestones for the current flight and a 0 to 3 star rating.
// Pure. The tracker is fed the snapshot at the current mission time (and the record, for the stage
// separations) so it works for the replay and for a hand-flown flight alike.

import type { FlightRecord } from './record';
import type { FlightSnapshot } from './snapshot';

export interface Objective { id: string; label: string; done: boolean; detail?: string }

export interface ObjectivesInput {
  /** Highest values reached so far in the flight (caller keeps running maxima) or the current snapshot values. */
  altitude: number;            // m, current
  maxAltitude: number;         // m, highest so far
  speed: number;               // m/s current
  apoapsis: number | null;     // m altitude
  periapsis: number | null;    // m altitude
  maxQPassed: boolean;         // true once dynamic pressure has peaked and fallen below half its peak
  stagesSeparated: number;     // how many stage separations have happened so far
  totalSeparations: number;    // how many the vehicle has in all (0 if unknown)
  targetPeriapsis?: number;
  targetApoapsis?: number;
  failed: boolean;             // the flight has ended in a failure
  /** The tracker's latch: periapsis has been above the orbit line at some point. Optional for direct callers. */
  orbitReached?: boolean;
}

export const LIFTOFF_ALTITUDE_M = 50;
export const SPACE_ALTITUDE_M = 100_000;
export const ORBIT_PERIAPSIS_M = 120_000;
/** Peak dynamic pressure below this is not a real max-q (the rocket is still on the pad). */
const MIN_PEAK_Q_PA = 500;

function grouped(n: number): string {
  return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function km(m: number): string {
  return grouped(m / 1000);
}

function orbitThreshold(targetPeriapsis: number | undefined): number {
  return targetPeriapsis !== undefined && targetPeriapsis > 0
    ? Math.min(ORBIT_PERIAPSIS_M, 0.95 * targetPeriapsis)
    : ORBIT_PERIAPSIS_M;
}

function onTarget(i: ObjectivesInput): boolean {
  if (i.targetPeriapsis === undefined) return false;
  if (i.periapsis === null || i.apoapsis === null) return false;
  const tp = i.targetPeriapsis;
  const ta = i.targetApoapsis ?? tp;
  const okP = Math.abs(i.periapsis - tp) <= Math.max(0.15 * Math.abs(tp), 20_000);
  const okA = Math.abs(i.apoapsis - ta) <= Math.max(0.15 * Math.abs(ta), 50_000);
  return okP && okA;
}

export function evaluateObjectives(i: ObjectivesInput): Objective[] {
  const space = i.maxAltitude >= SPACE_ALTITUDE_M;
  const out: Objective[] = [
    { id: 'liftoff', label: 'Leave the pad', done: i.maxAltitude > LIFTOFF_ALTITUDE_M },
    { id: 'max-q', label: 'Get through the thickest air', done: i.maxQPassed },
    {
      id: 'space',
      label: 'Reach space (100 km)',
      done: space,
      ...(space ? {} : { detail: `${(Math.max(0, i.maxAltitude) / 1000).toFixed(1)} km so far` }),
    },
  ];
  if (i.totalSeparations > 0) {
    const n = Math.min(i.stagesSeparated, i.totalSeparations);
    out.push({
      id: 'staging',
      label: 'Drop every spent stage',
      done: i.stagesSeparated >= i.totalSeparations,
      detail: `${n} of ${i.totalSeparations}`,
    });
  }
  out.push({
    id: 'orbit',
    label: 'Reach orbit (periapsis above 120 km)',
    done: i.orbitReached === true || (i.periapsis !== null && i.periapsis >= orbitThreshold(i.targetPeriapsis)),
  });
  if (i.targetPeriapsis !== undefined) {
    const ta = i.targetApoapsis ?? i.targetPeriapsis;
    out.push({
      id: 'target',
      label: 'Hit the target orbit',
      done: onTarget(i),
      detail: `${km(i.targetPeriapsis)} × ${km(ta)} km`,
    });
  }
  return out;
}

/**
 * 0 until space is reached, 1 for space, 2 for orbit, 3 for the target orbit (or, when the mission
 * has no target, orbit plus every other objective). A failed flight is capped at 1 star.
 */
export function starRating(objs: Objective[], failed = false): 0 | 1 | 2 | 3 {
  const done = (id: string): boolean => objs.find((o) => o.id === id)?.done === true;
  let stars: 0 | 1 | 2 | 3 = 0;
  if (done('space')) {
    stars = 1;
    if (done('orbit')) {
      stars = 2;
      const target = objs.find((o) => o.id === 'target');
      if (target ? target.done : objs.every((o) => o.done)) stars = 3;
    }
  }
  return failed && stars > 1 ? 1 : stars;
}

export interface ObjectiveTracker {
  /**
   * Fold in the snapshot at the current mission time. The record (optional) supplies the stage
   * separations and the final outcome; without it nothing counts as separated and nothing failed.
   */
  update(snapshot: FlightSnapshot, record?: FlightRecord | null): ObjectivesInput;
  reset(): void;
}

/** Outcomes that count as a failed flight. A degraded orbit is still an orbit. */
const FAILED_OUTCOMES = new Set(['suborbital', 'impact', 'breakup', 'pad-abort']);

export function createObjectiveTracker(opts: {
  targetPeriapsis?: number;
  targetApoapsis?: number;
  totalSeparations: number;
}): ObjectiveTracker {
  let lastT = -Infinity;
  let maxAltitude = -Infinity;
  let peakQ = 0;
  let maxQPassed = false;
  let stagesSeparated = 0;
  let orbitReached = false;

  let nextSample = 0;

  function fold(altitude: number, q: number): void {
    if (altitude > maxAltitude) maxAltitude = altitude;
    if (q > peakQ) peakQ = q;
    if (!maxQPassed && peakQ >= MIN_PEAK_Q_PA && q < 0.5 * peakQ) maxQPassed = true;
  }

  function reset(): void {
    nextSample = 0;
    lastT = -Infinity;
    maxAltitude = -Infinity;
    peakQ = 0;
    maxQPassed = false;
    stagesSeparated = 0;
    orbitReached = false;
  }

  function update(snapshot: FlightSnapshot, record?: FlightRecord | null): ObjectivesInput {
    // A scrub back in time: forget the future and rebuild from this snapshot alone.
    if (snapshot.t < lastT - 1) reset();
    lastT = snapshot.t;

    // Walk every recorded sample up to now, not just the moment shown: at high time warp, or after
    // a scrub, the snapshots fed in are far apart and would step over the peak of the thick air.
    const recorded = record?.samples;
    if (recorded) {
      if (nextSample > recorded.length) nextSample = 0;
      while (nextSample < recorded.length && recorded[nextSample].t <= snapshot.t) {
        fold(recorded[nextSample].altitude, recorded[nextSample].q);
        nextSample++;
      }
    }
    fold(snapshot.altitude, snapshot.q);

    let separated = 0;
    for (const t of record?.stageSeparation ?? []) {
      if (t !== null && t !== undefined && t <= snapshot.t) separated++;
    }
    stagesSeparated = Math.max(stagesSeparated, separated);

    const apoapsis = snapshot.apoapsis ?? null;
    const periapsis = snapshot.periapsis ?? null;
    if (periapsis !== null && periapsis >= orbitThreshold(opts.targetPeriapsis)) orbitReached = true;

    let failed = false;
    const samples = record?.samples;
    const outcome = record?.outcome;
    if (outcome && samples && samples.length > 0 && snapshot.t >= samples[samples.length - 1].t - 1e-6) {
      failed = FAILED_OUTCOMES.has(outcome.outcome);
    }

    return {
      altitude: snapshot.altitude,
      maxAltitude,
      speed: snapshot.speed,
      apoapsis,
      periapsis,
      maxQPassed,
      stagesSeparated,
      totalSeparations: opts.totalSeparations,
      targetPeriapsis: opts.targetPeriapsis,
      targetApoapsis: opts.targetApoapsis,
      failed,
      orbitReached,
    };
  }

  return { update, reset };
}
