// Browsable, searchable catalogue of every builder part (PART_PRESETS) for parts.html.
// Cards are built in chunks (CHUNK per animation frame) so 170 parts never block the page.
// No imports from src/app/.

import './catalogue.css';
import { PART_PRESETS, PART_CATEGORIES, type PartCategory, type PartPreset } from '../builder/parts';
import { FRIENDLY_CATEGORY, friendlyPart, iconSvg, matchesSearch, type FriendlyPart } from '../builder/friendly';
import { partThumbSvg } from '../builder/partThumb';
import { massProps } from '../physics/massprops';
import type { Component, InnerTube } from '../types';

export type SortKey = 'catalogue' | 'width' | 'length' | 'mass' | 'name';
export interface CatalogueState {
  q: string;
  cat: PartCategory | 'all';
  /** Width in mm as a string, or '' for any. */
  w: string;
  sort: SortKey;
}

export interface CatalogueHandle {
  dispose(): void;
  /** Finish any pending chunked rendering now. Resolves when every card is in the DOM. */
  flush(): Promise<void>;
}

/** Cards added per animation frame. */
export const CHUNK = 30;

const SORTS: { key: SortKey; label: string }[] = [
  { key: 'catalogue', label: 'Catalogue order' },
  { key: 'width', label: 'Width' },
  { key: 'length', label: 'Length' },
  { key: 'mass', label: 'Mass' },
  { key: 'name', label: 'Name' },
];

const DEFAULT_STATE: CatalogueState = { q: '', cat: 'all', w: '', sort: 'catalogue' };

// ---------- Hash <-> state ----------

export function parseHash(hash: string): { state: CatalogueState; part: string } {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const cat = p.get('cat') ?? 'all';
  const sort = p.get('sort') ?? 'catalogue';
  const w = p.get('w') ?? '';
  return {
    state: {
      q: p.get('q') ?? '',
      cat: (PART_CATEGORIES as readonly string[]).includes(cat) ? (cat as PartCategory) : 'all',
      w: /^\d+(\.\d+)?$/.test(w) ? w : '',
      sort: SORTS.some((s) => s.key === sort) ? (sort as SortKey) : 'catalogue',
    },
    part: p.get('part') ?? '',
  };
}

export function serializeHash(state: CatalogueState, part: string): string {
  const p = new URLSearchParams();
  if (state.q) p.set('q', state.q);
  if (state.cat !== 'all') p.set('cat', state.cat);
  if (state.w) p.set('w', state.w);
  if (state.sort !== 'catalogue') p.set('sort', state.sort);
  if (part) p.set('part', part);
  return p.toString();
}

// ---------- Part data ----------

interface Entry {
  preset: PartPreset;
  friendly: FriendlyPart;
  component: Component;
  widthMm: number | undefined;
  lengthMm: number;
  massG: number | undefined;
  idLower: string;
}

const round = (n: number, d = 1): string => String(Number(n.toFixed(d)));

/** Mass of the component alone (no motor), grams, or undefined if it cannot be computed. */
function massGrams(c: Component): number | undefined {
  try {
    const m = massProps(
      { name: 'part', components: [c], length: c.x + c.length, maxRadius: 0.05, stageCount: 1, warnings: [] },
      null,
      0,
    ).mass;
    return Number.isFinite(m) && m > 0 ? m * 1000 : undefined;
  } catch {
    return undefined;
  }
}

function buildEntry(preset: PartPreset): Entry {
  const component = preset.create();
  return {
    preset,
    friendly: friendlyPart(preset),
    component,
    widthMm: preset.diameterMm,
    lengthMm: component.length * 1000,
    massG: massGrams(component),
    idLower: preset.presetId.toLowerCase(),
  };
}

