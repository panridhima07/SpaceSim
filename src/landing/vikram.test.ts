import { describe, it, expect, vi, afterEach } from 'vitest';
import * as THREE from 'three';
import { buildVikram, plumeFlicker, PAD_RADIUS, RAMP_WIDTH } from './vikram';

/*
 * Old model convention (read from the previous buildVikram in main.ts, measured with Box3 precise):
 * pad undersides at y = -cgh (the legs poked 0.02 m lower), pads at radius `foot` on the body axes,
 * horizontal extent +-(foot + 0.232) (12-gon pad of radius 0.24), top at 1.54 (stowed ramp), bottom at
 * -(cgh + 0.02). Max radius = max(foot + 0.24, 1.414 body corner).
 */
const CASES: [number, number][] = [[1.1, 1.6], [1.2, 1.8], [1.3, 2.0], [1.15, 1.7]];

function meshes(root: THREE.Object3D, skip: THREE.Object3D[]): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && !skip.some((s) => s === o || s.getObjectById(o.id))) out.push(o as THREE.Mesh);
  });
  return out;
}
function verts(m: THREE.Mesh): THREE.Vector3[] {
  const p = m.geometry.getAttribute('position'), v: THREE.Vector3[] = [];
  for (let i = 0; i < p.count; i++) v.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld));
  return v;
}
function tris(m: THREE.Mesh): number {
  const g = m.geometry;
  return (g.index ? g.index.count : g.getAttribute('position').count) / 3;
}

describe('buildVikram', () => {
  it('builds and returns the parts the descent view animates', () => {
    const L = buildVikram(1.2, 1.8);
    expect(L.group).toBeInstanceOf(THREE.Group);
    expect(L.plumes).toHaveLength(4);
    expect(L.plumes.every((p) => p.visible === false)).toBe(true);
    expect(L.rover).toBeInstanceOf(THREE.Group);
    expect(L.rover.visible).toBe(false);
    expect(L.ramp).toBeInstanceOf(THREE.Mesh);
    expect(L.ramp.rotation.z).toBeCloseTo(Math.PI / 2, 9);
    expect(L.ramp.position.x).toBeCloseTo(1.0, 9);
    expect(L.ramp.position.y).toBeCloseTo(-0.36, 9);
  });

  it.each(CASES)('footpads: underside at -cgh, radius foot (cgh %f, foot %f)', (cgh, foot) => {
    const L = buildVikram(cgh, foot);
    L.group.updateMatrixWorld(true);
    const pads = meshes(L.group, []).filter((m) => m.name === 'pad');
    expect(pads).toHaveLength(4);
    for (const p of pads) {
      const c = new THREE.Vector3().setFromMatrixPosition(p.matrixWorld);
      expect(Math.hypot(c.x, c.z)).toBeCloseTo(foot, 2);
      // On the body axes, where the contact model puts the feet.
      expect(Math.min(Math.abs(c.x), Math.abs(c.z))).toBeLessThan(0.01);
      const lowest = Math.min(...verts(p).map((v) => v.y));
      expect(Math.abs(lowest + cgh)).toBeLessThan(0.01);
    }
    // Nothing but the pads (excluding plumes and rover) is lower than the pad plane.
    const all = meshes(L.group, [...L.plumes, L.rover]);
    const low = Math.min(...all.flatMap((m) => verts(m).map((v) => v.y)));
    expect(Math.abs(low + cgh)).toBeLessThan(0.01);
  });

  it.each(CASES)('footprint matches the old model within 5 percent (cgh %f, foot %f)', (cgh, foot) => {
    const L = buildVikram(cgh, foot);
    L.group.updateMatrixWorld(true);
    const all = meshes(L.group, [...L.plumes, L.rover]).flatMap(verts);
    const box = new THREE.Box3().setFromPoints(all);
    const oldHalf = foot + 0.232; // measured on the old model
    const width = box.max.x - box.min.x, depth = box.max.z - box.min.z;
    expect(Math.abs(width / (2 * oldHalf) - 1)).toBeLessThan(0.05);
    expect(Math.abs(depth / (2 * oldHalf) - 1)).toBeLessThan(0.05);
    const maxR = Math.max(...all.map((v) => Math.hypot(v.x, v.z)));
    expect(Math.abs(maxR / Math.max(foot + PAD_RADIUS, 1.414) - 1)).toBeLessThan(0.05);
    // Top stays near the old stowed-ramp top (1.54) so camera framing holds.
    expect(box.max.y).toBeGreaterThan(1.3);
    expect(box.max.y).toBeLessThan(1.6);
  });

  it('stays cheap: meshes, triangles, materials', () => {
    const L = buildVikram(1.2, 1.8);
    const ms = meshes(L.group, []);
    expect(ms.length).toBeLessThan(45);
    expect(ms.reduce((n, m) => n + tris(m), 0)).toBeLessThan(6000);
    const mats = new Set(ms.map((m) => m.material));
    expect(mats.size).toBeLessThan(12);
    // Geometry is shared between repeated parts.
    const geos = new Set(ms.map((m) => m.geometry));
    expect(geos.size).toBeLessThan(ms.length - 15);
  });

  it('has Pragyan sized to fit down the ramp', () => {
    const L = buildVikram(1.2, 1.8);
    L.rover.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(L.rover, true);
    const size = box.getSize(new THREE.Vector3());
    expect(size.x).toBeGreaterThan(0.8);
    expect(size.x).toBeLessThan(1.0);
    expect(size.z).toBeLessThan(RAMP_WIDTH);
    expect(size.z).toBeGreaterThan(0.7);
    expect(size.y).toBeGreaterThan(0.75);
    expect(size.y).toBeLessThan(0.95);
    expect(box.min.y).toBeCloseTo(0, 6); // origin on the ground under the wheels
    L.ramp.updateMatrixWorld(true);
    L.ramp.geometry.computeBoundingBox();
    const rb = L.ramp.geometry.boundingBox!;
    expect(rb.max.z - rb.min.z).toBeCloseTo(RAMP_WIDTH, 5);
    expect(rb.min.x).toBeCloseTo(0, 5); // hinge at the origin, deck runs along +X
    expect(rb.max.x).toBeCloseTo(1.9, 5);
    expect(L.rover.children.filter((c) => c.name === 'wheel')).toHaveLength(6);
  });

  it('has no NaN in any geometry', () => {
    const L = buildVikram(1.2, 1.8);
    L.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      for (const name of Object.keys(m.geometry.attributes)) {
        const arr = m.geometry.getAttribute(name).array;
        for (let i = 0; i < arr.length; i++) if (!Number.isFinite(arr[i])) throw new Error(`NaN in ${m.name}.${name}`);
      }
    });
  });

  it('builds independent groups', () => {
    const a = buildVikram(1.2, 1.8), b = buildVikram(1.2, 1.8);
    expect(a.group).not.toBe(b.group);
    expect(a.ramp).not.toBe(b.ramp);
    expect(a.rover).not.toBe(b.rover);
    expect(a.plumes[0]).not.toBe(b.plumes[0]);
    expect(a.plumes[0]!.material).not.toBe(b.plumes[0]!.material);
    expect(a.ramp.geometry).not.toBe(b.ramp.geometry);
    a.group.traverse((o) => { o.visible = false; });
    expect(b.group.visible).toBe(true);
    a.plumes[0]!.scale.y = 5;
    expect(b.plumes[0]!.scale.y).toBe(1);
  });
});

