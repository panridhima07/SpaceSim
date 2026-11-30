import { describe, it, expect } from 'vitest';
import { PART_PRESETS } from './parts';
import type { PartPreset } from './parts';
import { partThumbSvg } from './partThumb';
import type { Component, FinSet, NoseCone } from '../types';

/** Every number inside every path `d` attribute of an svg string. */
function pathNumbers(svg: string): number[] {
  const out: number[] = [];
  const dRe = / d="([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = dRe.exec(svg)) !== null) {
    const nRe = /-?\d+(?:\.\d+)?/g;
    let n: RegExpExecArray | null;
    while ((n = nRe.exec(m[1])) !== null) out.push(Number(n[0]));
  }
  return out;
}

function presetOf(id: string): PartPreset {
  const p = PART_PRESETS.find((q) => q.presetId === id);
  if (!p) throw new Error(`no preset ${id}`);
  return p;
}

function withComponent(base: PartPreset, c: Component): PartPreset {
  return { ...base, presetId: `test-${c.kind}`, create: () => c };
}

const BASE = { id: '', name: 'x', x: 0, length: 0, density: 0 };

describe('partThumbSvg', () => {
  it('draws every catalogue part as a complete 48-unit svg with no bad numbers', () => {
    for (const p of PART_PRESETS) {
      const svg = partThumbSvg(p);
      expect(svg.startsWith('<svg')).toBe(true);
      expect(svg.endsWith('</svg>')).toBe(true);
      expect(svg).toContain('viewBox="0 0 48 48"');
      expect(svg).not.toMatch(/NaN|Infinity|undefined/);
    }
  });

  it('keeps every path coordinate inside the 0..48 box', () => {
    for (const p of PART_PRESETS) {
      for (const n of pathNumbers(partThumbSvg(p))) {
        expect(n).toBeGreaterThanOrEqual(0);
        expect(n).toBeLessThanOrEqual(48);
      }
    }
  });

  it('gives the nose presets distinct pictures, and conical differs from ogive', () => {
    const noses = PART_PRESETS.filter((p) => p.category === 'nose');
    expect(noses.length).toBeGreaterThanOrEqual(12);
    const distinct = new Set(noses.map((p) => partThumbSvg(p)));
    expect(distinct.size).toBeGreaterThan(1);

    const same: Omit<NoseCone, 'shape'> = {
      ...BASE,
      kind: 'nosecone',
      length: 0.1,
      density: 0,
      shapeParam: 1,
      baseRadius: 0.0125,
      thickness: 0,
    };
    const conical = partThumbSvg(withComponent(presetOf('nose-conical-bt50'), { ...same, shape: 'conical' } as NoseCone));
    const ogive = partThumbSvg(withComponent(presetOf('nose-conical-bt50'), { ...same, shape: 'ogive' } as NoseCone));
    expect(conical).not.toBe(ogive);
  });

  it('tells a streamer apart from a parachute', () => {
    expect(partThumbSvg(presetOf('streamer-5x50'))).not.toBe(partThumbSvg(presetOf('chute-30cm')));
  });

  it('tells a camera, a computer and a ballast weight apart', () => {
    const camera = partThumbSvg(presetOf('mass-payload-80g'));
    const computer = partThumbSvg(presetOf('mass-altimeter-35g'));
    const ballast = partThumbSvg(presetOf('mass-10g'));
    expect(camera).not.toBe(computer);
    expect(camera).not.toBe(ballast);
    expect(computer).not.toBe(ballast);
  });

  it('prints the motor letter on every engine thumb', () => {
    const motors = PART_PRESETS.filter((p) => p.category === 'motor');
    let checked = 0;
    for (const p of motors) {
      const c = p.create();
      if (c.kind === 'innertube' && c.motor) {
        const letter = c.motor.designation.charAt(0);
        expect(partThumbSvg(p)).toContain(`>${letter}</text>`);
        checked++;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(12);
  });

  it('respects a custom size', () => {
    expect(partThumbSvg(PART_PRESETS[0], 24)).toContain('width="24" height="24"');
    expect(partThumbSvg(PART_PRESETS[0])).toContain('width="40" height="40"');
  });

  it('does not throw and stays finite when every dimension is zero or missing', () => {
    const zeros: Component[] = [
      { ...BASE, kind: 'nosecone', shape: 'ogive', shapeParam: 0, baseRadius: 0, thickness: 0 },
      { ...BASE, kind: 'bodytube', outerRadius: 0, thickness: 0 },
      { ...BASE, kind: 'transition', foreRadius: 0, aftRadius: 0, thickness: 0 },
      {
        ...BASE,
        kind: 'finset',
        count: 4,
        rootChord: 0,
        tipChord: 0,
        span: 0,
        sweepLength: 0,
        thickness: 0,
        cant: 0,
        bodyRadius: 0,
        finShape: 'trapezoid',
      },
      {
        ...BASE,
        kind: 'innertube',
        outerRadius: 0,
        thickness: 0,
        isMotorMount: true,
        overhang: 0,
        motor: { manufacturer: '', designation: '', diameter: 0, length: 0, delay: 0 },
      },
      { ...BASE, kind: 'innertube', outerRadius: 0, thickness: 0, isMotorMount: false, overhang: 0, radialCount: 2, radialOffset: 0 },
      { ...BASE, kind: 'innertube', outerRadius: 0, thickness: 0, isMotorMount: false, overhang: 0 },
      { ...BASE, kind: 'parachute', diameter: 0, cd: 0, deployEvent: 'apogee', deployAltitude: 0, deployDelay: 0, mass: 0 },
      { ...BASE, kind: 'parachute', name: 'Streamer', diameter: 0, cd: 0, deployEvent: 'ejection', deployAltitude: 0, deployDelay: 0, mass: 0 },
      { ...BASE, kind: 'mass', mass: 0 },
      { ...BASE, kind: 'ring', outerRadius: 0, innerRadius: 0 },
      { ...BASE, kind: 'ring', outerRadius: 0, innerRadius: 0, external: true },
    ];
    for (const c of zeros) {
      const svg = partThumbSvg(withComponent(PART_PRESETS[0], c));
      expect(svg).toMatch(/^<svg/);
      expect(svg).not.toMatch(/NaN|Infinity|undefined/);
      for (const n of pathNumbers(svg)) {
        expect(n).toBeGreaterThanOrEqual(0);
        expect(n).toBeLessThanOrEqual(48);
      }
    }
  });
});

describe('partThumbSvg shading', () => {
  it('uses no defs, ids, styles, scripts or external references', () => {
    for (const p of PART_PRESETS) {
      expect(partThumbSvg(p)).not.toMatch(/<defs|<style|<script|<use|<image|\sid=|url\(|href=|Gradient|filter/i);
    }
  });

  it('keeps every thumb under 25 drawn elements and 2500 characters', () => {
    for (const p of PART_PRESETS) {
      const svg = partThumbSvg(p);
      const elements = (svg.match(/<(path|text|circle|rect|line|ellipse|polygon)\b/g) ?? []).length;
      expect(elements, p.presetId).toBeLessThanOrEqual(24);
      expect(svg.length, p.presetId).toBeLessThanOrEqual(2500);
    }
  });

  it('shades round bodies with a highlight and a shadow overlay', () => {
    for (const id of ['tube-bt50-140', 'trans-bt20-bt50', 'nose-conical-bt50']) {
      const svg = partThumbSvg(presetOf(id));
      expect(svg).toContain('fill="#fff"');
      expect(svg).toContain('fill="#000"');
    }
  });

  it('gives a tube joint lines and a decoupler a dashed seam with bolts', () => {
    expect(partThumbSvg(presetOf('tube-bt50-140'))).toContain('stroke-opacity="0.7"');
    const dec = partThumbSvg(presetOf('decoupler-bt50'));
    expect(dec).toContain('stroke-dasharray');
    expect(dec).toContain('fill="currentColor" stroke="none"');
  });

  it('draws a bulkhead differently from a centering ring', () => {
    expect(partThumbSvg(presetOf('ring-bulkhead-bt50'))).not.toBe(partThumbSvg(presetOf('ring-centering-bt50-18')));
  });
});

/** The svg with its accessible name and drawn-length attributes removed, to compare pictures. */
function body(svg: string): string {
  return svg.replace(/ aria-label="[^"]*"/, '').replace(/ data-len="[^"]*"/, '');
}

function lenOf(svg: string): number {
  const m = /data-len="([^"]+)"/.exec(svg);
  if (!m) throw new Error('no data-len');
  return Number(m[1]);
}

/** Horizontal extent of the first path in an svg string. */
function firstPathWidth(svg: string): number {
  const m = / d="([^"]*)"/.exec(svg);
  if (!m) throw new Error('no path');
  const xs = (m[1].match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number).filter((_, i) => i % 2 === 0);
  return Math.max(...xs) - Math.min(...xs);
}

