// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import type { Objective } from '../mission/objectives';
import type { FlightStats } from '../mission/flightStats';
import { createFlightSummary, formatDuration, type FlightSummary } from './flightSummary';

const objs: Objective[] = [
  { id: 'liftoff', label: 'Leave the pad', done: true },
  { id: 'space', label: 'Reach space (100 km)', done: true },
  { id: 'orbit', label: 'Reach orbit', done: false },
];
const stats = (over: Partial<FlightStats> = {}): FlightStats => ({
  durationS: 930, maxAltitude: 36_500_000, maxSpeed: 7_800, maxQ: 42_300, maxAccelG: 4.5,
  downrange: 1_234_000, finalApoapsis: 36_500_000, finalPeriapsis: 170_000, ...over,
});

describe('createFlightSummary', () => {
  let s: FlightSummary;
  const text = (sel: string): string => s.el.querySelector(sel)?.textContent ?? '';
  const rowsText = (): string[] => Array.from(s.el.querySelectorAll('dt')).map((e) => e.textContent ?? '');
  const valueOf = (label: string): string => {
    const dt = Array.from(s.el.querySelectorAll('dt')).find((e) => e.textContent === label);
    return dt?.nextElementSibling?.textContent ?? '';
  };

  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    s = createFlightSummary();
    document.body.append(s.el);
  });

  it('is hidden until shown and is a labelled region', () => {
    expect(s.el.hidden).toBe(true);
    expect(s.el.getAttribute('role')).toBe('region');
    expect(s.el.getAttribute('aria-label')).toBe('Flight summary');
    expect(s.el.classList.contains('msn-summary')).toBe(true);
    s.show({ title: 'LVM3 M4', stars: 2, newBest: false, objectives: objs, stats: stats() });
    expect(s.el.hidden).toBe(false);
    expect(text('.fsum-title')).toBe('LVM3 M4');
    s.hide();
    expect(s.el.hidden).toBe(true);
  });

  it('labels the stars and fills the right glyphs', () => {
    s.show({ title: 'x', stars: 2, newBest: false, objectives: objs, stats: stats() });
    expect(s.el.querySelector('.fsum-stars')?.getAttribute('aria-label')).toBe('2 of 3 stars');
    expect(s.el.querySelectorAll('.fsum-star-on')).toHaveLength(2);
    s.show({ title: 'x', stars: 0, newBest: false, objectives: objs, stats: stats() });
    expect(s.el.querySelector('.fsum-stars')?.getAttribute('aria-label')).toBe('0 of 3 stars');
    expect(s.el.querySelectorAll('.fsum-star-on')).toHaveLength(0);
  });

  it('shows the new best chip only when asked', () => {
    const chip = (): HTMLElement => s.el.querySelector('.fsum-chip') as HTMLElement;
    s.show({ title: 'x', stars: 1, newBest: true, objectives: objs, stats: stats() });
    expect(chip().hidden).toBe(false);
    expect(chip().textContent).toBe('New best');
    s.show({ title: 'x', stars: 1, newBest: false, objectives: objs, stats: stats() });
    expect(chip().hidden).toBe(true);
  });

  it('renders outcome text only when given', () => {
    s.show({ title: 'x', stars: 1, newBest: false, objectives: objs, stats: stats(), outcomeText: 'Nominal orbit' });
    expect((s.el.querySelector('.fsum-outcome') as HTMLElement).hidden).toBe(false);
    expect(text('.fsum-outcome')).toBe('Nominal orbit');
    s.show({ title: 'x', stars: 1, newBest: false, objectives: objs, stats: stats() });
    expect((s.el.querySelector('.fsum-outcome') as HTMLElement).hidden).toBe(true);
  });

  it('lists objectives with tick and hidden state text', () => {
    s.show({ title: 'x', stars: 1, newBest: false, objectives: objs, stats: stats() });
    const rows = Array.from(s.el.querySelectorAll('.fsum-row'));
    expect(rows).toHaveLength(3);
    expect(rows[0].querySelector('.fsum-box')?.textContent).toBe('✓');
    expect(rows[0].querySelector('.fsum-sr')?.textContent).toBe('done');
    expect(rows[2].querySelector('.fsum-box')?.textContent).toBe('');
    expect(rows[2].querySelector('.fsum-sr')?.textContent).toBe('not yet');
  });

  it('formats the numbers', () => {
    s.show({ title: 'x', stars: 3, newBest: false, objectives: objs, stats: stats() });
    expect(valueOf('Flight time')).toBe('15 m 30 s');
    expect(valueOf('Highest altitude')).toBe('36,500 km');
    expect(valueOf('Top speed')).toBe('7.80 km/s');
    expect(valueOf('Peak air pressure')).toBe('42.3 kPa');
    expect(valueOf('Peak g')).toBe('4.5 g');
    expect(valueOf('Downrange')).toBe('1,234 km');
    expect(valueOf('Final orbit')).toBe('170 × 36,500 km');
    s.show({ title: 'x', stars: 3, newBest: false, objectives: objs, stats: stats({ maxSpeed: 640 }) });
    expect(valueOf('Top speed')).toBe('640 m/s');
  });

  it('omits rows whose data is null', () => {
    s.show({ title: 'x', stars: 1, newBest: false, objectives: objs, stats: stats({ maxAccelG: null, downrange: null, finalApoapsis: null, finalPeriapsis: null }) });
    expect(rowsText()).toEqual(['Flight time', 'Highest altitude', 'Top speed', 'Peak air pressure']);
  });

  it('close button hides the card and is labelled', () => {
    s.show({ title: 'x', stars: 1, newBest: false, objectives: objs, stats: stats() });
    const btn = s.el.querySelector('button') as HTMLButtonElement;
    expect(btn.getAttribute('aria-label')).toBe('Close summary');
    btn.click();
    expect(s.el.hidden).toBe(true);
  });

  it('injects its style once and never uses em dashes', () => {
    createFlightSummary();
    expect(document.querySelectorAll('#fsum-style')).toHaveLength(1);
    s.show({ title: 'x', stars: 1, newBest: true, objectives: objs, stats: stats(), outcomeText: 'ok' });
    expect(s.el.textContent).not.toContain('—');
  });

  it('dispose removes the card', () => {
    s.show({ title: 'x', stars: 1, newBest: false, objectives: objs, stats: stats() });
    s.dispose();
    expect(document.body.contains(s.el)).toBe(false);
  });

  it('formatDuration rounds and never goes negative', () => {
    expect(formatDuration(59.6)).toBe('1 m 0 s');
    expect(formatDuration(-3)).toBe('0 m 0 s');
  });
});
