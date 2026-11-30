// Checks for the extra tube, airframe, decoupler and tube-coupler presets in tubes.ts.

import { describe, expect, it } from 'vitest';
import { EXTRA_TUBES } from './tubes';
import { PART_PRESETS, findPreset } from '../parts';
import type { PartPreset } from '../parts';
import { addExternalPart, addInternalPart, createEmptyDesign, isExternal, toRocketModel } from '../design';
import type { Design, ExternalComponent, InternalComponent } from '../design';
import { partThumbSvg } from '../partThumb';
import { massProps } from '../../physics/massprops';
import type { Component } from '../../types';

const DIAMETER_TOL_MM = 0.6;
const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MM_FIGURE = /(\d+(?:\.\d+)?)\s*mm\b/;

const toMm = (metres: number): number => metres * 1000;
const near = (a: number, b: number): boolean => Math.abs(a - b) <= DIAMETER_TOL_MM;

/** Parent body tube (already in PART_PRESETS) that each tube coupler is fitted inside. */
const COUPLER_PARENT: Record<string, string> = {
  'coupler-bt50': 'tube-bt50-240',
  'coupler-bt55': 'tube-bt55-300',
  'coupler-bt60': 'tube-bt60-380',
  'coupler-bt80': 'tube-bt80-450',
};

function expectedKind(presetId: string): Component['kind'] {
  if (presetId.startsWith('coupler-')) return 'ring';
  return 'bodytube';
}

function externalComponent(preset: PartPreset): ExternalComponent {
  const c = preset.create();
  if (!isExternal(c)) throw new Error(`${preset.presetId} is not an external part`);
  return c;
}

/** Nose cone and BT-50 tube from the shared catalogue, then the preset under test appended aft. */
function designWithExternal(preset: PartPreset): Design {
  const nose = findPreset('nose-ogive-bt50');
  const tube = findPreset('tube-bt50-240');
  if (!nose || !tube) throw new Error('base presets missing from the catalogue');
  let design = createEmptyDesign(`Tubes ${preset.presetId}`);
  design = addExternalPart(design, externalComponent(nose)).design;
  design = addExternalPart(design, externalComponent(tube)).design;
  design = addExternalPart(design, externalComponent(preset)).design;
  return design;
}

/** Nose cone and the body tube a coupler fits inside, then the coupler attached to that tube. */
function designWithInternal(preset: PartPreset): Design {
  const nose = findPreset('nose-ogive-bt50');
  const parentId = COUPLER_PARENT[preset.presetId];
  const parentPreset = parentId ? findPreset(parentId) : undefined;
  if (!nose || !parentPreset) throw new Error(`no parent tube for ${preset.presetId}`);
  let design = createEmptyDesign(`Tubes ${preset.presetId}`);
  design = addExternalPart(design, externalComponent(nose)).design;
  design = addExternalPart(design, externalComponent(parentPreset)).design;
  const parent = design.stack[design.stack.length - 1];
  const component = preset.create() as InternalComponent;
  const added = addInternalPart(design, parent.id, component);
  if (!added) throw new Error(`could not attach ${preset.presetId}`);
  return added.design;
}

const ROWS: [string, PartPreset][] = EXTRA_TUBES.map((p) => [p.presetId, p]);
const WITH_DIAMETER = ROWS.filter(([, p]) => p.diameterMm !== undefined);
const EXTERNAL_ROWS = ROWS.filter(([, p]) => p.placement === 'external');
const INTERNAL_ROWS = ROWS.filter(([, p]) => p.placement === 'internal');

