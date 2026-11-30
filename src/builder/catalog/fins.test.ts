// Checks for the extra fin-set presets in ./fins.ts.

import { describe, expect, it } from 'vitest';
import { EXTRA_FINS } from './fins';
import { PART_PRESETS } from '../parts';

/** The rest of the catalogue: these parts are now part of PART_PRESETS themselves. */
const OTHERS = PART_PRESETS.filter((p) => !EXTRA_FINS.includes(p));
import type { PartPreset } from '../parts';
import { addExternalPart, addInternalPart, createEmptyDesign, toRocketModel } from '../design';
import { partThumbSvg } from '../partThumb';
import { finPlanform, massProps } from '../../physics/massprops';
import type { BodyTube, FinSet } from '../../types';

const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SPAN_FIGURE = /(\d+(?:\.\d+)?)\s*mm span/;
const SPAN_TOL_MM = 0.05;

/** Density (kg/m^3) each material word in the subtitle must carry. */
const MATERIAL_DENSITY: Record<string, number> = {
  Balsa: 160,
  Plywood: 630,
  'G10 fibreglass': 1850,
};

const finOf = (p: PartPreset): FinSet => {
  const c = p.create();
  if (c.kind !== 'finset') throw new Error(`${p.presetId} did not create a fin set`);
  return c;
};

const EXTRA_ROWS: [string, PartPreset][] = EXTRA_FINS.map((p) => [p.presetId, p]);
const EXISTING_FIN_ROWS: [string, PartPreset][] = OTHERS.filter(
  (p) => p.category === 'fins',
).map((p) => [p.presetId, p]);

/** Shape, count and planform dimensions, used to spot a duplicated set. */
const planKey = (f: FinSet): string =>
  [f.finShape, f.count, f.rootChord, f.tipChord, f.span].map((v) => String(v)).join('|');

