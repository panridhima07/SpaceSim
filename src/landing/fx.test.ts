import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createAtmosphere, createLandingDust } from './fx';

describe('createAtmosphere', () => {
  it('builds a thin additive back-face shell just outside the body', () => {
    const mesh = createAtmosphere(6371);
    mesh.geometry.computeBoundingSphere();
    const r = mesh.geometry.boundingSphere!.radius;
    expect(Math.abs(r - 6371 * 1.018) / (6371 * 1.018)).toBeLessThan(1e-3);

    const mat = mesh.material as THREE.ShaderMaterial;
    expect(mat.side).toBe(THREE.BackSide);
    expect(mat.transparent).toBe(true);
    expect(mat.blending).toBe(THREE.AdditiveBlending);
    expect(mat.depthWrite).toBe(false);
  });
});

function allFinite(arr: ArrayLike<number>): boolean {
  for (let i = 0; i < arr.length; i++) if (!Number.isFinite(arr[i])) return false;
  return true;
}

function horizontalMax(positions: ArrayLike<number>): number {
  let max = 0;
  for (let i = 0; i < positions.length; i += 3) max = Math.max(max, Math.hypot(positions[i], positions[i + 2]));
  return max;
}

describe('createLandingDust', () => {
  it('is hidden high above the ground', () => {
    const dust = createLandingDust();
    for (let i = 0; i < 30; i++) dust.update(100, 1, 0.1);
    expect(dust.points.visible).toBe(false);
    dust.dispose();
  });

  it('shows a faint cloud close to the ground at full throttle', () => {
    const dust = createLandingDust();
    for (let i = 0; i < 30; i++) dust.update(3, 1, 0.1);
    expect(dust.points.visible).toBe(true);
    const opacity = (dust.points.material as THREE.PointsMaterial).opacity;
    expect(opacity).toBeGreaterThan(0.4);
    expect(opacity).toBeLessThan(0.6);
    const pos = (dust.points.geometry.getAttribute('position') as THREE.BufferAttribute).array;
    expect(allFinite(pos)).toBe(true);
    for (let i = 1; i < pos.length; i += 3) expect(pos[i]).toBeGreaterThanOrEqual(0);
    dust.dispose();
  });

  it('spreads further at full strength than at 25 m', () => {
    const low = createLandingDust();
    const high = createLandingDust();
    for (let i = 0; i < 30; i++) {
      low.update(3, 1, 0.1);
      high.update(25, 1, 0.1);
    }
    const rLow = horizontalMax((low.points.geometry.getAttribute('position') as THREE.BufferAttribute).array);
    const rHigh = horizontalMax((high.points.geometry.getAttribute('position') as THREE.BufferAttribute).array);
    expect(rLow).toBeGreaterThan(rHigh);
    low.dispose();
    high.dispose();
  });

  it('keeps positions finite for NaN altitude and zero dt', () => {
    const a = createLandingDust();
    a.update(NaN, 1, 0.1);
    expect(allFinite((a.points.geometry.getAttribute('position') as THREE.BufferAttribute).array)).toBe(true);
    const b = createLandingDust();
    b.update(3, 1, 0);
    expect(allFinite((b.points.geometry.getAttribute('position') as THREE.BufferAttribute).array)).toBe(true);
    a.dispose();
    b.dispose();
  });

  it('disposes without throwing', () => {
    const dust = createLandingDust();
    dust.update(3, 1, 0.1);
    expect(() => dust.dispose()).not.toThrow();
  });
});
