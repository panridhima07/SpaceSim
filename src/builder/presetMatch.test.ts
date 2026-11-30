import { describe, it, expect } from 'vitest';
import { PART_PRESETS, TUBE_DIAMETERS, findPreset } from './parts';
import { EXTRA_TUBE_DIAMETERS_MM, matchPreset, standardLabel, tubeSizeName } from './presetMatch';
import type {
  BodyTube,
  Component,
  FinSet,
  InnerTube,
  MassComponent,
  NoseCone,
  Ring,
  Transition,
} from '../types';

function fresh(id: string): Component {
  const preset = findPreset(id);
  if (!preset) throw new Error(`missing preset ${id}`);
  return preset.create();
}

function nosecone(id: string): NoseCone {
  const c = fresh(id);
  if (c.kind !== 'nosecone') throw new Error(`${id} is not a nosecone`);
  return c;
}

function bodytube(id: string): BodyTube {
  const c = fresh(id);
  if (c.kind !== 'bodytube') throw new Error(`${id} is not a bodytube`);
  return c;
}

function finset(id: string): FinSet {
  const c = fresh(id);
  if (c.kind !== 'finset') throw new Error(`${id} is not a finset`);
  return c;
}

function innertube(id: string): InnerTube {
  const c = fresh(id);
  if (c.kind !== 'innertube') throw new Error(`${id} is not an innertube`);
  return c;
}

function transition(id: string): Transition {
  const c = fresh(id);
  if (c.kind !== 'transition') throw new Error(`${id} is not a transition`);
  return c;
}

function ring(id: string): Ring {
  const c = fresh(id);
  if (c.kind !== 'ring') throw new Error(`${id} is not a ring`);
  return c;
}

function mass(id: string): MassComponent {
  const c = fresh(id);
  if (c.kind !== 'mass') throw new Error(`${id} is not a mass`);
  return c;
}

