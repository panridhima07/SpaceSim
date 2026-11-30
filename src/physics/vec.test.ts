import { describe, expect, it } from 'vitest';
import type { Quat, Vec3 } from '../types';
import {
  add,
  cross,
  dot,
  len,
  normalize,
  quatConj,
  quatFromAxisAngle,
  quatIntegrate,
  quatMul,
  quatNormalize,
  quatRotate,
  scale,
  sub,
} from './vec';

const IDENTITY: Quat = [0, 0, 0, 1];

function expectVecClose(actual: Vec3, expected: Vec3, digits = 10): void {
  expect(actual.length).toBe(3);
  for (let i = 0; i < 3; i++) {
    expect(actual[i]).toBeCloseTo(expected[i], digits);
  }
}

function expectQuatClose(actual: Quat, expected: Quat, digits = 10): void {
  expect(actual.length).toBe(4);
  for (let i = 0; i < 4; i++) {
    expect(actual[i]).toBeCloseTo(expected[i], digits);
  }
}

describe('vector helpers', () => {
  it('add and sub are inverse, and scale multiplies each component', () => {
    const a: Vec3 = [1, -2, 3];
    const b: Vec3 = [0.5, 4, -1];
    expectVecClose(add(a, b), [1.5, 2, 2]);
    expectVecClose(sub(add(a, b), b), a);
    expectVecClose(scale(a, -2), [-2, 4, -6]);
  });

  it('dot gives 0 for orthogonal basis vectors and |a|^2 for a with itself', () => {
    expect(dot([1, 0, 0], [0, 1, 0])).toBe(0);
    expect(dot([1, 2, 3], [4, -5, 6])).toBeCloseTo(4 - 10 + 18, 12);
    expect(dot([1, 2, 3], [1, 2, 3])).toBeCloseTo(len([1, 2, 3]) ** 2, 12);
  });

  it('cross follows the right-hand rule and is anti-commutative', () => {
    expectVecClose(cross([1, 0, 0], [0, 1, 0]), [0, 0, 1]);
    expectVecClose(cross([0, 1, 0], [0, 0, 1]), [1, 0, 0]);
    const a: Vec3 = [1, 2, 3];
    const b: Vec3 = [-2, 0.5, 4];
    expectVecClose(cross(b, a), scale(cross(a, b), -1));
  });

  it('cross result is perpendicular to both inputs', () => {
    const a: Vec3 = [1, 2, 3];
    const b: Vec3 = [-2, 0.5, 4];
    const c = cross(a, b);
    expect(dot(c, a)).toBeCloseTo(0, 10);
    expect(dot(c, b)).toBeCloseTo(0, 10);
  });

  it('len returns the Euclidean length', () => {
    expect(len([3, 4, 0])).toBeCloseTo(5, 12);
    expect(len([0, 0, 0])).toBe(0);
  });

  it('normalize returns a unit vector in the same direction', () => {
    const v: Vec3 = [3, -4, 12];
    const n = normalize(v);
    expect(len(n)).toBeCloseTo(1, 12);
    expectVecClose(n, [3 / 13, -4 / 13, 12 / 13]);
    expectVecClose(normalize(scale(v, 7)), n);
  });

  it('normalize maps the zero vector to the zero vector, never NaN', () => {
    const z = normalize([0, 0, 0]);
    expectVecClose(z, [0, 0, 0]);
    expect(Number.isNaN(z[0]) || Number.isNaN(z[1]) || Number.isNaN(z[2])).toBe(false);
  });
});

