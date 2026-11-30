import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  applyFlatStyle,
  buildExhaust,
  buildLandingPuff,
  buildParachute,
  buildSky,
  buildSmokeTrail,
  buildTrajectoryLine,
  quatToThree,
  smokeForThrust,
  vecRel,
} from './effects';
import { FINISH_LOOK, partMaterial } from './parts/types';
import { disposeGroup } from './rocketMesh';


describe('buildExhaust', () => {
  it('is hidden at zero thrust', () => {
    const ex = buildExhaust();
    ex.update(0, 10, 0.0125, 0);
    expect(ex.group.visible).toBe(false);
  });

  it('is visible and longer at higher thrust', () => {
    const ex = buildExhaust();
    const outer = ex.group.children[0];

    ex.update(2, 10, 0.0125, 0);
    expect(ex.group.visible).toBe(true);
    const low = outer.scale.y;

    ex.update(10, 10, 0.0125, 0);
    expect(outer.scale.y).toBeGreaterThan(low);
  });

  it('follows the newtons, not the share of the motor peak, within bounds', () => {
    const ex = buildExhaust();
    const outer = ex.group.children[0];
    const r = 0.0125;
    const sizeAt = (n: number): [number, number] => {
      ex.update(n, n, r, 0); // always at the motor's own peak
      return [outer.scale.y, outer.scale.x];
    };
    const small = sizeAt(5);
    const big = sizeAt(500);
    expect(big[0]).toBeGreaterThan(3 * small[0]);
    expect(big[1]).toBeGreaterThan(1.5 * small[1]);
    for (const n of [0.001, 1e7]) {
      const [length, width] = sizeAt(n);
      expect(length).toBeGreaterThan(2 * r);
      expect(length).toBeLessThan(35 * r);
      expect(width).toBeGreaterThan(0.4 * r);
      expect(width).toBeLessThan(1.8 * r);
    }
  });
});

describe('smoke and thrust', () => {
  it('puffs come faster and bigger with more thrust', () => {
    const small = smokeForThrust(5, 0.0125);
    const big = smokeForThrust(500, 0.0125);
    expect(big.rate).toBeGreaterThan(small.rate);
    expect(big.size).toBeGreaterThan(small.size);
    expect(big.rate).toBeLessThanOrEqual(60);
    expect(smokeForThrust(0, 0.0125)).toEqual({ rate: 0, size: 0 });
  });

  /** Burst at a pad on the Earth's surface, then the live puffs relative to it after `age` s. */
  const cloud = (thrust: number, age: number): { count: number; spread: number; scale: number; low: number } => {
    const smoke = buildSmokeTrail();
    const mesh = smoke.object as THREE.InstancedMesh;
    const pad: [number, number, number] = [0, 6_371_000, 0];
    smoke.burst(pad, thrust, 0.025);
    smoke.update(age, pad);
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    let spread = 0;
    let scale = 0;
    let low = Infinity;
    let count = 0;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      const s = new THREE.Vector3().setFromMatrixScale(m).x;
      if (s === 0) continue;
      count++;
      p.setFromMatrixPosition(m);
      spread = Math.max(spread, Math.hypot(p.x, p.z));
      low = Math.min(low, p.y);
      scale = Math.max(scale, s);
    }
    return { count, spread, scale, low };
  };

  it('ignition cloud spreads along the ground, scales with thrust and dies out', () => {
    const early = cloud(10, 0.05);
    const later = cloud(10, 1);
    const strong = cloud(300, 1);
    expect(later.spread).toBeGreaterThan(early.spread);
    expect(later.low).toBeGreaterThan(0);
    expect(strong.spread).toBeGreaterThan(later.spread);
    expect(strong.scale).toBeGreaterThan(later.scale);
    expect(strong.count).toBeGreaterThan(later.count);
    expect(cloud(300, 4).count).toBe(0);
    expect(cloud(0, 0.1).count).toBe(0);
  });
});

