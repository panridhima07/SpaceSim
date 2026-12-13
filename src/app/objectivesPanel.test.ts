// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import type { Objective } from '../mission/objectives';
import { createObjectivesPanel, type ObjectivesPanel } from './objectivesPanel';

const objs = (over: Partial<Record<string, boolean>> = {}): Objective[] => [
  { id: 'liftoff', label: 'Leave the pad', done: over.liftoff ?? false },
  { id: 'space', label: 'Reach space (100 km)', done: over.space ?? false, detail: '42.3 km so far' },
  { id: 'orbit', label: 'Reach orbit (periapsis above 120 km)', done: over.orbit ?? false },
];

describe('createObjectivesPanel', () => {
  let p: ObjectivesPanel;
  const rows = (): HTMLElement[] => Array.from(p.el.querySelectorAll<HTMLElement>('.obj-row'));

  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    p = createObjectivesPanel();
    document.body.append(p.el);
  });

  it('renders one row per objective with label, detail and hidden state text', () => {
    p.update(objs(), 0);
    expect(rows()).toHaveLength(3);
    expect(rows()[0].querySelector('.obj-label')?.textContent).toBe('Leave the pad');
    expect(rows()[1].querySelector('.obj-detail')?.textContent).toBe('42.3 km so far');
    expect(rows()[0].querySelector('.obj-sr')?.textContent).toBe('not yet');
    expect(rows()[0].classList.contains('obj-done')).toBe(false);
  });

  it('marks done rows with a tick, a class and the word done', () => {
    p.update(objs({ liftoff: true }), 0);
    const r = rows()[0];
    expect(r.classList.contains('obj-done')).toBe(true);
    expect(r.querySelector('.obj-box')?.textContent).toBe('✓');
    expect(r.querySelector('.obj-sr')?.textContent).toBe('done');
    expect(rows()[1].querySelector('.obj-box')?.textContent).toBe('');
  });

  it('shows stars with an aria label', () => {
    p.update(objs(), 2);
    const stars = p.el.querySelector('.obj-stars')!;
    expect(stars.getAttribute('aria-label')).toBe('2 of 3 stars');
    expect(stars.textContent).toBe('★★☆');
    p.update(objs(), 0);
    expect(stars.getAttribute('aria-label')).toBe('0 of 3 stars');
  });

  it('updates in place and leaves unchanged nodes alone', () => {
    p.update(objs(), 0);
    const before = rows();
    const label = before[0].querySelector('.obj-label')!;
    p.update(objs({ liftoff: true }), 1);
    const after = rows();
    expect(after[0]).toBe(before[0]);
    expect(after[2]).toBe(before[2]);
    expect(after[0].classList.contains('obj-done')).toBe(true);
    expect(after[0].querySelector('.obj-label')).toBe(label);
  });

  it('adds and removes rows when the list changes, keeping order', () => {
    p.update(objs(), 0);
    const first = rows()[0];
    p.update([{ id: 'liftoff', label: 'Leave the pad', done: false }, { id: 'staging', label: 'Drop every spent stage', done: false, detail: '0 of 2' }, { id: 'orbit', label: 'x', done: false }], 0);
    expect(rows().map((r) => r.dataset.objective)).toEqual(['liftoff', 'staging', 'orbit']);
    expect(rows()[0]).toBe(first);
    p.update([{ id: 'orbit', label: 'x', done: true }], 3);
    expect(rows()).toHaveLength(1);
    p.update(objs(), 0);
    expect(rows().map((r) => r.dataset.objective)).toEqual(['liftoff', 'space', 'orbit']);
  });

  it('clears the detail when it goes away', () => {
    p.update(objs(), 1);
    p.update([{ id: 'space', label: 'Reach space (100 km)', done: true }], 1);
    expect(rows()[0].querySelector('.obj-detail')?.textContent).toBe('');
  });

  it('injects its style once and has no em dashes', () => {
    createObjectivesPanel();
    expect(document.querySelectorAll('#obj-style')).toHaveLength(1);
    expect(document.getElementById('obj-style')!.textContent).not.toMatch(/[—–]/);
  });

  it('dispose removes the element', () => {
    p.update(objs(), 1);
    p.dispose();
    expect(document.body.contains(p.el)).toBe(false);
    expect(rows()).toHaveLength(0);
  });

  it('shows the best line only when best is above zero', () => {
    const best = (): HTMLElement => p.el.querySelector('.obj-best') as HTMLElement;
    p.update(objs(), 0);
    expect(best().hidden).toBe(true);
    p.update(objs(), 1, 2);
    expect(best().hidden).toBe(false);
    expect(best().textContent).toBe('Best: 2 of 3 stars');
    p.update(objs(), 1, 0);
    expect(best().hidden).toBe(true);
    p.update(objs(), 1, 3);
    expect(best().textContent).toBe('Best: 3 of 3 stars');
    p.update(objs(), 1);
    expect(best().hidden).toBe(true);
  });
});
