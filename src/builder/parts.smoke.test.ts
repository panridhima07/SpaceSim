// End-to-end smoke checks for every entry in the part catalogue (PART_PRESETS).
//
// Diameter rule, derived from the catalogue (every entry with diameterMm follows it):
//   nose        diameterMm = outer diameter of the nose base (2 * baseRadius)
//   tube        diameterMm = outer diameter (2 * outerRadius)
//   transition  diameterMm = either end (fore or aft outer diameter); the catalogue names the aft end
//   decoupler   diameterMm = outer diameter of the body tube (2 * outerRadius)
//   motor mount diameterMm = the motor bore it takes (motor.diameter), not the tube outer diameter
//   side booster (plain inner tube, no motor) diameterMm = outer diameter (2 * outerRadius)
//   fins        no diameterMm in the catalogue; the subtitle's "NN mm span" must match span
//   rings, recovery, payload: no diameterMm in the catalogue; if one is ever set, it must
//               match the outer diameter (rings), the canopy diameter (parachutes), or fail (masses)
// Subtitle rule: where diameterMm is set, the first "NN.N mm" figure in the subtitle equals it.
//
// Tolerance for every diameter comparison: 0.6 mm.

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PART_CATEGORIES, PART_PRESETS, findPreset } from './parts';
import type { PartPreset } from './parts';
import { addExternalPart, createEmptyDesign, isExternal, toRocketModel } from './design';
import type { Design, ExternalComponent } from './design';
import { partThumbSvg } from './partThumb';
import { exportOrkXml } from './orkExport';
import { parseOrkXml } from '../ork/parser';
import { massProps } from '../physics/massprops';
import { buildRocketMesh } from '../render/rocketMesh';
import type { Component } from '../types';

const DIAMETER_TOL_MM = 0.6;
const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MM_FIGURE = /(\d+(?:\.\d+)?)\s*mm\b/;
const SPAN_FIGURE = /(\d+(?:\.\d+)?)\s*mm span/;

/**
 * Entries that fail a check today. Each one is excluded only from the named check, and a
 * companion test confirms the problem still reproduces so the entry is removed once it is fixed.
 */
interface KnownIssue {
  check: 'subtitle' | 'label';
  reason: string;
}
const KNOWN_ISSUES: Record<string, KnownIssue> = {
  'booster-side-2x-18mm': {
    check: 'subtitle',
    reason: "Subtitle '18 mm radial pods' gives the motor class; the pods are BT-20 tubes, 18.7 mm outer.",
  },
};

function knownFor(presetId: string, check: KnownIssue['check']): boolean {
  return KNOWN_ISSUES[presetId]?.check === check;
}

const ROWS: [string, PartPreset][] = PART_PRESETS.map((p) => [p.presetId, p]);
const WITH_DIAMETER = ROWS.filter(([, p]) => p.diameterMm !== undefined);
// A subtitle with no mm figure (e.g. motor mounts, which name the motor) makes no diameter claim.
const SUBTITLE_ROWS = WITH_DIAMETER.filter(
  ([id, p]) => MM_FIGURE.test(p.subtitle) && !knownFor(id, 'subtitle'),
);
const SPAN_ROWS = ROWS.filter(([, p]) => p.category === 'fins' && SPAN_FIGURE.test(p.subtitle));
const EXTERNAL_ROWS = ROWS.filter(([, p]) => p.placement === 'external');

const toMm = (metres: number): number => metres * 1000;
const near = (a: number, b: number): boolean => Math.abs(a - b) <= DIAMETER_TOL_MM;

/** Diameters (mm) that a preset's diameterMm may legitimately name, from its component. */
function diameterCandidates(c: Component): number[] {
  switch (c.kind) {
    case 'nosecone':
      return [toMm(2 * c.baseRadius)];
    case 'bodytube':
      return [toMm(2 * c.outerRadius)];
    case 'transition':
      return [toMm(2 * c.foreRadius), toMm(2 * c.aftRadius)];
    case 'innertube':
      return c.motor ? [toMm(c.motor.diameter)] : [toMm(2 * c.outerRadius)];
    case 'ring':
      return [toMm(2 * c.outerRadius)];
    case 'parachute':
      return [toMm(c.diameter)];
    case 'finset':
    case 'mass':
      // Fins and masses have no diameter in the catalogue; a fin's span is checked separately.
      return [];
  }
}

function mmFigure(text: string, re: RegExp): number {
  const m = re.exec(text);
  if (!m) throw new Error(`no figure matching ${re} in "${text}"`);
  return Number(m[1]);
}

/** Only external catalogue parts are built into a rocket here: nose, body tube, transition or decoupler. */
function externalComponent(preset: PartPreset): ExternalComponent {
  const c = preset.create();
  if (!isExternal(c)) throw new Error(`${preset.presetId} is not an external part`);
  return c;
}

/** Empty design: ogive nose, BT-50 body tube, then the preset under test appended aft. */
function designWith(preset: PartPreset): Design {
  const nose = findPreset('nose-ogive-bt50');
  const tube = findPreset('tube-bt50-240');
  if (!nose || !tube) throw new Error('base presets missing from the catalogue');
  let design = createEmptyDesign(`Smoke ${preset.presetId}`);
  design = addExternalPart(design, externalComponent(nose)).design;
  design = addExternalPart(design, externalComponent(tube)).design;
  design = addExternalPart(design, externalComponent(preset)).design;
  return design;
}

