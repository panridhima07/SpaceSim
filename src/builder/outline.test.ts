import { describe, expect, it } from 'vitest';
import type { Component, InnerTube } from '../types';
import {
  addExternalPart,
  addInternalPart,
  createEmptyDesign,
  type Design,
  type ExternalComponent,
  type InternalComponent,
} from './design';
import { findPreset } from './parts';
import { buildOutline } from './outline';

function make(presetId: string, patch: Partial<Component> = {}): Component {
  const preset = findPreset(presetId);
  if (!preset) throw new Error(`no preset ${presetId}`);
  return { ...preset.create(), ...patch } as Component;
}

function ext(d: Design, presetId: string, patch: Partial<Component> = {}): { design: Design; id: string } {
  return addExternalPart(d, make(presetId, patch) as ExternalComponent);
}

function inner(d: Design, parentId: string, presetId: string, patch: Partial<Component> = {}): { design: Design; id: string } {
  const r = addInternalPart(d, parentId, make(presetId, patch) as InternalComponent);
  if (!r) throw new Error('no parent');
  return r;
}

/** Nose, one tube with fins, a motor and a parachute: nothing to complain about. */
function goodRocket(): { design: Design; tube: string; fins: string; mount: string; chute: string; nose: string } {
  let d = createEmptyDesign('Good');
  const nose = ext(d, 'nose-ogive-bt50');
  d = nose.design;
  const tube = ext(d, 'tube-bt50-240');
  d = tube.design;
  const fins = inner(d, tube.id, 'fins-trap-3-bt50');
  d = fins.design;
  const mount = inner(d, tube.id, 'mount-18mm-c6');
  d = mount.design;
  const chute = inner(d, tube.id, 'chute-30cm');
  d = chute.design;
  return { design: d, tube: tube.id, fins: fins.id, mount: mount.id, chute: chute.id, nose: nose.id };
}

const issuesOf = (d: Design): string[] => buildOutline(d).flatMap((s) => s.rows.flatMap((r) => r.issues));

describe('buildOutline rows', () => {
  it('is empty for an empty design', () => {
    expect(buildOutline(createEmptyDesign())).toEqual([]);
  });

  it('lists parts nose to tail with children right after their parent', () => {
    const g = goodRocket();
    const [stage] = buildOutline(g.design);
    expect(buildOutline(g.design)).toHaveLength(1);
    expect(stage.rows.map((r) => r.id)).toEqual([g.nose, g.tube, g.fins, g.mount, g.chute]);
    expect(stage.rows.map((r) => r.depth)).toEqual([0, 0, 1, 1, 1]);
    expect(stage.rows[2].parentId).toBe(g.tube);
    expect(stage.rows[0].parentId).toBeNull();
    expect(stage.rows[0].kind).toBe('nosecone');
    expect(stage.label).toBe('Whole rocket');
  });

  it('uses plain names, positions, widths and the part own mass', () => {
    const g = goodRocket();
    const rows = buildOutline(g.design)[0].rows;
    expect(rows[0].name).not.toMatch(/Ogive|BT-/);
    expect(rows[0].startM).toBe(0);
    expect(rows[1].startM).toBeCloseTo(rows[0].lengthM, 9);
    expect(rows[1].widthMm).toBeGreaterThan(24);
    expect(rows[1].widthMm).toBeLessThan(26);
    expect(rows[2].widthMm).toBeNull(); // fins
    expect(rows[4].widthMm).toBeNull(); // parachute
    for (const r of rows) expect(r.massG).toBeGreaterThan(0);
    const total = buildOutline(g.design)[0].massG;
    expect(total).toBeCloseTo(rows.reduce((s, r) => s + r.massG, 0), 9);
    expect(buildOutline(g.design)[0].lengthM).toBeCloseTo(rows[0].lengthM + rows[1].lengthM, 9);
  });

  it('splits stages at a decoupler', () => {
    let d = createEmptyDesign('Two');
    const nose = ext(d, 'nose-ogive-bt50'); d = nose.design;
    const upper = ext(d, 'tube-bt50-140'); d = upper.design;
    const sep = ext(d, 'decoupler-bt50'); d = sep.design;
    const lower = ext(d, 'tube-bt50-240'); d = lower.design;
    const stages = buildOutline(d);
    expect(stages).toHaveLength(2);
    expect(stages[0].rows.map((r) => r.id)).toEqual([nose.id, upper.id]);
    expect(stages[1].rows.map((r) => r.id)).toEqual([sep.id, lower.id]);
    expect(stages.map((s) => s.index)).toEqual([0, 1]);
    expect(stages[0].label).toBe('Stage 1 · Top stage');
    expect(stages[1].label).toBe('Stage 2 · Booster 1');
    expect(stages[1].rows.every((r) => r.stage === 1)).toBe(true);
    expect(stages[1].rows[0].startM).toBeCloseTo(stages[0].lengthM, 9);
  });
});

