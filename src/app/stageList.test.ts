// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { StageBudget, StageBudgetEntry } from '../mission/stageDeltaV';
import { stageBudget } from '../mission/stageDeltaV';
import { MISSIONS } from '../mission/vehicles';
import { createStageList, formatBurn, formatDv, type StageList } from './stageList';

function entry(over: Partial<StageBudgetEntry> = {}): StageBudgetEntry {
  return {
    index: 0,
    name: 'Core',
    count: 1,
    status: 'waiting',
    propellantKg: 1000,
    propellantFraction: 1,
    dvVac: 2410.4,
    dvSeaLevel: 2200,
    burnTimeLeft: 112,
    twrIgnition: 1.4,
    ...over,
  };
}

function budget(stages: StageBudgetEntry[], totalDvVac?: number): StageBudget {
  const total = totalDvVac ?? stages.reduce((s, e) => s + e.dvVac, 0);
  return { stages, totalDvVac: total, totalDvSeaLevel: total };
}

describe('formatDv', () => {
  it('rounds and groups thousands with commas', () => {
    expect(formatDv(2410.4)).toBe('2,410');
    expect(formatDv(2410.5)).toBe('2,411');
    expect(formatDv(999)).toBe('999');
    expect(formatDv(1000)).toBe('1,000');
  });
  it('handles zero and large values', () => {
    expect(formatDv(0)).toBe('0');
    expect(formatDv(1234567.8)).toBe('1,234,568');
  });
  it('clamps negative and non-finite input to 0', () => {
    expect(formatDv(-5)).toBe('0');
    expect(formatDv(NaN)).toBe('0');
    expect(formatDv(Infinity)).toBe('0');
    expect(formatDv(-Infinity)).toBe('0');
  });
});

describe('formatBurn', () => {
  it('shows seconds under a minute', () => {
    expect(formatBurn(52)).toBe('52 s');
    expect(formatBurn(59.4)).toBe('59 s');
    expect(formatBurn(0)).toBe('0 s');
  });
  it('shows minutes and seconds from 60 s up', () => {
    expect(formatBurn(112)).toBe('1 m 52 s');
    expect(formatBurn(60)).toBe('1 m 0 s');
    expect(formatBurn(3600)).toBe('60 m 0 s');
  });
  it('clamps negative and non-finite input to 0 s', () => {
    expect(formatBurn(-10)).toBe('0 s');
    expect(formatBurn(NaN)).toBe('0 s');
    expect(formatBurn(Infinity)).toBe('0 s');
  });
});

