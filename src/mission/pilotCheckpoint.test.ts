import { describe, expect, it } from 'vitest';
import { LOG_CHUNK, checkpointCost, startPilotedFlight, type PilotedFlight } from './pilot';
import { getMission } from './vehicles';

// LVM3: boosters separate at ~127 s, the fairing at ~195 s, the core stage at ~305 s.
const def = getMission('lvm3-m4')!;
const FRAME = 1 / 30;

const newest = (f: PilotedFlight) => f.record.samples[f.record.samples.length - 1];

/** Fly `seconds` more, a frame at a time. */
function fly(f: PilotedFlight, seconds: number): void {
  const end = newest(f).t + seconds;
  while (newest(f).t < end && !f.ended) f.advance(FRAME);
}

/** Everything a restore has to bring back, copied out so later flying cannot change it. */
const snap = (f: PilotedFlight) => ({
  sample: structuredClone(newest(f)),
  state: structuredClone(f.state()),
  markers: structuredClone(f.record.markers),
  stageSeparation: [...f.record.stageSeparation!],
  fairingSeparation: f.record.fairingSeparation,
  count: f.record.samples.length,
});

/** Hand-fly from the autopilot's ascent: a short pitch input leaves a non-trivial command behind. */
function takeOver(f: PilotedFlight): void {
  fly(f, 20);
  f.setManual(true);
  f.setInput({ pitch: 1 });
  fly(f, 3);
  f.setInput({ pitch: 0 });
}

function close(a: readonly number[], b: readonly number[], rel = 1e-9): void {
  expect(a).toHaveLength(b.length);
  a.forEach((x, i) => expect(Math.abs(x - b[i])).toBeLessThanOrEqual(rel * Math.max(1, Math.abs(b[i]))));
}

/** Fly the same pilot inputs from `start` on, whichever flight it is. */
function continuation(f: PilotedFlight, seconds: number): void {
  f.setManual(true);
  f.setInput({ pitch: 0.5, yaw: 0 });
  fly(f, seconds);
}

function launchedTo(f: PilotedFlight, t: number): void {
  while (newest(f).t < t && !f.ended) f.advance(FRAME);
}

describe('PilotedFlight checkpoint / restore', () => {
  it('goes back to the saved moment across a staging event, and flies on like an unbroken flight', () => {
    const f = startPilotedFlight(def);
    launchedTo(f, 0);
    takeOver(f);
    fly(f, 77); // T+100, before the boosters let go at ~127 s
    const cp = f.checkpoint()!;
    expect(cp).not.toBeNull();
    expect(cp.t).toBeCloseTo(newest(f).t, 9);
    expect(cp.altitude).toBe(newest(f).altitude);
    const saved = snap(f);
    const record = f.record;
    const version = f.markerVersion;
    expect(saved.stageSeparation[1]).toBeNull();

    // Fly on differently, through the booster separation.
    f.setHold('prograde');
    f.setInput({ yaw: 1, pitch: 0 });
    fly(f, 40);
    expect(f.record.stageSeparation![1]).not.toBeNull();
    expect(f.record.markers.length).toBeGreaterThan(saved.markers.length);

    f.restore(cp);
    expect(f.record).toBe(record);
    expect(f.markerVersion).not.toBe(version);
    expect(newest(f).t).toBe(cp.t);
    const back = snap(f);
    expect(back.sample).toEqual(saved.sample);
    expect(back.state).toEqual(saved.state);
    expect(back.markers).toEqual(saved.markers);
    expect(back.stageSeparation).toEqual(saved.stageSeparation);
    expect(back.fairingSeparation).toBe(saved.fairingSeparation);
    expect(back.count).toBe(saved.count);
    expect(f.ended).toBe(false);

    // Same inputs from here as a flight that never saved or loaded.
    continuation(f, 40);
    const control = startPilotedFlight(def);
    launchedTo(control, 0);
    takeOver(control);
    fly(control, 77);
    continuation(control, 40);
    const a = newest(f), b = newest(control);
    expect(a.t).toBeCloseTo(b.t, 9);
    close(a.pos, b.pos);
    close(a.vel, b.vel);
    close([a.mass, a.stage], [b.mass, b.stage]);
    expect(f.record.stageSeparation).toEqual(control.record.stageSeparation);
    expect(f.record.stageSeparation![1]).not.toBeNull();
    expect(f.record.markers).toEqual(control.record.markers);
    expect(f.state()).toEqual(control.state());
  });

  it('restores a save made after a staging event, and the next one still happens', () => {
    const f = startPilotedFlight(def);
    launchedTo(f, 0);
    fly(f, 170); // boosters gone, fairing still on
    const cp = f.checkpoint()!;
    const saved = snap(f);
    expect(saved.stageSeparation[1]).not.toBeNull();
    expect(saved.fairingSeparation).toBeNull();

    f.setManual(true);
    f.setInput({ pitch: -1 });
    fly(f, 40); // past the fairing at ~195 s
    expect(f.record.fairingSeparation).not.toBeNull();

    f.restore(cp);
    const back = snap(f);
    expect(back.sample).toEqual(saved.sample);
    expect(back.stageSeparation).toEqual(saved.stageSeparation);
    expect(back.fairingSeparation).toBeNull();
    expect(back.state.manual).toBe(false);

    fly(f, 40);
    const control = startPilotedFlight(def);
    launchedTo(control, 0);
    fly(control, 170);
    fly(control, 40);
    close(newest(f).pos, newest(control).pos);
    close(newest(f).vel, newest(control).vel);
    expect(f.record.fairingSeparation).toBe(control.record.fairingSeparation);
    expect(f.record.fairingSeparation).not.toBeNull();
  });

  it('revives a flight that has ended', () => {
    const f = startPilotedFlight(def);
    launchedTo(f, 0);
    fly(f, 30);
    const cp = f.checkpoint()!;
    const saved = snap(f);

    // Tip it over at full dynamic pressure until it breaks up.
    f.setManual(true);
    f.setInput({ pitch: 1 });
    for (let i = 0; i < 6000 && !f.ended; i++) f.advance(1 / 60);
    expect(f.ended).toBe(true);
    expect(f.record.markers.some((m) => /breakup/i.test(m.label))).toBe(true);
    expect(f.checkpoint()).toBeNull();

    f.restore(cp);
    expect(f.ended).toBe(false);
    expect(snap(f).sample).toEqual(saved.sample);
    expect(f.record.markers.some((m) => /breakup/i.test(m.label))).toBe(false);
    const t = newest(f).t;
    fly(f, 5);
    expect(newest(f).t).toBeGreaterThan(t + 4.9);
  });

  it('refuses a save before liftoff, another flight\'s save, and a restore after finish', () => {
    const f = startPilotedFlight(def);
    expect(f.checkpoint()).toBeNull();
    f.advance(1);
    expect(f.checkpoint()).toBeNull();
    launchedTo(f, 0);
    fly(f, 5);
    const cp = f.checkpoint()!;
    expect(cp).not.toBeNull();

    const other = startPilotedFlight(def);
    launchedTo(other, 0);
    fly(other, 5);
    expect(() => other.restore(cp)).toThrow(/another flight/);

    f.finish();
    expect(f.checkpoint()).toBeNull();
    expect(() => f.restore(cp)).toThrow(/finished/);
  });

  it('keeps the checkpoint valid when the flight is restored to an earlier one and flown on', () => {
    const f = startPilotedFlight(def);
    launchedTo(f, 0);
    fly(f, 30);
    const early = f.checkpoint()!;
    fly(f, 30);
    const late = f.checkpoint()!;
    f.restore(early);
    fly(f, 10);
    f.restore(late);
    expect(newest(f).t).toBe(late.t);
  });
});

