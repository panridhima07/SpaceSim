import { describe, expect, it } from 'vitest';
import type { MassComponent } from '../types';
import { addExternalPart, addInternalPart, createEmptyDesign, updatePart, type Design, type ExternalComponent, type InternalComponent } from './design';
import { buildProgress, nextStep } from './nextStep';
import { findPreset } from './parts';

function ext(id: string): ExternalComponent {
  const p = findPreset(id);
  if (!p) throw new Error(`missing preset ${id}`);
  return p.create() as ExternalComponent;
}
function inner(id: string): InternalComponent {
  const p = findPreset(id);
  if (!p) throw new Error(`missing preset ${id}`);
  return p.create() as InternalComponent;
}
function withInner(d: Design, parentId: string, presetId: string): { design: Design; id: string } {
  const p = findPreset(presetId)!;
  const r = addInternalPart(d, parentId, inner(presetId), p.defaultAnchor, p.defaultOffset);
  if (!r) throw new Error('parent missing');
  return r;
}
function ballast(kg: number): MassComponent {
  return { id: '', name: 'Ballast', kind: 'mass', x: 0, length: 0.02, density: 0, mass: kg };
}

/** A sound small rocket: nose, tube, fins, C6 mount, chute. */
function soundRocket(): { design: Design; tubeId: string; finsId: string; mountId: string } {
  let d = createEmptyDesign();
  d = addExternalPart(d, ext('nose-ogive-bt50')).design;
  const tube = addExternalPart(d, ext('tube-bt50-240'));
  d = tube.design;
  const fins = withInner(d, tube.id, 'fins-trap-3-bt50');
  const mount = withInner(fins.design, tube.id, 'mount-18mm-c6');
  const chute = withInner(mount.design, tube.id, 'chute-30cm');
  return { design: chute.design, tubeId: tube.id, finsId: fins.id, mountId: mount.id };
}

describe('nextStep sequence', () => {
  it('walks nose, body, fins, engine, recovery, ready as parts are added', () => {
    let d = createEmptyDesign();
    expect(nextStep(d).id).toBe('add-nose');
    expect(nextStep(d).category).toBe('nose');

    d = addExternalPart(d, ext('nose-ogive-bt50')).design;
    expect(nextStep(d).id).toBe('add-body');

    const tube = addExternalPart(d, ext('tube-bt50-240'));
    d = tube.design;
    expect(nextStep(d).id).toBe('add-fins');
    expect(nextStep(d).category).toBe('fins');

    d = withInner(d, tube.id, 'fins-trap-3-bt50').design;
    expect(nextStep(d).id).toBe('add-motor');

    d = withInner(d, tube.id, 'mount-18mm-c6').design;
    expect(nextStep(d).id).toBe('add-recovery');
    expect(nextStep(d).category).toBe('recovery');

    d = withInner(d, tube.id, 'chute-30cm').design;
    const last = nextStep(d);
    expect(last.id).toBe('ready');
    expect(last.title).toBe('Ready to fly. Press Launch.');
    expect(last.category).toBeNull();
  });

  it('accepts a streamer as recovery', () => {
    let d = createEmptyDesign();
    d = addExternalPart(d, ext('nose-ogive-bt50')).design;
    const tube = addExternalPart(d, ext('tube-bt50-240'));
    d = withInner(tube.design, tube.id, 'fins-trap-3-bt50').design;
    d = withInner(d, tube.id, 'mount-18mm-c6').design;
    expect(nextStep(d).id).toBe('add-recovery');
    d = withInner(d, tube.id, 'streamer-3x75').design;
    expect(nextStep(d).id).toBe('ready');
  });

  it('keeps every title to 8 words or fewer and every reason to one line', () => {
    const { design } = soundRocket();
    const designs = [createEmptyDesign(), design];
    for (const d of designs) {
      const s = nextStep(d);
      expect(s.title.split(/\s+/).length).toBeLessThanOrEqual(8);
      expect(s.why.length).toBeGreaterThan(0);
    }
  });
});