describe('buildSmokeTrail', () => {
  it('places an instance at pos - origin', () => {
    const smoke = buildSmokeTrail(3);
    const mesh = smoke.object as THREE.InstancedMesh;
    smoke.emit([10, 20, 30], 1);
    smoke.update(0, [9, 19, 29]);

    expect(mesh.count).toBe(1);
    const m = new THREE.Matrix4().fromArray(mesh.instanceMatrix.array, 0);
    const p = new THREE.Vector3().setFromMatrixPosition(m);
    expect(p.x).toBeCloseTo(1, 5);
    expect(p.y).toBeCloseTo(1, 5);
    expect(p.z).toBeCloseTo(1, 5);
  });

  it('recycles slots after maxPuffs and never exceeds the capacity', () => {
    const smoke = buildSmokeTrail(3);
    const mesh = smoke.object as THREE.InstancedMesh;
    for (let i = 0; i < 5; i++) smoke.emit([i * 100, 0, 0], 1);
    smoke.update(0, [0, 0, 0]);
    expect(mesh.count).toBe(3);

    // The 5th emit (index 4) went into slot 1 (4 % 3), so slot 1 holds x = 400.
    const m = new THREE.Matrix4().fromArray(mesh.instanceMatrix.array, 1 * 16);
    expect(new THREE.Vector3().setFromMatrixPosition(m).x).toBeCloseTo(400, 3);
  });

  it('grows and then shrinks to zero scale at end of life', () => {
    const smoke = buildSmokeTrail(2);
    const mesh = smoke.object as THREE.InstancedMesh;
    smoke.emit([0, 0, 0], 1);
    // At age 5.9 s: u = 0.983, grow = 2.97, fade = (1 - u) / 0.3 ~ 0.056, scale ~ 0.17.
    smoke.update(5.9, [0, 0, 0]);
    const late = new THREE.Matrix4().fromArray(mesh.instanceMatrix.array, 0);
    const lateScale = new THREE.Vector3().setFromMatrixScale(late).x;
    expect(lateScale).toBeGreaterThan(0);
    expect(lateScale).toBeLessThan(2.97);

    smoke.update(0.5, [0, 0, 0]); // age 6.4 s -> dead
    const dead = new THREE.Matrix4().fromArray(mesh.instanceMatrix.array, 0);
    expect(dead.elements[0]).toBe(0);
    expect(dead.elements[5]).toBe(0);
  });
});

describe('buildTrajectoryLine', () => {
  it('draw range grows and vertices are relative to origin', () => {
    const tr = buildTrajectoryLine(10);
    const origin: [number, number, number] = [1e6, 0, 0];
    tr.push([1e6 + 1, 2, 3]);
    tr.push([1e6 + 4, 5, 6]);
    tr.update(origin);

    const geo = tr.line.geometry;
    expect(geo.drawRange.count).toBe(2);
    const arr = geo.getAttribute('position').array as Float32Array;
    expect(arr[0]).toBeCloseTo(1, 5);
    expect(arr[1]).toBeCloseTo(2, 5);
    expect(arr[2]).toBeCloseTo(3, 5);
    expect(arr[3]).toBeCloseTo(4, 5);

    tr.push([1e6, 0, 0]);
    tr.update(origin);
    expect(geo.drawRange.count).toBe(3);
    expect(tr.line.frustumCulled).toBe(false);

    tr.clear();
    tr.update(origin);
    expect(geo.drawRange.count).toBe(0);
  });

  it('setAll replaces points and caps at maxPoints', () => {
    const tr = buildTrajectoryLine(2);
    tr.setAll([[0, 0, 0], [1, 0, 0], [2, 0, 0]]);
    tr.update([0, 0, 0]);
    expect(tr.line.geometry.drawRange.count).toBe(2);
  });

  it('setFromLog keeps first and last points when log exceeds capacity', () => {
    const tr = buildTrajectoryLine(4);
    const log = Array.from({ length: 10 }, (_, i) => ({
      t: i,
      pos: [i * 10, i * 20, 0] as [number, number, number],
    }));
    tr.setFromLog(log);
    tr.update([0, 0, 0]);
    expect(tr.line.geometry.drawRange.count).toBe(4);
    const arr = tr.line.geometry.getAttribute('position').array as Float32Array;
    expect(arr[0]).toBeCloseTo(0, 5);
    expect(arr[1]).toBeCloseTo(0, 5);
    expect(arr[9]).toBeCloseTo(90, 5);
    expect(arr[10]).toBeCloseTo(180, 5);
  });

  it('identical setFromLog + update does not re-upload the buffer', () => {
    const tr = buildTrajectoryLine(20);
    const log = Array.from({ length: 6 }, (_, i) => ({
      t: i,
      pos: [i, 0, 0] as [number, number, number],
    }));
    const origin: [number, number, number] = [0, 0, 0];
    tr.setFromLog(log);
    tr.update(origin);
    const attr = tr.line.geometry.getAttribute('position') as THREE.BufferAttribute;
    const v = attr.version;
    tr.setFromLog(log);
    tr.update([0, 0, 0]);
    expect(attr.version).toBe(v);
    tr.update([1, 0, 0]); // origin moved -> rewrite
    expect(attr.version).toBe(v + 1);
    log.push({ t: 6, pos: [6, 0, 0] });
    tr.setFromLog(log);
    tr.update([1, 0, 0]);
    expect(attr.version).toBe(v + 2);
    expect(tr.line.geometry.drawRange.count).toBe(7);
  });

  it('setFromLog with maxT shows no point later than t', () => {
    const tr = buildTrajectoryLine(20);
    const log = Array.from({ length: 6 }, (_, i) => ({
      t: i * 2,
      pos: [i * 5, 0, 0] as [number, number, number],
    }));
    tr.setFromLog(log, 5);
    tr.update([0, 0, 0]);
    // Samples at t = 0, 2, 4 are <= 5 (3 points); t = 6, 8, 10 are excluded.
    expect(tr.line.geometry.drawRange.count).toBe(3);
    const arr = tr.line.geometry.getAttribute('position').array as Float32Array;
    expect(arr[6]).toBeCloseTo(10, 5);
  });
});