describe('plumeFlicker', () => {
  it('is a pure function of time and engine index within 0.9 to 1.1', () => {
    for (let i = 0; i < 4; i++) for (let t = 0; t < 50; t += 0.173) {
      const f = plumeFlicker(t, i);
      expect(f).toBe(plumeFlicker(t, i));
      expect(f).toBeGreaterThanOrEqual(0.9);
      expect(f).toBeLessThanOrEqual(1.1);
    }
    expect(plumeFlicker(1.3, 0)).not.toBe(plumeFlicker(1.3, 1));
  });
});

describe('textures', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('has no textures without a document (flat materials)', () => {
    expect(typeof document).toBe('undefined');
    const L = buildVikram(1.2, 1.8);
    L.group.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (mat) { expect(mat.map ?? null).toBeNull(); expect(mat.bumpMap ?? null).toBeNull(); }
    });
  });

  it('creates three small textures with a document and frees them with the materials', () => {
    const ctx = new Proxy({}, { get: (_t, k) => (k === 'fillStyle' ? '' : () => undefined), set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) });
    const L = buildVikram(1.2, 1.8);
    const textures = new Set<THREE.Texture>();
    const mats = new Set<THREE.Material>();
    L.group.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (!mat) return;
      mats.add(mat);
      for (const t of [mat.map, mat.bumpMap]) if (t) textures.add(t);
    });
    expect(textures.size).toBe(3);
    let freed = 0;
    for (const t of textures) t.addEventListener('dispose', () => { freed++; });
    for (const m of mats) m.dispose();
    expect(freed).toBe(3);
  });
});