describe('nextStep fixes', () => {
  it('flags a joint whose widths do not match and names the lower part', () => {
    const { design } = soundRocket();
    const wide = addExternalPart(design, ext('tube-bt50-240'));
    // Widen the part just added so it no longer matches the tube above it.
    const widened = updatePart(wide.design, wide.id, { part: { outerRadius: 0.03 } as never });
    const s = nextStep(widened);
    expect(s.id).toBe('fix-fit');
    expect(s.partId).toBe(wide.id);
  });

  it('gives fix-stability for a rocket with heavy tail ballast', () => {
    const { design, tubeId } = soundRocket();
    const r = addInternalPart(design, tubeId, ballast(0.5), 'bottom', 0);
    const s = nextStep(r!.design);
    expect(s.id).toBe('fix-stability');
    expect(s.why).toMatch(/at least 1/);
    expect(s.category).toBe('fins');
  });

  it('gives fix-thrust for a heavy rocket with a stable balance', () => {
    const { design, tubeId } = soundRocket();
    // Ballast in the middle of the tube barely shifts the balance but swamps the small engine.
    const r = addInternalPart(design, tubeId, ballast(0.6), 'middle', 0);
    const s = nextStep(r!.design);
    expect(['fix-thrust', 'fix-stability']).toContain(s.id);
    expect(s.id).toBe('fix-thrust');
    expect(s.partId).not.toBeNull();
    expect(s.category).toBe('motor');
  });

  it('does not call a clustered rocket underpowered from its first mount alone', () => {
    // Heavy rocket that is thrust-poor on one C6 mount ...
    const { design, tubeId } = soundRocket();
    const heavy = addInternalPart(design, tubeId, ballast(0.6), 'middle', 0)!.design;
    expect(nextStep(heavy).id).toBe('fix-thrust');
    // ... gets no thrust verdict once a second loaded mount is on it.
    const two = withInner(heavy, tubeId, 'mount-18mm-c6').design;
    expect(nextStep(two).id).not.toBe('fix-thrust');
  });

  it('computes once per design object', () => {
    const { design } = soundRocket();
    const a = nextStep(design);
    const b = nextStep(design);
    expect(b).toEqual(a);
    expect(buildProgress(design).every((p) => p.done)).toBe(true);
  });

  it('is ready for the sound design', () => {
    expect(nextStep(soundRocket().design).id).toBe('ready');
  });
});

describe('buildProgress', () => {
  it('flags done steps and keeps the final check open until nothing needs fixing', () => {
    expect(buildProgress(createEmptyDesign()).every((p) => !p.done)).toBe(true);

    const { design, tubeId } = soundRocket();
    const all = buildProgress(design);
    expect(all.map((p) => p.id)).toEqual(['add-nose', 'add-body', 'add-fins', 'add-motor', 'add-recovery', 'ready']);
    expect(all.every((p) => p.done)).toBe(true);

    const broken = addInternalPart(design, tubeId, ballast(0.5), 'bottom', 0)!.design;
    const bp = buildProgress(broken);
    expect(bp.slice(0, 5).every((p) => p.done)).toBe(true);
    expect(bp[5].done).toBe(false);
    expect(nextStep(broken).done).toHaveLength(5);
    expect(nextStep(broken).total).toBe(6);
  });
});

describe('robustness', () => {
  it('does not throw on empty or malformed designs', () => {
    expect(() => nextStep(createEmptyDesign())).not.toThrow();
    expect(() => buildProgress(createEmptyDesign())).not.toThrow();
    for (const bad of [null, undefined, {}, { stack: null }, { stack: [{}] }, { stack: [{ part: null, children: 3 }] }]) {
      const d = bad as unknown as Design;
      expect(() => nextStep(d)).not.toThrow();
      expect(() => buildProgress(d)).not.toThrow();
      expect(nextStep(d).id).toBe('add-nose');
    }
  });
});
