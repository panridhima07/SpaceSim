// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { PlannedBurn } from '../mission/manoeuvre';
import { createBurnPlanner, type BurnPlanner } from './burnPlanner';

function burn(over: Partial<PlannedBurn> = {}): PlannedBurn {
  return {
    id: 'circularise',
    label: 'Circularise at apoapsis',
    at: 'apoapsis',
    direction: 'prograde',
    dv: 1234.4,
    timeToBurnS: 252,
    resultApoapsis: 36500e3,
    resultPeriapsis: 170e3,
    ...over,
  };
}

describe('createBurnPlanner', () => {
  let p: BurnPlanner;
  const rows = (): HTMLElement[] => Array.from(p.el.querySelectorAll<HTMLElement>('.brn-row'));
  const text = (row: Element, sel: string): string => row.querySelector(sel)?.textContent ?? '';
  const empty = (): HTMLElement => p.el.querySelector<HTMLElement>('.brn-empty')!;

  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    p = createBurnPlanner();
    document.body.append(p.el);
  });
  afterEach(() => p.dispose());

  it('shows the empty state before any burn and for an empty list', () => {
    expect(rows()).toHaveLength(0);
    expect(empty().hidden).toBe(false);
    expect(empty().textContent).toBe('Burns appear here once the path leaves the atmosphere (apoapsis above 80 km).');
    p.update([], 5000);
    expect(empty().hidden).toBe(false);
  });

  it('injects its style once', () => {
    const other = createBurnPlanner();
    expect(document.querySelectorAll('#brn-style')).toHaveLength(1);
    other.dispose();
  });

  it('renders one row per burn with formatted values', () => {
    p.update([burn(), burn({ id: 'deorbit', label: 'Deorbit at apoapsis', direction: 'retrograde', dv: 150, timeToBurnS: 30, resultApoapsis: 400e3, resultPeriapsis: 50e3 })], 5000);
    const r = rows();
    expect(r).toHaveLength(2);
    expect(empty().hidden).toBe(true);
    expect(text(r[0], '.brn-name')).toBe('Circularise at apoapsis');
    expect(text(r[0], '.brn-dv')).toBe('Δv 1,234 m/s');
    expect(text(r[0], '.brn-when')).toBe('in 4 m 12 s, at apoapsis');
    expect(text(r[0], '.brn-result')).toBe('→ 170 × 36,500 km');
    expect(text(r[1], '.brn-when')).toBe('in 30 s, at apoapsis');
    expect(text(r[1], '.brn-result')).toBe('→ 50 × 400 km');
  });

  it('omits the time when it is unknown', () => {
    p.update([burn({ timeToBurnS: null })], null);
    expect(text(rows()[0], '.brn-when')).toBe('at apoapsis');
  });

  it('shows enough fuel, short by, or nothing', () => {
    p.update([burn({ dv: 1000 })], 1500);
    expect(text(rows()[0], '.brn-chip')).toBe('enough fuel');
    expect(rows()[0].classList.contains('brn-enough')).toBe(true);
    p.update([burn({ dv: 1000 })], 680);
    expect(text(rows()[0], '.brn-chip')).toBe('short by 320 m/s');
    expect(rows()[0].classList.contains('brn-short')).toBe(true);
    p.update([burn({ dv: 1000 })], null);
    expect(text(rows()[0], '.brn-chip')).toBe('');
    expect(rows()[0].className).toBe('brn-row');
  });

  it('updates in place keyed by id and leaves no stale rows', () => {
    p.update([burn(), burn({ id: 'deorbit', label: 'Deorbit' })], 5000);
    const first = rows()[0];
    p.update([burn({ dv: 900, timeToBurnS: 10 }), burn({ id: 'deorbit', label: 'Deorbit' })], 5000);
    expect(rows()[0]).toBe(first);
    expect(text(first, '.brn-dv')).toBe('Δv 900 m/s');
    expect(text(first, '.brn-when')).toBe('in 10 s, at apoapsis');
    p.update([burn({ id: 'deorbit', label: 'Deorbit' })], 5000);
    expect(rows()).toHaveLength(1);
    expect(text(rows()[0], '.brn-name')).toBe('Deorbit');
    p.update([], 5000);
    expect(rows()).toHaveLength(0);
    expect(empty().hidden).toBe(false);
  });

  it('survives non-finite numbers', () => {
    expect(() => p.update([burn({ dv: NaN })], NaN)).not.toThrow();
    expect(text(rows()[0], '.brn-dv')).toBe('Δv 0 m/s');
  });

  it('uses no em dashes', () => {
    p.update([burn()], 1);
    expect(p.el.textContent).not.toContain('—');
  });

  it('dispose removes the element and rows', () => {
    p.update([burn()], 5000);
    p.dispose();
    expect(document.body.contains(p.el)).toBe(false);
    expect(rows()).toHaveLength(0);
    expect(() => p.dispose()).not.toThrow();
  });
});
