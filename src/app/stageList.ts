// Compact stage list for mission mode: one row per stage, top of the stack first, with a fuel
// bar, the delta-v the stage still has and its burn time left. Plain DOM; the caller mounts `el`
// and calls update() each frame with the output of stageBudget(). Only strings that changed are
// written, so calling update() every frame costs no layout.

import type { StageBudget, StageBudgetEntry, StageStatus } from '../mission/stageDeltaV';

export interface StageList {
  el: HTMLElement;
  update(b: StageBudget): void;
  dispose(): void;
}

const STYLE_ID = 'stl-style';

const CSS = `
.stl-root { box-sizing: border-box; width: 100%; max-width: 100%; min-width: 0; color: var(--sfb-text, #ededee); font-size: 11px; }
.stl-root *, .stl-root *::before, .stl-root *::after { box-sizing: border-box; }
.stl-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.stl-row { display: flex; flex-direction: column; gap: 3px; padding: 6px 8px; border-radius: 6px; border: 1px solid transparent; background: rgba(255, 255, 255, 0.03); min-width: 0; }
.stl-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; min-width: 0; }
.stl-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.stl-dv { flex: 0 0 auto; font-family: var(--sfb-mono, ui-monospace, Menlo, Consolas, monospace); font-variant-numeric: tabular-nums; }
.stl-bar { height: 6px; border-radius: 999px; background: rgba(255, 255, 255, 0.08); overflow: hidden; }
.stl-fill { height: 100%; width: 0; border-radius: 999px; background: var(--sfb-info, #6aa8ff); transition: width 80ms linear; }
.stl-burn { color: var(--sfb-muted, #8a8a90); font-family: var(--sfb-mono, ui-monospace, Menlo, Consolas, monospace); font-variant-numeric: tabular-nums; }
.stl-burning { border-color: var(--sfb-accent, #f5a65b); background: rgba(245, 166, 91, 0.1); }
.stl-burning .stl-fill { background: var(--sfb-accent, #f5a65b); }
.stl-spent { opacity: 0.45; }
.stl-spent .stl-fill { background: var(--sfb-muted, #8a8a90); }
.stl-total { display: flex; justify-content: space-between; gap: 8px; margin-top: 8px; padding-top: 6px; border-top: 1px solid var(--sfb-line, rgba(255, 255, 255, 0.08)); }
.stl-total-val { font-family: var(--sfb-mono, ui-monospace, Menlo, Consolas, monospace); font-variant-numeric: tabular-nums; color: var(--sfb-accent, #f5a65b); }
.stl-empty { color: var(--sfb-muted, #8a8a90); }
@media (max-width: 400px) { .stl-root { font-size: 10.5px; } .stl-row { padding: 5px 6px; } }
`;

function injectStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.append(style);
}

/** 2410.4 -> "2,410" (fixed grouping, independent of the browser locale). */
export function formatDv(v: number): string {
  const n = Math.max(0, Math.round(Number.isFinite(v) ? v : 0));
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** 112 -> "1 m 52 s", 52 -> "52 s". */
export function formatBurn(seconds: number): string {
  const s = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  return s >= 60 ? `${Math.floor(s / 60)} m ${s % 60} s` : `${s} s`;
}

function make(tag: string, cls: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
}

interface Row {
  li: HTMLElement;
  name: HTMLElement;
  dv: HTMLElement;
  bar: HTMLElement;
  fill: HTMLElement;
  burn: HTMLElement;
  // What is on screen now.
  shown: { cls: string; name: string; dv: string; burn: string; width: string; valueText: string; now: string };
}

const STATUS_CLASS: Record<StageStatus, string> = {
  spent: 'stl-row stl-spent',
  burning: 'stl-row stl-burning',
  waiting: 'stl-row',
};

const STATUS_WORD: Record<StageStatus, string> = {
  spent: 'spent',
  burning: 'burning',
  waiting: 'waiting',
};

function setText(node: HTMLElement, key: 'name' | 'dv' | 'burn', row: Row, value: string): void {
  if (row.shown[key] !== value) {
    node.textContent = value;
    row.shown[key] = value;
  }
}

export function createStageList(): StageList {
  injectStyle();
  const root = make('div', 'stl-root');
  root.setAttribute('aria-label', 'Stages and delta-v');
  const list = make('div', 'stl-list');
  list.setAttribute('role', 'list');
  (list as HTMLElement).style.listStyle = 'none';
  const total = make('div', 'stl-total');
  const totalLabel = make('span', 'stl-total-label');
  totalLabel.textContent = 'Total Δv left';
  const totalVal = make('span', 'stl-total-val');
  total.append(totalLabel, totalVal);
  root.append(list, total);

  let rows: Row[] = [];
  let rowKey = '';
  let shownTotal = '';

  function build(entries: StageBudgetEntry[]): void {
    list.textContent = '';
    rows = entries.map(() => {
      const li = make('div', STATUS_CLASS.waiting);
      li.setAttribute('role', 'listitem');
      const head = make('div', 'stl-head');
      const name = make('span', 'stl-name');
      const dv = make('span', 'stl-dv');
      head.append(name, dv);
      const bar = make('div', 'stl-bar');
      bar.setAttribute('role', 'progressbar');
      bar.setAttribute('aria-valuemin', '0');
      bar.setAttribute('aria-valuemax', '100');
      const fill = make('div', 'stl-fill');
      bar.append(fill);
      const burn = make('div', 'stl-burn');
      li.append(head, bar, burn);
      list.append(li);
      return {
        li,
        name,
        dv,
        bar,
        fill,
        burn,
        shown: { cls: STATUS_CLASS.waiting, name: '', dv: '', burn: '', width: '', valueText: '', now: '' },
      };
    });
  }

  function update(b: StageBudget): void {
    // Top of the stack first: the budget is in firing order, so reverse it.
    const entries = b.stages.slice().reverse();
    const key = entries.map((e) => `${e.index}:${e.name}:${e.count}`).join('|');
    if (key !== rowKey) {
      rowKey = key;
      build(entries);
    }
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const row = rows[i];
      const cls = STATUS_CLASS[e.status];
      if (row.shown.cls !== cls) {
        row.li.className = cls;
        row.shown.cls = cls;
      }
      setText(row.name, 'name', row, e.count > 1 ? `${e.name} ×${e.count}` : e.name);
      setText(row.dv, 'dv', row, `Δv ${formatDv(e.dvVac)} m/s`);
      setText(row.burn, 'burn', row, e.status === 'spent' ? 'spent' : `${formatBurn(e.burnTimeLeft)} burn left`);
      const pct = Math.round(Math.min(1, Math.max(0, e.propellantFraction)) * 100);
      const width = `${pct}%`;
      if (row.shown.width !== width) {
        row.fill.style.width = width;
        row.shown.width = width;
      }
      const now = String(pct);
      if (row.shown.now !== now) {
        row.bar.setAttribute('aria-valuenow', now);
        row.shown.now = now;
      }
      const valueText = `${e.name} fuel ${pct} percent, ${STATUS_WORD[e.status]}`;
      if (row.shown.valueText !== valueText) {
        row.bar.setAttribute('aria-valuetext', valueText);
        row.bar.setAttribute('aria-label', `${e.name} fuel`);
        row.shown.valueText = valueText;
      }
    }
    const t = `${formatDv(b.totalDvVac)} m/s`;
    if (t !== shownTotal) {
      totalVal.textContent = t;
      shownTotal = t;
    }
  }

  function dispose(): void {
    root.remove();
    list.textContent = '';
    rows = [];
    rowKey = '';
  }

  return { el: root, update, dispose };
}