describe('buildParachute', () => {
  it('has a bounding box width of about the diameter', () => {
    const d = 0.3;
    const chute = buildParachute(d);
    const box = new THREE.Box3().setFromObject(chute);
    const size = box.getSize(new THREE.Vector3());
    expect(Math.abs(size.x - d)).toBeLessThan(d * 0.01);
    expect(Math.abs(size.z - d)).toBeLessThan(d * 0.01);
  });

  it('opens upward with the canopy rim 1.2 * diameter above the origin', () => {
    const d = 0.5;
    const chute = buildParachute(d);
    const box = new THREE.Box3().setFromObject(chute);
    // Canopy dome top is rim + radius; shrouds reach the origin at y = 0.
    expect(box.min.y).toBeCloseTo(0, 5);
    expect(box.max.y).toBeCloseTo(1.2 * d + d / 2, 3);
  });
});

describe('buildSky', () => {
  it('does not throw and sets uniforms', () => {
    const sky = buildSky();
    expect(() =>
      sky.update(30_000, new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, 0)),
    ).not.toThrow();
    const mat = sky.mesh.material as THREE.ShaderMaterial;
    expect(mat.uniforms.uOpacity.value).toBeGreaterThan(0);
    expect(mat.uniforms.uOpacity.value).toBeLessThan(1);
    expect(mat.side).toBe(THREE.BackSide);
    expect(mat.depthWrite).toBe(false);
    expect(sky.mesh.renderOrder).toBe(-1);
  });

  it('fades out fully above 70 km and is opaque below 15 km', () => {
    const sky = buildSky();
    const mat = sky.mesh.material as THREE.ShaderMaterial;
    const up = new THREE.Vector3(0, 1, 0);
    const sun = new THREE.Vector3(0, 1, 0);
    sky.update(5_000, sun, up);
    expect(mat.uniforms.uOpacity.value).toBe(1);
    sky.update(100_000, sun, up);
    expect(mat.uniforms.uOpacity.value).toBe(0);
  });

  it('is darker at night but never black', () => {
    const sky = buildSky();
    const mat = sky.mesh.material as THREE.ShaderMaterial;
    const up = new THREE.Vector3(0, 1, 0);
    sky.update(0, new THREE.Vector3(0, 1, 0), up);
    const dayLum = (mat.uniforms.uHorizon.value as THREE.Color).r;
    sky.update(0, new THREE.Vector3(0, -1, 0), up);
    const nightLum = (mat.uniforms.uHorizon.value as THREE.Color).r;
    expect(nightLum).toBeLessThan(dayLum);
    expect(nightLum).toBeGreaterThan(0);
  });
});