describe('builder/presetMatch', () => {
  it('matches every catalogue preset exactly against its own output', () => {
    for (const p of PART_PRESETS) {
      const c = p.create();
      const match = matchPreset(c);
      expect(match, p.presetId).not.toBeNull();
      if (match === null) continue;
      expect(match.exact, p.presetId).toBe(true);
      expect(match.preset.create().kind, p.presetId).toBe(c.kind);
    }
  });

  it('matches a doubled-length BT-50 tube as a BT-50 size, not exact', () => {
    const c = bodytube('tube-bt50-240');
    const doubled: BodyTube = { ...c, length: c.length * 2 };
    const match = matchPreset(doubled);
    expect(match).not.toBeNull();
    expect(match?.exact).toBe(false);
    expect(match?.preset.create().kind).toBe('bodytube');
    expect(standardLabel(doubled)).toBe('BT-50 size');
  });

  it('returns null and no label for a 30 mm body tube (no standard size)', () => {
    const c: BodyTube = { ...bodytube('tube-bt50-240'), outerRadius: 0.015 };
    expect(matchPreset(c)).toBeNull();
    expect(standardLabel(c)).toBeNull();
  });

  it('does not match a nose cone whose shape no preset uses', () => {
    const c: NoseCone = { ...nosecone('nose-ogive-bt50'), shape: 'power' };
    expect(matchPreset(c)).toBeNull();
  });

  it('does not match a fin set with a different fin count', () => {
    const c: FinSet = { ...finset('fins-trap-3-bt50'), count: 5 };
    expect(matchPreset(c)).toBeNull();
  });

  it('returns null without throwing for a NaN radius', () => {
    const c: NoseCone = { ...nosecone('nose-ogive-bt50'), baseRadius: Number.NaN };
    expect(() => matchPreset(c)).not.toThrow();
    expect(matchPreset(c)).toBeNull();
    expect(standardLabel(c)).toBeNull();
  });

  it('returns the catalogue label for an exact nose cone match', () => {
    expect(standardLabel(nosecone('nose-ogive-bt50'))).toBe('Ogive Nose (BT-50)');
  });

  it('keeps decoupler and plain body tubes apart', () => {
    const c: BodyTube = { ...bodytube('tube-bt50-240'), isDecoupler: true, length: 0.025 };
    const match = matchPreset(c);
    expect(match?.preset.presetId).toBe('decoupler-bt50');
    expect(match?.exact).toBe(true);
  });

  it('matches a mass within 10 % and rejects one outside it', () => {
    const near: MassComponent = { ...mass('mass-10g'), mass: 0.0105 };
    const far: MassComponent = { ...mass('mass-10g'), mass: 0.5 };
    expect(matchPreset(near)?.preset.presetId).toBe('mass-10g');
    expect(matchPreset(far)).toBeNull();
  });

  it('matches a transition only when both fore and aft radii agree', () => {
    const c = transition('trans-bt50-bt60');
    expect(matchPreset(c)?.preset.presetId).toBe('trans-bt50-bt60');
    expect(standardLabel(c)).toBe('Transition BT-50→60');
    const wrong: Transition = { ...c, aftRadius: c.foreRadius };
    expect(matchPreset(wrong)).toBeNull();
  });

  it('matches an inner tube by motor-mount flag', () => {
    const mount = innertube('mount-24mm-d12');
    expect(matchPreset(mount)?.exact).toBe(true);
    // A non-mount tube of the same radius has no catalogue twin.
    const notMount: InnerTube = { ...mount, isMotorMount: false };
    expect(matchPreset(notMount)).toBeNull();
  });

  it('matches a centering ring by inner and outer radius', () => {
    const r = ring('ring-centering-bt50-18');
    expect(matchPreset(r)?.exact).toBe(true);
    expect(standardLabel(r)).toBe('Centering Ring 25→18');
  });

  it('does not label a tube coupler with centering-ring radii as a centering ring', () => {
    const r: Ring = { ...ring('ring-centering-bt50-18'), ringType: 'tubecoupler' };
    expect(matchPreset(r)).toBeNull();
  });

  it('matches a bulkhead-typed ring to a bulkhead preset, not an engine block', () => {
    const b: Ring = { ...ring('ring-bulkhead-bt50'), ringType: 'bulkhead' };
    expect(matchPreset(b)?.preset.presetId).toBe('ring-bulkhead-bt50');
    expect(matchPreset({ ...b, ringType: 'engineblock' })).toBeNull();
  });

  it('keeps an external lug apart from an internal ring of the same radii', () => {
    const lug = ring('ring-lug-3mm');
    expect(matchPreset(lug)?.preset.presetId).toBe('ring-lug-3mm');
    expect(matchPreset({ ...lug, external: false })).toBeNull();
    const internal: Ring = { ...ring('ring-centering-bt50-18'), external: true };
    expect(matchPreset(internal)).toBeNull();
  });

  it('does not match a nose cone with a different shape parameter', () => {
    const c = nosecone('nose-ogive-bt50');
    expect(matchPreset({ ...c, shapeParam: c.shapeParam + 0.5 })).toBeNull();
    expect(matchPreset({ ...c, shapeParam: c.shapeParam + 0.02 })).not.toBeNull();
  });

  it('does not match a fin set with the same root and span but a very different tip chord', () => {
    const f = finset('fins-trap-3-bt50');
    expect(matchPreset({ ...f, tipChord: f.tipChord * 3 + 0.02 })).toBeNull();
    expect(matchPreset({ ...f, sweepLength: f.sweepLength + f.rootChord * 0.5 })).toBeNull();
  });

  it('converts diameters to standard tube names', () => {
    expect(tubeSizeName(0.0248)).toBe('BT-50');
    expect(tubeSizeName(0.0187)).toBe('BT-20');
    expect(tubeSizeName(0.0138)).toBe('BT-5');
    expect(tubeSizeName(0.03)).toBeNull();
  });

  it('names each added standard diameter at nominal and at +/- 0.3 mm', () => {
    for (const [name, mm] of Object.entries(EXTRA_TUBE_DIAMETERS_MM)) {
      for (const delta of [0, 0.3, -0.3]) {
        expect(tubeSizeName((mm + delta) / 1000), `${name} at ${mm + delta} mm`).toBe(name);
      }
    }
  });

  it('returns null for a diameter 1.0 mm from the nearest standard entry', () => {
    // 46.7 mm is 1.0 mm from 45.7 mm (BT-65) and further from every other entry.
    expect(tubeSizeName(0.0467)).toBeNull();
  });

  it('keeps every pair of standard diameters at least 0.9 mm apart, except one pre-existing pair', () => {
    const entries: [string, number][] = [
      ...Object.entries(TUBE_DIAMETERS).map(([name, m]) => [name, m * 1000] as [string, number]),
      ...Object.entries(EXTRA_TUBE_DIAMETERS_MM),
    ];
    const close: string[] = [];
    for (let i = 0; i < entries.length; i++) {
      for (let j = i + 1; j < entries.length; j++) {
        const gap = Math.abs(entries[i][1] - entries[j][1]);
        if (gap < 0.9 - 1e-9) close.push(`${entries[i][0]}/${entries[j][0]}`);
      }
    }
    // BT70 (56.3 mm) and AF54 (57.0 mm) are both in TUBE_DIAMETERS in parts.ts, 0.7 mm apart.
    // That pair predates this table and is left as it is; it is pinned here so any new close pair fails.
    expect(close).toEqual(['BT70/AF54']);
  });

  it('labels an odd-length 78.7 mm body tube as a 3 inch airframe size', () => {
    const c: BodyTube = { ...bodytube('tube-bt50-240'), outerRadius: 0.03935, length: 0.333 };
    // The catalogue's 78.7 mm cardboard tube is the same size but a different length: not exact.
    expect(matchPreset(c)?.exact).toBe(false);
    expect(standardLabel(c)).toBe('3 inch airframe size');
  });
  it('still matches a motor mount whose motor is plugged (NaN delay), and prefers the same motor', () => {
    const base = findPreset('mount-18mm-c6')!.create();
    if (base.kind !== 'innertube' || !base.motor) throw new Error('mount-18mm-c6 is not a motor mount');
    const plugged: Component = { ...base, motor: { ...base.motor, delay: Number.NaN } };
    const m = matchPreset(plugged);
    expect(m?.preset.presetId).toBe('mount-18mm-c6');
    expect(m?.exact).toBe(true);
    // Same tube, a motor the catalogue does not carry: the size is recognised, but it is not that part.
    const other: Component = { ...base, motor: { ...base.motor, designation: 'ZZ99' } };
    expect(matchPreset(other)?.exact).toBe(false);
  });
});
