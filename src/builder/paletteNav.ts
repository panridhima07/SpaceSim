// Navigation helpers for the Build Mode parts palette: group by width, "fits my rocket",
// recently used parts, and one filter that combines all of it. Pure TypeScript, no DOM.
// The UI deliberately uses plain words ("Thin (14 mm)", "34 mm"), never hobby tube codes.

import type { Component } from '../types';
import {
  aftRadiusOf,
  findPart,
  foreRadiusOf,
  innerRadiusOf,
  isExternal,
  type Design,
  type ExternalComponent,
} from './design';
import { CATEGORY_HELP, friendlyPart, matchesSearch, type FriendlyPart } from './friendly';
import { PART_CATEGORIES, PART_PRESETS, type PartCategory, type PartPreset } from './parts';

/** Same tolerance snap.ts uses to decide that two joining widths match (0.6 mm radial). */
const RADIUS_TOLERANCE = 0.0006;

function radiiMatch(r1: number, r2: number): boolean {
  return Math.abs(r1 - r2) <= RADIUS_TOLERANCE;
}

// ---------------------------------------------------------------------------
// What a preset is made of (built once per preset: create() is cheap but not free).
// ---------------------------------------------------------------------------

interface PartInfo {
  component: Component;
  /** Body width in mm, or null when the part has no meaningful width (parachutes, weights). */
  widthMm: number | null;
  /** Length in metres, used to sort inside a group. */
  lengthM: number;
}

const infoCache = new Map<string, PartInfo>();

function infoOf(preset: PartPreset): PartInfo {
  let info = infoCache.get(preset.presetId);
  if (info) return info;
  const component = preset.create();
  let widthMm: number | null =
    typeof preset.diameterMm === 'number' && Number.isFinite(preset.diameterMm) && preset.diameterMm > 0
      ? preset.diameterMm
      : null;
  if (widthMm === null) {
    if (component.kind === 'finset' && component.bodyRadius > 0) widthMm = component.bodyRadius * 2000;
    else if (component.kind === 'ring' && !component.external && component.outerRadius > 0)
      widthMm = component.outerRadius * 2000;
    else if (component.kind === 'innertube' && component.outerRadius > 0) widthMm = component.outerRadius * 2000;
  }
  const lengthM = Number.isFinite(component.length) ? component.length : 0;
  info = { component, widthMm, lengthM };
  infoCache.set(preset.presetId, info);
  return info;
}

/** Whole-millimetre width key used for grouping and for the size chips, or null. */
export function widthKeyOf(preset: PartPreset): number | null {
  const w = infoOf(preset).widthMm;
  return w === null ? null : Math.round(w);
}

/** Plain label for a width: "Thin (14 mm)", "34 mm", "Large (100 mm)". */
export function widthLabel(mm: number): string {
  if (mm <= 20) return `Thin (${mm} mm)`;
  if (mm >= 100) return `Large (${mm} mm)`;
  return `${mm} mm`;
}

// ---------------------------------------------------------------------------
// Grouping
// ---------------------------------------------------------------------------

export interface PartGroup {
  /** Stable id for remembering collapsed groups: "w:34", "w:other" or "c:tube". */
  key: string;
  label: string;
  presets: PartPreset[];
}

function bySizeThenLength(a: PartPreset, b: PartPreset): number {
  const ia = infoOf(a);
  const ib = infoOf(b);
  if (ia.lengthM !== ib.lengthM) return ia.lengthM - ib.lengthM;
  const wa = ia.widthMm ?? 0;
  const wb = ib.widthMm ?? 0;
  if (wa !== wb) return wa - wb;
  return a.label.localeCompare(b.label);
}

/**
 * Group presets by body width, narrowest first. Presets without a width go to a trailing
 * "Other" group. Inside a group parts are sorted by length, then width, then name.
 */
export function groupBySize(presets: readonly PartPreset[]): PartGroup[] {
  const byWidth = new Map<number, PartPreset[]>();
  const other: PartPreset[] = [];
  for (const p of presets) {
    const key = widthKeyOf(p);
    if (key === null) {
      other.push(p);
      continue;
    }
    const list = byWidth.get(key);
    if (list) list.push(p);
    else byWidth.set(key, [p]);
  }
  const groups: PartGroup[] = [...byWidth.keys()]
    .sort((a, b) => a - b)
    .map((mm) => ({
      key: `w:${mm}`,
      label: widthLabel(mm),
      presets: (byWidth.get(mm) as PartPreset[]).slice().sort(bySizeThenLength),
    }));
  if (other.length > 0) {
    groups.push({ key: 'w:other', label: 'Other', presets: other.slice().sort(bySizeThenLength) });
  }
  return groups;
}