describe('PilotedFlight restoreAsync', () => {
  /** A flight with hand control in its log, past the booster separation, saved at about T+150. */
  function savedFlight() {
    const f = startPilotedFlight(def);
    launchedTo(f, 0);
    takeOver(f);
    fly(f, 127);
    const cp = f.checkpoint()!;
    return { f, cp, saved: snap(f) };
  }

  it('gives the same flight as restore, across a staging event, and reports progress up to 1', async () => {
    const { f, cp, saved } = savedFlight();
    expect(saved.stageSeparation[1]).not.toBeNull();
    const samplesArray = f.record.samples;
    const record = f.record;

    fly(f, 20);
    const progress: number[] = [];
    await f.restoreAsync(cp, { budgetMs: 3, onProgress: (x) => progress.push(x) });
    expect(f.restoring).toBe(false);
    expect(f.record).toBe(record);
    expect(f.record.samples).toBe(samplesArray);
    const viaAsync = snap(f);
    expect(viaAsync).toEqual(saved);
    expect(progress.length).toBeGreaterThan(1);
    expect(progress[progress.length - 1]).toBe(1);
    expect(progress.every((x, i) => x >= 0 && x <= 1 && (i === 0 || x >= progress[i - 1]))).toBe(true);

    fly(f, 20);
    f.restore(cp);
    expect(snap(f)).toEqual(viaAsync);

    // And it flies on like the synchronous restore: the same inputs give the same flight.
    await f.restoreAsync(cp);
    continuation(f, 10);
    const control = startPilotedFlight(def);
    launchedTo(control, 0);
    takeOver(control);
    fly(control, 127);
    continuation(control, 10);
    close(newest(f).pos, newest(control).pos);
    close(newest(f).vel, newest(control).vel);
    expect(f.state()).toEqual(control.state());
  }, 30_000);

  it('ignores controls while it runs, and the record shows no half state', async () => {
    const { f, cp, saved } = savedFlight();
    const before = f.record.samples[f.record.samples.length - 1];
    const count = f.record.samples.length;
    const markers = f.record.markers;
    let calls = 0;
    const promise = f.restoreAsync(cp, {
      budgetMs: 2,
      onProgress: (x) => {
        if (x >= 1) return; // the last call comes after the swap
        calls++;
        expect(f.restoring).toBe(true);
        f.advance(1);
        f.setInput({ pitch: -1, yaw: 1 });
        f.setManual(false);
        f.setHold('retrograde');
        f.setThrottle(0.2);
        expect(f.checkpoint()).toBeNull();
        expect(() => f.restore(cp)).toThrow(/in progress/);
        expect(f.record.samples).toHaveLength(count);
        expect(f.record.samples[count - 1]).toBe(before);
        expect(f.record.markers).toBe(markers);
      },
    });
    expect(f.restoring).toBe(true);
    await expect(f.restoreAsync(cp)).rejects.toThrow(/in progress/);
    await promise;
    expect(calls).toBeGreaterThan(1);
    expect(f.restoring).toBe(false);
    expect(snap(f)).toEqual(saved);
    // What the ignored calls would have logged must not replay either.
    const again = f.checkpoint()!;
    fly(f, 5);
    await f.restoreAsync(again);
    expect(snap(f)).toEqual(saved);
  }, 30_000);

  it('leaves the flight exactly as it was when aborted, and can load again afterwards', async () => {
    const { f, cp, saved } = savedFlight();
    fly(f, 15);
    const record = f.record;
    const recordBefore = structuredClone(record);
    const stateBefore = structuredClone(f.state());
    const version = f.markerVersion;

    const controller = new AbortController();
    const promise = f.restoreAsync(cp, { budgetMs: 2, signal: controller.signal, onProgress: () => controller.abort() });
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
    expect(f.restoring).toBe(false);
    expect(f.record).toBe(record);
    expect(structuredClone(f.record)).toEqual(recordBefore);
    expect(f.state()).toEqual(stateBefore);
    expect(f.markerVersion).toBe(version);

    // An already aborted signal never starts, and the flight carries on and can still be loaded.
    await expect(f.restoreAsync(cp, { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    const t = newest(f).t;
    fly(f, 1);
    expect(newest(f).t).toBeGreaterThan(t);
    await f.restoreAsync(cp);
    expect(snap(f)).toEqual(saved);
  }, 30_000);

  it('finish() during a load drops the load and leaves the flight as it was', async () => {
    const { f, cp } = savedFlight();
    const t = newest(f).t;
    const promise = f.restoreAsync(cp, { budgetMs: 1 });
    const rejected = expect(promise).rejects.toMatchObject({ name: 'AbortError' });
    f.finish();
    await rejected;
    expect(f.restoring).toBe(false);
    expect(newest(f).t).toBe(t);
  }, 30_000);

  it('rejects another flight\'s save and a save after finish', async () => {
    const { f, cp } = savedFlight();
    const other = startPilotedFlight(def);
    await expect(other.restoreAsync(cp)).rejects.toThrow(/another flight/);
    f.finish();
    await expect(f.restoreAsync(cp)).rejects.toThrow(/finished/);
  }, 30_000);
});

describe('PilotedFlight log size', () => {
  it('costs a checkpoint at most one segment, however long the flight, and shares the rest', () => {
    const f = startPilotedFlight(def);
    launchedTo(f, 0);
    f.setManual(true);
    const step = 1 / 60;
    const flyFor = (n: number): void => { for (let i = 0; i < n && !f.ended; i++) f.advance(step); };
    flyFor(600);
    const early = f.checkpoint()!;
    flyFor(LOG_CHUNK * 2 + 500); // ~2.5 minutes more, several sealed segments
    const late = f.checkpoint()!;
    const again = f.checkpoint()!;

    expect(checkpointCost(early).ownEntries).toBeLessThanOrEqual(LOG_CHUNK);
    expect(checkpointCost(late).ownEntries).toBeLessThanOrEqual(LOG_CHUNK);
    // Nothing happened between the last two: the second is the same pointer, nothing was copied.
    expect(checkpointCost(again)).toEqual(checkpointCost(late));
    // The log grew by thousands of entries; segments, not entries, are what a checkpoint holds.
    expect(checkpointCost(late).segments).toBeGreaterThan(checkpointCost(early).segments);
    expect(checkpointCost(late).segments).toBeLessThanOrEqual(5);
    const frozen: unknown = Object.getOwnPropertyNames(late);
    expect(frozen).toEqual(['t', 'altitude']);
  }, 30_000);

  it('keeps a save from an abandoned branch valid (segments are shared, never overwritten)', async () => {
    const f = startPilotedFlight(def);
    launchedTo(f, 0);
    fly(f, 10);
    const early = f.checkpoint()!;
    fly(f, 10);
    const late = f.checkpoint()!;
    const lateSample = structuredClone(newest(f));
    await f.restoreAsync(early);
    f.setManual(true);
    f.setInput({ pitch: 1 });
    fly(f, 15);
    await f.restoreAsync(late);
    expect(newest(f)).toEqual(lateSample);
  }, 30_000);
});

