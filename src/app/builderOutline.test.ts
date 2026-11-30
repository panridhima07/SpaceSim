// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Component } from '../types';
import {
  addExternalPart,
  addInternalPart,
  createEmptyDesign,
  type Design,
  type ExternalComponent,
  type InternalComponent,
} from '../builder/design';
import { findPreset } from '../builder/parts';
import { createBuilderOutline, type BuilderOutline, type OutlineCallbacks } from './builderOutline';

function make(presetId: string): Component {
  return findPreset(presetId)!.create();
}

interface Built {
  design: Design;
  nose: string;
  tube: string;
  fins: string;
  chute: string;
}

/** Nose, a tube with fins and a parachute. */
function rocket(withChute = true): Built {
  let d = createEmptyDesign('T');
  const nose = addExternalPart(d, make('nose-ogive-bt50') as ExternalComponent);
  d = nose.design;
  const tube = addExternalPart(d, make('tube-bt50-240') as ExternalComponent);
  d = tube.design;
  const fins = addInternalPart(d, tube.id, make('fins-trap-3-bt50') as InternalComponent)!;
  d = fins.design;
  let chuteId = '';
  if (withChute) {
    const chute = addInternalPart(d, tube.id, make('chute-30cm') as InternalComponent)!;
    d = chute.design;
    chuteId = chute.id;
  }
  return { design: d, nose: nose.id, tube: tube.id, fins: fins.id, chute: chuteId };
}

let host: HTMLElement;
let outline: BuilderOutline;
let cb: { onSelect: ReturnType<typeof vi.fn>; onMove: ReturnType<typeof vi.fn>; onDelete: ReturnType<typeof vi.fn> };

const item = (id: string): HTMLElement => host.querySelector<HTMLElement>(`[data-outline-id="${id}"]`)!;
const key = (target: Element, k: string, init: KeyboardEventInit = {}): void => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }));
};
const tabStops = (): HTMLElement[] => [...host.querySelectorAll<HTMLElement>('[role="treeitem"][tabindex="0"]')];

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  cb = { onSelect: vi.fn(), onMove: vi.fn(), onDelete: vi.fn() };
  outline = createBuilderOutline(cb as unknown as OutlineCallbacks);
  host.append(outline.el);
});

afterEach(() => {
  outline.dispose();
  host.remove();
});

