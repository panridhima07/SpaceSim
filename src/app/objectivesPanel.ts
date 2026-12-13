// Objectives checklist for mission mode: a star line and one row per milestone with a tick box.
// Plain DOM in the same style as stageList.ts and burnPlanner.ts; update() only writes what
// changed, rows are keyed by objective id.

import type { Objective } from '../mission/objectives';

export interface ObjectivesPanel {
  el: HTMLElement;
  /** `best` is the best rating saved on this device; shown as a muted line when above 0. */
  update(objs: Objective[], stars: 0 | 1 | 2 | 3, best?: 0 | 1 | 2 | 3): void;
  dispose(): void;
}

const STYLE_ID = 'obj-style';

const CSS = `
.obj-root { box-sizing: border-box; width: 100%; max-width: 100%; min-width: 0; color: var(--sfb-text, #ededee); font-size: 11px; }
.obj-root *, .obj-root *::before, .obj-root *::after { box-sizing: border-box; }
.obj-head { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; min-width: 0; }
.obj-stars { display: flex; align-items: center; gap: 2px; font-size: 14px; line-height: 1; letter-spacing: 1px; color: var(--sfb-muted, #8a8a90); }
.obj-best { margin-left: auto; min-width: 0; font-size: 10.5px; letter-spacing: 0; color: var(--sfb-muted, #8a8a90); }
.obj-best[hidden] { display: none; }
.obj-star-on { color: var(--sfb-accent, #f5a65b); }
.obj-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.obj-row { position: relative; display: flex; align-items: baseline; gap: 6px; padding: 4px 6px; border-radius: 6px; background: rgba(255, 255, 255, 0.03); min-width: 0; transition: background-color 150ms linear, color 150ms linear; }
.obj-box { flex: 0 0 auto; width: 14px; height: 14px; align-self: center; display: inline-flex; align-items: center; justify-content: center; border-radius: 3px; border: 1px solid var(--sfb-line, rgba(255, 255, 255, 0.25)); font-size: 11px; line-height: 1; }
.obj-label { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.obj-detail { flex: 0 0 auto; color: var(--sfb-muted, #8a8a90); font-family: var(--sfb-mono, ui-monospace, Menlo, Consolas, monospace); font-variant-numeric: tabular-nums; white-space: nowrap; }
.obj-detail:empty { display: none; }
.obj-done { background: rgba(106, 168, 255, 0.08); }
.obj-done .obj-box { color: var(--sfb-info, #6aa8ff); border-color: var(--sfb-info, #6aa8ff); }
.obj-done .obj-label { color: var(--sfb-muted, #8a8a90); }
.obj-sr { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
@media (max-width: 400px) { .obj-root { font-size: 10.5px; } .obj-row { padding: 3px 5px; } }
@media (prefers-reduced-motion: reduce) { .obj-row { transition: none; } }
`;

function injectStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.append(style);
}

function make(tag: string, cls: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
}

interface Row {
  el: HTMLElement;
  box: HTMLElement;
  label: HTMLElement;
  detail: HTMLElement;
  state: HTMLElement;
  shown: { done: boolean | null; label: string; detail: string };
}

export function createObjectivesPanel(): ObjectivesPanel {
  injectStyle();
  const root = make('div', 'obj-root');
  root.setAttribute('aria-label', 'Objectives');

  const starsEl = make('div', 'obj-stars');
  starsEl.setAttribute('role', 'img');
  const starGlyphs: HTMLElement[] = [];
  for (let i = 0; i < 3; i++) {
    const s = make('span', 'obj-star');
    s.setAttribute('aria-hidden', 'true');
    s.textContent = '☆';
    starGlyphs.push(s);
    starsEl.append(s);
  }
  const bestEl = make('span', 'obj-best');
  bestEl.hidden = true;
  const head = make('div', 'obj-head');
  head.append(starsEl, bestEl);
  const list = make('ul', 'obj-list');
  root.append(head, list);

  const rows = new Map<string, Row>();
  let shownStars = -1;
  let shownBest = -1;

  function build(): Row {
    const el = make('li', 'obj-row');
    const box = make('span', 'obj-box');
    box.setAttribute('aria-hidden', 'true');
    const label = make('span', 'obj-label');
    const state = make('span', 'obj-sr');
    const detail = make('span', 'obj-detail');
    el.append(box, label, state, detail);
    return { el, box, label, detail, state, shown: { done: null, label: '', detail: '' } };
  }

  function update(objs: Objective[], stars: 0 | 1 | 2 | 3, best?: 0 | 1 | 2 | 3): void {
    const wantBest = best !== undefined && best > 0 ? best : 0;
    if (wantBest !== shownBest) {
      shownBest = wantBest;
      bestEl.hidden = wantBest === 0;
      bestEl.textContent = wantBest > 0 ? `Best: ${wantBest} of 3 stars` : '';
    }
    if (stars !== shownStars) {
      shownStars = stars;
      starsEl.setAttribute('aria-label', `${stars} of 3 stars`);
      starGlyphs.forEach((g, i) => {
        const on = i < stars;
        g.textContent = on ? '★' : '☆';
        g.className = on ? 'obj-star obj-star-on' : 'obj-star';
      });
    }

    const wanted = new Set(objs.map((o) => o.id));
    for (const [id, row] of rows) {
      if (!wanted.has(id)) {
        row.el.remove();
        rows.delete(id);
      }
    }

    let prev: Element | null = null;
    for (const o of objs) {
      let row = rows.get(o.id);
      if (!row) {
        row = build();
        row.el.dataset.objective = o.id;
        rows.set(o.id, row);
      }
      const want: Element | null = prev ? prev.nextElementSibling : list.firstElementChild;
      if (want !== row.el) list.insertBefore(row.el, want);
      prev = row.el;

      if (row.shown.done !== o.done) {
        row.shown.done = o.done;
        row.el.className = o.done ? 'obj-row obj-done' : 'obj-row';
        row.box.textContent = o.done ? '✓' : '';
        row.state.textContent = o.done ? 'done' : 'not yet';
      }
      if (row.shown.label !== o.label) {
        row.shown.label = o.label;
        row.label.textContent = o.label;
      }
      const detail = o.detail ?? '';
      if (row.shown.detail !== detail) {
        row.shown.detail = detail;
        row.detail.textContent = detail;
      }
    }
  }

  function dispose(): void {
    root.remove();
    list.textContent = '';
    rows.clear();
  }

  return { el: root, update, dispose };
}