describe('applyFlatStyle', () => {
  it('swaps MeshStandardMaterial for MeshLambertMaterial and keeps colour', () => {
    const root = new THREE.Group();
    const std = new THREE.MeshStandardMaterial({ color: 0xe2552f, transparent: true, opacity: 0.5 });
    root.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), std));
    applyFlatStyle(root);
    const mesh = root.children[0] as THREE.Mesh;
    const mat = mesh.material as THREE.MeshLambertMaterial;
    expect(mat).toBeInstanceOf(THREE.MeshLambertMaterial);
    expect(mat.color.getHex()).toBe(0xe2552f);
    expect(mat.transparent).toBe(true);
    expect(mat.opacity).toBe(0.5);
    expect(mat.flatShading).toBe(false);
  });

  it('gives a part finish its highlight and keeps matte and unmarked surfaces flat', () => {
    const ctx = { cutaway: false, maxRadius: 0.025, rocketLength: 0.3 };
    const root = new THREE.Group();
    const box = new THREE.BoxGeometry(1, 1, 1);
    const add = (m: THREE.Material): THREE.Mesh => { const mesh = new THREE.Mesh(box, m); root.add(mesh); return mesh; };
    const gloss = add(partMaterial(0xe2552f, ctx, { finish: 'gloss', offset: true }));
    const metal = add(partMaterial(0x9aa3ad, ctx, { finish: 'metal' }));
    const satin = add(partMaterial(0x9aa3ad, ctx, { finish: 'satin' }));
    const matte = add(partMaterial(0xb08d5e, ctx, { finish: 'matte' }));
    const plain = add(partMaterial(0xb08d5e, ctx));
    applyFlatStyle(root);
    const g = gloss.material as THREE.MeshPhongMaterial;
    const m = metal.material as THREE.MeshPhongMaterial;
    const s = satin.material as THREE.MeshPhongMaterial;
    expect(g).toBeInstanceOf(THREE.MeshPhongMaterial);
    expect(g.color.getHex()).toBe(0xe2552f);
    expect(g.shininess).toBe(FINISH_LOOK.gloss.shininess);
    expect(g.polygonOffset).toBe(true);
    expect(g.polygonOffsetFactor).toBe(-2);
    expect(m).toBeInstanceOf(THREE.MeshPhongMaterial);
    expect(m.shininess).toBeGreaterThan(g.shininess);
    expect(g.shininess).toBeGreaterThan(s.shininess);
    expect(m.specular.g).toBeGreaterThan(g.specular.g);
    expect(matte.material).toBeInstanceOf(THREE.MeshLambertMaterial);
    expect(plain.material).toBeInstanceOf(THREE.MeshLambertMaterial);
    expect((plain.material as THREE.MeshLambertMaterial).polygonOffset).toBe(false);
  });
});

describe('helpers', () => {
  it('vecRel subtracts in float64', () => {
    const v = vecRel([1e6 + 0.25, 2, 3], [1e6, 1, 1]);
    expect(v.x).toBeCloseTo(0.25, 9);
    expect(v.y).toBe(1);
    expect(v.z).toBe(2);
  });

  it('quatToThree maps [x,y,z,w]', () => {
    const q = quatToThree([0, 0, Math.SQRT1_2, Math.SQRT1_2]);
    expect(q.z).toBeCloseTo(Math.SQRT1_2, 9);
    expect(q.w).toBeCloseTo(Math.SQRT1_2, 9);
  });
});

// ---------- Flight effects: flame, tracking smoke, ejection puff, chute, streamer, dust ----------

type Rig = { update(s: number, t?: number): void; setInflation(f: number, t?: number): void; diameter: number };
const rigOf = (g: THREE.Object3D): Rig => g.userData.rig as Rig;
const R = 0.0125;