describe('buildOutline issues', () => {
  it('has none for a complete rocket', () => {
    expect(issuesOf(goodRocket().design)).toEqual([]);
  });

  it('flags a joint whose widths differ, naming both', () => {
    let d = createEmptyDesign();
    d = ext(d, 'nose-ogive-bt50').design;
    const wide = ext(d, 'tube-bt60-250');
    const rows = buildOutline(wide.design)[0].rows;
    const issue = rows[1].issues.find((t) => /wide, but/.test(t));
    expect(issue).toBeDefined();
    expect(issue).toMatch(/\d+(\.\d)? mm wide/);
    expect(issue).toMatch(/ends at \d+(\.\d)? mm/);
    expect(rows[0].issues.some((t) => /wide, but/.test(t))).toBe(false);
  });

  it('uses the snap tolerance (1.2 mm across) for a joint', () => {
    const nose = make('nose-ogive-bt50') as Component & { baseRadius: number };
    const flagged = (extraRadiusM: number): boolean => {
      let d = createEmptyDesign();
      d = ext(d, 'nose-ogive-bt50').design;
      d = ext(d, 'tube-bt50-240', { outerRadius: nose.baseRadius + extraRadiusM } as Partial<Component>).design;
      return issuesOf(d).some((t) => /wide, but/.test(t));
    };
    expect(flagged(0.00055)).toBe(false); // 1.1 mm across: inside tolerance
    expect(flagged(0.0007)).toBe(true); // 1.4 mm across: outside
  });

  it('memoises per design object', () => {
    const g = goodRocket();
    expect(buildOutline(g.design)).toBe(buildOutline(g.design));
  });

  it('does not flag a joint through a matching adapter', () => {
    let d = createEmptyDesign();
    d = ext(d, 'nose-ogive-bt50').design;
    d = ext(d, 'trans-bt50-bt60').design;
    d = ext(d, 'tube-bt60-250').design;
    expect(issuesOf(d).filter((t) => /wide, but/.test(t))).toEqual([]);
  });

  it('flags an internal part wider than its tube', () => {
    let d = createEmptyDesign();
    d = ext(d, 'nose-ogive-bt20').design;
    const tube = ext(d, 'tube-bt20-180');
    d = tube.design;
    d = inner(d, tube.id, 'mount-29mm-f40').design;
    const mount = buildOutline(d)[0].rows[2];
    expect(mount.issues.some((t) => /only .* wide inside/.test(t))).toBe(true);
  });

  it('does not flag parts that fit', () => {
    const g = goodRocket();
    const rows = buildOutline(g.design)[0].rows;
    expect(rows.flatMap((r) => r.issues).some((t) => /wide inside/.test(t))).toBe(false);
  });

  it('flags a motor mount with no motor', () => {
    const g = goodRocket();
    const bare: Design = {
      ...g.design,
      stack: g.design.stack.map((n) => ({
        ...n,
        children: n.children.map((c) =>
          c.id === g.mount ? { ...c, part: { ...(c.part as InnerTube), motor: undefined } } : c,
        ),
      })),
    };
    const row = buildOutline(bare)[0].rows.find((r) => r.id === g.mount)!;
    expect(row.issues).toEqual(['This engine holder has no engine in it.']);
    expect(buildOutline(g.design)[0].rows.find((r) => r.id === g.mount)!.issues).toEqual([]);
  });

  it('flags a zero-length part', () => {
    const g = goodRocket();
    const d = ext(g.design, 'tube-bt50-140', { length: 0 }).design;
    const rows = buildOutline(d)[0].rows;
    const last = rows[rows.length - 1];
    expect(last.issues).toContain('This part has no length.');
    expect(rows.slice(0, -1).flatMap((r) => r.issues)).toEqual([]);
  });

  it('flags a stage with no fins, only that stage', () => {
    let d = createEmptyDesign();
    const nose = ext(d, 'nose-ogive-bt50'); d = nose.design;
    const upper = ext(d, 'tube-bt50-140'); d = upper.design;
    d = inner(d, upper.id, 'chute-30cm').design;
    const sep = ext(d, 'decoupler-bt50'); d = sep.design;
    const lower = ext(d, 'tube-bt50-240'); d = lower.design;
    d = inner(d, lower.id, 'fins-trap-3-bt50').design;
    const [top, bottom] = buildOutline(d);
    expect(top.rows[0].issues).toContain('This stage has no fins.');
    expect(bottom.rows.flatMap((r) => r.issues)).toEqual([]);
  });

  it('flags a missing nose cone at the top', () => {
    const g = goodRocket();
    const noNose: Design = { ...g.design, stack: g.design.stack.filter((n) => n.id !== g.nose) };
    expect(buildOutline(noNose)[0].rows[0].issues).toContain('No nose cone at the top.');
    expect(buildOutline(g.design)[0].rows[0].issues).not.toContain('No nose cone at the top.');
  });

  it('flags a rocket with no recovery device anywhere', () => {
    const g = goodRocket();
    const noChute: Design = {
      ...g.design,
      stack: g.design.stack.map((n) => ({ ...n, children: n.children.filter((c) => c.id !== g.chute) })),
    };
    const all = buildOutline(noChute).flatMap((s) => s.rows.flatMap((r) => r.issues));
    expect(all.some((t) => /parachute/i.test(t))).toBe(true);
    expect(issuesOf(g.design).some((t) => /parachute/i.test(t))).toBe(false);
  });
});
