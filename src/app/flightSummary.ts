// End-of-flight summary card for mission mode: star rating, objectives ticked, a few numbers.
// Plain DOM, inline card (no modal), own injected style like objectivesPanel.ts.

import type { Objective } from '../mission/objectives';
import type { FlightStats } from '../mission/flightStats';

export interface FlightSummaryData {
  title: string;
  stars: 0 | 1 | 2 | 3;
  newBest: boolean;
  objectives: Objective[];
  stats: FlightStats;
  outcomeText?: string;
}

export interface FlightSummary {
  el: HTMLElement;
  show(data: FlightSummaryData): void;
  hide(): void;
  dispose(): void;
}

const STYLE_ID = 'fsum-style';

const CSS = `
.msn-summary { box-sizing: border-box; width: 100%; max-width: 100%; min-width: 0; position: relative; padding: 10px 10px 10px; border-radius: 8px; border: 1px solid var(--sfb-line, rgba(255, 255, 255, 0.18)); background: var(--sfb-panel, rgba(14, 14, 16, 0.8)); color: var(--sfb-text, #ededee); font-size: 11px; animation: fsum-in 150ms linear; }
.msn-summary *, .msn-summary *::before, .msn-summary *::after { box-sizing: border-box; }
.msn-summary[hidden] { display: none; }
.fsum-head { display: flex; align-items: center; gap: 8px; padding-right: 44px; min-width: 0; }
.fsum-title { margin: 0; font-size: 12px; font-weight: 600; overflow-wrap: anywhere; min-width: 0; }
.fsum-stars { display: flex; align-items: center; gap: 2px; margin: 6px 0; font-size: 20px; line-height: 1; color: var(--sfb-muted, #9a9aa0); }
.fsum-star-on { color: var(--sfb-accent, #f5a65b); }
.fsum-chip { margin-left: 6px; padding: 2px 6px; border-radius: 999px; font-size: 10px; line-height: 1.2; color: var(--sfb-accent, #f5a65b); border: 1px solid var(--sfb-accent, #f5a65b); }
.fsum-outcome { margin: 0 0 6px; color: var(--sfb-muted, #9a9aa0); overflow-wrap: anywhere; }
.fsum-list { list-style: none; margin: 0 0 8px; padding: 0; display: flex; flex-direction: column; gap: 3px; }
.fsum-row { position: relative; display: flex; align-items: baseline; gap: 6px; min-width: 0; }
.fsum-box { flex: 0 0 auto; width: 13px; height: 13px; align-self: center; display: inline-flex; align-items: center; justify-content: center; border-radius: 3px; border: 1px solid var(--sfb-line, rgba(255, 255, 255, 0.25)); font-size: 10px; line-height: 1; }
.fsum-row-done .fsum-box { color: var(--sfb-info, #5fc4b8); border-color: var(--sfb-info, #5fc4b8); }
.fsum-row-done .fsum-label { color: var(--sfb-muted, #9a9aa0); }
.fsum-label { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.fsum-sr { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
.fsum-grid { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 3px 10px; margin: 0; padding-top: 6px; border-top: 1px solid var(--sfb-line, rgba(255, 255, 255, 0.18)); }
.fsum-grid dt { margin: 0; color: var(--sfb-muted, #9a9aa0); min-width: 0; }
.fsum-grid dd { margin: 0; text-align: right; font-family: var(--sfb-mono, ui-monospace, Menlo, Consolas, monospace); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.fsum-close { position: absolute; top: 0; right: 0; width: 40px; height: 40px; display: inline-flex; align-items: center; justify-content: center; padding: 0; border: 0; background: transparent; color: var(--sfb-muted, #9a9aa0); font-size: 18px; line-height: 1; cursor: pointer; }
.fsum-close:hover, .fsum-close:focus-visible { color: var(--sfb-text, #ededee); }
@keyframes fsum-in { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .msn-summary { animation: none; } }
`;

function injectStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.append(style);
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function grouped(n: number, digits = 0): string {
  const fixed = Math.abs(n).toFixed(digits);
  const [int, frac] = fixed.split('.');
  const withCommas = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (n < 0 && Number(fixed) !== 0 ? '-' : '') + withCommas + (frac ? `.${frac}` : '');
}

export function formatDuration(s: number): string {
  const total = Math.max(0, Math.round(s));
  const m = Math.floor(total / 60);
  return `${m} m ${total % 60} s`;
}

function fmtKm(m: number): string {
  return `${grouped(m / 1000)} km`;
}

function fmtSpeed(mps: number): string {
  return mps > 1000 ? `${grouped(mps / 1000, 2)} km/s` : `${grouped(mps)} m/s`;
}

export function createFlightSummary(): FlightSummary {
  injectStyle();
  const root = make('section', 'msn-summary');
  root.setAttribute('role', 'region');
  root.setAttribute('aria-label', 'Flight summary');
  root.hidden = true;

  const closeBtn = make('button', 'fsum-close', '×');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'Close summary');
  closeBtn.addEventListener('click', hide);

  const head = make('div', 'fsum-head');
  const title = make('h3', 'fsum-title');
  head.append(title);

  const starsEl = make('div', 'fsum-stars');
  starsEl.setAttribute('role', 'img');
  const glyphs: HTMLElement[] = [];
  for (let i = 0; i < 3; i++) {
    const g = make('span', 'fsum-star', '☆');
    g.setAttribute('aria-hidden', 'true');
    glyphs.push(g);
    starsEl.append(g);
  }
  const chip = make('span', 'fsum-chip', 'New best');
  chip.hidden = true;
  starsEl.append(chip);

  const outcome = make('p', 'fsum-outcome');
  outcome.hidden = true;
  const list = make('ul', 'fsum-list');
  const grid = make('dl', 'fsum-grid');
  root.append(closeBtn, head, starsEl, outcome, list, grid);

  function show(d: FlightSummaryData): void {
    title.textContent = d.title;
    starsEl.setAttribute('aria-label', `${d.stars} of 3 stars`);
    glyphs.forEach((g, i) => {
      const on = i < d.stars;
      g.textContent = on ? '★' : '☆';
      g.className = on ? 'fsum-star fsum-star-on' : 'fsum-star';
    });
    chip.hidden = !d.newBest;
    outcome.textContent = d.outcomeText ?? '';
    outcome.hidden = !d.outcomeText;

    list.textContent = '';
    for (const o of d.objectives) {
      const row = make('li', o.done ? 'fsum-row fsum-row-done' : 'fsum-row');
      const box = make('span', 'fsum-box', o.done ? '✓' : '');
      box.setAttribute('aria-hidden', 'true');
      row.append(box, make('span', 'fsum-label', o.label), make('span', 'fsum-sr', o.done ? 'done' : 'not yet'));
      list.append(row);
    }

    const s = d.stats;
    const rows: [string, string][] = [
      ['Flight time', formatDuration(s.durationS)],
      ['Highest altitude', fmtKm(s.maxAltitude)],
      ['Top speed', fmtSpeed(s.maxSpeed)],
      ['Peak air pressure', `${grouped(s.maxQ / 1000, 1)} kPa`],
    ];
    if (s.maxAccelG !== null) rows.push(['Peak g', `${grouped(s.maxAccelG, 1)} g`]);
    if (s.downrange !== null) rows.push(['Downrange', fmtKm(s.downrange)]);
    if (s.finalApoapsis !== null && s.finalPeriapsis !== null) {
      rows.push(['Final orbit', `${grouped(s.finalPeriapsis / 1000)} × ${grouped(s.finalApoapsis / 1000)} km`]);
    }
    grid.textContent = '';
    for (const [k, v] of rows) grid.append(make('dt', '', k), make('dd', '', v));

    root.hidden = false;
  }

  function hide(): void {
    root.hidden = true;
  }

  function dispose(): void {
    root.remove();
    list.textContent = '';
    grid.textContent = '';
  }

  return { el: root, show, hide, dispose };
}