describe('createStageList', () => {
  let list: StageList;
  const rows = (): HTMLElement[] => Array.from(list.el.querySelectorAll<HTMLElement>('.stl-row'));
  const text = (row: Element, sel: string): string => row.querySelector(sel)?.textContent ?? '';

  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    list = createStageList();
    document.body.append(list.el);
  });
  afterEach(() => {
    list.dispose();
  });

  it('returns an element with the total label and no rows before update', () => {
    expect(list.el).toBeInstanceOf(HTMLElement);
    expect(list.el.getAttribute('aria-label')).toBe('Stages and delta-v');
    expect(list.el.querySelector('.stl-total-label')?.textContent).toBe('Total Δv left');
    expect(rows()).toHaveLength(0);
  });

  it('injects its stylesheet once even with several lists', () => {
    const other = createStageList();
    expect(document.querySelectorAll('#stl-style')).toHaveLength(1);
    other.dispose();
  });

  it('renders one row per stage, top of the stack first', () => {
    list.update(
      budget([
        entry({ index: 0, name: 'Booster', dvVac: 1500 }),
        entry({ index: 1, name: 'Upper', dvVac: 4200 }),
      ]),
    );
    const r = rows();
    expect(r).toHaveLength(2);
    // The budget is in firing order, the list shows the last stage first.
    expect(text(r[0], '.stl-name')).toBe('Upper');
    expect(text(r[0], '.stl-dv')).toBe('Δv 4,200 m/s');
    expect(text(r[1], '.stl-name')).toBe('Booster');
    expect(text(r[1], '.stl-dv')).toBe('Δv 1,500 m/s');
  });

  it('shows the unit count for strap-ons and the burn time left', () => {
    list.update(budget([entry({ name: 'Strap-on', count: 2, burnTimeLeft: 112 }), entry({ index: 1, name: 'Core', burnTimeLeft: 45 })]));
    const r = rows();
    expect(text(r[0], '.stl-name')).toBe('Core');
    expect(text(r[0], '.stl-burn')).toBe('45 s burn left');
    expect(text(r[1], '.stl-name')).toBe('Strap-on ×2');
    expect(text(r[1], '.stl-burn')).toBe('1 m 52 s burn left');
  });

  it('shows the total delta-v', () => {
    list.update(budget([entry({ dvVac: 1000 }), entry({ index: 1, dvVac: 2500 })], 3500));
    expect(list.el.querySelector('.stl-total-val')?.textContent).toBe('3,500 m/s');
  });

  it('marks status with classes and "spent" text', () => {
    list.update(
      budget([
        entry({ index: 0, name: 'A', status: 'spent', propellantFraction: 0, dvVac: 0 }),
        entry({ index: 1, name: 'B', status: 'burning', propellantFraction: 0.5 }),
        entry({ index: 2, name: 'C', status: 'waiting' }),
      ]),
    );
    const [c, b, a] = rows();
    expect(c.className).toBe('stl-row');
    expect(b.classList.contains('stl-burning')).toBe(true);
    expect(a.classList.contains('stl-spent')).toBe(true);
    expect(text(a, '.stl-burn')).toBe('spent');
    expect(text(b, '.stl-burn')).toBe('1 m 52 s burn left');
  });

  it('exposes the fuel level as a clamped progress bar', () => {
    list.update(
      budget([
        entry({ index: 0, name: 'Low', propellantFraction: -0.5 }),
        entry({ index: 1, name: 'Half', propellantFraction: 0.5 }),
        entry({ index: 2, name: 'High', propellantFraction: 3 }),
      ]),
    );
    const [high, half, low] = rows();
    const bar = (row: HTMLElement) => row.querySelector<HTMLElement>('.stl-bar')!;
    expect(bar(high).getAttribute('aria-valuenow')).toBe('100');
    expect(high.querySelector<HTMLElement>('.stl-fill')!.style.width).toBe('100%');
    expect(bar(half).getAttribute('aria-valuenow')).toBe('50');
    expect(bar(half).getAttribute('aria-valuetext')).toBe('Half fuel 50 percent, waiting');
    expect(bar(half).getAttribute('aria-label')).toBe('Half fuel');
    expect(bar(low).getAttribute('aria-valuenow')).toBe('0');
    expect(low.querySelector<HTMLElement>('.stl-fill')!.style.width).toBe('0%');
  });

  it('updates in place when only the values change', () => {
    list.update(budget([entry({ dvVac: 2000, status: 'waiting' })]));
    const before = rows()[0];
    list.update(budget([entry({ dvVac: 1500, status: 'burning', propellantFraction: 0.25 })]));
    const after = rows();
    expect(after).toHaveLength(1);
    expect(after[0]).toBe(before);
    expect(text(after[0], '.stl-dv')).toBe('Δv 1,500 m/s');
    expect(after[0].classList.contains('stl-burning')).toBe(true);
    expect(after[0].querySelector('.stl-bar')?.getAttribute('aria-valuetext')).toBe('Core fuel 25 percent, burning');
  });

  it('leaves no stale rows when the stage count shrinks, grows or changes names', () => {
    list.update(budget([entry({ index: 0, name: 'A' }), entry({ index: 1, name: 'B' }), entry({ index: 2, name: 'C' })]));
    expect(rows()).toHaveLength(3);
    list.update(budget([entry({ index: 1, name: 'B', dvVac: 700 })], 700));
    expect(rows()).toHaveLength(1);
    expect(text(rows()[0], '.stl-name')).toBe('B');
    expect(list.el.querySelector('.stl-total-val')?.textContent).toBe('700 m/s');
    list.update(budget([entry({ index: 0, name: 'X' }), entry({ index: 1, name: 'Y' })]));
    expect(rows().map((r) => text(r, '.stl-name'))).toEqual(['Y', 'X']);
  });

  it('does not throw with zero stages and shows no rows', () => {
    list.update(budget([entry(), entry({ index: 1 })]));
    expect(() => list.update({ stages: [], totalDvVac: 0, totalDvSeaLevel: 0 })).not.toThrow();
    expect(rows()).toHaveLength(0);
    expect(list.el.querySelector('.stl-total-val')?.textContent).toBe('0 m/s');
  });

  it('survives non-finite numbers in a stage', () => {
    expect(() =>
      list.update(budget([entry({ dvVac: NaN, burnTimeLeft: Infinity, propellantFraction: NaN })], NaN)),
    ).not.toThrow();
    const r = rows()[0];
    expect(text(r, '.stl-dv')).toBe('Δv 0 m/s');
    expect(text(r, '.stl-burn')).toBe('0 s burn left');
  });

  it('dispose removes the element and clears the rows', () => {
    list.update(budget([entry()]));
    list.dispose();
    expect(document.body.contains(list.el)).toBe(false);
    expect(list.el.querySelectorAll('.stl-row')).toHaveLength(0);
    expect(() => list.dispose()).not.toThrow();
  });

  it('can be updated again after dispose and rebuilds its rows', () => {
    list.update(budget([entry()]));
    list.dispose();
    list.update(budget([entry({ name: 'Again' })]));
    expect(list.el.querySelectorAll('.stl-row')).toHaveLength(1);
  });

  it('renders one row per stage for a real vehicle budget', () => {
    const vehicle = MISSIONS[0].vehicle();
    const b = stageBudget(vehicle);
    expect(b.stages.length).toBeGreaterThan(0);
    list.update(b);
    expect(rows()).toHaveLength(b.stages.length);
    expect(list.el.querySelector('.stl-total-val')?.textContent).toBe(`${formatDv(b.totalDvVac)} m/s`);
  });
});
