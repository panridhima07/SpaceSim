import { describe, expect, it } from 'vitest';
import {
  addExternalPart,
  addInternalPart,
  createEmptyDesign,
  type Design,
  type ExternalComponent,
  type InternalComponent,
} from './design';
import { findPreset, PART_PRESETS, type PartPreset } from './parts';
import {
  RECENT_KEY,
  countByCategory,
  filterPresets,
  fitsDesign,
  groupBySize,
  loadRecentIds,
  pushRecentId,
  recentPresets,
  recordRecentUse,
  widthLabel,
} from './paletteNav';

const preset = (id: string): PartPreset => findPreset(id)!;

function stackOf(ids: string[]): { design: Design; nodeIds: string[] } {
  let design = createEmptyDesign('t');
  const nodeIds: string[] = [];
  for (const id of ids) {
    const r = addExternalPart(design, preset(id).create() as ExternalComponent);
    design = r.design;
    nodeIds.push(r.id);
  }
  return { design, nodeIds };
}

function memoryStorage(initial?: string) {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(RECENT_KEY, initial);
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

const blockedStorage = {
  getItem: (): string | null => {
    throw new Error('blocked');
  },
  setItem: (): void => {
    throw new Error('blocked');
  },
};

describe('widthLabel', () => {
  it('uses plain words', () => {
    expect(widthLabel(14)).toBe('Thin (14 mm)');
    expect(widthLabel(34)).toBe('34 mm');
    expect(widthLabel(100)).toBe('Large (100 mm)');
  });
});

describe('groupBySize', () => {
  const tubes = PART_PRESETS.filter((p) => p.category === 'tube');

  it('orders groups narrowest first with plain labels', () => {
    const groups = groupBySize(tubes);
    expect(groups.length).toBeGreaterThan(3);
    expect(groups[0].label.startsWith('Thin (')).toBe(true);
    const mm = groups.map((g) => Number(/(\d+) mm/.exec(g.label)?.[1]));
    expect([...mm].sort((a, b) => a - b)).toEqual(mm);
    expect(groups.some((g) => g.label === '25 mm')).toBe(true);
    expect(groups.some((g) => g.label === '34 mm')).toBe(true);
    expect(groups.reduce((n, g) => n + g.presets.length, 0)).toBe(tubes.length);
  });

  it('sorts each group by length', () => {
    const group = groupBySize(tubes).find((g) => g.label === '25 mm')!;
    const lengths = group.presets.map((p) => p.create().length);
    expect([...lengths].sort((a, b) => a - b)).toEqual(lengths);
    expect(group.presets.map((p) => p.presetId)).toContain('tube-bt50-140');
  });

  it('puts parts without a width in a trailing Other group', () => {
    const chute = PART_PRESETS.find((p) => p.category === 'recovery' && p.diameterMm === undefined)!;
    const groups = groupBySize([chute, preset('tube-bt50-240'), preset('tube-bt5-150')]);
    expect(groups.map((g) => g.label)).toEqual(['Thin (14 mm)', '25 mm', 'Other']);
    expect(groups[2].presets).toEqual([chute]);
  });
});

describe('fitsDesign', () => {
  it('is true for everything on an empty rocket', () => {
    const empty = createEmptyDesign('e');
    for (const p of PART_PRESETS) expect(fitsDesign(p, empty)).toBe(true);
  });

  const { design } = stackOf(['nose-ogive-bt50', 'tube-bt50-240']);

  it('matches the bottom of a BT-50 stack by width', () => {
    expect(fitsDesign(preset('tube-bt50-140'), design)).toBe(true);
    expect(fitsDesign(preset('tube-bt80-450'), design)).toBe(false);
    expect(fitsDesign(preset('trans-bt50-bt60'), design)).toBe(true);
  });

  it('only accepts a nose cone at the top of a stack that has none', () => {
    expect(fitsDesign(preset('nose-ogive-bt50'), design)).toBe(false);
    const bare = stackOf(['tube-bt50-240']).design;
    expect(fitsDesign(preset('nose-ogive-bt50'), bare)).toBe(true);
    expect(fitsDesign(preset('nose-ogive-bt80'), bare)).toBe(false);
  });

  it('uses the selected part as another joining point', () => {
    const stack = stackOf(['nose-ogive-bt50', 'tube-bt50-240', 'trans-bt50-bt60']);
    // The bottom is now 41.6 mm, so a BT-50 tube does not join there ...
    expect(fitsDesign(preset('tube-bt50-140'), stack.design)).toBe(false);
    // ... but it does when the 24.8 mm tube above the adapter is selected.
    expect(fitsDesign(preset('tube-bt50-140'), stack.design, stack.nodeIds[1])).toBe(true);
  });

  it('checks internal parts against tubes', () => {
    expect(fitsDesign(preset('mount-18mm-c6'), design)).toBe(true);
    expect(fitsDesign(preset('mount-54mm-j350'), design)).toBe(false);
    const wide = stackOf(['nose-ogive-bt80', 'tube-bt80-450']);
    expect(fitsDesign(preset('mount-54mm-j350'), wide.design, wide.nodeIds[1])).toBe(true);
    // A selected inner part counts as its tube.
    const placed = addInternalPart(
      wide.design,
      wide.nodeIds[1],
      preset('mount-18mm-c6').create() as InternalComponent,
    );
    expect(placed).not.toBeNull();
    expect(fitsDesign(preset('mount-54mm-j350'), placed!.design, placed!.id)).toBe(true);
  });

  it('fits any fin set on any tube (the model resizes fins to their tube)', () => {
    expect(fitsDesign(preset('fins-trap-3-bt50'), design)).toBe(true);
    expect(fitsDesign(preset('fins-trap-4-bt55'), design)).toBe(true);
    const wide = stackOf(['nose-ogive-bt55', 'tube-bt55-300']);
    expect(fitsDesign(preset('fins-trap-4-bt55'), wide.design)).toBe(true);
    expect(fitsDesign(preset('fins-trap-3-bt50'), wide.design)).toBe(true);
    // No tube to carry them: nothing to attach to.
    const noTube = stackOf(['nose-ogive-bt50']);
    expect(fitsDesign(preset('fins-trap-3-bt50'), noTube.design)).toBe(false);
  });
});

describe('recent parts', () => {
  it('puts the newest first, removes repeats and caps at 8', () => {
    let ids: string[] = [];
    for (let i = 0; i < 12; i++) ids = pushRecentId(ids, `p${i}`);
    expect(ids).toHaveLength(8);
    expect(ids[0]).toBe('p11');
    expect(pushRecentId(['a', 'b', 'c'], 'c')).toEqual(['c', 'a', 'b']);
  });

  it('drops unknown ids and keeps order', () => {
    const list = recentPresets(['tube-bt50-240', 'no-such-part', 'nose-ogive-bt50'], PART_PRESETS, 8);
    expect(list.map((p) => p.presetId)).toEqual(['tube-bt50-240', 'nose-ogive-bt50']);
    expect(recentPresets(['tube-bt50-240', 'nose-ogive-bt50'], PART_PRESETS, 1)).toHaveLength(1);
  });

  it('stores under the documented key', () => {
    expect(RECENT_KEY).toBe('sfb.builder.palette.recent.v1');
    const store = memoryStorage();
    recordRecentUse('a', store);
    recordRecentUse('b', store);
    recordRecentUse('a', store);
    expect(JSON.parse(store.getItem(RECENT_KEY)!)).toEqual(['a', 'b']);
    expect(loadRecentIds(store)).toEqual(['a', 'b']);
  });

  it('survives blocked storage and bad data', () => {
    expect(loadRecentIds(blockedStorage)).toEqual([]);
    expect(recordRecentUse('a', blockedStorage)).toEqual(['a']);
    expect(loadRecentIds(memoryStorage('not json'))).toEqual([]);
    expect(loadRecentIds(memoryStorage('{"a":1}'))).toEqual([]);
    expect(loadRecentIds(memoryStorage('["a",3,"a","b"]'))).toEqual(['a', 'b']);
    expect(loadRecentIds(null)).toEqual([]);
  });
});

describe('filterPresets', () => {
  const empty = createEmptyDesign('e');
  const { design, nodeIds } = stackOf(['nose-ogive-bt50', 'tube-bt50-240']);

  it('groups one category by width', () => {
    const r = filterPresets({ category: 'tube', query: '', fitsOnly: false, design: empty });
    expect(r.groups[0].key.startsWith('w:')).toBe(true);
    expect(r.shown).toBe(PART_PRESETS.filter((p) => p.category === 'tube').length);
    expect(r.widths.map((w) => w.mm)).toEqual([...r.widths.map((w) => w.mm)].sort((a, b) => a - b));
    expect(r.hiddenByFit).toBe(0);
  });

  it('applies a width chip', () => {
    const r = filterPresets({ category: 'tube', query: '', widthMm: 25, fitsOnly: false, design: empty });
    expect(r.groups).toHaveLength(1);
    expect(r.groups[0].label).toBe('25 mm');
    expect(r.groups[0].presets.every((p) => p.diameterMm === 24.8)).toBe(true);
    // Chips still list every width in the category.
    expect(r.widths.length).toBeGreaterThan(1);
  });

  it('hides parts that do not fit and counts them', () => {
    const all = filterPresets({ category: 'tube', query: '', fitsOnly: false, design, selectedPartId: nodeIds[1] });
    const fit = filterPresets({ category: 'tube', query: '', fitsOnly: true, design, selectedPartId: nodeIds[1] });
    expect(fit.shown).toBeGreaterThan(0);
    expect(fit.shown).toBeLessThan(all.shown);
    expect(fit.hiddenByFit).toBe(all.shown - fit.shown);
    const ids = fit.groups.flatMap((g) => g.presets.map((p) => p.presetId));
    expect(ids).toContain('tube-bt50-240');
    expect(ids).not.toContain('tube-bt80-450');
  });

  it('combines search, width and fit, and searches every category', () => {
    const r = filterPresets({ category: 'nose', query: 'body tube', fitsOnly: true, design });
    const ids = r.groups.flatMap((g) => g.presets.map((p) => p.presetId));
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.every((id) => preset(id).category !== 'nose' || /tube/i.test(preset(id).label))).toBe(true);
    expect(ids).toContain('tube-bt50-240');
    expect(ids).not.toContain('tube-bt80-450');
    expect(r.groups[0].key.startsWith('c:')).toBe(true);

    const narrow = filterPresets({
      category: 'tube',
      query: 'body tube',
      widthMm: 25,
      fitsOnly: true,
      design,
    });
    expect(narrow.shown).toBeGreaterThan(0);
    for (const g of narrow.groups) for (const p of g.presets) expect(p.diameterMm).toBe(24.8);
  });

  it('returns nothing for a query that matches nothing', () => {
    const r = filterPresets({ category: 'all', query: 'zzzz-nothing', fitsOnly: false, design: empty });
    expect(r.shown).toBe(0);
    expect(r.groups).toEqual([]);
  });

  it('counts parts per category tab', () => {
    const counts = countByCategory({ query: '', fitsOnly: false, design: empty });
    let sum = 0;
    for (const [k, n] of counts) if (k !== 'all') sum += n;
    expect(counts.get('all')).toBe(PART_PRESETS.length);
    expect(sum).toBe(PART_PRESETS.length);
    const fitting = countByCategory({ query: '', fitsOnly: true, design });
    expect(fitting.get('all')!).toBeLessThan(PART_PRESETS.length);
  });
});
