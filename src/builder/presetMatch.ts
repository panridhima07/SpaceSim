// Matches any component (for example one imported from an .ork file) to the closest
// part in the builder's catalogue, so an anonymous 24.8 mm tube can be called "BT-50".
// Pure functions only: no I/O, never throws.

import type { Component, Ring } from '../types';
import { PART_PRESETS, TUBE_DIAMETERS } from './parts';
import type { PartPreset } from './parts';

export interface PresetMatch {
  preset: PartPreset; // the closest catalogue part
  exact: boolean; // true when length also matches within 5 %
}

interface Candidate {
  preset: PartPreset;
  comp: Component;
}

let candidateCache: Candidate[] | null = null;

/** Every preset with its created component, built once on first use. */
function candidates(): Candidate[] {
  if (candidateCache === null) {
    candidateCache = PART_PRESETS.map((preset) => ({ preset, comp: preset.create() }));
  }
  return candidateCache;
}

const MIN_RADIUS_TOL = 0.0005; // m (0.5 mm)
const RADIUS_REL_TOL = 0.02;
const SIZE_REL_TOL = 0.1;
const EXACT_LENGTH_TOL = 0.05;
const STANDARD_TUBE_TOL = 0.0005; // m (0.5 mm)
const LARGE_TUBE_TOL = 0.0008; // m (0.8 mm) for outer diameters above LARGE_TUBE_MM
const LARGE_TUBE_MM = 70;

/**
 * Further standard outer diameters in mm, consulted after TUBE_DIAMETERS. Every pair of names,
 * across both tables, is at least 0.9 mm apart.
 */
export const EXTRA_TUBE_DIAMETERS_MM: Readonly<Record<string, number>> = {
  'BT-52': 25.7,
  'BT-58': 39.1,
  'BT-65': 45.7,
  '29 mm mount tube': 30.7,
  '3 inch airframe': 78.7,
  '75 mm fibreglass': 80.0,
  'BT-101': 100.0,
  '4 inch airframe': 102.1,
  '98 mm fibreglass': 104.0,
  '5.5 inch airframe': 141.0,
  '6 inch airframe': 155.6,
  '7.5 inch airframe': 193.0,
};

/**
 * Standard tube size name for an outer diameter in metres, e.g. 0.0248 -> 'BT-50'; null if none is close.
 * TUBE_DIAMETERS is tried first (0.5 mm tolerance), then EXTRA_TUBE_DIAMETERS_MM (0.5 mm, or 0.8 mm above 70 mm).
 */
export function tubeSizeName(diameterM: number): string | null {
  if (!Number.isFinite(diameterM)) return null;
  let best: string | null = null;
  let bestErr = Infinity;
  for (const [name, d] of Object.entries(TUBE_DIAMETERS)) {
    const err = Math.abs(d - diameterM);
    if (err < bestErr) {
      bestErr = err;
      best = name;
    }
  }
  if (best !== null && bestErr <= STANDARD_TUBE_TOL) {
    return best.startsWith('BT') ? `BT-${best.slice(2)}` : best;
  }
  let extra: string | null = null;
  let extraErr = Infinity;
  for (const [name, mm] of Object.entries(EXTRA_TUBE_DIAMETERS_MM)) {
    const err = Math.abs(mm / 1000 - diameterM);
    const tol = mm > LARGE_TUBE_MM ? LARGE_TUBE_TOL : STANDARD_TUBE_TOL;
    if (err <= tol && err < extraErr) {
      extraErr = err;
      extra = name;
    }
  }
  return extra;
}

function radiusClose(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(MIN_RADIUS_TOL, RADIUS_REL_TOL * Math.max(Math.abs(a), Math.abs(b)));
}

function relClose(a: number, b: number, tol: number): boolean {
  return Math.abs(a - b) <= tol * Math.max(Math.abs(a), Math.abs(b), 1e-9);
}

/** Nose shape parameters (power exponent, haack C, etc.) must agree within 0.05 when both are given. */
function shapeParamAgrees(a: number | undefined, b: number | undefined): boolean {
  if (typeof a !== 'number' || typeof b !== 'number') return true;
  return Math.abs(a - b) <= 0.05;
}

function relLength(a: number, b: number): number {
  return Math.abs(a - b) / Math.max(a, b, 1e-6);
}

/**
 * True when every number directly on the component is finite. Nested data is left alone on
 * purpose: a plugged motor carries a NaN delay and is still a perfectly good motor mount.
 */
function finiteFields(c: Component): boolean {
  return Object.values(c).every((v) => typeof v !== 'number' || Number.isFinite(v));
}

