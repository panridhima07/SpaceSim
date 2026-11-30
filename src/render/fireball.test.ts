import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createFireball } from './fireball';

const R = 12;

function spritePositions(group: THREE.Group): THREE.Vector3[] {
  return group.children.filter((c): c is THREE.Sprite => c instanceof THREE.Sprite).map((s) => s.position.clone());
}

function maxSpriteDistance(group: THREE.Group): number {
  let max = 0;
  for (const p of spritePositions(group)) max = Math.max(max, p.length());
  return max;
}

describe('createFireball visibility', () => {
  it('is hidden before the breakup, shown during it, and hidden after it has faded', () => {
    const fb = createFireball(R);
    fb.update(-1);
    expect(fb.group.visible).toBe(false);
    fb.update(0.1);
    expect(fb.group.visible).toBe(true);
    fb.update(2);
    expect(fb.group.visible).toBe(true);
    fb.update(30);
    expect(fb.group.visible).toBe(false);
    fb.dispose();
  });
});

describe('createFireball purity', () => {
  it('gives the same children state for a time regardless of the update history', () => {
    const fb = createFireball(R);
    const snapshot = (): string => {
      const parts: number[] = [];
      for (const c of fb.group.children) {
        parts.push(c.position.x, c.position.y, c.position.z, c.scale.x, c.scale.y, c.scale.z);
        if (c instanceof THREE.Sprite) parts.push(c.material.opacity);
      }
      return parts.join(',');
    };
    fb.update(1);
    const first = snapshot();
    fb.update(5);
    fb.update(1);
    expect(snapshot()).toBe(first);
    fb.dispose();
  });
});

describe('createFireball extent', () => {
  it('spreads outward between 0.5 s and 2 s, and stays under 6 radii', () => {
    const fb = createFireball(R);
    fb.update(0.5);
    const early = maxSpriteDistance(fb.group);
    fb.update(2);
    const later = maxSpriteDistance(fb.group);
    expect(later).toBeGreaterThan(early);
    expect(later).toBeLessThan(6 * R);
    fb.dispose();
  });
});

describe('createFireball dispose', () => {
  it('does not throw when called after update', () => {
    const fb = createFireball(R);
    fb.update(2);
    expect(() => fb.dispose()).not.toThrow();
  });
});