describe('createBuilderOutline', () => {
  it('renders a stage and a row per part with tree roles and levels', () => {
    const r = rocket();
    outline.update(r.design, null);
    expect(host.querySelector('[role="tree"]')).not.toBeNull();
    expect(host.querySelectorAll('[role="treeitem"]')).toHaveLength(1 + 5 - 1); // stage + nose, tube, fins, chute
    expect(host.querySelectorAll('[role="group"]').length).toBeGreaterThanOrEqual(2);
    expect(item(r.nose).getAttribute('aria-level')).toBe('2');
    expect(item(r.fins).getAttribute('aria-level')).toBe('3');
    expect(item(r.tube).getAttribute('aria-expanded')).toBe('true');
    expect(item(r.nose).hasAttribute('aria-expanded')).toBe(false);
    expect(item(r.nose).textContent).not.toMatch(/BT-/);
    expect(outline.el.querySelector('.sfb-b-outline-summary')!.textContent).toMatch(/4 parts/);
  });

  it('highlights the selected row and moves the highlight on update', () => {
    const r = rocket();
    outline.update(r.design, r.tube);
    expect(item(r.tube).getAttribute('aria-selected')).toBe('true');
    expect(item(r.tube).classList.contains('is-selected')).toBe(true);
    const before = item(r.nose);
    outline.update(r.design, r.nose);
    expect(item(r.tube).getAttribute('aria-selected')).toBe('false');
    expect(item(r.nose).getAttribute('aria-selected')).toBe('true');
    expect(item(r.nose)).toBe(before); // same node: diffed, not rebuilt
  });

  it('does not rebuild rows when only the selection changed', () => {
    const r = rocket();
    outline.update(r.design, null);
    const nodes = [...host.querySelectorAll('[role="treeitem"]')];
    outline.update(r.design, r.fins);
    expect([...host.querySelectorAll('[role="treeitem"]')]).toEqual(nodes);
  });

  it('click and Enter call onSelect', () => {
    const r = rocket();
    outline.update(r.design, null);
    item(r.tube).querySelector<HTMLElement>('.sfb-b-outline-row')!.click();
    expect(cb.onSelect).toHaveBeenLastCalledWith(r.tube);
    item(r.fins).focus();
    key(item(r.fins), 'Enter');
    expect(cb.onSelect).toHaveBeenLastCalledWith(r.fins);
    expect(cb.onSelect).toHaveBeenCalledTimes(2);
  });

  it('a click on a child row does not select its parent', () => {
    const r = rocket();
    outline.update(r.design, null);
    item(r.fins).querySelector<HTMLElement>('.sfb-b-outline-row')!.click();
    expect(cb.onSelect).toHaveBeenCalledTimes(1);
    expect(cb.onSelect).toHaveBeenCalledWith(r.fins);
  });

  it('arrow keys move focus and the roving tabindex', () => {
    const r = rocket();
    outline.update(r.design, r.nose);
    expect(tabStops()).toEqual([item(r.nose)]);
    item(r.nose).focus();
    key(item(r.nose), 'ArrowDown');
    expect(document.activeElement).toBe(item(r.tube));
    expect(tabStops()).toEqual([item(r.tube)]);
    key(item(r.tube), 'ArrowRight'); // open: moves to first child
    expect(document.activeElement).toBe(item(r.fins));
    key(item(r.fins), 'ArrowLeft'); // to parent
    expect(document.activeElement).toBe(item(r.tube));
    key(item(r.tube), 'End');
    expect(document.activeElement).toBe(item(r.chute));
    key(item(r.chute), 'Home');
    expect(document.activeElement).toBe(host.querySelector('.sfb-b-outline-stage'));
    expect(tabStops()).toHaveLength(1);
    key(document.activeElement!, 'ArrowUp'); // already first
    expect(tabStops()).toHaveLength(1);
  });

  it('typing a letter jumps to the next row starting with it', () => {
    const r = rocket();
    outline.update(r.design, r.nose);
    item(r.nose).focus();
    const target = [...host.querySelectorAll<HTMLElement>('[role="treeitem"]')].find(
      (n) => n !== item(r.nose) && n.querySelector('.sfb-b-outline-name')!.textContent!.toLowerCase().startsWith('p'),
    );
    expect(target).toBeDefined();
    key(item(r.nose), 'p');
    expect(document.activeElement).toBe(target);
  });

  it('Delete and Alt+arrows call the optional callbacks', () => {
    const r = rocket();
    outline.update(r.design, null);
    item(r.tube).focus();
    key(item(r.tube), 'ArrowUp', { altKey: true });
    expect(cb.onMove).toHaveBeenCalledWith(r.tube, -1);
    key(item(r.tube), 'ArrowDown', { altKey: true });
    expect(cb.onMove).toHaveBeenCalledWith(r.tube, 1);
    key(item(r.tube), 'Delete');
    expect(cb.onDelete).toHaveBeenCalledWith(r.tube);

    const bare = createBuilderOutline({ onSelect: vi.fn() });
    host.append(bare.el);
    bare.update(r.design, null);
    const el = bare.el.querySelector<HTMLElement>(`[data-outline-id="${r.tube}"]`)!;
    expect(() => {
      key(el, 'Delete');
      key(el, 'ArrowUp', { altKey: true });
    }).not.toThrow();
    bare.dispose();
  });

  it('collapse state survives update, including a changed design', () => {
    const r = rocket();
    outline.update(r.design, null);
    item(r.tube).focus();
    key(item(r.tube), 'ArrowLeft');
    expect(item(r.tube).getAttribute('aria-expanded')).toBe('false');
    expect(item(r.tube).querySelector<HTMLElement>('[role="group"]')!.hidden).toBe(true);

    outline.update(r.design, null);
    expect(item(r.tube).getAttribute('aria-expanded')).toBe('false');

    const more = addInternalPart(r.design, r.tube, make('mass-10g') as InternalComponent)!;
    outline.update(more.design, null);
    expect(item(r.tube).getAttribute('aria-expanded')).toBe('false');
    expect(item(more.id)).not.toBeNull();
    // Arrow Down skips the hidden children.
    item(r.tube).focus();
    key(item(r.tube), 'ArrowDown');
    expect(document.activeElement).not.toBe(item(r.fins));
  });

  it('keeps focus on the same row across update and never steals it from outside', () => {
    const r = rocket();
    outline.update(r.design, null);
    const outside = document.createElement('input');
    document.body.append(outside);
    outside.focus();
    outline.update(r.design, r.tube);
    outline.update(rocket().design, r.nose);
    expect(document.activeElement).toBe(outside);
    outside.remove();

    outline.update(r.design, null);
    item(r.tube).focus();
    const more = addInternalPart(r.design, r.tube, make('mass-10g') as InternalComponent)!;
    outline.update(more.design, r.tube);
    expect(document.activeElement).toBe(item(r.tube));
  });

  it('moves focus to a neighbour when the focused row is removed', () => {
    const r = rocket();
    outline.update(r.design, null);
    item(r.chute).focus();
    const without: Design = {
      ...r.design,
      stack: r.design.stack.map((n) => ({ ...n, children: n.children.filter((c) => c.id !== r.chute) })),
    };
    outline.update(without, null);
    expect(host.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).toBe(item(r.fins));
  });

  it('stops handled keys from reaching window shortcuts; Backspace deletes like Delete', () => {
    const r = rocket();
    outline.update(r.design, null);
    const seen = vi.fn();
    window.addEventListener('keydown', seen);
    item(r.fins).focus();
    for (const k of ['ArrowDown', 'ArrowUp', 'Home', 'End', 'ArrowLeft', 'ArrowRight', 'Enter', ' ', 'Delete', 'Backspace', 'n']) {
      key(item(r.fins), k);
    }
    key(item(r.fins), 'ArrowUp', { altKey: true });
    window.removeEventListener('keydown', seen);
    expect(seen).not.toHaveBeenCalled();
    expect(cb.onDelete).toHaveBeenCalledTimes(2);
    expect(cb.onDelete).toHaveBeenLastCalledWith(r.fins);
    expect(cb.onMove).toHaveBeenCalledWith(r.fins, -1);
  });

  it('refocuses the focused row after a reorder moved it in the DOM', () => {
    const r = rocket();
    outline.update(r.design, null);
    item(r.chute).focus();
    const swapped: Design = {
      ...r.design,
      stack: r.design.stack.map((n) => (n.id === r.tube ? { ...n, children: [...n.children].reverse() } : n)),
    };
    outline.update(swapped, null);
    expect(document.activeElement).toBe(item(r.chute));
  });

  it('keeps a stage collapsed when its first part is removed', () => {
    const r = rocket();
    outline.update(r.design, null);
    const stageEl = host.querySelector<HTMLElement>('.sfb-b-outline-stage')!;
    stageEl.focus();
    key(stageEl, 'ArrowLeft');
    expect(stageEl.getAttribute('aria-expanded')).toBe('false');
    const noNose: Design = { ...r.design, stack: r.design.stack.filter((n) => n.id !== r.nose) };
    outline.update(noNose, null);
    expect(host.querySelector('.sfb-b-outline-stage')!.getAttribute('aria-expanded')).toBe('false');
  });

  it('shows the issue count and the first-problem button selects that row', () => {
    const r = rocket(false); // no parachute anywhere
    outline.update(r.design, null);
    const btn = host.querySelector<HTMLButtonElement>('.sfb-b-outline-check')!;
    expect(btn.textContent).toMatch(/^\d+ things? to check$/);
    expect(btn.disabled).toBe(false);
    expect(item(r.nose).textContent).toMatch(/parachute/i);
    btn.click();
    expect(cb.onSelect).toHaveBeenCalledWith(r.nose);
    expect(document.activeElement).toBe(item(r.nose));

    outline.update(rocket().design, null);
    const clear = host.querySelector<HTMLButtonElement>('.sfb-b-outline-check')!;
    expect(clear.disabled).toBe(true);
    expect(clear.textContent).toBe('Nothing to check');
  });

  it('writes names as text, not markup', () => {
    const r = rocket();
    const named: Design = {
      ...r.design,
      stack: r.design.stack.map((n) =>
        n.id === r.tube ? { ...n, part: { ...n.part, name: '<img src=x onerror=alert(1)>' } as ExternalComponent } : n,
      ),
    };
    outline.update(named, null);
    expect(host.querySelector('img')).toBeNull();
    expect(item(r.tube).textContent).toContain('<img src=x');
  });

  it('dispose detaches the element and stops reacting', () => {
    const r = rocket();
    outline.update(r.design, null);
    const row = item(r.tube).querySelector<HTMLElement>('.sfb-b-outline-row')!;
    outline.dispose();
    expect(host.contains(outline.el)).toBe(false);
    row.click();
    expect(cb.onSelect).not.toHaveBeenCalled();
    expect(() => outline.update(r.design, r.tube)).not.toThrow();
    expect(outline.el.querySelectorAll('[role="treeitem"]')).toHaveLength(0);
  });
});
