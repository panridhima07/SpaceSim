import { describe, it, expect } from 'vitest';
import { findPreset } from './parts';
import { matchPreset } from './presetMatch';
import { addExternalPart, addInternalPart, createEmptyDesign } from './design';
import type { Design, ExternalComponent, InternalComponent } from './design';
import { designStanding, standardShapePatch, standingSentence } from './standardize';
import type { BodyTube, Component, FinSet } from '../types';

function make(id: string): Component {
  const p = findPreset(id);
  if (!p) throw new Error(`missing preset ${id}`);
  return p.create();
}

function tube(): BodyTube {
  const c = make('tube-bt50-240');
  if (c.kind !== 'bodytube') throw new Error('not a tube');
  return c;
}

function presetDesign(bodyTube: BodyTube = tube()): { design: Design; tubeId: string } {
  let d = createEmptyDesign('Test');
  d = addExternalPart(d, make('nose-ogive-bt50') as ExternalComponent).design;
  const t = addExternalPart(d, bodyTube);
  d = t.design;
  d = addInternalPart(d, t.id, make('fins-trap-3-bt50') as InternalComponent)!.design;
  d = addInternalPart(d, t.id, make('mount-24mm-d12') as InternalComponent)!.design;
  return { design: d, tubeId: t.id };
}

describe('designStanding', () => {
  it('a design built from catalogue presets is 100 % standard', () => {
    const s = designStanding(presetDesign().design);
    expect(s.total).toBe(4);
    expect(s.standard).toBe(4);
    expect(s.near).toBe(0);
    expect(s.custom).toBe(0);
  });

  it('lengthening a tube moves it from standard to near', () => {
    const base = tube();
    const s = designStanding(presetDesign({ ...base, length: base.length * 2 }).design);
    expect(s.standard).toBe(3);
    expect(s.near).toBe(1);
  });

  it('a 30 mm tube is custom', () => {
    const s = designStanding(presetDesign({ ...tube(), outerRadius: 0.015 }).design);
    expect(s.custom).toBe(1);
    expect(s.parts.find((p) => p.kind === 'bodytube')?.presetId).toBeNull();
  });

  it('counts always sum to total', () => {
    for (const t of [tube(), { ...tube(), length: 1 }, { ...tube(), outerRadius: 0.015 }]) {
      const s = designStanding(presetDesign(t).design);
      expect(s.standard + s.near + s.custom).toBe(s.total);
      expect(s.parts.length).toBe(s.total);
    }
    expect(designStanding(createEmptyDesign()).total).toBe(0);
  });
});

describe('standingSentence', () => {
  it('words all-standard, mixed and empty designs', () => {
    expect(standingSentence(designStanding(presetDesign().design))).toBe('All 4 parts are standard parts.');
    expect(standingSentence({ total: 12, standard: 9, near: 2, custom: 1, parts: [] })).toBe(
      '9 of 12 parts are standard parts; 2 more are a standard width.',
    );
    expect(standingSentence({ total: 5, standard: 3, near: 0, custom: 2, parts: [] })).toBe(
      '3 of 5 parts are standard parts.',
    );
    expect(standingSentence(designStanding(createEmptyDesign()))).toBe('');
  });
});

describe('standardShapePatch', () => {
  it('snaps a 24.6 mm tube onto the standard radius using only shape keys', () => {
    const std = tube();
    const odd: BodyTube = { ...std, outerRadius: 0.0123, length: 0.31, name: 'My tube', density: 500 };
    const patch = standardShapePatch(odd);
    expect(patch).not.toBeNull();
    expect(Object.keys(patch!)).toEqual(['outerRadius']);
    for (const k of ['length', 'name', 'density', 'mass']) expect(patch).not.toHaveProperty(k);
    const fixed = { ...odd, ...patch } as BodyTube;
    expect(fixed.outerRadius).toBeCloseTo(std.outerRadius, 9);
    expect(fixed.length).toBe(0.31);
    expect(matchPreset(fixed)?.preset.presetId).toBe(matchPreset(std)?.preset.presetId);
  });

  it('never copies wall thickness: a 3 mm fibreglass tube keeps its shell area within 3 %', () => {
    const std = tube();
    const odd: BodyTube = { ...std, outerRadius: 0.0123, thickness: 0.003, density: 1850 };
    const patch = standardShapePatch(odd);
    expect(patch).not.toBeNull();
    expect(patch).not.toHaveProperty('thickness');
    const fixed = { ...odd, ...patch } as BodyTube;
    const area = (t: BodyTube): number => Math.PI * (t.outerRadius ** 2 - (t.outerRadius - t.thickness) ** 2);
    expect(Math.abs(area(fixed) - area(odd)) / area(odd)).toBeLessThan(0.03);
  });

  it('clamps a wall that would exceed the new outer radius', () => {
    const std = tube();
    const odd: BodyTube = { ...std, outerRadius: std.outerRadius * 1.01, thickness: std.outerRadius * 1.005 };
    const patch = standardShapePatch(odd) as Partial<BodyTube> | null;
    expect(patch?.thickness).toBeCloseTo(std.outerRadius, 9);
  });

  it('does not turn a solid nose hollow', () => {
    const std = make('nose-ogive-bt50');
    if (std.kind !== 'nosecone') throw new Error('not a nose');
    const solid = { ...std, baseRadius: std.baseRadius * 1.01, thickness: 0 };
    const patch = standardShapePatch(solid);
    expect(patch).not.toBeNull();
    expect(patch).not.toHaveProperty('thickness');
    expect(Object.keys(patch!)).toEqual(['baseRadius']);
  });

  it('refuses to shrink a motor mount below its motor', () => {
    const std = make('mount-18mm-c6');
    if (std.kind !== 'innertube' || !std.motor) throw new Error('not a motor mount');
    const wall = 0.0005;
    const base = { ...std, outerRadius: std.outerRadius * 1.01, thickness: wall };
    const tooBig = { ...base, motor: { ...std.motor, diameter: 2 * (std.outerRadius - wall) + 0.001 } };
    expect(standardShapePatch(tooBig)).toBeNull();
    const fits = { ...base, motor: { ...std.motor, diameter: 2 * (std.outerRadius - wall) - 0.001 } };
    const patch = standardShapePatch(fits);
    expect(patch).not.toBeNull();
    expect(Object.keys(patch!)).toEqual(['outerRadius']);
  });

  it('is null for an exact standard part, a fin set and a 30 mm tube', () => {
    expect(standardShapePatch(tube())).toBeNull();
    const fins = make('fins-trap-3-bt50') as FinSet;
    expect(standardShapePatch(fins)).toBeNull();
    expect(standardShapePatch({ ...fins, span: fins.span * 1.05 })).toBeNull();
    expect(standardShapePatch({ ...tube(), outerRadius: 0.015 })).toBeNull();
  });

  it('does not throw on malformed input', () => {
    expect(standardShapePatch({ ...tube(), outerRadius: Number.NaN })).toBeNull();
    expect(standardShapePatch({} as Component)).toBeNull();
  });
});
