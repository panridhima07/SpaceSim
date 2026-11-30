import { describe, it, expect } from 'vitest';
import type { InstancedBufferAttribute } from 'three';
import type { FlightRecord, FlightSample } from '../mission/record';
import { buildExhaustTrail } from './exhaustTrail';

const EARTH_R = 6_378_137;
const N = 40;

/** Vertical-ish ascent: 40 samples at 0.5 s steps, altitude 25 m/s. Earth-fixed point on the equator. */
function makeRecord(opts: { thrust?: number; pos?: [number, number, number]; altBase?: number; altitude?: number } = {}): FlightRecord {
  const thrust = opts.thrust ?? 1.2e5;
  const samples: FlightSample[] = [];
  for (let i = 0; i < N; i++) {
    const t = i * 0.5;
    const alt = (opts.altBase ?? 0) + 25 * t;
    const pos = opts.pos
      ? ([opts.pos[0] + alt, opts.pos[1], opts.pos[2]] as [number, number, number])
      : ([EARTH_R + alt, 0, 0] as [number, number, number]);
    samples.push({
      t,
      pos,
      quat: [0, 0, 0, 1],
      vel: [25, 0, 0],
      altitude: opts.altitude ?? alt,
      speed: 25,
      mach: 0.1,
      q: 1000,
      accelG: 1.5,
      mass: 5e4,
      thrust,
      stage: 0,
    });
  }
  // Only the fields the exhaust trail reads are meaningful; the rest of FlightRecord is unused here.
  return {
    source: 'mission',
    samples,
    markers: [],
    earth: { angleAtLiftoff: 0, rate: 0 },
  } as unknown as FlightRecord;
}

describe('buildExhaustTrail', () => {
  it('has no puffs before a record is set', () => {
    const ex = buildExhaustTrail();
    ex.update(5, 1);
    expect(ex.trail.count).toBe(0);
    expect(ex.groundCloud.count).toBe(0);
    ex.dispose();
  });

  it('emits trail and ground-cloud puffs a few seconds into the flight', () => {
    const ex = buildExhaustTrail();
    ex.setRecord(makeRecord(), 2);
    ex.update(5, 1);
    expect(ex.trail.count).toBeGreaterThan(0);
    expect(ex.groundCloud.count).toBeGreaterThan(0);
    ex.dispose();
  });

  it('is scrub-safe: the same time gives the same puffs regardless of history', () => {
    const ex = buildExhaustTrail();
    ex.setRecord(makeRecord(), 2);

    ex.update(10, 1);
    const firstTrail = ex.trail.count;
    const firstGround = ex.groundCloud.count;
    const firstMatrices = Float32Array.from(ex.trail.instanceMatrix.array.slice(0, firstTrail * 16));
    const firstGroundMatrices = Float32Array.from(ex.groundCloud.instanceMatrix.array.slice(0, firstGround * 16));

    ex.update(3, 1);
    ex.update(10, 1);

    expect(ex.trail.count).toBe(firstTrail);
    expect(ex.groundCloud.count).toBe(firstGround);
    expect(Float32Array.from(ex.trail.instanceMatrix.array.slice(0, firstTrail * 16))).toEqual(firstMatrices);
    expect(Float32Array.from(ex.groundCloud.instanceMatrix.array.slice(0, firstGround * 16))).toEqual(firstGroundMatrices);
    ex.dispose();
  });

  it('emits no column puffs when every sample has zero thrust', () => {
    const ex = buildExhaustTrail();
    ex.setRecord(makeRecord({ thrust: 0 }), 2);
    ex.update(10, 1);
    expect(ex.trail.count).toBe(0);
    ex.dispose();
  });

  it('produces finite instance matrices when the path is over the pole', () => {
    // Over the pole the east vector is degenerate; the trail must still produce finite numbers.
    const ex = buildExhaustTrail();
    const rec = makeRecord({ pos: [0, 0, 0] });
    // Rebuild the samples so they climb along +Y (the app frame's pole axis).
    rec.samples = rec.samples.map((s) => ({ ...s, pos: [0, EARTH_R + s.altitude, 0] as [number, number, number] }));
    ex.setRecord(rec, 2);
    ex.update(8, 1);
    expect(ex.trail.count).toBeGreaterThan(0);
    const arr = ex.trail.instanceMatrix.array;
    for (let i = 0; i < ex.trail.count * 16; i++) expect(Number.isFinite(arr[i])).toBe(true);
    ex.dispose();
  });
});

