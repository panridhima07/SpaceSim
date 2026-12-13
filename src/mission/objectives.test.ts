import { describe, expect, it } from 'vitest';
import {
  createObjectiveTracker,
  evaluateObjectives,
  starRating,
  type Objective,
  type ObjectivesInput,
} from './objectives';
import { startPilotedFlight } from './pilot';
import type { FlightRecord } from './record';
import { snapshotAt, type FlightSnapshot } from './snapshot';
import { getMission } from './vehicles';

function input(over: Partial<ObjectivesInput> = {}): ObjectivesInput {
  return {
    altitude: 0,
    maxAltitude: 0,
    speed: 0,
    apoapsis: null,
    periapsis: null,
    maxQPassed: false,
    stagesSeparated: 0,
    totalSeparations: 3,
    failed: false,
    ...over,
  };
}

const byId = (objs: Objective[], id: string): Objective | undefined => objs.find((o) => o.id === id);
const done = (i: ObjectivesInput, id: string): boolean => byId(evaluateObjectives(i), id)?.done === true;

function snap(t: number, over: Partial<FlightSnapshot> = {}): FlightSnapshot {
  return { t, altitude: 0, speed: 0, q: 0, apoapsis: undefined, periapsis: undefined, ...over } as unknown as FlightSnapshot;
}

describe('evaluateObjectives', () => {
  it('lists the objectives in order', () => {
    const ids = evaluateObjectives(input({ targetPeriapsis: 170e3 })).map((o) => o.id);
    expect(ids).toEqual(['liftoff', 'max-q', 'space', 'staging', 'orbit', 'target']);
  });

  it('liftoff needs more than 50 m', () => {
    expect(done(input({ maxAltitude: 50 }), 'liftoff')).toBe(false);
    expect(done(input({ maxAltitude: 50.5 }), 'liftoff')).toBe(true);
  });

  it('max-q follows maxQPassed', () => {
    expect(done(input(), 'max-q')).toBe(false);
    expect(done(input({ maxQPassed: true }), 'max-q')).toBe(true);
  });

  it('space at 100 km, with the highest altitude as detail until then', () => {
    const before = byId(evaluateObjectives(input({ maxAltitude: 42_300 })), 'space')!;
    expect(before.done).toBe(false);
    expect(before.detail).toBe('42.3 km so far');
    const after = byId(evaluateObjectives(input({ maxAltitude: 100_000 })), 'space')!;
    expect(after.done).toBe(true);
    expect(after.detail).toBeUndefined();
  });

  it('staging counts separations and is omitted when the vehicle has none', () => {
    const part = byId(evaluateObjectives(input({ stagesSeparated: 2 })), 'staging')!;
    expect(part.done).toBe(false);
    expect(part.detail).toBe('2 of 3');
    expect(done(input({ stagesSeparated: 3 }), 'staging')).toBe(true);
    expect(byId(evaluateObjectives(input({ totalSeparations: 0 })), 'staging')).toBeUndefined();
  });

  it('orbit needs a periapsis of 120 km, or 95 percent of a lower target', () => {
    expect(done(input({ periapsis: 119_999 }), 'orbit')).toBe(false);
    expect(done(input({ periapsis: 120_000 }), 'orbit')).toBe(true);
    expect(done(input({ periapsis: null }), 'orbit')).toBe(false);
    expect(done(input({ periapsis: 94_000, targetPeriapsis: 100e3 }), 'orbit')).toBe(false);
    expect(done(input({ periapsis: 95_000, targetPeriapsis: 100e3 }), 'orbit')).toBe(true);
    // A high target does not raise the bar above 120 km.
    expect(done(input({ periapsis: 120_000, targetPeriapsis: 500e3 }), 'orbit')).toBe(true);
  });

  it('target uses 15 percent or the floor, whichever is larger, and shows the orbit', () => {
    const base = { targetPeriapsis: 170e3, targetApoapsis: 36_500e3 };
    const o = byId(evaluateObjectives(input({ ...base, periapsis: 170e3, apoapsis: 36_500e3 })), 'target')!;
    expect(o.done).toBe(true);
    expect(o.detail).toBe('170 × 36,500 km');
    // Periapsis: floor of 20 km beats 15 percent of 170 km (25.5 km is larger, so it wins here).
    expect(done(input({ ...base, periapsis: 170e3 + 25_000, apoapsis: 36_500e3 }), 'target')).toBe(true);
    expect(done(input({ ...base, periapsis: 170e3 + 26_000, apoapsis: 36_500e3 }), 'target')).toBe(false);
    expect(done(input({ ...base, periapsis: 170e3, apoapsis: 36_500e3 * 1.14 }), 'target')).toBe(true);
    expect(done(input({ ...base, periapsis: 170e3, apoapsis: 36_500e3 * 1.16 }), 'target')).toBe(false);
    // Small orbits use the floors: 200 km target allows 30 km (15 percent) and 50 km on apoapsis.
    const low = { targetPeriapsis: 100e3 };
    expect(done(input({ ...low, periapsis: 119_000, apoapsis: 149_000 }), 'target')).toBe(true);
    expect(done(input({ ...low, periapsis: 100e3, apoapsis: 151_000 }), 'target')).toBe(false);
    expect(done(input({ ...base }), 'target')).toBe(false);
  });

  it('apoapsis target defaults to the periapsis target', () => {
    const o = byId(evaluateObjectives(input({ targetPeriapsis: 400e3, periapsis: 400e3, apoapsis: 410e3 })), 'target')!;
    expect(o.done).toBe(true);
    expect(o.detail).toBe('400 × 400 km');
  });

  it('has no target row without targets', () => {
    expect(byId(evaluateObjectives(input()), 'target')).toBeUndefined();
  });

  it('uses no em dashes in labels', () => {
    for (const o of evaluateObjectives(input({ targetPeriapsis: 1 }))) expect(o.label + (o.detail ?? '')).not.toMatch(/[—–]/);
  });
});