/** Motor mounts of one size differ only by the motor they hold: 1 when the motors differ, else 0. */
function motorPenalty(c: Component, p: Component): number {
  if (c.kind !== 'innertube' || p.kind !== 'innertube' || !c.isMotorMount) return 0;
  const a = c.motor?.designation.trim().toUpperCase() ?? '', b = p.motor?.designation.trim().toUpperCase() ?? '';
  return a !== '' && a === b ? 0 : 1;
}

/**
 * Effective ring type: the explicit ringType if set; else 'launchlug' when external; else
 * 'bulkhead' when the inner radius is 0; else 'centeringring'.
 */
function effectiveRingType(r: Ring): string {
  if (r.ringType !== undefined) return r.ringType;
  if (r.external === true) return 'launchlug';
  if (!(r.innerRadius >= 1e-6)) return 'bulkhead';
  return 'centeringring';
}

/** Sub-type and size rules only (length is handled separately). */
function sizeFits(c: Component, p: Component): boolean {
  switch (c.kind) {
    case 'nosecone':
      return (
        p.kind === 'nosecone' &&
        c.shape === p.shape &&
        shapeParamAgrees(c.shapeParam, p.shapeParam) &&
        radiusClose(c.baseRadius, p.baseRadius)
      );
    case 'bodytube':
      return (
        p.kind === 'bodytube' &&
        Boolean(c.isDecoupler) === Boolean(p.isDecoupler) &&
        radiusClose(c.outerRadius, p.outerRadius)
      );
    case 'transition':
      return (
        p.kind === 'transition' &&
        radiusClose(c.foreRadius, p.foreRadius) &&
        radiusClose(c.aftRadius, p.aftRadius)
      );
    case 'finset':
      return (
        p.kind === 'finset' &&
        c.count === p.count &&
        c.finShape === p.finShape &&
        relClose(c.rootChord, p.rootChord, SIZE_REL_TOL) &&
        relClose(c.span, p.span, SIZE_REL_TOL) &&
        relClose(c.tipChord, p.tipChord, SIZE_REL_TOL) &&
        Math.abs(c.sweepLength - p.sweepLength) <= SIZE_REL_TOL * Math.max(c.rootChord, p.rootChord)
      );
    case 'innertube':
      return (
        p.kind === 'innertube' &&
        c.isMotorMount === p.isMotorMount &&
        radiusClose(c.outerRadius, p.outerRadius)
      );
    case 'parachute':
      // The Parachute type has no streamer flag, so streamers are told apart by size only.
      return p.kind === 'parachute' && relClose(c.diameter, p.diameter, SIZE_REL_TOL);
    case 'mass':
      return p.kind === 'mass' && relClose(c.mass, p.mass, SIZE_REL_TOL);
    case 'ring':
      return (
        p.kind === 'ring' &&
        effectiveRingType(c) === effectiveRingType(p) &&
        Boolean(c.external) === Boolean(p.external) &&
        radiusClose(c.outerRadius, p.outerRadius) &&
        radiusClose(c.innerRadius, p.innerRadius)
      );
  }
}

/** Closest catalogue part of the same kind and size as `c`, or null when nothing is close. */
export function matchPreset(c: Component): PresetMatch | null {
  try {
    if (!finiteFields(c)) return null;
    let best: { preset: PartPreset; rel: number } | null = null;
    for (const cand of candidates()) {
      if (cand.comp.kind !== c.kind) continue;
      if (!sizeFits(c, cand.comp)) continue;
      const rel = relLength(c.length, cand.comp.length) + motorPenalty(c, cand.comp);
      if (best === null || rel < best.rel) best = { preset: cand.preset, rel };
    }
    if (best === null) return null;
    // Length does not define identity for these kinds, so a size match is enough.
    const lengthFree = c.kind === 'parachute' || c.kind === 'mass' || c.kind === 'finset';
    return { preset: best.preset, exact: lengthFree || best.rel <= EXACT_LENGTH_TOL };
  } catch {
    return null;
  }
}

/** Outer diameter (m) of a component that has a tube-like body, otherwise null. */
function outerDiameter(c: Component): number | null {
  switch (c.kind) {
    case 'nosecone':
      return 2 * c.baseRadius;
    case 'bodytube':
    case 'innertube':
    case 'ring':
      return 2 * c.outerRadius;
    case 'transition':
      return 2 * c.foreRadius;
    default:
      return null;
  }
}

/** Short human label: 'Ogive Nose (BT-50)' for an exact match, 'BT-50 size' when only the diameter is standard, null otherwise. */
export function standardLabel(c: Component): string | null {
  const match = matchPreset(c);
  if (match !== null && match.exact) return match.preset.label;
  const outer = outerDiameter(c);
  if (outer === null) return null;
  const size = tubeSizeName(outer);
  return size === null ? null : `${size} size`;
}
