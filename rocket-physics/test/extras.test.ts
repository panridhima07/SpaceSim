import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { G0 } from '../src/constants.ts';
import { thrustCurveAt, solidReferenceThrust, engineOutput } from '../src/propulsion/engine.ts';
import { qPointing, qrot, norm, unit, type Vec3 } from '../src/math/vec.ts';
import { boosterCount, type EngineSpec, type StageSpec } from '../src/vehicle/types.ts';

function relErr(actual: number, expected: number): number {
  return Math.abs(actual - expected) / Math.abs(expected);
}

function assertRel(actual: number, expected: number, tol: number, msg = ''): void {
  assert.ok(relErr(actual, expected) <= tol, `${msg} actual=${actual} expected=${expected} relErr=${relErr(actual, expected)}`);
}

function assertVecClose(actual: Vec3, expected: Vec3, tol: number, msg = ''): void {
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(actual[i] - expected[i]) <= tol, `${msg} component ${i}: actual=${actual[i]} expected=${expected[i]}`);
  }
}

describe('thrustCurveAt (extra cases)', () => {
  const curve: ReadonlyArray<readonly [number, number]> = [
    [1, 2],
    [3, 6],
  ];

  test('empty curve gives zero at any time', () => {
    assert.equal(thrustCurveAt([], 0), 0);
    assert.equal(thrustCurveAt([], 5), 0);
  });

  test('zero before the first knot and after the last knot, with a nonzero curve', () => {
    assert.equal(thrustCurveAt(curve, 0.5), 0);
    assert.equal(thrustCurveAt(curve, 3.5), 0);
  });

  test('returns the exact knot value at each knot, including the first and last', () => {
    assert.equal(thrustCurveAt(curve, 1), 2);
    assert.equal(thrustCurveAt(curve, 3), 6);
  });

  test('linear midpoint between knots is the average of the two values', () => {
    // Halfway between (1, 2) and (3, 6) is t = 2, value 4.
    assertRel(thrustCurveAt(curve, 2), 4, 1e-12);
  });
});

describe('solidReferenceThrust (extra cases)', () => {
  test('constant curve of value 1 over T seconds gives propellant * G0 * isp / T', () => {
    const T = 10;
    const propellant = 1000;
    const isp = 250;
    const curve: ReadonlyArray<readonly [number, number]> = [
      [0, 1],
      [T, 1],
    ];
    // Area under the curve is T, so the reference thrust is propellant * G0 * isp / T.
    assertRel(solidReferenceThrust(curve, propellant, isp), (propellant * G0 * isp) / T, 1e-12);
  });

  test('triangular curve: area 2 s gives propellant * G0 * isp / 2', () => {
    // Triangle with base 4 s and peak 1 has area 0.5 * 4 * 1 = 2.
    const curve: ReadonlyArray<readonly [number, number]> = [
      [0, 0],
      [2, 1],
      [4, 0],
    ];
    assertRel(solidReferenceThrust(curve, 800, 300), (800 * G0 * 300) / 2, 1e-12);
  });

  test('scaling every curve value by 2 halves the reference thrust', () => {
    const base: ReadonlyArray<readonly [number, number]> = [
      [0, 1],
      [4, 1],
    ];
    const doubled: ReadonlyArray<readonly [number, number]> = [
      [0, 2],
      [4, 2],
    ];
    assertRel(solidReferenceThrust(doubled, 500, 200), solidReferenceThrust(base, 500, 200) / 2, 1e-12);
  });
});

describe('engineOutput (extra cases)', () => {
  test('negative throttle gives zero thrust and zero mass flow', () => {
    const e: EngineSpec = { name: 'e', thrustVac: 934e3, ispVac: 348 };
    const out = engineOutput(e, -0.3, 0);
    assert.equal(out.thrust, 0);
    assert.equal(out.massFlow, 0);
  });
});

describe('qPointing', () => {
  const dirs: Vec3[] = [
    [0, 0, 1],
    [1, 2, 3],
    [-1, 0, 0],
    [0.2, -0.7, 0.4],
  ];

  test('returns a unit quaternion', () => {
    for (const d of dirs) {
      const q = qPointing(d, [0, 0, 1]);
      const n = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]);
      assertRel(n, 1, 1e-12, `dir=${d}`);
    }
  });

  test('body +X rotates onto the requested direction', () => {
    for (const d of dirs) {
      const q = qPointing(d, [0, 0, 1]);
      assertVecClose(qrot(q, [1, 0, 0]), unit(d), 1e-12, `dir=${d}`);
    }
  });

  test('body +Z lands on the zHint component perpendicular to the direction', () => {
    // dir = +X, zHint = +Z: already perpendicular, so body +Z maps to world +Z.
    assertVecClose(qrot(qPointing([1, 0, 0], [0, 0, 1]), [0, 0, 1]), [0, 0, 1], 1e-12);
    // dir = +Z, zHint = (1,0,1): the perpendicular part of zHint is +X.
    const q = qPointing([0, 0, 1], [1, 0, 1]);
    assertVecClose(qrot(q, [0, 0, 1]), [1, 0, 0], 1e-12);
  });

  test('zHint parallel to dir falls back to a finite, unit rotation that still points X along dir', () => {
    const q = qPointing([0, 0, 1], [0, 0, 1]);
    assert.ok(q.every(Number.isFinite));
    assertRel(norm(qrot(q, [1, 0, 0])), 1, 1e-12);
    assertVecClose(qrot(q, [1, 0, 0]), [0, 0, 1], 1e-12);
  });
});

describe('boosterCount', () => {
  // Only `parallel` is read by boosterCount; the other StageSpec fields are not needed here.
  const stage = (parallel?: StageSpec['parallel']): StageSpec =>
    ({ name: 's', parallel } as unknown as StageSpec);

  test('a stage without boosters counts as one', () => {
    assert.equal(boosterCount(stage()), 1);
  });

  test('a stage with three strap-on boosters counts as three', () => {
    assert.equal(boosterCount(stage({ count: 3, radialOffset: 1.5, attachStation: 0 })), 3);
  });
});