describe('starRating', () => {
  const objs = (ids: string[], total: string[] = ['liftoff', 'max-q', 'space', 'staging', 'orbit', 'target']): Objective[] =>
    total.map((id) => ({ id, label: id, done: ids.includes(id) }));

  it('rates 0 to 3 for a mission with a target', () => {
    expect(starRating(objs([]))).toBe(0);
    expect(starRating(objs(['liftoff', 'max-q']))).toBe(0);
    expect(starRating(objs(['space']))).toBe(1);
    expect(starRating(objs(['space', 'orbit']))).toBe(2);
    expect(starRating(objs(['space', 'orbit', 'target']))).toBe(3);
    expect(starRating(objs(['target']))).toBe(0);
  });

  it('without a target row, orbit plus everything else gives 3', () => {
    const t = ['liftoff', 'max-q', 'space', 'staging', 'orbit'];
    expect(starRating(objs(t, t))).toBe(3);
    expect(starRating(objs(['liftoff', 'max-q', 'space', 'orbit'], t))).toBe(2);
  });

  it('a failed flight is capped at 1 star', () => {
    expect(starRating(objs(['space', 'orbit', 'target']), true)).toBe(1);
    expect(starRating(objs([]), true)).toBe(0);
  });
});

describe('createObjectiveTracker', () => {
  const opts = { targetPeriapsis: 170e3, targetApoapsis: 36_500e3, totalSeparations: 2 };

  it('latches liftoff and space, and keeps maxima', () => {
    const tr = createObjectiveTracker(opts);
    tr.update(snap(0, { altitude: 10 }));
    tr.update(snap(30, { altitude: 120_000 }));
    const i = tr.update(snap(60, { altitude: 5_000 }));
    expect(i.maxAltitude).toBe(120_000);
    expect(done(i, 'liftoff')).toBe(true);
    expect(done(i, 'space')).toBe(true);
  });

  it('max-q passes once q has peaked and halved', () => {
    const tr = createObjectiveTracker(opts);
    expect(tr.update(snap(10, { q: 5_000 })).maxQPassed).toBe(false);
    expect(tr.update(snap(60, { q: 30_000 })).maxQPassed).toBe(false);
    expect(tr.update(snap(70, { q: 16_000 })).maxQPassed).toBe(false);
    expect(tr.update(snap(80, { q: 14_000 })).maxQPassed).toBe(true);
    // Stays passed.
    expect(tr.update(snap(90, { q: 29_000 })).maxQPassed).toBe(true);
  });

  it('a tiny pressure on the pad is not a max-q', () => {
    const tr = createObjectiveTracker(opts);
    tr.update(snap(0, { q: 100 }));
    expect(tr.update(snap(1, { q: 0 })).maxQPassed).toBe(false);
  });

  it('orbit latches but target follows the current orbit', () => {
    const tr = createObjectiveTracker(opts);
    const good = tr.update(snap(500, { periapsis: 170e3, apoapsis: 36_500e3 }));
    expect(done(good, 'orbit')).toBe(true);
    expect(done(good, 'target')).toBe(true);
    const burned = tr.update(snap(600, { periapsis: 170e3, apoapsis: 60_000e3 }));
    expect(done(burned, 'orbit')).toBe(true);
    expect(done(burned, 'target')).toBe(false);
    const lowered = tr.update(snap(700, { periapsis: -2_000e3, apoapsis: 36_500e3 }));
    expect(done(lowered, 'orbit')).toBe(true);
    expect(done(lowered, 'target')).toBe(false);
  });

  it('counts separations from the record up to the current time and latches them', () => {
    const tr = createObjectiveTracker(opts);
    const record = { stageSeparation: [100, null, 250], samples: [{ t: 400 }] } as unknown as FlightRecord;
    expect(tr.update(snap(50), record).stagesSeparated).toBe(0);
    expect(tr.update(snap(120), record).stagesSeparated).toBe(1);
    expect(tr.update(snap(300), record).stagesSeparated).toBe(2);
    expect(done(tr.update(snap(300), record), 'staging')).toBe(true);
  });

  it('flags failure only at the end of a failed flight', () => {
    const tr = createObjectiveTracker(opts);
    const mk = (outcome: string): FlightRecord =>
      ({ stageSeparation: [], samples: [{ t: 0 }, { t: 400 }], outcome: { outcome } }) as unknown as FlightRecord;
    expect(tr.update(snap(100), mk('impact')).failed).toBe(false);
    expect(tr.update(snap(400), mk('impact')).failed).toBe(true);
    expect(tr.update(snap(400), mk('nominal')).failed).toBe(false);
    expect(tr.update(snap(400), mk('degraded-orbit')).failed).toBe(false);
    expect(tr.update(snap(400)).failed).toBe(false);
  });

  it('resets when time goes back by more than a second and rebuilds from that snapshot', () => {
    const tr = createObjectiveTracker(opts);
    tr.update(snap(100, { altitude: 150_000, q: 20_000 }));
    tr.update(snap(200, { altitude: 150_000, q: 1_000 }));
    const back = tr.update(snap(20, { altitude: 2_000, q: 3_000 }));
    expect(back.maxAltitude).toBe(2_000);
    expect(back.maxQPassed).toBe(false);
    expect(done(back, 'space')).toBe(false);
  });

  it('a small step back (under 1 s) does not reset', () => {
    const tr = createObjectiveTracker(opts);
    tr.update(snap(100, { altitude: 150_000 }));
    expect(tr.update(snap(99.5, { altitude: 100 })).maxAltitude).toBe(150_000);
  });

  it('reset() clears everything', () => {
    const tr = createObjectiveTracker(opts);
    tr.update(snap(100, { altitude: 150_000, periapsis: 200e3 }));
    tr.reset();
    const i = tr.update(snap(100, { altitude: 10 }));
    expect(i.maxAltitude).toBe(10);
    expect(done(i, 'orbit')).toBe(false);
  });
});

describe('objectives on a real flight', () => {
  it('LVM3 on autopilot ends with liftoff, max-q, space, staging and orbit done', () => {
    const def = getMission('lvm3-m4')!;
    const aim = def.ascent.target;
    const tracker = createObjectiveTracker({
      targetPeriapsis: aim.perigeeAltitude,
      targetApoapsis: aim.apogeeAltitude ?? aim.perigeeAltitude,
      totalSeparations: def.vehicle().stages.length - 1,
    });
    const flight = startPilotedFlight(def);
    let last: ObjectivesInput | null = null;
    let simTime = 0;
    const look = (): void => {
      const samples = flight.record.samples;
      if (samples.length === 0) return;
      last = tracker.update(snapshotAt(flight.record, samples[samples.length - 1].t), flight.record);
    };
    look();
    while (!flight.ended && simTime < def.tMax + 100) {
      flight.advance(1);
      simTime += 1;
      look();
    }
    look();
    const objs = evaluateObjectives(last!);
    const notDone = objs.filter((o) => !o.done && o.id !== 'target').map((o) => o.id);
    expect(notDone).toEqual([]);
    expect(starRating(objs, last!.failed)).toBeGreaterThanOrEqual(2);
  }, 120_000);
});