describe('extra fin presets: ids and labels', () => {
  it('has about 20 entries', () => {
    expect(EXTRA_FINS.length).toBeGreaterThanOrEqual(18);
    expect(EXTRA_FINS.length).toBeLessThanOrEqual(22);
  });

  it.each(EXTRA_ROWS)('%s has a kebab-case id starting with fins-', (id) => {
    expect(KEBAB.test(id)).toBe(true);
    expect(id.startsWith('fins-')).toBe(true);
  });

  it('presetIds are unique within the file', () => {
    const ids = EXTRA_FINS.map((p) => p.presetId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('presetIds do not clash with PART_PRESETS', () => {
    const all = OTHERS.map((p) => p.presetId);
    const clashes = EXTRA_FINS.map((p) => p.presetId).filter((id) => all.includes(id));
    expect(clashes).toEqual([]);
  });

  it('labels are unique within the file and against PART_PRESETS', () => {
    const labels = EXTRA_FINS.map((p) => p.label);
    expect(new Set(labels).size).toBe(labels.length);
    const existing = new Set(OTHERS.map((p) => p.label));
    expect(labels.filter((l) => existing.has(l))).toEqual([]);
  });

  it.each(EXTRA_ROWS)('%s is a fins category, internal, bottom-anchored', (_id, preset) => {
    expect(preset.category).toBe('fins');
    expect(preset.placement).toBe('internal');
    expect(preset.defaultAnchor).toBe('bottom');
  });
});

describe('extra fin presets: geometry and data', () => {
  it.each(EXTRA_ROWS)('%s create() gives a finite, positive fin set', (_id, preset) => {
    const f = finOf(preset);
    expect(f.kind).toBe('finset');
    for (const [label, v] of [
      ['count', f.count],
      ['rootChord', f.rootChord],
      ['span', f.span],
      ['thickness', f.thickness],
      ['bodyRadius', f.bodyRadius],
      ['density', f.density],
    ] as const) {
      expect(Number.isFinite(v), label).toBe(true);
      expect(v > 0, label).toBe(true);
    }
    expect(Number.isInteger(f.count)).toBe(true);
    for (const [label, v] of [
      ['tipChord', f.tipChord],
      ['sweepLength', f.sweepLength],
    ] as const) {
      expect(Number.isFinite(v), label).toBe(true);
      expect(v >= 0, label).toBe(true);
    }
  });

  it.each(EXTRA_ROWS)('%s subtitle span agrees with span (0.05 mm)', (_id, preset) => {
    const f = finOf(preset);
    const m = SPAN_FIGURE.exec(preset.subtitle);
    expect(m, `no "NN mm span" in "${preset.subtitle}"`).not.toBeNull();
    expect(Math.abs(Number(m?.[1]) - f.span * 1000)).toBeLessThanOrEqual(SPAN_TOL_MM);
  });

  it.each(EXTRA_ROWS)('%s subtitle material matches the density', (_id, preset) => {
    const f = finOf(preset);
    const material = Object.keys(MATERIAL_DENSITY).find((name) => preset.subtitle.startsWith(name));
    expect(material, `no known material in "${preset.subtitle}"`).toBeDefined();
    expect(f.density).toBe(MATERIAL_DENSITY[material ?? '']);
  });

  it.each(EXTRA_ROWS)('%s freeform outlines are closed and non-self-intersecting', (_id, preset) => {
    const f = finOf(preset);
    if (f.finShape !== 'freeform') return;
    const pts = f.points ?? [];
    expect(pts.length).toBeGreaterThanOrEqual(3);
    for (const [x, y] of pts) {
      expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
      expect(y >= 0).toBe(true);
    }
    // Proper crossing test between every pair of non-adjacent edges.
    const n = pts.length;
    const cross = (o: number[], a: number[], b: number[]): number =>
      (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const intersects = (p1: number[], p2: number[], p3: number[], p4: number[]): boolean =>
      cross(p3, p4, p1) * cross(p3, p4, p2) < 0 && cross(p1, p2, p3) * cross(p1, p2, p4) < 0;
    for (let i = 0; i < n; i++) {
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue; // edges that share the closing vertex
        expect(
          intersects(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n]),
          `edges ${i} and ${j} cross`,
        ).toBe(false);
      }
    }
  });

  it('no two sets share shape, count and planform dimensions', () => {
    const keys = [...EXTRA_FINS, ...OTHERS.filter((p) => p.category === 'fins')].map((p) =>
      planKey(finOf(p)),
    );
    // Each extra entry must be unique against every other fin in the catalogue.
    const extraKeys = EXTRA_FINS.map((p) => planKey(finOf(p)));
    expect(new Set(extraKeys).size).toBe(extraKeys.length);
    const extraSet = new Set(extraKeys);
    const existingKeys = EXISTING_FIN_ROWS.map(([, p]) => planKey(finOf(p)));
    expect(existingKeys.filter((k) => extraSet.has(k))).toEqual([]);
    expect(keys.length).toBe(EXTRA_FINS.length + EXISTING_FIN_ROWS.length);
  });
});

describe('extra fin presets: planform, thumbnail, design', () => {
  it.each(EXTRA_ROWS)('%s planform area is finite and > 0', (_id, preset) => {
    const { area, xbar } = finPlanform(finOf(preset));
    expect(Number.isFinite(area)).toBe(true);
    expect(area).toBeGreaterThan(0);
    expect(Number.isFinite(xbar)).toBe(true);
  });

  it.each(EXTRA_ROWS)('%s has a non-empty thumbnail', (_id, preset) => {
    const svg = partThumbSvg(preset);
    expect(typeof svg).toBe('string');
    expect(svg.length).toBeGreaterThan(0);
  });

  it.each(EXTRA_ROWS)('%s attaches to a body tube of its size and has mass', (_id, preset) => {
    const fin = finOf(preset);
    const tube: BodyTube = {
      id: '',
      name: `Test tube for ${preset.presetId}`,
      kind: 'bodytube',
      x: 0,
      length: 0.4,
      density: 700,
      outerRadius: fin.bodyRadius,
      thickness: 0.0008,
    };
    const withTube = addExternalPart(createEmptyDesign(`Fin ${preset.presetId}`), tube);
    const withFin = addInternalPart(withTube.design, withTube.id, fin, 'bottom', 0);
    expect(withFin, 'tube not found for the fin set').not.toBeNull();

    const model = toRocketModel(withFin?.design ?? withTube.design);
    const hasFin = model.components.some((c) => c.kind === 'finset');
    expect(hasFin).toBe(true);
    const mass = massProps(model, null, 0).mass;
    expect(Number.isFinite(mass)).toBe(true);
    expect(mass).toBeGreaterThan(0);
  });
});
