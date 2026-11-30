import { describe, expect, it } from 'vitest';
import {
  aftRadiusOf,
  foreRadiusOf,
  innerRadiusOf,
  isExternal,
  isInternal,
} from './design';
import type {
  BodyTube,
  Component,
  FinSet,
  InnerTube,
  MassComponent,
  NoseCone,
  Parachute,
  Ring,
  Transition,
} from '../types';

function nose(over: Partial<NoseCone> = {}): NoseCone {
  return {
    kind: 'nosecone',
    id: 'n',
    name: 'nose',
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

function tube(over: Partial<BodyTube> = {}): BodyTube {
  return {
    kind: 'bodytube',
    id: 'b',
    name: 'body',
    x: 0,
    length: 0.3,
    density: 680,
    outerRadius: 0.0125,
    thickness: 0.001,
    ...over,
  };
}

function trans(over: Partial<Transition> = {}): Transition {
  return {
    kind: 'transition',
    id: 't',
    name: 'transition',
    x: 0,
    length: 0.05,
    density: 680,
    foreRadius: 0.0125,
    aftRadius: 0.02,
    thickness: 0.001,
    ...over,
  };
}

/** One instance of every component kind, so each classification is checked. */
function allKinds(): Component[] {
  const fin: FinSet = {
    kind: 'finset',
    id: 'f',
    name: 'fin',
    x: 0,
    length: 0.04,
    density: 600,
    count: 3,
    rootChord: 0.04,
    tipChord: 0.02,
    span: 0.03,
    sweepLength: 0.01,
    thickness: 0.003,
    cant: 0,
    bodyRadius: 0.0125,
    finShape: 'trapezoid',
  };
  const inner: InnerTube = {
    kind: 'innertube',
    id: 'i',
    name: 'mount',
    x: 0,
    length: 0.1,
    density: 680,
    outerRadius: 0.01,
    thickness: 0.001,
    isMotorMount: true,
    overhang: 0,
  };
  const chute: Parachute = {
    kind: 'parachute',
    id: 'p',
    name: 'chute',
    x: 0,
    length: 0.02,
    density: 0,
    diameter: 0.3,
    cd: 0.8,
    deployEvent: 'apogee',
    deployAltitude: 0,
    deployDelay: 0,
    mass: 0.05,
  };
  const mass: MassComponent = {
    kind: 'mass',
    id: 'm',
    name: 'payload',
    x: 0,
    length: 0.05,
    density: 0,
    mass: 0.2,
  };
  const ring: Ring = {
    kind: 'ring',
    id: 'r',
    name: 'ring',
    x: 0,
    length: 0.01,
    density: 700,
    outerRadius: 0.0125,
    innerRadius: 0.006,
  };
  return [nose(), tube(), trans(), fin, inner, chute, mass, ring];
}

describe('isExternal / isInternal', () => {
  it('classifies nose cones, body tubes and transitions as external', () => {
    expect(isExternal(nose())).toBe(true);
    expect(isExternal(tube())).toBe(true);
    expect(isExternal(trans())).toBe(true);
  });

  it('classifies fins, motor mounts, parachutes, masses and rings as internal', () => {
    const kinds = allKinds().filter((c) => c.kind !== 'nosecone' && c.kind !== 'bodytube' && c.kind !== 'transition');
    expect(kinds.map((c) => c.kind).sort()).toEqual(['finset', 'innertube', 'mass', 'parachute', 'ring']);
    for (const c of kinds) {
      expect(isExternal(c)).toBe(false);
    }
  });

  it('isInternal is exactly the complement of isExternal for every kind', () => {
    for (const c of allKinds()) {
      expect(isInternal(c)).toBe(!isExternal(c));
    }
  });

  it('a ring is internal even though it has an outer radius', () => {
    const r: Ring = { kind: 'ring', id: 'r2', name: 'lug', x: 0, length: 0.01, density: 700, outerRadius: 0.02, innerRadius: 0.01, external: true };
    expect(isInternal(r)).toBe(true);
    expect(isExternal(r)).toBe(false);
  });
});

describe('foreRadiusOf / aftRadiusOf', () => {
  it('a nose cone has a point at its fore end and its base radius at the aft end', () => {
    const c = nose({ baseRadius: 0.05 });
    expect(foreRadiusOf(c)).toBe(0);
    expect(aftRadiusOf(c)).toBe(0.05);
  });

  it('a body tube has its outer radius at both ends', () => {
    const c = tube({ outerRadius: 0.0125 });
    expect(foreRadiusOf(c)).toBe(0.0125);
    expect(aftRadiusOf(c)).toBe(0.0125);
  });

  it('a transition has its fore and aft radii at the ends, not swapped', () => {
    const c = trans({ foreRadius: 0.0125, aftRadius: 0.02 });
    expect(foreRadiusOf(c)).toBe(0.0125);
    expect(aftRadiusOf(c)).toBe(0.02);
  });

  it('a reducing transition (aft narrower than fore) keeps the same fore/aft mapping', () => {
    const c = trans({ foreRadius: 0.03, aftRadius: 0.01 });
    expect(foreRadiusOf(c)).toBe(0.03);
    expect(aftRadiusOf(c)).toBe(0.01);
  });
});

describe('innerRadiusOf', () => {
  it('a nose cone is its base radius minus the wall thickness', () => {
    expect(innerRadiusOf(nose({ baseRadius: 0.05, thickness: 0.002 }))).toBeCloseTo(0.048, 12);
  });

  it('a solid nose cone (thickness 0) has inner radius equal to its base radius', () => {
    expect(innerRadiusOf(nose({ baseRadius: 0.05, thickness: 0 }))).toBe(0.05);
  });

  it('a body tube is its outer radius minus the wall thickness', () => {
    expect(innerRadiusOf(tube({ outerRadius: 0.0125, thickness: 0.001 }))).toBeCloseTo(0.0115, 12);
  });

  it('a transition uses the larger of its two radii minus the wall thickness', () => {
    // max(0.0125, 0.02) - 0.001 = 0.019
    expect(innerRadiusOf(trans({ foreRadius: 0.0125, aftRadius: 0.02, thickness: 0.001 }))).toBeCloseTo(0.019, 12);
    // max(0.03, 0.01) - 0.001 = 0.029
    expect(innerRadiusOf(trans({ foreRadius: 0.03, aftRadius: 0.01, thickness: 0.001 }))).toBeCloseTo(0.029, 12);
  });

  it('clamps at zero when the wall is thicker than the radius', () => {
    expect(innerRadiusOf(nose({ baseRadius: 0.001, thickness: 0.002 }))).toBe(0);
    expect(innerRadiusOf(tube({ outerRadius: 0.001, thickness: 0.002 }))).toBe(0);
    expect(innerRadiusOf(trans({ foreRadius: 0.001, aftRadius: 0.002, thickness: 0.01 }))).toBe(0);
  });
});