describe('quaternion helpers', () => {
  it('quatMul with the identity leaves a quaternion unchanged on both sides', () => {
    const q: Quat = quatFromAxisAngle([1, 2, 2], 0.7);
    expectQuatClose(quatMul(IDENTITY, q), q);
    expectQuatClose(quatMul(q, IDENTITY), q);
  });

  it('quatMul follows the Hamilton rule i * j = k', () => {
    const i: Quat = [1, 0, 0, 0];
    const j: Quat = [0, 1, 0, 0];
    expectQuatClose(quatMul(i, j), [0, 0, 1, 0]);
    expectQuatClose(quatMul(j, i), [0, 0, -1, 0]);
  });

  it('quatMul is associative on sample values', () => {
    const a: Quat = quatNormalize([0.3, -1, 2, 0.5]);
    const b: Quat = quatNormalize([1, 0.2, -0.4, 2]);
    const c: Quat = quatNormalize([-0.7, 0.1, 1.5, -1]);
    expectQuatClose(quatMul(quatMul(a, b), c), quatMul(a, quatMul(b, c)));
  });

  it('quatConj negates the vector part and keeps w', () => {
    expect(quatConj([1, -2, 3, 4])).toEqual([-1, 2, -3, 4]);
  });

  it('q * conj(q) is the identity for a unit quaternion', () => {
    const q: Quat = quatFromAxisAngle([0.3, -0.5, 0.8], 1.1);
    expectQuatClose(quatMul(q, quatConj(q)), IDENTITY);
    expectQuatClose(quatMul(quatConj(q), q), IDENTITY);
  });

  it('quatNormalize gives norm 1 and keeps the direction', () => {
    const q: Quat = [1, 2, 3, 4];
    const n = quatNormalize(q);
    const norm = Math.sqrt(n[0] ** 2 + n[1] ** 2 + n[2] ** 2 + n[3] ** 2);
    expect(norm).toBeCloseTo(1, 12);
    expectQuatClose(n, [1 / Math.sqrt(30), 2 / Math.sqrt(30), 3 / Math.sqrt(30), 4 / Math.sqrt(30)]);
  });

  it('quatNormalize maps the zero quaternion to the identity, never NaN', () => {
    expectQuatClose(quatNormalize([0, 0, 0, 0]), IDENTITY);
  });
});

describe('axis-angle and rotation', () => {
  it('quatFromAxisAngle with a 90 degree turn about z gives [0, 0, sin(pi/4), cos(pi/4)]', () => {
    const s = Math.SQRT1_2;
    expectQuatClose(quatFromAxisAngle([0, 0, 1], Math.PI / 2), [0, 0, s, s]);
  });

  it('quatFromAxisAngle with zero angle is the identity', () => {
    expectQuatClose(quatFromAxisAngle([1, 0, 0], 0), IDENTITY);
  });

  it('quatFromAxisAngle normalises a non-unit axis', () => {
    expectQuatClose(quatFromAxisAngle([0, 0, 5], 1.2), quatFromAxisAngle([0, 0, 1], 1.2));
  });

  it('quatFromAxisAngle with a zero axis is the identity', () => {
    expectQuatClose(quatFromAxisAngle([0, 0, 0], 2), IDENTITY);
  });

  it('quatRotate with the identity leaves a vector unchanged', () => {
    expectVecClose(quatRotate(IDENTITY, [1, -2, 3]), [1, -2, 3]);
  });

  it('quatRotate by 90 degrees about z maps x to y', () => {
    const q = quatFromAxisAngle([0, 0, 1], Math.PI / 2);
    expectVecClose(quatRotate(q, [1, 0, 0]), [0, 1, 0]);
  });

  it('quatRotate of quatMul(a, b) equals rotating by b then by a', () => {
    const a = quatFromAxisAngle([1, 0, 0], 0.6);
    const b = quatFromAxisAngle([0, 1, 0], -1.1);
    const v: Vec3 = [0.3, 1, -2];
    expectVecClose(quatRotate(quatMul(a, b), v), quatRotate(a, quatRotate(b, v)));
  });
});

describe('quatIntegrate', () => {
  it('leaves q unchanged for zero angular rate', () => {
    const q = quatFromAxisAngle([0.4, 0.1, -0.9], 0.8);
    expectQuatClose(quatIntegrate(q, [0, 0, 0], 0.01), q);
  });

  it('leaves q unchanged for zero time step', () => {
    const q = quatFromAxisAngle([0.4, 0.1, -0.9], 0.8);
    expectQuatClose(quatIntegrate(q, [0.5, 0.2, 1], 0), q);
  });

  it('turns a constant rate about one axis into the matching axis-angle quaternion', () => {
    // 1 rad/s about z for pi/2 seconds, in 2000 small steps.
    const steps = 2000;
    const total = Math.PI / 2;
    const dt = total / steps;
    let q: Quat = IDENTITY;
    for (let i = 0; i < steps; i++) {
      q = quatIntegrate(q, [0, 0, 1], dt);
    }
    const expected = quatFromAxisAngle([0, 0, 1], total);
    for (let i = 0; i < 4; i++) {
      expect(Math.abs(q[i] - expected[i])).toBeLessThan(1e-3);
    }
  });

  it('keeps the quaternion at unit norm over many steps', () => {
    let q: Quat = IDENTITY;
    for (let i = 0; i < 500; i++) {
      q = quatIntegrate(q, [0.3, -0.7, 0.5], 0.02);
    }
    const norm = Math.sqrt(q[0] ** 2 + q[1] ** 2 + q[2] ** 2 + q[3] ** 2);
    expect(norm).toBeCloseTo(1, 10);
  });
});