/** Everything about a subtree's pose that a renderer would draw, as plain numbers. */
function snapshot(root: THREE.Object3D): number[] {
  const out: number[] = [];
  root.traverse((o) => {
    out.push(o.visible ? 1 : 0, o.position.x, o.position.y, o.position.z, o.scale.x, o.scale.y, o.scale.z);
    out.push(o.rotation.x, o.rotation.y, o.rotation.z);
    const mat = (o as THREE.Mesh).material as { opacity?: number } | undefined;
    if (mat && typeof mat.opacity === 'number') out.push(mat.opacity);
    const inst = o as THREE.InstancedMesh;
    if (inst.isInstancedMesh) out.push(...Array.from(inst.instanceMatrix.array));
    const geo = (o as THREE.Mesh).geometry;
    if (geo && o.name === 'streamer-ribbon') out.push(...Array.from(geo.getAttribute('position').array));
  });
  return out;
}

function geometrySet(root: THREE.Object3D): string[] {
  const ids: string[] = [];
  root.traverse((o) => {
    const geo = (o as THREE.Mesh).geometry;
    if (geo) ids.push(`${geo.uuid}:${geo.getAttribute('position').count}`);
  });
  return ids;
}

describe('motor flame cues', () => {
  it('flame length is zero at zero thrust and grows with thrust', () => {
    const ex = buildExhaust();
    const outer = ex.group.children[0] as THREE.Mesh;
    ex.update(0, 10, R, 0, { sinceIgnition: 1 });
    expect(outer.visible).toBe(false);
    expect(outer.scale.y).toBe(0);
    ex.update(3, 10, R, 0, { sinceIgnition: 1 });
    const low = outer.scale.y;
    ex.update(30, 10, R, 0, { sinceIgnition: 1 });
    expect(low).toBeGreaterThan(0);
    expect(outer.scale.y).toBeGreaterThan(low);
  });

  it('has a bright core inside a softer outer flame, and the core burns whiter when harder', () => {
    const ex = buildExhaust();
    const outer = ex.group.children[0] as THREE.Mesh;
    const inner = ex.group.children[1] as THREE.Mesh;
    ex.update(5, 5, R, 0, { sinceIgnition: 1 });
    expect((inner.material as THREE.MeshBasicMaterial).opacity)
      .toBeGreaterThan((outer.material as THREE.MeshBasicMaterial).opacity);
    expect(inner.scale.y).toBeLessThan(outer.scale.y);
    const soft = (inner.material as THREE.MeshBasicMaterial).color.b;
    ex.update(500, 500, R, 0, { sinceIgnition: 1 });
    expect((inner.material as THREE.MeshBasicMaterial).color.b).toBeGreaterThan(soft);
  });

  it('flares at ignition and settles after 0.25 s', () => {
    const ex = buildExhaust();
    const glow = ex.group.children[2] as THREE.Sprite;
    const op = (): number => (glow.material as THREE.SpriteMaterial).opacity;
    ex.update(10, 10, R, 0, { sinceIgnition: 0 });
    const flare = glow.scale.x;
    const flareOp = op();
    ex.update(10, 10, R, 0, { sinceIgnition: 0.5 });
    expect(flare).toBeGreaterThan(glow.scale.x * 1.5);
    expect(flareOp).toBeGreaterThan(op());
  });

  it('tracking smoke is visible between burnout and ejection and gone after', () => {
    const ex = buildExhaust();
    const track = ex.group.children[3];
    ex.update(0, 10, R, 0, { sinceBurnout: 1 });
    expect(track.visible).toBe(true);
    expect(ex.group.visible).toBe(true);
    expect((ex.group.children[0] as THREE.Mesh).visible).toBe(false); // flame cut cleanly
    ex.update(0, 10, R, 0, { sinceBurnout: 1, ejected: true });
    expect(track.visible).toBe(false);
    expect(ex.group.visible).toBe(false);
    ex.update(0, 10, R, 0, { sinceBurnout: 20 });
    expect(track.visible).toBe(false);
    ex.update(0, 10, R, 0, { sinceBurnout: -1 });
    expect(track.visible).toBe(false);
  });

  it('tracking smoke thins as burnout recedes', () => {
    const ex = buildExhaust();
    const track = ex.group.children[3] as THREE.InstancedMesh;
    const total = (): number => {
      let sum = 0;
      for (let i = 0; i < track.count; i++) {
        const m = new THREE.Matrix4().fromArray(track.instanceMatrix.array, i * 16);
        sum += new THREE.Vector3().setFromMatrixScale(m).x;
      }
      return sum;
    };
    ex.update(0, 10, R, 0, { sinceBurnout: 0.8 });
    const early = total();
    ex.update(0, 10, R, 0, { sinceBurnout: 4.5 });
    expect(total()).toBeLessThan(early);
  });

  it('infers burnout from the thrust going off when no cues are passed', () => {
    const ex = buildExhaust();
    ex.update(10, 10, R, 1);
    ex.update(0, 10, R, 3);
    expect(ex.group.children[3].visible).toBe(true);
    ex.update(0, 10, R, 30);
    expect(ex.group.visible).toBe(false);
  });

  it('shows the ejection puff within 0.7 s of the event and hides it after', () => {
    const ex = buildExhaust();
    const puff = ex.group.children[4] as THREE.Sprite;
    ex.update(0, 10, R, 0, { sinceEjection: 0.05, bodyLength: 0.3 });
    expect(puff.visible).toBe(true);
    expect(ex.group.visible).toBe(true);
    expect(puff.position.y).toBeCloseTo(0.3, 6);
    const small = puff.scale.x;
    ex.update(0, 10, R, 0, { sinceEjection: 0.6 });
    expect(puff.visible).toBe(true);
    expect(puff.scale.x).toBeGreaterThan(small);
    ex.update(0, 10, R, 0, { sinceEjection: 0.7 });
    expect(puff.visible).toBe(false);
    ex.update(0, 10, R, 0, { sinceEjection: -0.1 });
    expect(puff.visible).toBe(false);
  });
});

