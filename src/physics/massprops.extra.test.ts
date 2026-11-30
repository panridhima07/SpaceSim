import { describe, expect, it } from 'vitest';
import { finPlanform, impulseUpTo, noseLateralArea } from './massprops';
import type { FinSet, NoseCone } from '../types';

function nose(over: Partial<NoseCone> = {}): NoseCone {
  return {
    kind: 'nosecone',
    id: 'n',
    name: 'n',
    x: 0,
    length: 0.2,
    density: 1000,
    shape: 'conical',
    shapeParam: 0,
    baseRadius: 0.05,
    thickness: 0.002,
    ...over,
  };
}

function fin(over: Partial<FinSet> = {}): FinSet {
  return {
    kind: 'finset',
    id: 'f',
    name: 'f',
    x: 0,
    length: 0.04,
    density: 600,
    count: 3,
    rootChord: 0.04,
    tipChord: 0.04,
    span: 0.03,
    sweepLength: 0,
    thickness: 0.003,
    cant: 0,
    bodyRadius: 0.0125,
    finShape: 'trapezoid',
    ...over,
  };
}

describe('noseLateralArea', () => {
  it('a conical nose has the slant area pi * R * sqrt(L^2 + R^2)', () => {
    const R = 0.05;
    const L = 0.2;
    expect(noseLateralArea(nose({ baseRadius: R, length: L }))).toBeCloseTo(
      Math.PI * R * Math.sqrt(L * L + R * R),
      7,
    );
  });

  it('is homogeneous of degree 2: doubling radius and length quadruples the area', () => {
    const a1 = noseLateralArea(nose({ baseRadius: 0.05, length: 0.2 }));
    const a2 = noseLateralArea(nose({ baseRadius: 0.1, length: 0.4 }));
    expect(a2).toBeCloseTo(4 * a1, 7);
  });

  it('does not depend on wall thickness, density or position', () => {
    const base = noseLateralArea(nose());
    expect(noseLateralArea(nose({ thickness: 0 }))).toBeCloseTo(base, 12);
    expect(noseLateralArea(nose({ density: 2700, x: 1.5 }))).toBeCloseTo(base, 12);
  });

  it('returns 0 for a nose with no radius or no length', () => {
    expect(noseLateralArea(nose({ baseRadius: 0 }))).toBe(0);
    expect(noseLateralArea(nose({ length: 0 }))).toBe(0);
  });

  it('recomputes when the nose geometry changes on the same object', () => {
    const c = nose({ baseRadius: 0.05, length: 0.2 });
    const before = noseLateralArea(c);
    c.baseRadius = 0.1;
    const after = noseLateralArea(c);
    expect(after).toBeCloseTo(Math.PI * 0.1 * Math.sqrt(0.2 * 0.2 + 0.1 * 0.1), 7);
    expect(after).toBeGreaterThan(before);
  });
});

describe('finPlanform', () => {
  it('a rectangular fin (root = tip, no sweep) has area chord * span and centroid at mid-chord', () => {
    const { area, xbar } = finPlanform(fin({ rootChord: 0.04, tipChord: 0.04, span: 0.03, sweepLength: 0 }));
    expect(area).toBeCloseTo(0.04 * 0.03, 12);
    expect(xbar).toBeCloseTo(0.02, 12);
  });

  it('a swept trapezoid has area (Cr + Ct) / 2 * span and the standard chordwise centroid', () => {
    // Cr=0.2, Ct=0.1, s=0.1, m=0.05: area = 0.15*0.1 = 0.015;
    // xbar = (m(Cr+2Ct) + Cr²+CrCt+Ct²) / (3(Cr+Ct)) = (0.05*0.4 + 0.07) / 0.9 = 0.1.
    const { area, xbar } = finPlanform(fin({ finShape: 'trapezoid', rootChord: 0.2, tipChord: 0.1, span: 0.1, sweepLength: 0.05 }));
    expect(area).toBeCloseTo(0.015, 12);
    expect(xbar).toBeCloseTo(0.1, 12);
  });

  it('an elliptical fin has area pi/4 * Cr * span and centroid at mid-chord', () => {
    const { area, xbar } = finPlanform(fin({ finShape: 'elliptical', rootChord: 0.1, span: 0.05 }));
    expect(area).toBeCloseTo((Math.PI / 4) * 0.1 * 0.05, 12);
    expect(xbar).toBeCloseTo(0.05, 12);
  });

  it('a freeform triangle has its area and the vertex-average x centroid', () => {
    // Vertices (0,0), (0.2,0), (0,0.1): area = 0.01; centroid x = (0 + 0.2 + 0) / 3.
    const { area, xbar } = finPlanform(
      fin({ finShape: 'freeform', points: [[0, 0], [0.2, 0], [0, 0.1]] }),
    );
    expect(area).toBeCloseTo(0.01, 12);
    expect(xbar).toBeCloseTo(0.2 / 3, 12);
  });

  it('a degenerate freeform outline (zero area) falls back to area 0 and mid-root-chord', () => {
    const { area, xbar } = finPlanform(
      fin({ finShape: 'freeform', rootChord: 0.08, points: [[0, 0], [0.1, 0], [0.2, 0]] }),
    );
    expect(area).toBe(0);
    expect(xbar).toBeCloseTo(0.04, 12);
  });
});

describe('impulseUpTo', () => {
  it('is 0 for a curve with fewer than two points', () => {
    expect(impulseUpTo([], 1)).toBe(0);
    expect(impulseUpTo([[0, 10]], 1)).toBe(0);
  });

  it('is 0 at t = 0 for a curve that starts at t = 0', () => {
    expect(impulseUpTo([[0, 10], [2, 10]], 0)).toBe(0);
  });

  it('for constant 10 N over 2 s: half the total at mid-burn, the total at and after burnout', () => {
    const curve: [number, number][] = [[0, 10], [2, 10]];
    expect(impulseUpTo(curve, 1)).toBeCloseTo(10, 12);
    expect(impulseUpTo(curve, 2)).toBeCloseTo(20, 12);
    expect(impulseUpTo(curve, 5)).toBeCloseTo(20, 12);
  });

  it('integrates a triangular burn with linear interpolation inside a segment', () => {
    // Ramp 0 -> 10 N over 1 s, then 10 -> 0 N over 1 s. Total = 10 N s.
    const curve: [number, number][] = [[0, 0], [1, 10], [2, 0]];
    // At t = 0.5 the thrust is 5 N: area = 0.5 * 0.5 * 5 = 1.25.
    expect(impulseUpTo(curve, 0.5)).toBeCloseTo(1.25, 12);
    expect(impulseUpTo(curve, 1)).toBeCloseTo(5, 12);
    expect(impulseUpTo(curve, 2)).toBeCloseTo(10, 12);
  });

});