/** Key dimensions for a card, in mm. */
function keyDims(e: Entry): string {
  const c = e.component;
  const out: string[] = [];
  switch (c.kind) {
    case 'nosecone': out.push(`Width ${round(c.baseRadius * 2000)} mm`); break;
    case 'bodytube':
    case 'innertube': out.push(`Width ${round(c.outerRadius * 2000)} mm`); break;
    case 'ring': out.push(`Width ${round(c.outerRadius * 2000)} mm`); break;
    case 'transition': out.push(`Width ${round(c.foreRadius * 2000)} to ${round(c.aftRadius * 2000)} mm`); break;
    case 'finset': out.push(`${c.count} fins`, `span ${round(c.span * 1000)} mm`); break;
    case 'parachute': out.push(`Width ${round(c.diameter * 1000)} mm`); break;
    default: break;
  }
  out.push(`length ${round(c.length * 1000)} mm`);
  if (e.massG !== undefined) out.push(`mass ${round(e.massG, e.massG < 10 ? 2 : 1)} g`);
  return out.join(' · ');
}

const IMPULSE_CLASS: Record<string, string> = {
  A: '1.26 to 2.5', B: '2.51 to 5', C: '5.01 to 10', D: '10.01 to 20', E: '20.01 to 40',
  F: '40.01 to 80', G: '80.01 to 160', H: '161 to 320', I: '321 to 640', J: '641 to 1280',
};

function motorLine(e: Entry): string {
  const c = e.component;
  if (c.kind !== 'innertube') return '';
  const m = (c as InnerTube).motor;
  if (!m) return '';
  const letter = /^[A-Z]/.exec(m.designation)?.[0] ?? '';
  const range = IMPULSE_CLASS[letter];
  return range ? `Motor ${m.designation} · class ${letter}, ${range} N·s` : `Motor ${m.designation}`;
}

// ---------- Details panel fields ----------

const MM_FIELDS = new Set([
  'x', 'length', 'outerRadius', 'innerRadius', 'thickness', 'baseRadius', 'foreRadius', 'aftRadius',
  'rootChord', 'tipChord', 'span', 'sweepLength', 'bodyRadius', 'filletRadius', 'tabHeight', 'tabLength',
  'tabOffset', 'overhang', 'radialOffset', 'mountRadius', 'instanceSeparation', 'cgOverride', 'diameter',
]);
const DEG_FIELDS = new Set(['cant', 'angleOffset', 'angle']);
const G_FIELDS = new Set(['mass', 'massOverride']);
const SECONDS = new Set(['deployDelay', 'delay']);

function humanize(key: string): string {
  return key.replace(/([A-Z])/g, ' $1').toLowerCase();
}

function formatField(key: string, v: number): string {
  if (!Number.isFinite(v)) return key === 'delay' ? 'none' : String(v);
  if (MM_FIELDS.has(key)) return `${round(v * 1000, 2)} mm`;
  if (DEG_FIELDS.has(key)) return `${round((v * 180) / Math.PI, 2)} deg`;
  if (G_FIELDS.has(key)) return `${round(v * 1000, 2)} g`;
  if (SECONDS.has(key)) return `${round(v, 2)} s`;
  if (key === 'density') return `${round(v, 1)} kg/m³`;
  if (key === 'deployAltitude') return `${round(v, 1)} m`;
  return round(v, 4);
}

function fieldRows(c: Component): [string, string][] {
  const rows: [string, string][] = [];
  for (const [k, v] of Object.entries(c as unknown as Record<string, unknown>)) {
    if (k === 'id' || k === 'name' || k === 'color') continue;
    if (typeof v === 'number') rows.push([humanize(k), formatField(k, v)]);
    else if (typeof v === 'string' || typeof v === 'boolean') rows.push([humanize(k), String(v)]);
    else if (k === 'motor' && v && typeof v === 'object') {
      for (const [mk, mv] of Object.entries(v as Record<string, unknown>)) {
        if (typeof mv === 'number') rows.push([`motor ${humanize(mk)}`, formatField(mk, mv)]);
        else if (typeof mv === 'string') rows.push([`motor ${humanize(mk)}`, mv]);
      }
    }
  }
  return rows;
}

// ---------- Mount ----------

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

/** Native dialog calls with a fallback for environments without them. */
function openDialog(d: HTMLDialogElement): void {
  if (typeof d.showModal === 'function') d.showModal();
  else d.setAttribute('open', '');
}
function closeDialog(d: HTMLDialogElement): void {
  if (typeof d.close === 'function') d.close();
  else {
    d.removeAttribute('open');
    d.dispatchEvent(new Event('close'));
  }
}