describe('buildParachute canopy and streamer', () => {
  const width = (g: THREE.Object3D): number => new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3()).x;

  it('inflates from a small bundle to the full diameter over 0.4 s', () => {
    const d = 0.6;
    const chute = buildParachute(d);
    const rig = rigOf(chute);
    rig.update(0);
    const w0 = width(chute);
    rig.update(0.2);
    const w1 = width(chute);
    rig.update(0.4);
    const w2 = width(chute);
    rig.update(5);
    const w3 = width(chute);
    expect(w0).toBeLessThan(0.35 * d);
    expect(w1).toBeGreaterThan(w0);
    expect(w1).toBeLessThan(w2);
    expect(Math.abs(w2 - d)).toBeLessThan(d * 0.01);
    expect(Math.abs(w3 - d)).toBeLessThan(d * 0.01);
  });

  it('is built fully open, with 12 alternating-colour gores and 12 shrouds', () => {
    const chute = buildParachute(0.4);
    expect(Math.abs(width(chute) - 0.4)).toBeLessThan(0.004);
    const canopy = chute.getObjectByName('parachute-canopy') as THREE.Mesh;
    const colors = canopy.geometry.getAttribute('color');
    const seen = new Set<string>();
    for (let i = 0; i < colors.count; i += 3) seen.add(`${colors.getX(i).toFixed(2)},${colors.getY(i).toFixed(2)}`);
    expect(seen.size).toBe(2);
    const shrouds = chute.getObjectByName('parachute-shrouds') as THREE.LineSegments;
    expect(shrouds.geometry.getAttribute('position').count).toBe(24);
  });

  it('swings a few degrees at most, slowly', () => {
    const chute = buildParachute(0.4);
    const pivot = chute.getObjectByName('parachute-pivot') as THREE.Object3D;
    let peak = 0;
    for (let t = 0; t < 20; t += 0.1) {
      rigOf(chute).update(10, t);
      peak = Math.max(peak, Math.abs(pivot.rotation.x), Math.abs(pivot.rotation.z));
    }
    expect(peak).toBeGreaterThan(0.03);
    expect(peak).toBeLessThan((6 * Math.PI) / 180);
  });

  it('streamer is a ribbon of the same area, unlike the canopy, and flutters', () => {
    const d = Math.sqrt((4 * 0.0225) / Math.PI); // 3 x 75 cm
    const chute = buildParachute(d);
    const ribbon = buildParachute(d, 0xff5a4d, { streamer: true });
    expect(chute.getObjectByName('streamer-ribbon')).toBeUndefined();
    expect(ribbon.getObjectByName('parachute-canopy')).toBeUndefined();
    const rm = ribbon.getObjectByName('streamer-ribbon') as THREE.Mesh;
    rigOf(ribbon).update(1, 0);
    const box = new THREE.Box3().setFromObject(ribbon).getSize(new THREE.Vector3());
    expect(box.y).toBeCloseTo(0.75, 2);
    expect(box.x).toBeCloseTo(0.03, 3);
    expect(box.y).toBeGreaterThan(3 * width(chute));
    // Flutter: a travelling wave changes the ribbon between two times.
    const pos = rm.geometry.getAttribute('position');
    rigOf(ribbon).update(1, 0.1);
    const a = Array.from(pos.array);
    rigOf(ribbon).update(1, 0.3);
    expect(Array.from(pos.array)).not.toEqual(a);
    // Unfurls over the inflation time, like the canopy opens.
    rigOf(ribbon).update(0);
    expect(rm.scale.y).toBeLessThan(0.3);
    rigOf(ribbon).update(0.4);
    expect(rm.scale.y).toBeCloseTo(1, 6);
  });

  it('opens from the group scale the app applies when not driven explicitly', () => {
    const chute = buildParachute(0.6);
    chute.scale.setScalar(0.2);
    chute.updateMatrixWorld(true);
    const bundle = width(chute);
    chute.scale.setScalar(1);
    chute.updateMatrixWorld(true);
    expect(bundle).toBeLessThan(0.1 * 0.6 + 1e-6);
    expect(Math.abs(width(chute) - 0.6)).toBeLessThan(0.6 * 0.15); // wall-clock sway tilts the box a little
  });
});