describe('part catalogue: components', () => {
  it.each(ROWS)('%s create() gives a named, finite, non-negative component', (_id, preset) => {
    const c = preset.create();
    expect(c.name.trim().length).toBeGreaterThan(0);
    expect(Number.isFinite(c.length)).toBe(true);
    expect(c.length).toBeGreaterThanOrEqual(0);
    if ('density' in c) {
      expect(Number.isFinite(c.density)).toBe(true);
      expect(c.density).toBeGreaterThanOrEqual(0);
    }
  });

  it.each(ROWS)('%s has finite, positive radii with inner <= outer where both exist', (_id, preset) => {
    const c = preset.create();
    const positive = (label: string, v: number): void => {
      expect(Number.isFinite(v), label).toBe(true);
      expect(v > 0, label).toBe(true);
    };
    switch (c.kind) {
      case 'nosecone':
        positive('baseRadius', c.baseRadius);
        break;
      case 'bodytube':
        positive('outerRadius', c.outerRadius);
        break;
      case 'transition':
        positive('foreRadius', c.foreRadius);
        positive('aftRadius', c.aftRadius);
        break;
      case 'innertube':
        positive('outerRadius', c.outerRadius);
        break;
      case 'finset':
        positive('bodyRadius', c.bodyRadius);
        break;
      case 'ring':
        positive('outerRadius', c.outerRadius);
        // A solid bulkhead is a disc with innerRadius 0, so zero is allowed for the inner radius only.
        expect(Number.isFinite(c.innerRadius), 'innerRadius').toBe(true);
        expect(c.innerRadius, 'innerRadius').toBeGreaterThanOrEqual(0);
        expect(c.innerRadius, 'innerRadius <= outerRadius').toBeLessThanOrEqual(c.outerRadius);
        break;
      case 'parachute':
      case 'mass':
        // No radii on these kinds.
        break;
    }
  });
});

describe('part catalogue: diameters and subtitles', () => {
  it.each(WITH_DIAMETER)('%s diameterMm matches its component (0.6 mm)', (_id, preset) => {
    const candidates = diameterCandidates(preset.create());
    expect(candidates.length, 'component has no dimension that diameterMm could name').toBeGreaterThan(0);
    expect(candidates.some((d) => near(d, preset.diameterMm ?? NaN))).toBe(true);
  });

  it.each(SUBTITLE_ROWS)('%s subtitle figure agrees with diameterMm (0.6 mm)', (_id, preset) => {
    const figure = mmFigure(preset.subtitle, MM_FIGURE);
    expect(near(figure, preset.diameterMm ?? NaN)).toBe(true);
  });

  it.each(SPAN_ROWS)('%s subtitle span agrees with the fin span (0.6 mm)', (_id, preset) => {
    const c = preset.create();
    if (c.kind !== 'finset') throw new Error('expected a fin set');
    expect(near(mmFigure(preset.subtitle, SPAN_FIGURE), toMm(c.span))).toBe(true);
  });

  it('known subtitle issues still reproduce, so the exclusion is removed once fixed', () => {
    const known = ROWS.filter(([id]) => knownFor(id, 'subtitle'));
    for (const [id, preset] of known) {
      const c = preset.create();
      const ok = preset.diameterMm !== undefined && near(mmFigure(preset.subtitle, MM_FIGURE), preset.diameterMm);
      expect(ok, `${id} is listed in KNOWN_ISSUES but now agrees`).toBe(false);
      expect(diameterCandidates(c).length, id).toBeGreaterThan(0);
    }
  });
});

describe('part catalogue: thumbnails', () => {
  it.each(ROWS)('%s has a thumbnail svg', (_id, preset) => {
    const svg = partThumbSvg(preset);
    expect(typeof svg).toBe('string');
    expect(svg.length).toBeGreaterThan(0);
    expect(svg.startsWith('<svg')).toBe(true);
  });
});

describe('part catalogue: external parts build into a rocket', () => {
  it.each(EXTERNAL_ROWS)('%s builds a rocket: model, mass, 3D mesh, ork round trip', (_id, preset) => {
    const design = designWith(preset);
    const model = toRocketModel(design);

    const mass = massProps(model, null, 0).mass;
    expect(Number.isFinite(mass)).toBe(true);
    expect(mass).toBeGreaterThan(0);

    const group = buildRocketMesh(model);
    let meshes = 0;
    group.traverse((o) => {
      if (o instanceof THREE.Mesh) meshes++;
    });
    expect(meshes).toBeGreaterThanOrEqual(1);
    const box = new THREE.Box3().setFromObject(group);
    expect(box.isEmpty()).toBe(false);
    for (const v of [box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z]) {
      expect(Number.isFinite(v)).toBe(true);
    }

    const reparsed = parseOrkXml(exportOrkXml(design));
    expect(reparsed.components.length).toBe(model.components.length);
  });
});

describe('part catalogue: hygiene', () => {
  it('preset ids are unique', () => {
    const ids = PART_PRESETS.map((p) => p.presetId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(ROWS)('%s id is kebab-case', (id) => {
    expect(id).toMatch(KEBAB);
  });

  it.each(ROWS.filter(([id]) => !knownFor(id, 'label')))('%s label is not shared with another preset', (id, preset) => {
    const dupes = PART_PRESETS.filter(
      (q) => q.label === preset.label && q.presetId !== id && !knownFor(q.presetId, 'label'),
    ).map((q) => q.presetId);
    expect(dupes).toEqual([]);
  });

  it('known label issues still reproduce, so the exclusion is removed once fixed', () => {
    for (const [id, preset] of ROWS.filter(([id]) => knownFor(id, 'label'))) {
      const clash = PART_PRESETS.some((q) => q.presetId !== id && q.label === preset.label);
      expect(clash, `${id} is listed in KNOWN_ISSUES but its label is now unique`).toBe(true);
    }
  });

  it.each(PART_CATEGORIES)('category %s has at least 4 presets', (category) => {
    expect(PART_PRESETS.filter((p) => p.category === category).length).toBeGreaterThanOrEqual(4);
  });
});