function bodiesOf(presets: PartPreset[]): Set<string> {
  return new Set(presets.map((p) => body(partThumbSvg(p))));
}

function withComps(): Array<{ p: PartPreset; c: Component }> {
  return PART_PRESETS.map((p) => ({ p, c: p.create() }));
}

const TUBE = { ...BASE, kind: 'bodytube' as const, outerRadius: 0.0124, thickness: 0.0005, length: 0.2, density: 680 };

describe('partThumbSvg recognisability', () => {
  it('gives every catalogue part an accessible name, a compact size and no external references', () => {
    for (const p of PART_PRESETS) {
      const svg = partThumbSvg(p);
      expect(svg.length, p.presetId).toBeGreaterThan(100);
      expect(svg.length, p.presetId).toBeLessThanOrEqual(2500);
      expect(svg, p.presetId).toContain('role="img"');
      const name = /aria-label="([^"]+)"/.exec(svg);
      expect(name, p.presetId).not.toBeNull();
      expect(svg, p.presetId).not.toMatch(/NaN|Infinity|undefined|<script|xlink|<foreignObject/);
      expect(svg.replace('http://www.w3.org/2000/svg', '')).not.toMatch(/https?:/);
      for (const m of svg.matchAll(/font-size="([^"]+)"/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(7);
    }
  });

  it('escapes the label in the accessible name', () => {
    const p = { ...presetOf('tube-bt50-140'), label: 'A "B" <C> & D' };
    expect(partThumbSvg(p)).toContain('aria-label="A &quot;B&quot; &lt;C&gt; &amp; D"');
  });

  it('keeps duplicate pictures within a category under 10 % of the catalogue', () => {
    let dups = 0;
    for (const cat of new Set(PART_PRESETS.map((p) => p.category))) {
      const list = PART_PRESETS.filter((p) => p.category === cat);
      dups += list.length - bodiesOf(list).size;
    }
    expect(dups / PART_PRESETS.length).toBeLessThanOrEqual(0.1);
  });

  it('never gives a parachute the picture of a streamer, or the reverse', () => {
    const chutes = withComps().filter((q) => q.c.kind === 'parachute');
    const isStreamer = (q: { p: PartPreset; c: Component }): boolean => /streamer/i.test(`${q.p.label} ${q.c.name}`);
    const a = bodiesOf(chutes.filter(isStreamer).map((q) => q.p));
    const b = bodiesOf(chutes.filter((q) => !isStreamer(q)).map((q) => q.p));
    expect(a.size).toBeGreaterThan(0);
    expect(b.size).toBeGreaterThan(0);
    for (const x of a) expect(b.has(x)).toBe(false);
  });

  it('never gives a centering ring the picture of a bulkhead', () => {
    const rings = withComps().filter((q) => q.c.kind === 'ring' && !q.c.external && !q.c.ringType);
    const solid = rings.filter((q) => q.c.kind === 'ring' && q.c.innerRadius <= 0).map((q) => q.p);
    const holed = rings.filter((q) => q.c.kind === 'ring' && q.c.innerRadius > 0).map((q) => q.p);
    expect(solid.length).toBeGreaterThan(0);
    expect(holed.length).toBeGreaterThan(0);
    const a = bodiesOf(solid);
    for (const x of bodiesOf(holed)) expect(a.has(x)).toBe(false);
  });

  it('never gives a boat tail the picture of an expanding transition', () => {
    const trans = withComps().filter((q) => q.c.kind === 'transition');
    const tail = trans.filter((q) => q.c.kind === 'transition' && q.c.aftRadius < q.c.foreRadius).map((q) => q.p);
    const grow = trans.filter((q) => q.c.kind === 'transition' && q.c.aftRadius > q.c.foreRadius).map((q) => q.p);
    expect(tail.length).toBeGreaterThan(0);
    expect(grow.length).toBeGreaterThan(0);
    const a = bodiesOf(tail);
    for (const x of bodiesOf(grow)) expect(a.has(x)).toBe(false);
  });

  it('never gives a decoupler the picture of a plain tube', () => {
    const tubes = withComps().filter((q) => q.c.kind === 'bodytube');
    const dec = tubes.filter((q) => q.c.kind === 'bodytube' && q.c.isDecoupler).map((q) => q.p);
    const plain = tubes.filter((q) => q.c.kind === 'bodytube' && !q.c.isDecoupler).map((q) => q.p);
    expect(dec.length).toBeGreaterThan(0);
    expect(plain.length).toBeGreaterThan(0);
    const a = bodiesOf(dec);
    for (const x of bodiesOf(plain)) expect(a.has(x)).toBe(false);
  });

  it('draws a longer tube longer and a wider tube wider, never a sliver', () => {
    const base = presetOf('tube-bt50-240');
    const draw = (c: Partial<typeof TUBE>): string => partThumbSvg(withComponent(base, { ...TUBE, ...c } as Component));
    expect(lenOf(draw({ length: 0.45 }))).toBeGreaterThan(lenOf(draw({ length: 0.12 })));
    const slim = draw({ outerRadius: 0.007 });
    const wide = draw({ outerRadius: 0.033 });
    expect(firstPathWidth(wide)).toBeGreaterThan(firstPathWidth(slim));
    expect(firstPathWidth(slim)).toBeGreaterThanOrEqual(6);
    expect(lenOf(draw({ length: 0.001 }))).toBeGreaterThanOrEqual(10);
    expect(lenOf(draw({ length: 50 }))).toBeLessThanOrEqual(40);
  });

  it('draws a longer nose cone taller, and every nose shape differently', () => {
    const base = presetOf('nose-conical-bt50');
    const nose = (shape: NoseCone['shape'], length = 0.1): string =>
      partThumbSvg(
        withComponent(base, { ...BASE, kind: 'nosecone', shape, shapeParam: 0.5, baseRadius: 0.0125, thickness: 0, length, density: 0 } as NoseCone),
      );
    expect(lenOf(nose('conical', 0.2))).toBeGreaterThan(lenOf(nose('conical', 0.05)));
    const shapes: NoseCone['shape'][] = ['conical', 'ogive', 'ellipsoid', 'parabolic', 'haack', 'power'];
    expect(new Set(shapes.map((s) => body(nose(s)))).size).toBe(shapes.length);
  });

  it('prints a count badge on every fin set that matches its fin count', () => {
    const fins = withComps().filter((q) => q.c.kind === 'finset');
    expect(fins.length).toBeGreaterThan(0);
    for (const { p, c } of fins) {
      if (c.kind !== 'finset') continue;
      expect(partThumbSvg(p), p.presetId).toContain(`>x${c.count}</text>`);
    }
  });

  it('draws trapezoid, delta, elliptical and freeform planforms differently', () => {
    const base = presetOf('fins-trap-3-bt50');
    const fin = (extra: Partial<FinSet>): string =>
      partThumbSvg(
        withComponent(base, {
          ...BASE, kind: 'finset', count: 3, rootChord: 0.08, tipChord: 0.03, span: 0.06, sweepLength: 0.03,
          thickness: 0.003, cant: 0, bodyRadius: 0.0124, finShape: 'trapezoid', ...extra,
        } as FinSet),
      );
    const pics = [
      fin({}),
      fin({ tipChord: 0, sweepLength: 0.08 }),
      fin({ finShape: 'elliptical', tipChord: 0, sweepLength: 0 }),
      fin({ finShape: 'freeform', points: [[0, 0], [0.03, 0.06], [0.07, 0.04], [0.08, 0]] }),
    ].map(body);
    expect(new Set(pics).size).toBe(4);
  });

  it('shows the motor class letter, and the count for clusters and side boosters', () => {
    const mount = presetOf('mount-29mm-g64');
    const c = mount.create();
    if (c.kind !== 'innertube') throw new Error('not a mount');
    const cluster = partThumbSvg(withComponent(mount, { ...c, cluster: [[0, 0], [0.03, 0], [-0.03, 0]] }));
    expect(cluster).toContain('>x3</text>');
    expect(cluster).toContain('>G</text>');
    expect(partThumbSvg(mount)).not.toContain('>x');
    const bp = withComps().find((q) => q.c.kind === 'innertube' && (q.c.radialCount ?? 0) >= 2);
    expect(bp).toBeDefined();
    expect(partThumbSvg((bp as { p: PartPreset }).p)).toMatch(/>x\d+<\/text>/);
  });

  it('draws a drogue, a main chute and a streamer all differently, and a bigger canopy wider', () => {
    const base = presetOf('chute-30cm');
    const chute = (name: string, diameter: number, deployEvent: 'apogee' | 'altitude' = 'apogee'): string =>
      partThumbSvg({
        ...withComponent(base, { ...BASE, kind: 'parachute', name, diameter, cd: 0.8, deployEvent, deployAltitude: 0, deployDelay: 0, mass: 0.01 }),
        label: name,
      });
    const plain = chute('Parachute 30 cm', 0.3);
    expect(body(chute('Drogue 30 cm', 0.3))).not.toBe(body(plain));
    expect(body(chute('Streamer 3x75 cm', 0.17))).not.toBe(body(plain));
    expect(body(chute('Parachute 30 cm', 0.3, 'altitude'))).not.toBe(body(plain));
    expect(firstPathWidth(chute('Parachute', 1.5))).toBeGreaterThan(firstPathWidth(chute('Parachute', 0.25)));
  });

  it('tells mass items apart by label and falls back to a weight', () => {
    const base = presetOf('mass-10g');
    const item = (label: string): string =>
      body(partThumbSvg({ ...withComponent(base, { ...BASE, kind: 'mass', name: label, mass: 0.03 }), label }));
    const labels = ['Egg', 'Action Camera', 'GPS Tracker', 'LiPo Battery', '9 V Battery', 'Altimeter', 'Flight Computer', 'Payload Bay', 'Nose Weight'];
    expect(new Set(labels.map(item)).size).toBe(labels.length);
    expect(item('Mystery lump')).toBe(item('Nose Weight'));
  });

  it('tells rings, couplers, blocks, lugs and rail buttons apart', () => {
    const base = presetOf('ring-bulkhead-bt50');
    const ring = (extra: Partial<Component>): string =>
      body(partThumbSvg(withComponent(base, { ...BASE, kind: 'ring', length: 0.01, outerRadius: 0.0124, innerRadius: 0.009, density: 630, ...extra } as Component)));
    const pics = [
      ring({}),
      ring({ innerRadius: 0 }),
      ring({ ringType: 'engineblock', innerRadius: 0.0105 } as Partial<Component>),
      ring({ ringType: 'tubecoupler', innerRadius: 0.0119, length: 0.03 } as Partial<Component>),
      ring({ external: true, length: 0.03, outerRadius: 0.0032, innerRadius: 0.0025 } as Partial<Component>),
      ring({ external: true, ringType: 'railbutton', length: 0.01, outerRadius: 0.005, innerRadius: 0.004 } as Partial<Component>),
    ];
    expect(new Set(pics).size).toBe(pics.length);
  });

  it('hints the material by colour only when the density matches one', () => {
    const base = presetOf('tube-bt50-240');
    const tube = (density: number): string => partThumbSvg(withComponent(base, { ...TUBE, density } as Component));
    const fills = (svg: string): string | undefined => /fill="(#[0-9a-f]{6})" fill-opacity="0.5"/.exec(svg)?.[1];
    const colours = [160, 630, 680, 1050, 1850].map((d) => fills(tube(d)));
    expect(new Set(colours).size).toBe(5);
    expect(fills(tube(12345))).toBe('#9aa3ad');
    expect(fills(tube(0))).toBe('#9aa3ad');
  });

  it('copes with unseen ring types, odd fin points and missing labels', () => {
    const base = presetOf('ring-bulkhead-bt50');
    const odd: Component[] = [
      { ...BASE, kind: 'ring', outerRadius: 0.01, innerRadius: 0.005, ringType: 'shoulder' },
      { ...BASE, kind: 'ring', outerRadius: 0.01, innerRadius: 0.005, ringType: 'mystery' as never },
      { ...BASE, kind: 'finset', count: 3, rootChord: 0.05, tipChord: 0, span: 0.04, sweepLength: 0, thickness: 0, cant: 0, bodyRadius: 0.01, finShape: 'freeform', points: [[NaN, 0]] },
      { ...BASE, kind: 'finset', count: 3, rootChord: 0.05, tipChord: 0, span: 0.04, sweepLength: 0, thickness: 0, cant: 0, bodyRadius: 0.01, finShape: 'freeform', points: [[0, 0], [0.05, 0.04], [0.05, 0]] },
      { ...BASE, kind: 'mystery' } as unknown as Component,
    ];
    for (const c of odd) {
      const svg = partThumbSvg({ ...withComponent(base, c), label: undefined as never });
      expect(svg).toMatch(/^<svg/);
      expect(svg).not.toMatch(/NaN|Infinity|undefined/);
    }
  });
});
