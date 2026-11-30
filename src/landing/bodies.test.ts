import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createEarth, createStarfield, createSunGlare, EARTH_FRAGMENT_SHADER, EARTH_VERTEX_SHADER } from './bodies';

const RE = 6378.137;

describe('createEarth', () => {
  it('builds with every vertex on the sphere', () => {
    const earth = createEarth(RE);
    const pos = earth.surface.geometry.attributes.position as THREE.BufferAttribute;
    let worst = 0;
    for (let i = 0; i < pos.count; i++) worst = Math.max(worst, Math.abs(Math.hypot(pos.getX(i), pos.getY(i), pos.getZ(i)) - RE) / RE);
    expect(worst).toBeLessThan(1e-6);
    earth.dispose();
  });

  it('keeps face centres within 0.3 km of the true sphere', () => {
    const earth = createEarth(RE);
    const g = earth.surface.geometry;
    const pos = g.attributes.position as THREE.BufferAttribute;
    const idx = g.index!;
    let worst = 0;
    for (let f = 0; f < idx.count; f += 3) {
      const a = idx.getX(f), b = idx.getX(f + 1), c = idx.getX(f + 2);
      const x = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
      const y = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3;
      const z = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
      worst = Math.max(worst, RE - Math.hypot(x, y, z));
    }
    expect(worst).toBeLessThan(0.3);
    earth.dispose();
  });

  it('updates and swaps the map without throwing', () => {
    const earth = createEarth(RE);
    const sun = new THREE.Vector3(3, 1, -2);
    expect(() => earth.update({ sunDir: sun, rotationY: 1.2, timeS: 500 })).not.toThrow();
    expect(earth.surface.rotation.y).toBeCloseTo(1.2);
    const tex = new THREE.DataTexture(new Uint8Array([10, 20, 120, 255]), 1, 1);
    expect(() => earth.setMap(tex)).not.toThrow();
    expect(() => earth.setMap(null)).not.toThrow();
    expect(() => earth.update({ sunDir: sun, rotationY: 0, timeS: 0 })).not.toThrow();
    earth.dispose();
    tex.dispose();
  });

  it('has shader sources with no unresolved tokens', () => {
    for (const src of [EARTH_VERTEX_SHADER, EARTH_FRAGMENT_SHADER]) {
      expect(src).not.toContain('undefined');
      expect(src).not.toContain('${');
      expect(src).not.toContain('NaN');
    }
    const earth = createEarth(RE);
    const m = earth.surface.material as THREE.ShaderMaterial;
    expect(m.fragmentShader).toBe(EARTH_FRAGMENT_SHADER);
    for (const u of ['uMap', 'uHasMap', 'uSunDir', 'uTime', 'uCloudRot', 'uCloudCover']) expect(m.uniforms[u]).toBeDefined();
    earth.dispose();
  });

  it('dispose is idempotent', () => {
    const earth = createEarth(RE);
    earth.dispose();
    expect(() => earth.dispose()).not.toThrow();
  });
});

describe('createStarfield', () => {
  const lum = (c: THREE.BufferAttribute, i: number) => Math.max(c.getX(i), c.getY(i), c.getZ(i));

  it('has count points on the sphere, deterministic, skewed faint', () => {
    const a = createStarfield(4e6, 3000);
    const b = createStarfield(4e6, 3000);
    const pa = a.geometry.attributes.position as THREE.BufferAttribute;
    const pb = b.geometry.attributes.position as THREE.BufferAttribute;
    expect(pa.count).toBe(3000);
    for (let i = 0; i < pa.count; i++) expect(Math.abs(Math.hypot(pa.getX(i), pa.getY(i), pa.getZ(i)) - 4e6) / 4e6).toBeLessThan(1e-5);
    expect(Array.from(pa.array)).toEqual(Array.from(pb.array));
    const c = a.geometry.attributes.color as THREE.BufferAttribute;
    const v: number[] = [];
    for (let i = 0; i < c.count; i++) v.push(lum(c, i));
    v.sort((x, y) => x - y);
    expect(v[v.length >> 1]).toBeLessThan(v[v.length - 1] / 3);
    const mat = a.material as THREE.PointsMaterial;
    expect(mat.sizeAttenuation).toBe(false);
    expect(mat.depthWrite).toBe(false);
    expect(createStarfield(10).geometry.attributes.position.count).toBe(6000);
    a.geometry.dispose(); b.geometry.dispose();
  });
});

describe('createSunGlare', () => {
  it('hides when the Sun is behind the Earth and shows otherwise', () => {
    const g = createSunGlare();
    const sun = new THREE.Vector3(1, 0, 0);
    g.update(sun, new THREE.Vector3(-20000, 0, 0), 1e6, RE); // Earth between camera and Sun
    expect(g.sprite.visible).toBe(false);
    g.update(sun, new THREE.Vector3(20000, 0, 0), 1e6, RE); // Sun ahead, Earth behind
    expect(g.sprite.visible).toBe(true);
    g.update(sun, new THREE.Vector3(-20000, 15000, 0), 1e6, RE); // clear of the limb
    expect(g.sprite.visible).toBe(true);
    g.update(sun, new THREE.Vector3(-20000, 0, 0), 1e6); // no occluder given
    expect(g.sprite.visible).toBe(true);
    expect(g.sprite.position.x).toBeCloseTo(-20000 + 1e6);
    g.dispose();
    expect(() => g.dispose()).not.toThrow();
  });
});