const alphaOf = (ex: ReturnType<typeof buildExhaustTrail>): Float32Array =>
  (ex.trail.geometry.getAttribute('aAlpha') as InstancedBufferAttribute).array as Float32Array;
const sumAlpha = (ex: ReturnType<typeof buildExhaustTrail>): number => {
  const a = alphaOf(ex);
  let s = 0;
  for (let i = 0; i < ex.trail.count; i++) s += a[i];
  return s;
};
const snapshot = (ex: ReturnType<typeof buildExhaustTrail>): { n: number; m: Float32Array; a: Float32Array } => ({
  n: ex.trail.count,
  m: Float32Array.from(ex.trail.instanceMatrix.array.slice(0, ex.trail.count * 16)),
  a: Float32Array.from(alphaOf(ex).slice(0, ex.trail.count)),
});

describe('exhaust trail ageing, altitude and propellant', () => {
  it('is far thinner at 40 km than at sea level for the same throttle', () => {
    const low = buildExhaustTrail();
    low.setRecord(makeRecord(), 2);
    low.update(10, 1);
    const high = buildExhaustTrail();
    high.setRecord(makeRecord({ altBase: 40_000 }), 2);
    high.update(10, 1);
    expect(sumAlpha(low)).toBeGreaterThan(0);
    expect(sumAlpha(high)).toBeLessThan(0.25 * sumAlpha(low));
    low.dispose();
    high.dispose();
  });

  it('leaves nothing persistent above 80 km', () => {
    const ex = buildExhaustTrail();
    ex.setRecord(makeRecord({ altBase: 90_000 }), 2);
    ex.update(10, 1);
    expect(ex.trail.count).toBe(0);
    ex.dispose();
  });

  it('a solid trail is denser and outlives a liquid one', () => {
    const solid = buildExhaustTrail();
    solid.setRecord(makeRecord(), 2, [true]);
    const liquid = buildExhaustTrail();
    liquid.setRecord(makeRecord(), 2, [false]);
    solid.update(10, 1);
    liquid.update(10, 1);
    expect(sumAlpha(solid)).toBeGreaterThan(2 * sumAlpha(liquid));
    // Long after burnout the liquid smoke is gone and the solid smoke still shows.
    solid.update(60, 1);
    liquid.update(60, 1);
    expect(solid.trail.count).toBeGreaterThan(0);
    expect(liquid.trail.count).toBe(0);
    solid.dispose();
    liquid.dispose();
  });

  it('gives the same state at time T whether stepped forward or reached by passing T and coming back', () => {
    const ex = buildExhaustTrail();
    ex.setRecord(makeRecord(), 2, [true]);
    for (const t of [2, 4, 6, 8, 10]) ex.update(t, 1);
    const forward = snapshot(ex);
    ex.update(10, 1);
    for (const t of [18, 15, 12, 10]) ex.update(t, 1);
    const back = snapshot(ex);
    expect(back.n).toBe(forward.n);
    expect(back.m).toEqual(forward.m);
    expect(back.a).toEqual(forward.a);
    ex.dispose();
  });

  it('is frame-rate independent: 10 steps and 100 steps to the same T match', () => {
    const a = buildExhaustTrail();
    const b = buildExhaustTrail();
    a.setRecord(makeRecord(), 2);
    b.setRecord(makeRecord(), 2);
    for (let i = 1; i <= 10; i++) a.update((12 * i) / 10, 1);
    for (let i = 1; i <= 100; i++) b.update((12 * i) / 100, 1);
    const sa = snapshot(a), sb = snapshot(b);
    expect(sb.n).toBe(sa.n);
    for (let i = 0; i < sa.m.length; i++) expect(Math.abs(sa.m[i] - sb.m[i])).toBeLessThan(1e-5);
    for (let i = 0; i < sa.a.length; i++) expect(Math.abs(sa.a[i] - sb.a[i])).toBeLessThan(1e-5);
    a.dispose();
    b.dispose();
  });

  it('produces no NaN for NaN or negative altitude, or for a zero time step', () => {
    for (const altitude of [NaN, -500, Infinity]) {
      const ex = buildExhaustTrail();
      ex.setRecord(makeRecord({ altitude }), 2);
      ex.update(10, 1);
      ex.update(10, 1);
      ex.update(10, NaN);
      ex.update(NaN, 1);
      ex.update(10, 1);
      expect(ex.trail.count).toBeGreaterThan(0);
      const arr = ex.trail.instanceMatrix.array;
      for (let i = 0; i < ex.trail.count * 16; i++) expect(Number.isFinite(arr[i])).toBe(true);
      const al = alphaOf(ex);
      for (let i = 0; i < ex.trail.count; i++) expect(Number.isFinite(al[i])).toBe(true);
      ex.dispose();
    }
    // Duplicate sample times (zero dt between samples).
    const rec = makeRecord();
    rec.samples = rec.samples.map((s, i) => ({ ...s, t: Math.floor(i / 2) }));
    const ex = buildExhaustTrail();
    ex.setRecord(rec, 2);
    ex.update(9, 1);
    const arr = ex.trail.instanceMatrix.array;
    for (let i = 0; i < ex.trail.count * 16; i++) expect(Number.isFinite(arr[i])).toBe(true);
    ex.dispose();
  });

  it('never exceeds the puff cap and thins instead of cutting off', () => {
    const cap = 50;
    const ex = buildExhaustTrail(cap);
    ex.setRecord(makeRecord(), 2);
    let seed = 1;
    let sawFull = 0;
    for (let i = 0; i < 10_000; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      ex.update(10 + (seed / 4294967296) * 9.5, 1);
      expect(ex.trail.count).toBeLessThanOrEqual(cap);
      if (ex.trail.count >= cap * 0.6) sawFull++;
    }
    expect(sawFull).toBeGreaterThan(9_000);
    ex.dispose();
  });

  it('allocates nothing after construction: attribute and geometry identities stay', () => {
    const ex = buildExhaustTrail(100);
    ex.setRecord(makeRecord(), 2);
    const geo = ex.trail.geometry;
    const matArr = ex.trail.instanceMatrix.array;
    const matAttr = ex.trail.instanceMatrix;
    const aAttr = geo.getAttribute('aAlpha');
    const aArr = alphaOf(ex);
    for (let i = 0; i < 200; i++) ex.update(i * 0.1, 1);
    expect(ex.trail.geometry).toBe(geo);
    expect(ex.trail.instanceMatrix).toBe(matAttr);
    expect(ex.trail.instanceMatrix.array).toBe(matArr);
    expect(geo.getAttribute('aAlpha')).toBe(aAttr);
    expect(alphaOf(ex)).toBe(aArr);
    ex.dispose();
  });

  it('dispose frees geometries and the material without a document', () => {
    const ex = buildExhaustTrail();
    let n = 0;
    const hit = (): void => { n++; };
    ex.trail.geometry.addEventListener('dispose', hit);
    ex.groundCloud.geometry.addEventListener('dispose', hit);
    (ex.trail.material as import('three').Material).addEventListener('dispose', hit);
    expect(typeof document).toBe('undefined');
    ex.dispose();
    expect(n).toBe(3);
  });
});
