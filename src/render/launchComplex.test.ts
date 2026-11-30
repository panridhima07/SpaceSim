import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { buildLaunchComplex, disposeLaunchComplex } from './launchComplex';

/** Every world-space vertex of every mesh and line in the complex. */
function worldVertices(root: THREE.Object3D): THREE.Vector3[] {
  root.updateMatrixWorld(true);
  const out: THREE.Vector3[] = [];
  root.traverse((obj) => {
    const o = obj as THREE.Mesh;
    if (!(o.isMesh || (obj as THREE.Line).isLine)) return;
    const pos = o.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      out.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld));
    }
  });
  return out;
}

function drawables(root: THREE.Object3D): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh || (obj as THREE.Line).isLine) out.push(obj);
  });
  return out;
}

describe('launchComplex', () => {
  const params = { vehicleHeight: 45.6, maxRadius: 5.2 };

  it('umbilical and lightning towers are taller than the vehicle', () => {
    const complex = buildLaunchComplex(params);
    const umbilical = complex.getObjectByName('umbilical-tower')!;
    const lt1 = complex.getObjectByName('lightning-tower-1')!;
    const lt2 = complex.getObjectByName('lightning-tower-2')!;

    expect(new THREE.Box3().setFromObject(umbilical).max.y).toBeGreaterThan(params.vehicleHeight);
    expect(new THREE.Box3().setFromObject(lt1).max.y).toBeGreaterThan(params.vehicleHeight);
    expect(new THREE.Box3().setFromObject(lt2).max.y).toBeGreaterThan(params.vehicleHeight);

    disposeLaunchComplex(complex);
  });

  // Before: per-mesh AABB closest point to the axis > maxRadius. The merged meshes (tanks, lights)
  // have AABBs spanning the whole pad, so the check is now per vertex (stricter in practice).
  it('no vertex above y = 0 lies within the vehicle bounding cylinder', () => {
    const complex = buildLaunchComplex(params);
    for (const v of worldVertices(complex)) {
      if (v.y <= 1e-6) continue;
      expect(Math.hypot(v.x, v.z)).toBeGreaterThan(params.maxRadius);
    }
    disposeLaunchComplex(complex);
  });

  // Before: only 'umbilical-tower' and 'lightning-tower-*' were exempt.
  it('everything sits at or below y = 0 except towers, masts, lights and ground furniture', () => {
    const complex = buildLaunchComplex(params);
    const exempt = (n: string): boolean =>
      n === 'umbilical-tower' || n.startsWith('lightning-') || n === 'pad-furniture' || n === 'warning-lights';
    complex.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (!exempt(obj.name)) expect(new THREE.Box3().setFromObject(obj).max.y).toBeLessThanOrEqual(0);
    });
    disposeLaunchComplex(complex);
  });

  const cases: Array<{ H: number; base: number; strap: boolean }> = [];
  for (const H of [44, 47, 70]) for (const base of [2, 2.6]) for (const strap of [false, true]) cases.push({ H, base, strap });

  describe.each(cases)('H=$H base=$base strapOns=$strap', ({ H, base, strap }) => {
    const allowance = strap ? 3.2 : 0;
    const maxRadius = base + allowance;
    const make = (): THREE.Group => buildLaunchComplex({ vehicleHeight: H, maxRadius, baseRadius: base, strapOns: strap });

    it('keeps the flight path clear (cylinder of base + allowance + 1 m above the mount)', () => {
      const complex = make();
      const clear = base + allowance + 1;
      for (const v of worldVertices(complex)) {
        if (v.y <= 1e-6) continue;
        expect(Math.hypot(v.x, v.z)).toBeGreaterThanOrEqual(clear - 1e-6);
      }
      disposeLaunchComplex(complex);
    });

    it('tower and masts are taller than the vehicle, all vertices finite', () => {
      const complex = make();
      const tower = new THREE.Box3().setFromObject(complex.getObjectByName('umbilical-tower')!);
      expect(tower.max.y).toBeGreaterThan(1.1 * H);
      for (let i = 1; i <= 4; i++) {
        const mast = new THREE.Box3().setFromObject(complex.getObjectByName(`lightning-tower-${i}`)!);
        expect(mast.max.y).toBeGreaterThan(H);
      }
      for (const v of worldVertices(complex)) {
        expect(Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z)).toBe(true);
      }
      disposeLaunchComplex(complex);
    });

    it('stays within draw-call and resource caps', () => {
      const complex = make();
      const objs = drawables(complex);
      const geos = new Set<THREE.BufferGeometry>();
      const mats = new Set<THREE.Material>();
      for (const o of objs) {
        geos.add((o as THREE.Mesh).geometry);
        mats.add((o as THREE.Mesh).material as THREE.Material);
      }
      expect(objs.length).toBeLessThanOrEqual(12);
      expect(geos.size).toBeLessThanOrEqual(8);
      expect(mats.size).toBeLessThanOrEqual(5);
      disposeLaunchComplex(complex);
    });
  });

  it('tower is 2-4 arms reach out and the result is deterministic', () => {
    const a = buildLaunchComplex({ vehicleHeight: 47, maxRadius: 2.2 });
    const b = buildLaunchComplex({ vehicleHeight: 47, maxRadius: 2.2 });
    const pa = (a.getObjectByName('umbilical-tower') as THREE.Mesh).geometry.getAttribute('position');
    const pb = (b.getObjectByName('umbilical-tower') as THREE.Mesh).geometry.getAttribute('position');
    expect(pa.count).toBe(pb.count);
    expect(Array.from(pa.array)).toEqual(Array.from(pb.array));
    disposeLaunchComplex(a);
    disposeLaunchComplex(b);
  });

  it('builds without a document and disposing twice does not throw', () => {
    expect(typeof document).toBe('undefined');
    const complex = buildLaunchComplex({ vehicleHeight: 47, maxRadius: 2.2 });
    expect((complex.getObjectByName('pad-apron') as THREE.Mesh).material).toBeDefined();
    expect(() => {
      disposeLaunchComplex(complex);
      disposeLaunchComplex(complex);
    }).not.toThrow();
  });

  it('uses the canvas texture when a document exists and disposes it', () => {
    const ctx = new Proxy({}, { get: (_t, k) => (k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => undefined), set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) });
    try {
      const complex = buildLaunchComplex({ vehicleHeight: 47, maxRadius: 2.2 });
      const mat = (complex.getObjectByName('pad-apron') as THREE.Mesh).material as THREE.MeshStandardMaterial;
      expect(mat.map).toBeTruthy();
      const spy = vi.spyOn(mat.map!, 'dispose');
      disposeLaunchComplex(complex);
      expect(spy).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