describe('extra tubes: hygiene', () => {
  it('has about 22 entries and no duplicate presetId within the file', () => {
    expect(EXTRA_TUBES.length).toBeGreaterThanOrEqual(20);
    expect(EXTRA_TUBES.length).toBeLessThanOrEqual(26);
    const ids = EXTRA_TUBES.map((p) => p.presetId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(ROWS)('%s id is kebab-case and starts tube-, decoupler- or coupler-', (id) => {
    expect(id).toMatch(KEBAB);
    expect(/^(tube|decoupler|coupler)-/.test(id)).toBe(true);
  });

  it.each(ROWS)('%s id is not already in PART_PRESETS', (id, preset) => {
    const clashes = PART_PRESETS.filter((q) => q.presetId === id && q !== preset);
    expect(clashes.length).toBe(0);
  });

  it.each(ROWS)('%s label is unique within the file and against PART_PRESETS', (_id, preset) => {
    const inFile = EXTRA_TUBES.filter((q) => q !== preset && q.label === preset.label);
    const inCatalogue = PART_PRESETS.filter((q) => q.label === preset.label && q !== preset);
    expect(inFile.length).toBe(0);
    expect(inCatalogue.length).toBe(0);
  });

  it.each(ROWS)('%s (diameter, length) is not a combination already in PART_PRESETS', (_id, preset) => {
    const c = preset.create();
    if (c.kind !== 'bodytube') return;
    const clash = PART_PRESETS.some((q) => {
      if (q === preset) return false; // these parts are now in PART_PRESETS themselves
      if (q.category !== 'tube' && q.category !== 'transition') return false;
      const other = q.create();
      if (other.kind !== 'bodytube') return false;
      return (
        near(toMm(2 * other.outerRadius), toMm(2 * c.outerRadius)) && Math.abs(other.length - c.length) < 1e-9
      );
    });
    expect(clash).toBe(false);
  });
});

describe('extra tubes: components', () => {
  it.each(ROWS)('%s create() gives a named, finite, positive component of the right kind', (id, preset) => {
    const c = preset.create();
    expect(c.name.trim().length).toBeGreaterThan(0);
    expect(c.kind).toBe(expectedKind(id));
    expect(Number.isFinite(c.length)).toBe(true);
    expect(c.length).toBeGreaterThan(0);
    expect(Number.isFinite(c.density)).toBe(true);
    expect(c.density).toBeGreaterThan(0);
  });

  it.each(ROWS)('%s has finite, positive radii with inner < outer', (_id, preset) => {
    const c = preset.create();
    if (c.kind === 'bodytube') {
      expect(Number.isFinite(c.outerRadius)).toBe(true);
      expect(c.outerRadius).toBeGreaterThan(0);
      expect(c.thickness).toBeGreaterThan(0);
      expect(c.thickness).toBeLessThan(c.outerRadius);
    } else if (c.kind === 'ring') {
      expect(Number.isFinite(c.outerRadius)).toBe(true);
      expect(c.outerRadius).toBeGreaterThan(0);
      expect(Number.isFinite(c.innerRadius)).toBe(true);
      expect(c.innerRadius).toBeGreaterThanOrEqual(0);
      expect(c.innerRadius).toBeLessThan(c.outerRadius);
    } else {
      throw new Error(`unexpected kind ${c.kind}`);
    }
  });

  it.each(WITH_DIAMETER)('%s diameterMm is within 0.6 mm of the outer diameter', (_id, preset) => {
    const c = preset.create();
    if (c.kind !== 'bodytube') throw new Error('expected a body tube');
    expect(near(toMm(2 * c.outerRadius), preset.diameterMm ?? NaN)).toBe(true);
  });

  it.each(WITH_DIAMETER)('%s subtitle mm figure agrees with diameterMm', (_id, preset) => {
    const m = MM_FIGURE.exec(preset.subtitle);
    expect(m, `no mm figure in "${preset.subtitle}"`).not.toBeNull();
    expect(near(Number(m?.[1]), preset.diameterMm ?? NaN)).toBe(true);
  });

  it.each(ROWS.filter(([id]) => id.startsWith('decoupler-')))('%s is a decoupler body tube', (_id, preset) => {
    const c = preset.create();
    expect(c.kind).toBe('bodytube');
    expect(preset.category).toBe('transition');
    expect(preset.placement).toBe('external');
    if (c.kind === 'bodytube') expect(c.isDecoupler).toBe(true);
  });

  it.each(INTERNAL_ROWS)('%s is a tube coupler sized to fit inside its parent tube', (id, preset) => {
    const c = preset.create();
    if (c.kind !== 'ring') throw new Error('expected a ring');
    expect(c.ringType).toBe('tubecoupler');
    expect(preset.category).toBe('rings');
    const parent = findPreset(COUPLER_PARENT[id] ?? '');
    expect(parent, `parent for ${id}`).toBeDefined();
    const pc = parent?.create();
    if (!pc || pc.kind !== 'bodytube') throw new Error('parent is not a body tube');
    const parentInner = pc.outerRadius - pc.thickness;
    expect(c.outerRadius).toBeLessThanOrEqual(parentInner + 1e-9);
    // Length about 1.2 coupler diameters.
    const ratio = c.length / (2 * c.outerRadius);
    expect(ratio).toBeGreaterThan(1.0);
    expect(ratio).toBeLessThan(1.4);
  });

  it.each(ROWS)('%s has a thumbnail svg', (_id, preset) => {
    const svg = partThumbSvg(preset);
    expect(typeof svg).toBe('string');
    expect(svg.length).toBeGreaterThan(0);
    expect(svg.startsWith('<svg')).toBe(true);
  });
});

describe('extra tubes: build into a rocket', () => {
  it.each(EXTERNAL_ROWS)('%s is added to a design and gives a rocket with positive mass', (_id, preset) => {
    const design = designWithExternal(preset);
    expect(design.stack.some((n) => n.part.kind === 'bodytube')).toBe(true);
    const model = toRocketModel(design);
    const mass = massProps(model, null, 0).mass;
    expect(Number.isFinite(mass)).toBe(true);
    expect(mass).toBeGreaterThan(0);
  });

  it.each(INTERNAL_ROWS)('%s is added inside its parent tube and gives a rocket with positive mass', (_id, preset) => {
    const design = designWithInternal(preset);
    const model = toRocketModel(design);
    const mass = massProps(model, null, 0).mass;
    expect(Number.isFinite(mass)).toBe(true);
    expect(mass).toBeGreaterThan(0);
  });
});
