// Checks for the extra nose-cone and transition presets in ./noseTransition.ts.
// Mirrors the rules in ../parts.smoke.test.ts for the entries in this file only.

import { describe, expect, it } from 'vitest';
import { PART_PRESETS, findPreset } from '../parts';

/** The rest of the catalogue: these parts are now part of PART_PRESETS themselves. */
const OTHERS = PART_PRESETS.filter((p) => !EXTRA_NOSE_TRANSITION.includes(p));
import type { PartPreset } from '../parts';
import { addExternalPart, createEmptyDesign, isExternal, toRocketModel } from '../design';
import type { Design, ExternalComponent } from '../design';
import { partThumbSvg } from '../partThumb';
import { massProps } from '../../physics/massprops';
import type { Component } from '../../types';
import { EXTRA_NOSE_TRANSITION } from './noseTransition';

const DIAMETER_TOL_MM = 0.6;
const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MM_FIGURE = /(\d+(?:\.\d+)?)\s*mm\b/;

const ROWS: [string, PartPreset][] = EXTRA_NOSE_TRANSITION.map((p) => [p.presetId, p]);

const toMm = (metres: number): number => metres * 1000;
const near = (a: number, b: number): boolean => Math.abs(a - b) <= DIAMETER_TOL_MM;

/** Outer diameters (mm) a preset's diameterMm may name: a nose base, or either end of a transition. */
function diameterCandidates(c: Component): number[] {
  switch (c.kind) {
    case 'nosecone':
      return [toMm(2 * c.baseRadius)];
    case 'transition':
      return [toMm(2 * c.foreRadius), toMm(2 * c.aftRadius)];
    default:
      return [];
  }
}

function externalComponent(preset: PartPreset): ExternalComponent {
  const c = preset.create();
  if (!isExternal(c)) throw new Error(`${preset.presetId} is not an external part`);
  return c;
}

/** Same base as parts.smoke.test.ts: ogive nose, BT-50 tube, then the preset under test aft. */
function designWith(preset: PartPreset): Design {
  const nose = findPreset('nose-ogive-bt50');
  const tube = findPreset('tube-bt50-240');
  if (!nose || !tube) throw new Error('base presets missing from the catalogue');
  let design = createEmptyDesign(`Extra ${preset.presetId}`);
  design = addExternalPart(design, externalComponent(nose)).design;
  design = addExternalPart(design, externalComponent(tube)).design;
  design = addExternalPart(design, externalComponent(preset)).design;
  return design;
}

describe('noseTransition: file-level', () => {
  it('holds 22 presets', () => {
    expect(EXTRA_NOSE_TRANSITION.length).toBe(22);
  });

  it('preset ids are unique within the file', () => {
    const ids = EXTRA_NOSE_TRANSITION.map((p) => p.presetId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('labels are unique within the file', () => {
    const labels = EXTRA_NOSE_TRANSITION.map((p) => p.label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('no preset id or label clashes with PART_PRESETS', () => {
    for (const [id, preset] of ROWS) {
      expect(OTHERS.some((q) => q.presetId === id), `id ${id}`).toBe(false);
      expect(OTHERS.some((q) => q.label === preset.label), `label ${preset.label}`).toBe(false);
    }
  });

  it('every preset is a nose or a transition category', () => {
    for (const [id, preset] of ROWS) {
      expect(['nose', 'transition'], id).toContain(preset.category);
    }
  });
});

describe('noseTransition: ids and labels', () => {
  it.each(ROWS)('%s id is kebab-case and starts nose- or trans-', (id) => {
    expect(id).toMatch(KEBAB);
    expect(id.startsWith('nose-') || id.startsWith('trans-')).toBe(true);
  });

  it.each(ROWS)('%s has a non-empty label and subtitle', (_id, preset) => {
    expect(preset.label.trim().length).toBeGreaterThan(0);
    expect(preset.subtitle.trim().length).toBeGreaterThan(0);
  });
});

describe('noseTransition: components', () => {
  it.each(ROWS)('%s create() gives finite positive length and radii of the right kind', (id, preset) => {
    const c = preset.create();
    const positive = (label: string, v: number): void => {
      expect(Number.isFinite(v), label).toBe(true);
      expect(v > 0, label).toBe(true);
    };
    positive('length', c.length);
    expect(Number.isFinite(c.density)).toBe(true);
    expect(c.density).toBeGreaterThanOrEqual(0);
    if (id.startsWith('nose-')) {
      expect(c.kind).toBe('nosecone');
      if (c.kind === 'nosecone') {
        positive('baseRadius', c.baseRadius);
        expect(c.thickness).toBeGreaterThanOrEqual(0);
      }
    } else {
      expect(c.kind).toBe('transition');
      if (c.kind === 'transition') {
        positive('foreRadius', c.foreRadius);
        positive('aftRadius', c.aftRadius);
        expect(c.thickness).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it.each(ROWS)('%s diameterMm matches its component ends (0.6 mm)', (_id, preset) => {
    const candidates = diameterCandidates(preset.create());
    expect(candidates.length, 'component has no diameter').toBeGreaterThan(0);
    expect(preset.diameterMm).toBeDefined();
    expect(candidates.some((d) => near(d, preset.diameterMm ?? NaN))).toBe(true);
  });

  it.each(ROWS)('%s subtitle mm figure agrees with diameterMm (0.6 mm)', (_id, preset) => {
    const m = MM_FIGURE.exec(preset.subtitle);
    expect(m, `no mm figure in "${preset.subtitle}"`).not.toBeNull();
    expect(near(Number(m?.[1]), preset.diameterMm ?? NaN)).toBe(true);
  });
});

describe('noseTransition: thumbnails and design', () => {
  it.each(ROWS)('%s has a thumbnail svg', (_id, preset) => {
    const svg = partThumbSvg(preset);
    expect(typeof svg).toBe('string');
    expect(svg.length).toBeGreaterThan(0);
    expect(svg.startsWith('<svg')).toBe(true);
  });

  it.each(ROWS)('%s can be added to a design: toRocketModel and massProps mass > 0', (_id, preset) => {
    const design = designWith(preset);
    const model = toRocketModel(design);
    const mass = massProps(model, null, 0).mass;
    expect(Number.isFinite(mass)).toBe(true);
    expect(mass).toBeGreaterThan(0);
  });
});