describe('buildLandingPuff', () => {
  it('is hidden before touchdown and after its life, bigger for a crash', () => {
    const soft = buildLandingPuff();
    const crash = buildLandingPuff();
    soft.update(-1, 0.1);
    expect(soft.group.visible).toBe(false);
    soft.update(0.3, 0.1);
    crash.update(0.3, 0.1, true);
    expect(soft.group.visible).toBe(true);
    const spread = (p: ReturnType<typeof buildLandingPuff>): number => {
      const mesh = p.group.children[0] as THREE.InstancedMesh;
      let m = 0;
      for (let i = 0; i < mesh.count; i++) {
        const mat = new THREE.Matrix4().fromArray(mesh.instanceMatrix.array, i * 16);
        const v = new THREE.Vector3().setFromMatrixPosition(mat);
        m = Math.max(m, Math.hypot(v.x, v.z));
      }
      return m;
    };
    expect(spread(crash)).toBeGreaterThan(2 * spread(soft));
    soft.update(0.95, 0.1);
    expect(soft.group.visible).toBe(false);
    crash.update(1.2, 0.1, true);
    expect(crash.group.visible).toBe(true);
    crash.update(1.7, 0.1, true);
    expect(crash.group.visible).toBe(false);
  });
});

describe('flight effects: purity, safety, cost', () => {
  it('every pose is the same at time T whether updated directly or after other times', () => {
    const cues = { sinceIgnition: 0.1, sinceBurnout: 1.3, sinceEjection: 0.2, bodyLength: 0.4 };
    const a = buildExhaust();
    a.update(8, 8, R, 5.5, cues);
    const b = buildExhaust();
    for (const s of [0, 3, 0.05, 9, 1.3]) b.update(s > 2 ? 0 : 8, 8, R, s * 2, { sinceBurnout: s, sinceEjection: s });
    b.update(8, 8, R, 5.5, cues);
    expect(snapshot(b.group)).toEqual(snapshot(a.group));

    const c1 = buildParachute(0.5);
    rigOf(c1).update(0.25, 3.3);
    const c2 = buildParachute(0.5);
    for (const s of [0, 5, 0.1]) rigOf(c2).update(s, s * 7);
    rigOf(c2).update(0.25, 3.3);
    expect(snapshot(c2)).toEqual(snapshot(c1));

    const s1 = buildParachute(0.2, 0xff5a4d, { streamer: true });
    rigOf(s1).update(0.3, 1.7);
    const s2 = buildParachute(0.2, 0xff5a4d, { streamer: true });
    for (const s of [0, 4, 0.2]) rigOf(s2).update(s, s * 3);
    rigOf(s2).update(0.3, 1.7);
    expect(snapshot(s2)).toEqual(snapshot(s1));

    const d1 = buildLandingPuff();
    d1.update(0.4, 0.2, true);
    const d2 = buildLandingPuff();
    for (const s of [0.1, 2, 0.8]) d2.update(s, 0.2, false);
    d2.update(0.4, 0.2, true);
    expect(snapshot(d2.group)).toEqual(snapshot(d1.group));
  });

  it('produces no NaN for zero, negative or NaN inputs', () => {
    const bad = [0, -1, NaN, Infinity, -Infinity];
    const hasNaN = (root: THREE.Object3D): boolean => snapshot(root).some((v) => Number.isNaN(v));
    const ex = buildExhaust();
    for (const x of bad) {
      for (const y of bad) {
        ex.update(x, y, y, x, { sinceIgnition: x, sinceBurnout: y, sinceEjection: x, bodyLength: y });
        expect(hasNaN(ex.group)).toBe(false);
        ex.update(x, y, y, x);
        expect(hasNaN(ex.group)).toBe(false);
      }
    }
    for (const d of [...bad, 0.3]) {
      for (const opts of [{}, { streamer: true }]) {
        const chute = buildParachute(d, undefined, opts);
        for (const x of bad) {
          rigOf(chute).update(x, x);
          rigOf(chute).setInflation(x, x);
          expect(hasNaN(chute)).toBe(false);
        }
      }
    }
    const puff = buildLandingPuff();
    for (const x of bad) {
      for (const y of bad) {
        puff.update(x, y, x > 0);
        expect(hasNaN(puff.group)).toBe(false);
      }
    }
  });

  it('allocates no new geometries after construction', () => {
    const ex = buildExhaust();
    const before = geometrySet(ex.group);
    for (let i = 0; i < 50; i++) {
      ex.update(i % 7, 10, R, i * 0.1, { sinceBurnout: i * 0.1, sinceEjection: i * 0.02 });
    }
    expect(geometrySet(ex.group)).toEqual(before);

    for (const streamer of [false, true]) {
      const chute = buildParachute(0.4, undefined, { streamer });
      const g0 = geometrySet(chute);
      for (let i = 0; i < 30; i++) rigOf(chute).update(i * 0.05, i * 0.1);
      chute.updateMatrixWorld(true);
      expect(geometrySet(chute)).toEqual(g0);
    }
    const puff = buildLandingPuff();
    const p0 = geometrySet(puff.group);
    for (let i = 0; i < 30; i++) puff.update(i * 0.05, 0.1, i % 2 === 0);
    expect(geometrySet(puff.group)).toEqual(p0);
  });

  it('keeps object counts small', () => {
    expect(buildExhaust().group.children).toHaveLength(5);
    expect(buildParachute(0.4).getObjectByName('parachute-pivot')!.children).toHaveLength(2);
    expect(buildParachute(0.4, undefined, { streamer: true }).children).toHaveLength(1);
  });

  it('disposes through disposeGroup, and twice is harmless', () => {
    const ex = buildExhaust();
    ex.update(10, 10, R, 0, { sinceIgnition: 0 });
    const tex = (ex.group.children[2] as THREE.Sprite).material.map as THREE.Texture;
    expect(tex.userData.owned).toBe(true);
    let disposed = 0;
    tex.addEventListener('dispose', () => disposed++);
    expect(() => {
      disposeGroup(ex.group);
      disposeGroup(ex.group);
    }).not.toThrow();
    expect(disposed).toBeGreaterThan(0);
    for (const g of [buildParachute(0.3), buildParachute(0.3, undefined, { streamer: true }), buildLandingPuff().group]) {
      expect(() => {
        disposeGroup(g);
        disposeGroup(g);
      }).not.toThrow();
    }
  });
});
