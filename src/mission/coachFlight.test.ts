import { describe, expect, it } from 'vitest';
import { coachAdvice, type CoachInput } from './coach';
import { startPilotedFlight, type PilotedFlight } from './pilot';
import { snapshotAt } from './snapshot';
import { getMission } from './vehicles';

/**
 * Flies the real autopilot and asks the coach what it would say to a player flying the same path
 * (manual and airflow-hold forced on, so the phase rules run instead of the 'auto' text).
 * The input is built the way src/app/pilotControls.ts builds it.
 */
function coachInputFor(flight: PilotedFlight, aim: { periapsis: number; apoapsis: number }): CoachInput | null {
  const samples = flight.record.samples;
  if (!samples || samples.length === 0) return null;
  const newest = samples[samples.length - 1];
  const snap = snapshotAt(flight.record, newest.t);
  const state = flight.state();
  const r = Math.hypot(snap.pos[0], snap.pos[1], snap.pos[2]);
  const radial = r > 0 ? (snap.pos[0] * snap.vel[0] + snap.pos[1] * snap.vel[1] + snap.pos[2] * snap.vel[2]) / r : 0;
  const launched = newest.t >= 0;
  return {
    launched,
    secondsToLiftoff: launched ? null : -newest.t,
    ended: state.ended,
    manual: true,
    hold: 'prograde',
    altitude: snap.altitude,
    speed: snap.speed,
    verticalSpeed: snap.verticalSpeed ?? radial,
    apoapsis: snap.apoapsis ?? null,
    periapsis: snap.periapsis ?? null,
    noseTiltDeg: state.noseTiltDeg,
    airflow: state.airflow,
    q: state.q,
    thrusting: snap.thrust > 1,
    targetPeriapsis: aim.periapsis,
    targetApoapsis: aim.apoapsis,
  };
}

interface Run {
  /** Distinct ids in order, with the mission time of each change. */
  changes: { id: string; t: number }[];
  longest: number;
  reachedOrbit: boolean;
}

function fly(missionId: string, step = 0.5): Run {
  const def = getMission(missionId)!;
  const aim = def.ascent.target;
  const target = { periapsis: aim.perigeeAltitude, apoapsis: aim.apogeeAltitude ?? aim.perigeeAltitude };
  const flight = startPilotedFlight(def);
  const changes: { id: string; t: number }[] = [];
  let longest = 0;
  let simTime = 0;
  const look = (): void => {
    const input = coachInputFor(flight, target);
    if (!input) return;
    const a = coachAdvice(input);
    longest = Math.max(longest, a.text.length);
    expect(a.text.length, a.text).toBeLessThanOrEqual(140);
    expect(a.text).not.toMatch(/—|–/);
    const t = flight.record.samples[flight.record.samples.length - 1].t;
    if (changes.length === 0 || changes[changes.length - 1].id !== a.id) changes.push({ id: a.id, t: Math.round(t) });
  };
  look();
  while (!flight.ended && simTime < def.tMax + 100) {
    flight.advance(step);
    simTime += step;
    look();
  }
  console.info(`coach ${missionId}: ${changes.map((c) => `${c.id}@${c.t}`).join(' ')}`);
  return { changes, longest, reachedOrbit: changes.some((c) => c.id === 'orbit') };
}

/** Longest alternation A,B,A,B... in the id sequence, counted in changes. */
function longestAlternation(ids: string[]): number {
  let best = 1;
  for (let i = 0; i < ids.length; i++) {
    let len = 1;
    for (let j = i + 2; j < ids.length && ids[j] === ids[j - 2]; j++) len++;
    best = Math.max(best, len > 1 ? len + 1 : 1);
  }
  return best;
}

describe('coach on a real flight', () => {
  it('LVM3: climb first, reaches orbit, no flicker, no false alarms', () => {
    const run = fly('lvm3-m4');
    const ids = run.changes.map((c) => c.id);
    expect(ids[0]).toBe('countdown');
    expect(ids[1]).toBe('climb');
    expect(run.reachedOrbit).toBe(true);
    expect(ids).not.toContain('falling');
    expect(ids).not.toContain('airflow-danger');
    // Once past the climb it never comes back.
    expect(ids.indexOf('climb', 2)).toBe(-1);
    // No A,B,A,B,A,B pattern: at most 3 alternations of a pair.
    expect(longestAlternation(ids)).toBeLessThanOrEqual(3);
    expect(run.longest).toBeLessThanOrEqual(140);
  }, 60_000);

  for (const id of ['falcon9-starlink', 'pslv-c61']) {
    it(`${id}: no false alarms, short texts`, () => {
      const run = fly(id);
      const ids = run.changes.map((c) => c.id);
      expect(ids).not.toContain('falling');
      expect(ids).not.toContain('airflow-danger');
      expect(run.longest).toBeLessThanOrEqual(140);
      if (!run.reachedOrbit) console.info(`coach ${id}: did not reach 'orbit'`);
    }, 60_000);
  }
});