// ---------------------------------------------------------------------------
// "Fits my rocket"
// ---------------------------------------------------------------------------

/**
 * Would `preset` fit the rocket as it stands? Always true for an empty rocket.
 * - Stack parts (nose, tubes, adapters): the joining width must match the top or bottom of
 *   the stack, or the selected part.
 * - Fins: fit whenever the rocket has a body tube (their width follows the tube).
 * - Engine holders and rings that go inside: must fit inside the selected tube or any tube.
 * - Side boosters, recovery gear, weights and outside fittings: need a body tube (or any
 *   part for weights) to go on.
 */
export function fitsDesign(preset: PartPreset, design: Design, selectedPartId?: string | null): boolean {
  if (design.stack.length === 0) return true;
  const comp = infoOf(preset).component;
  const stackParts = design.stack.map((n) => n.part);

  // Resolve the selection to an external stack part (the part itself, or the tube a
  // selected inner part lives in).
  let selected: ExternalComponent | null = null;
  if (selectedPartId) {
    const found = findPart(design, selectedPartId);
    if (found) {
      selected = isExternal(found.part)
        ? found.part
        : found.parentId
          ? (design.stack.find((n) => n.id === found.parentId)?.part ?? null)
          : null;
    }
  }

  if (isExternal(comp)) {
    // A tail cone (flipped nose) is wide at the front and goes at the bottom.
    const flipped = comp.kind === 'nosecone' && comp.flipped === true;
    const candFore = flipped ? aftRadiusOf(comp) : foreRadiusOf(comp);
    const candAft = flipped ? 0 : aftRadiusOf(comp);
    const first = stackParts[0];
    const last = stackParts[stackParts.length - 1];
    if (first.kind !== 'nosecone' && radiiMatch(candAft, foreRadiusOf(first))) return true;
    // Nose cones only ever go at the top of the stack.
    if (comp.kind === 'nosecone' && !flipped) {
      return selected !== null && radiiMatch(candAft, foreRadiusOf(selected));
    }
    if (radiiMatch(candFore, aftRadiusOf(last))) return true;
    if (selected) {
      if (radiiMatch(candFore, aftRadiusOf(selected))) return true;
      if (radiiMatch(candAft, foreRadiusOf(selected))) return true;
    }
    return false;
  }

  const tubes = stackParts.filter((p) => p.kind === 'bodytube');
  const hostsOf = (p: ExternalComponent | null): ExternalComponent[] => (p ? [p] : []);

  switch (comp.kind) {
    case 'finset':
      // toRocketModel gives a fin set its parent tube's radius, so any fin set fits any tube.
      return tubes.length > 0;
    case 'innertube': {
      if ((comp.radialCount ?? 0) >= 2) return tubes.length > 0;
      const hosts = [...hostsOf(selected).filter((p) => p.kind === 'bodytube'), ...tubes];
      return hosts.some((p) => comp.outerRadius <= innerRadiusOf(p) + RADIUS_TOLERANCE);
    }
    case 'parachute':
      return tubes.length > 0;
    case 'ring': {
      if (comp.external) return true;
      const hosts = [...hostsOf(selected), ...stackParts];
      return hosts.some((p) => comp.outerRadius <= innerRadiusOf(p) + RADIUS_TOLERANCE);
    }
    default:
      // Weights and electronics go inside anything.
      return true;
  }
}

// ---------------------------------------------------------------------------
// Recently used
// ---------------------------------------------------------------------------

export const RECENT_KEY = 'sfb.builder.palette.recent.v1';
export const RECENT_MAX = 8;

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function defaultStorage(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Put `id` first, drop any earlier copy, keep at most `max`. Pure. */
export function pushRecentId(ids: readonly string[], id: string, max = RECENT_MAX): string[] {
  return [id, ...ids.filter((x) => x !== id)].slice(0, Math.max(0, max));
}

/** Saved recent ids, newest first. Blocked storage or bad data gives an empty list. */
export function loadRecentIds(storage: StorageLike | null = defaultStorage()): string[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: string[] = [];
    for (const v of parsed) if (typeof v === 'string' && !out.includes(v)) out.push(v);
    return out.slice(0, RECENT_MAX);
  } catch {
    return [];
  }
}

export function saveRecentIds(ids: readonly string[], storage: StorageLike | null = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(RECENT_KEY, JSON.stringify(ids.slice(0, RECENT_MAX)));
  } catch {
    /* blocked or full: recents just do not persist */
  }
}

/** Load, push `id`, save, and return the new list. */
export function recordRecentUse(id: string, storage: StorageLike | null = defaultStorage()): string[] {
  const next = pushRecentId(loadRecentIds(storage), id, RECENT_MAX);
  saveRecentIds(next, storage);
  return next;
}