export function mountCatalogue(root: HTMLElement): CatalogueHandle {
  const ac = new AbortController();
  const { signal } = ac;
  const entries = PART_PRESETS.map(buildEntry);
  const byId = new Map(entries.map((e) => [e.preset.presetId, e]));
  const widths = [...new Set(entries.map((e) => e.widthMm).filter((w): w is number => w !== undefined))].sort((a, b) => a - b);

  const initial = parseHash(location.hash);
  const state: CatalogueState = { ...DEFAULT_STATE, ...initial.state };
  let openId = '';

  const added: HTMLElement[] = [];
  const add = <T extends HTMLElement>(n: T): T => { root.append(n); added.push(n); return n; };

  // Controls
  const controls = add(el('div', 'cat-controls'));
  const searchField = el('label', 'cat-field cat-search');
  searchField.append(el('span', undefined, 'Search parts'));
  const search = el('input');
  search.type = 'search';
  search.autocomplete = 'off';
  search.placeholder = 'Name, label, size, id';
  search.value = state.q;
  searchField.append(search);

  const widthField = el('label', 'cat-field');
  widthField.append(el('span', undefined, 'Width'));
  const widthSel = el('select');
  widthSel.append(new Option('Any width', ''));
  for (const w of widths) widthSel.append(new Option(`${round(w)} mm`, String(w)));
  if (state.w && ![...widthSel.options].some((o) => o.value === state.w)) state.w = '';
  widthSel.value = state.w;
  widthField.append(widthSel);

  const sortField = el('label', 'cat-field');
  sortField.append(el('span', undefined, 'Sort by'));
  const sortSel = el('select');
  for (const s of SORTS) sortSel.append(new Option(s.label, s.key));
  sortSel.value = state.sort;
  sortField.append(sortSel);
  controls.append(searchField, widthField, sortField);

  const catBar = add(el('div', 'cat-cats'));
  catBar.setAttribute('role', 'group');
  catBar.setAttribute('aria-label', 'Filter by category');
  const catButtons = new Map<PartCategory | 'all', { btn: HTMLButtonElement; n: HTMLElement }>();
  for (const key of ['all', ...PART_CATEGORIES] as (PartCategory | 'all')[]) {
    const btn = el('button', 'cat-cat');
    btn.type = 'button';
    btn.dataset.cat = key;
    const icon = el('span');
    icon.innerHTML = iconSvg(key, 16); // static SVG from friendly.ts
    const n = el('span', 'n', '0');
    btn.append(icon, el('span', undefined, key === 'all' ? 'All' : FRIENDLY_CATEGORY[key]), n);
    catBar.append(btn);
    catButtons.set(key, { btn, n });
  }

  const countEl = add(el('p', 'cat-count'));
  countEl.setAttribute('role', 'status');
  countEl.setAttribute('aria-live', 'polite');
  const emptyEl = add(el('p', 'cat-empty', 'No parts match. Clear the search or pick another filter.'));
  const grid = add(el('ul', 'cat-grid'));

  // Details dialog
  const dialog = add(el('dialog', 'cat-dialog'));
  dialog.setAttribute('aria-labelledby', 'cat-dialog-title');
  const dTitle = el('h3', undefined, '');
  dTitle.id = 'cat-dialog-title';
  const dSub = el('p', 'sub');
  const dThumb = el('div', 'thumb');
  const dTable = el('table');
  const actions = el('div', 'actions');
  const copyBtn = el('button', undefined, 'Copy link');
  copyBtn.type = 'button';
  const closeBtn = el('button', undefined, 'Close');
  closeBtn.type = 'button';
  const status = el('span', 'status');
  status.setAttribute('role', 'status');
  actions.append(copyBtn, closeBtn, status);
  dialog.append(dTitle, dSub, dThumb, dTable, actions);

  // Cards (created lazily, cached)
  const cards = new Map<string, { li: HTMLLIElement; btn: HTMLButtonElement }>();
  function thumb(e: Entry, size: number): string {
    try { return partThumbSvg(e.preset, size); } catch { return ''; }
  }
  function getCard(e: Entry): { li: HTMLLIElement; btn: HTMLButtonElement } {
    let c = cards.get(e.preset.presetId);
    if (c) return c;
    const li = el('li');
    const btn = el('button', 'cat-card');
    btn.type = 'button';
    btn.dataset.id = e.preset.presetId;
    const t = el('span', 'thumb');
    t.innerHTML = thumb(e, 56); // static SVG generated by partThumb.ts
    t.setAttribute('aria-hidden', 'true');
    const rows: HTMLElement[] = [
      el('span', 'name', e.friendly.name),
      el('span', 'label', e.preset.label),
      el('span', 'cat-tag', FRIENDLY_CATEGORY[e.preset.category]),
      el('span', 'meta', keyDims(e)),
    ];
    for (const r of rows) r.style.display = 'block';
    const ml = motorLine(e);
    if (ml) {
      const x = el('span', 'extra', ml);
      x.style.display = 'block';
      rows.push(x);
    }
    btn.append(t, ...rows);
    btn.setAttribute('aria-label', `${e.friendly.name}, ${e.preset.label}. Show details`);
    btn.addEventListener('click', () => openPart(e.preset.presetId), { signal });
    li.append(btn);
    c = { li, btn };
    cards.set(e.preset.presetId, c);
    return c;
  }

  // Filtering and sorting
  function passes(e: Entry, ignoreCat: boolean): boolean {
    if (!ignoreCat && state.cat !== 'all' && e.preset.category !== state.cat) return false;
    if (state.w && e.widthMm !== Number(state.w)) return false;
    const q = state.q.trim();
    if (q && !matchesSearch(e.friendly, q) && !q.toLowerCase().split(/\s+/).every((w) => e.idLower.includes(w))) return false;
    return true;
  }
  function sorted(list: Entry[]): Entry[] {
    const out = [...list];
    const num = (a: number | undefined, b: number | undefined): number =>
      a === undefined ? (b === undefined ? 0 : 1) : b === undefined ? -1 : a - b;
    const byName = (a: Entry, b: Entry): number => a.friendly.name.localeCompare(b.friendly.name);
    if (state.sort === 'width') out.sort((a, b) => num(a.widthMm, b.widthMm) || byName(a, b));
    else if (state.sort === 'length') out.sort((a, b) => a.lengthMm - b.lengthMm || byName(a, b));
    else if (state.sort === 'mass') out.sort((a, b) => num(a.massG, b.massG) || byName(a, b));
    else if (state.sort === 'name') out.sort(byName);
    return out;
  }

  // Chunked rendering
  let job: { list: Entry[]; i: number } | null = null;
  let frame = 0;
  let scrolled = false;
  const raf = (cb: () => void): number =>
    typeof requestAnimationFrame === 'function' ? requestAnimationFrame(cb) : (setTimeout(cb, 16) as unknown as number);
  const caf = (id: number): void => {
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id);
    else clearTimeout(id);
  };

  /** Adds up to CHUNK cards; true when the job is finished. */
  function runChunk(): boolean {
    if (!job) return true;
    const frag = document.createDocumentFragment();
    const end = Math.min(job.list.length, job.i + CHUNK);
    for (; job.i < end; job.i++) frag.append(getCard(job.list[job.i]).li);
    grid.append(frag);
    if (job.i < job.list.length) return false;
    job = null;
    if (!scrolled && openId) {
      scrolled = true;
      const c = cards.get(openId);
      if (c && typeof c.li.scrollIntoView === 'function') c.li.scrollIntoView({ block: 'center' });
    }
    return true;
  }
  function tick(): void {
    frame = 0;
    if (!runChunk()) frame = raf(tick);
  }

  function writeHash(): void {
    const s = serializeHash(state, openId);
    if (!s && !location.hash.includes('=')) return;
    const url = `${location.pathname}${location.search}${s ? `#${s}` : ''}`;
    try { history.replaceState(null, '', url); } catch { /* sandboxed frame */ }
  }

  function update(): void {
    const visible = sorted(entries.filter((e) => passes(e, false)));
    countEl.textContent = `${visible.length} ${visible.length === 1 ? 'part' : 'parts'} shown`;
    emptyEl.hidden = visible.length > 0;
    for (const [key, { btn, n }] of catButtons) {
      btn.setAttribute('aria-pressed', String(state.cat === key));
      n.textContent = String(entries.filter((e) => (key === 'all' || e.preset.category === key) && passes(e, true)).length);
    }
    if (frame) caf(frame);
    frame = 0;
    grid.replaceChildren();
    job = { list: visible, i: 0 };
    frame = raf(tick);
    writeHash();
  }

  // Details
  let lastFocus: HTMLElement | null = null;
  function openPart(id: string): void {
    const e = byId.get(id);
    if (!e) return;
    openId = id;
    lastFocus = cards.get(id)?.btn ?? null;
    dTitle.textContent = e.friendly.name;
    dSub.textContent = `${e.preset.label} · ${FRIENDLY_CATEGORY[e.preset.category]}`;
    dThumb.innerHTML = thumb(e, 96); // static SVG generated by partThumb.ts
    dTable.replaceChildren();
    const rows: [string, string][] = [['part id', id]];
    if (e.massG !== undefined) rows.push(['part mass', `${round(e.massG, 2)} g`]);
    rows.push(...fieldRows(e.component));
    const ml = motorLine(e);
    if (ml) rows.push(['motor impulse', ml.replace(/^Motor [^·]*· /, '')]);
    for (const [k, v] of rows) {
      const tr = el('tr');
      const th = el('th', undefined, k);
      th.scope = 'row';
      tr.append(th, el('td', undefined, v));
      dTable.append(tr);
    }
    status.textContent = '';
    if (!dialog.open) openDialog(dialog);
    writeHash();
    closeBtn.focus();
  }
  function closePart(): void {
    if (dialog.open) closeDialog(dialog);
  }
  dialog.addEventListener('close', () => {
    openId = '';
    writeHash();
    const target = lastFocus && lastFocus.isConnected ? lastFocus : null;
    if (target) target.focus();
    lastFocus = null;
  }, { signal });
  dialog.addEventListener('click', (ev) => { if (ev.target === dialog) closePart(); }, { signal });
  closeBtn.addEventListener('click', closePart, { signal });
  copyBtn.addEventListener('click', () => {
    const url = `${location.origin}${location.pathname}#part=${encodeURIComponent(openId)}`;
    const done = (ok: boolean): void => { status.textContent = ok ? 'Link copied' : 'Copy failed. Copy the address bar instead.'; };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).then(() => done(true), () => done(false));
    else done(false);
  }, { signal });

  // Controls wiring
  search.addEventListener('input', () => { state.q = search.value; update(); }, { signal });
  widthSel.addEventListener('change', () => { state.w = widthSel.value; update(); }, { signal });
  sortSel.addEventListener('change', () => { state.sort = sortSel.value as SortKey; update(); }, { signal });
  for (const [key, { btn }] of catButtons) {
    btn.addEventListener('click', () => { state.cat = key; update(); }, { signal });
  }
  // A hash that carries filters (for example a shared link pasted into this tab) re-applies them.
  // Plain anchors such as #designs carry no "=" and are left alone.
  window.addEventListener('hashchange', () => {
    if (!location.hash.includes('=')) return;
    const p = parseHash(location.hash);
    Object.assign(state, p.state);
    search.value = state.q;
    widthSel.value = state.w;
    sortSel.value = state.sort;
    scrolled = false;
    if (p.part) { openId = p.part; }
    update();
    if (p.part) openPart(p.part);
    else closePart();
  }, { signal });

  scrolled = false;
  if (initial.part && byId.has(initial.part)) openId = initial.part;
  update();
  if (openId) openPart(openId);

  return {
    flush(): Promise<void> {
      if (frame) { caf(frame); frame = 0; }
      while (job && !runChunk()) { /* synchronous */ }
      return Promise.resolve();
    },
    dispose(): void {
      ac.abort();
      if (frame) caf(frame);
      frame = 0;
      job = null;
      if (dialog.open) {
        dialog.removeAttribute('open');
        try { dialog.close(); } catch { /* not modal */ }
      }
      for (const n of added) n.remove();
    },
  };
}
