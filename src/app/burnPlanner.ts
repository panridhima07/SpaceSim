// Burn planner list for mission mode: one row per suggested burn with its delta-v, when to do it,
// the orbit it gives and whether the remaining delta-v covers it. Plain DOM in the same style as
// stageList.ts; update() only writes strings that changed.

import type { PlannedBurn } from '../mission/manoeuvre';
import { formatDv } from './stageList';

export interface BurnPlanner {
  el: HTMLElement;
  update(burns: PlannedBurn[], dvAvailable: number | null): void;
  dispose(): void;
}

const STYLE_ID = 'brn-style';

const CSS = `
.brn-root { box-sizing: border-box; width: 100%; max-width: 100%; min-width: 0; color: var(--sfb-text, #ededee); font-size: 11px; }
.brn-root *, .brn-root *::before, .brn-root *::after { box-sizing: border-box; }
.brn-list { margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.brn-row { display: flex; flex-direction: column; gap: 3px; padding: 6px 8px; border-radius: 6px; border: 1px solid transparent; background: rgba(255, 255, 255, 0.03); min-width: 0; }
.brn-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; min-width: 0; }
.brn-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.brn-dv { flex: 0 0 auto; font-family: var(--sfb-mono, ui-monospace, Menlo, Consolas, monospace); font-variant-numeric: tabular-nums; }
.brn-when, .brn-result { color: var(--sfb-muted, #8a8a90); font-family: var(--sfb-mono, ui-monospace, Menlo, Consolas, monospace); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.brn-foot { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; min-width: 0; }
.brn-chip { flex: 0 0 auto; padding: 1px 6px; border-radius: 999px; border: 1px solid var(--sfb-line, rgba(255, 255, 255, 0.08)); font-size: 10px; white-space: nowrap; }
.brn-chip:empty { display: none; }
.brn-enough .brn-chip { color: var(--sfb-info, #6aa8ff); border-color: var(--sfb-info, #6aa8ff); }
.brn-short { border-color: var(--sfb-accent, #f5a65b); background: rgba(245, 166, 91, 0.08); }
.brn-short .brn-chip { color: var(--sfb-accent, #f5a65b); border-color: var(--sfb-accent, #f5a65b); }
.brn-empty { color: var(--sfb-muted, #8a8a90); }
@media (max-width: 400px) { .brn-root { font-size: 10.5px; } .brn-row { padding: 5px 6px; } }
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

/** 252 -> "in 4 m 12 s", 42 -> "in 42 s", 4000 -> "in 1 h 06 m"; empty when unknown. */
function timeTo(s: number | null): string {
  if (s === null || !Number.isFinite(s) || s < 0) return '';
  const t = Math.round(s);
  if (t < 60) return `in ${t} s`;
  if (t < 3600) return `in ${Math.floor(t / 60)} m ${t % 60} s`;
  return `in ${Math.floor(t / 3600)} h ${String(Math.floor((t % 3600) / 60)).padStart(2, '0')} m`;
}

function whenText(b: PlannedBurn): string {
  const where = b.at === 'now' ? 'now' : `at ${b.at}`;
  const t = b.at === 'now' ? '' : timeTo(b.timeToBurnS);
  return t ? `${t}, ${where}` : where;
}

function km(m: number): string {
  const k = m / 1000;
  return k < 0 ? `-${formatDv(-k)}` : formatDv(k);
}

function resultText(b: PlannedBurn): string {
  const lo = Math.min(b.resultPeriapsis, b.resultApoapsis);
  const hi = Math.max(b.resultPeriapsis, b.resultApoapsis);
  return `→ ${km(lo)} × ${km(hi)} km`;
}

interface Row {
  el: HTMLElement;
  name: HTMLElement;
  dv: HTMLElement;
  when: HTMLElement;
  result: HTMLElement;
  chip: HTMLElement;
  shown: { cls: string; name: string; dv: string; when: string; result: string; chip: string };
}

const EMPTY_TEXT = 'Burns appear here once the path leaves the atmosphere (apoapsis above 80 km).';

export function createBurnPlanner(): BurnPlanner {
  injectStyle();
  const root = make('div', 'brn-root');
  root.setAttribute('aria-label', 'Burn planner');
  const list = make('div', 'brn-list');
  list.setAttribute('role', 'list');
  const empty = make('div', 'brn-empty');
  empty.textContent = EMPTY_TEXT;
  root.append(list, empty);

  const rows = new Map<string, Row>();

  function build(id: string): Row {
    const el = make('div', 'brn-row');
    el.setAttribute('role', 'listitem');
    const head = make('div', 'brn-head');
    const name = make('span', 'brn-name');
    const dv = make('span', 'brn-dv');
    head.append(name, dv);
    const when = make('div', 'brn-when');
    const foot = make('div', 'brn-foot');
    const result = make('span', 'brn-result');
    const chip = make('span', 'brn-chip');
    foot.append(result, chip);
    el.append(head, when, foot);
    el.dataset.burn = id;
    return { el, name, dv, when, result, chip, shown: { cls: 'brn-row', name: '', dv: '', when: '', result: '', chip: '' } };
  }

  function setText(row: Row, key: 'name' | 'dv' | 'when' | 'result' | 'chip', value: string): void {
    if (row.shown[key] !== value) {
      row[key].textContent = value;
      row.shown[key] = value;
    }
  }

  function update(burns: PlannedBurn[], dvAvailable: number | null): void {
    const wanted = new Set(burns.map((b) => b.id));
    for (const [id, row] of rows) {
      if (!wanted.has(id as PlannedBurn['id'])) {
        row.el.remove();
        rows.delete(id);
      }
    }
    const emptyHidden = burns.length > 0;
    if (empty.hidden !== emptyHidden) empty.hidden = emptyHidden;

    let prev: Element | null = null;
    for (const b of burns) {
      let row = rows.get(b.id);
      if (!row) {
        row = build(b.id);
        rows.set(b.id, row);
      }
      // Keep DOM order equal to burn order without moving nodes that are already right.
      const want: Element | null = prev ? prev.nextElementSibling : list.firstElementChild;
      if (want !== row.el) list.insertBefore(row.el, want);
      prev = row.el;

      let chip = '';
      let cls = 'brn-row';
      if (dvAvailable !== null && Number.isFinite(dvAvailable)) {
        if (dvAvailable >= b.dv) {
          chip = 'enough fuel';
          cls = 'brn-row brn-enough';
        } else {
          chip = `short by ${formatDv(b.dv - dvAvailable)} m/s`;
          cls = 'brn-row brn-short';
        }
      }
      if (row.shown.cls !== cls) {
        row.el.className = cls;
        row.shown.cls = cls;
      }
      setText(row, 'name', b.label);
      setText(row, 'dv', `Δv ${formatDv(b.dv)} m/s`);
      setText(row, 'when', whenText(b));
      setText(row, 'result', resultText(b));
      setText(row, 'chip', chip);
    }
  }

  function dispose(): void {
    root.remove();
    list.textContent = '';
    rows.clear();
  }

  return { el: root, update, dispose };
}