/** Turn ids into presets, in the same order. Unknown ids are dropped. */
export function recentPresets(
  ids: readonly string[],
  all: readonly PartPreset[] = PART_PRESETS,
  max = RECENT_MAX,
): PartPreset[] {
  const byId = new Map(all.map((p) => [p.presetId, p] as const));
  const out: PartPreset[] = [];
  for (const id of ids) {
    const p = byId.get(id);
    if (p && !out.includes(p)) out.push(p);
    if (out.length >= max) break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// One filter for the whole palette
// ---------------------------------------------------------------------------

export interface SizeChip {
  mm: number;
  label: string;
  count: number;
}

export interface FilterOptions {
  category: PartCategory | 'all';
  query: string;
  /** Keep only parts of this width (whole mm). */
  widthMm?: number | null;
  fitsOnly: boolean;
  design: Design;
  selectedPartId?: string | null;
  /** Defaults to the full catalogue. */
  presets?: readonly PartPreset[];
  /** Lets the UI share its own caches. */
  friendlyOf?: (p: PartPreset) => FriendlyPart;
  fits?: (p: PartPreset) => boolean;
}

export interface FilterResult {
  groups: PartGroup[];
  /** Parts in `groups`. */
  shown: number;
  /** Parts that matched search, category and width but were hidden for not fitting. */
  hiddenByFit: number;
  /** Widths present for the current category and search, narrowest first. */
  widths: SizeChip[];
}

const friendlyCache = new Map<string, FriendlyPart>();
function defaultFriendly(p: PartPreset): FriendlyPart {
  let f = friendlyCache.get(p.presetId);
  if (!f) {
    f = friendlyPart(p);
    friendlyCache.set(p.presetId, f);
  }
  return f;
}

/** Group by category (used when the list spans several categories). */
function groupByCategory(presets: readonly PartPreset[]): PartGroup[] {
  const groups: PartGroup[] = [];
  for (const cat of PART_CATEGORIES) {
    const list = presets.filter((p) => p.category === cat);
    if (list.length === 0) continue;
    groups.push({
      key: `c:${cat}`,
      label: CATEGORY_HELP[cat].split(' — ')[0],
      presets: list.slice().sort(bySizeThenLength),
    });
  }
  return groups;
}

export function filterPresets(opts: FilterOptions): FilterResult {
  const all = opts.presets ?? PART_PRESETS;
  const friendlyOf = opts.friendlyOf ?? defaultFriendly;
  const query = opts.query.trim();
  // Typing a search looks through every category, not just the open one.
  const spansCategories = query !== '' || opts.category === 'all';
  const inScope = all.filter(
    (p) => (spansCategories || p.category === opts.category) && matchesSearch(friendlyOf(p), query),
  );

  const counts = new Map<number, number>();
  for (const p of inScope) {
    const k = widthKeyOf(p);
    if (k !== null) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const widths: SizeChip[] = [...counts.keys()]
    .sort((a, b) => a - b)
    .map((mm) => ({ mm, label: widthLabel(mm), count: counts.get(mm) as number }));

  const wanted = opts.widthMm == null ? null : Math.round(opts.widthMm);
  const byWidth = wanted === null ? inScope : inScope.filter((p) => widthKeyOf(p) === wanted);

  const fits = opts.fits ?? ((p: PartPreset) => fitsDesign(p, opts.design, opts.selectedPartId));
  const shownList = opts.fitsOnly ? byWidth.filter(fits) : byWidth;

  return {
    groups: spansCategories ? groupByCategory(shownList) : groupBySize(shownList),
    shown: shownList.length,
    hiddenByFit: byWidth.length - shownList.length,
    widths,
  };
}

/**
 * How many parts each category tab should show, given the search and the fit toggle
 * (the size chip is not applied: it is a refinement inside a category).
 */
export function countByCategory(
  opts: Pick<FilterOptions, 'query' | 'fitsOnly' | 'design' | 'selectedPartId' | 'presets' | 'friendlyOf' | 'fits'>,
): Map<PartCategory | 'all', number> {
  const all = opts.presets ?? PART_PRESETS;
  const friendlyOf = opts.friendlyOf ?? defaultFriendly;
  const fits = opts.fits ?? ((p: PartPreset) => fitsDesign(p, opts.design, opts.selectedPartId));
  const out = new Map<PartCategory | 'all', number>([['all', 0]]);
  for (const c of PART_CATEGORIES) out.set(c, 0);
  for (const p of all) {
    if (!matchesSearch(friendlyOf(p), opts.query.trim())) continue;
    if (opts.fitsOnly && !fits(p)) continue;
    out.set(p.category, (out.get(p.category) ?? 0) + 1);
    out.set('all', (out.get('all') ?? 0) + 1);
  }
  return out;
}
