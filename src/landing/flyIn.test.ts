import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { FLY_IN_S, flyInPose, flyInStart, type FlyInPose, type FlyInStart } from './flyIn';

const END = new THREE.Vector3(13, 5, 13);
const mkOut = (): FlyInPose => ({ position: new THREE.Vector3(), up: new THREE.Vector3(), lookAt: new THREE.Vector3(), done: false });
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
// 1e-9 relative to the vector's size (positions here are millions of metres, so absolute 1e-9 is below double precision)
const near = (a: THREE.Vector3, b: THREE.Vector3, eps = 1e-9) => expect(a.distanceTo(b)).toBeLessThan(eps * Math.max(1, a.length(), b.length()));

const farStart = (): FlyInStart => ({ pos: V(2e6, 1e6, -3e6), target: V(1e5, -2e5, 5e4), up: V(0.1, 0.9, 0.2).normalize() });
const R_MOON = 1_737_400, LANDER_ALT = 20_000;
const MOON_C = V(0, -(R_MOON + LANDER_ALT), 0);
const belowStart = (): FlyInStart => {
  const a = (-30 * Math.PI) / 180;
  return { pos: V(Math.cos(a), Math.sin(a), 0).multiplyScalar(5e6), target: V(0, 0, 0), up: V(0, 1, 0) };
};

describe('flyInPose', () => {
  it('starts exactly at the start state', () => {
    const st = farStart();
    const p = flyInPose(st, END, 0, mkOut());
    near(p.position, st.pos);
    near(p.up, st.up);
    near(p.lookAt, st.target);
    expect(p.done).toBe(false);
  });

  it('ends at the end point looking at the lander with up = +Y', () => {
    for (const t of [FLY_IN_S, FLY_IN_S + 3]) {
      const p = flyInPose(farStart(), END, t, mkOut());
      near(p.position, END);
      near(p.up, V(0, 1, 0));
      near(p.lookAt, V(0, 0, 0));
      expect(p.done).toBe(true);
    }
  });

  it('closes the distance monotonically and without jumps', () => {
    const st = farStart();
    const out = mkOut();
    let prevD = Infinity;
    const prev = new THREE.Vector3();
    for (let i = 0; i <= 200; i++) {
      const d = flyInPose(st, END, (i / 200) * FLY_IN_S, out).position.length();
      expect(d).toBeLessThanOrEqual(prevD + 1e-6);
      prevD = d;
    }
    let maxFrac = 0;
    const n = FLY_IN_S * 60;
    for (let i = 0; i <= n; i++) {
      const p = flyInPose(st, END, i / 60, out).position;
      if (i > 0) maxFrac = Math.max(maxFrac, p.distanceTo(prev) / Math.max(p.length(), 1e-9));
      prev.copy(p);
    }
    expect(maxFrac).toBeLessThan(0.12);
  });

  it('lifts a below-horizon start above the horizon during the first quarter of the move', () => {
    const st = belowStart();
    const out = mkOut();
    const n = 2000;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * FLY_IN_S;
      const u = Math.min(1, t / FLY_IN_S), s = u * u * u * (u * (6 * u - 15) + 10);
      const p = flyInPose(st, END, t, out).position;
      if (s >= 0.25) expect(p.y / p.length()).toBeGreaterThanOrEqual(0.19);
    }
  });

  // A far-side start is lifted above the lander's horizon before the distance closes. An earlier version lifted
  // only the direction and passed 108 km inside the Moon at t = 1.3 s.
  it('never comes within the Moon (lander 20 km above a 1,737,400 m sphere)', () => {
    const st = belowStart();
    const out = mkOut();
    let closest = Infinity;
    const n = 2000;
    for (let i = 0; i <= n; i++) {
      closest = Math.min(closest, flyInPose(st, END, (i / n) * FLY_IN_S, out).position.distanceTo(MOON_C) - R_MOON);
    }
    expect(closest).toBeGreaterThanOrEqual(0);
  });

  it('is pure and returns the same out object', () => {
    const st = farStart();
    const a = mkOut();
    const alone = flyInPose(st, END, 3, a);
    const snap = { position: alone.position.clone(), up: alone.up.clone(), lookAt: alone.lookAt.clone(), done: alone.done };
    const b = mkOut();
    flyInPose(st, END, 1, b);
    flyInPose(st, END, 4, b);
    const r = flyInPose(st, END, 3, b);
    expect(r).toBe(b);
    near(r.position, snap.position, 1e-12);
    near(r.up, snap.up, 1e-12);
    near(r.lookAt, snap.lookAt, 1e-12);
    expect(r.done).toBe(snap.done);
  });
});

describe('flyInStart', () => {
  it('scales the camera-to-target offset by the ratio of field-of-view tangents', () => {
    const pos = V(1000, 2000, 3000), target = V(100, 200, 300);
    const s = flyInStart(pos, target, V(0, 1, 0), 60, 45, 1e9)!;
    const lens = Math.tan((30 * Math.PI) / 180) / Math.tan((22.5 * Math.PI) / 180);
    near(s.pos, pos.clone().sub(target).multiplyScalar(lens).add(target), 1e-6);
    near(s.target, target);
    // inputs are not mutated
    near(pos, V(1000, 2000, 3000));
  });

  it('clamps the distance and scales the target with it', () => {
    const s = flyInStart(V(1e8, 0, 0), V(1e6, 0, 0), V(0, 1, 0), 50, 50, 8e6)!;
    expect(s.pos.length()).toBeCloseTo(8e6, 3);
    expect(s.target.x).toBeCloseTo(1e6 * (8e6 / 1e8), 3);
  });

  it('returns null when there is nothing sensible to start from', () => {
    const up = V(0, 1, 0);
    expect(flyInStart(V(NaN, 0, 0), V(0, 0, 0), up, 50, 50, 8e6)).toBeNull();
    expect(flyInStart(V(0, 0, 0), V(0, 0, 0), up, 50, 50, 8e6)).toBeNull();
    expect(flyInStart(V(5, 5, 5), V(0, 0, 0), V(NaN, 0, 0), 50, 50, 8e6)).toBeNull();
    expect(flyInStart(V(5, 5, 5), V(0, 0, 0), V(Infinity, 0, 0), 50, 50, 8e6)).toBeNull();
  });
});
