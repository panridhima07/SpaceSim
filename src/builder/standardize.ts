// How an imported design stands against the parts catalogue, and the one-click snap of a
// near-match onto the exact standard shape. Pure functions only: no I/O, never throws.

import type { Component } from '../types';
import type { Design } from './design';
import { friendlyName } from './friendly';
import { matchPreset } from './presetMatch';

export interface PartStanding {
  partId: string;
  name: string;
  kind: Component['kind'];
  presetId: string | null;
  presetLabel: string | null;
  exact: boolean;
}

export interface ImportStanding {
  total: number;
  standard: number;
  near: number;
  custom: number;
  parts: PartStanding[];
}

function standingOf(c: Component): PartStanding {
  let match: ReturnType<typeof matchPreset> = null;
  try {
    match = matchPreset(c);
  } catch {
    match = null;
  }
  let name = '';
  try {
    name = friendlyName(String(c.name ?? ''));
  } catch {
    name = String(c.name ?? '');
  }
  return {
    partId: c.id,
    name,
    kind: c.kind,
    presetId: match ? match.preset.presetId : null,
    presetLabel: match ? match.preset.label : null,
    exact: match ? match.exact : false,
  };
}

/** How every part of a design stands against the catalogue (stack parts and attached children). */
export function designStanding(design: Design): ImportStanding {
  const parts: PartStanding[] = [];
  for (const node of design?.stack ?? []) {
    if (node?.part) parts.push(standingOf(node.part));
    for (const child of node?.children ?? []) {
      if (child?.part) parts.push(standingOf(child.part));
    }
  }
  let standard = 0;
  let near = 0;
  let custom = 0;
  for (const p of parts) {
    if (p.presetId === null) custom++;
    else if (p.exact) standard++;
    else near++;
  }
  return { total: parts.length, standard, near, custom, parts };
}

/** One plain sentence for the import notice; '' for an empty design. */
export function standingSentence(s: ImportStanding): string {
  if (s.total <= 0) return '';
  if (s.standard === s.total) {
    return s.total === 1 ? 'The part is a standard part.' : `All ${s.total} parts are standard parts.`;
  }
  let out = `${s.standard} of ${s.total} parts are standard parts`;
  if (s.near > 0) out += `; ${s.near} more ${s.near === 1 ? 'is a' : 'are a'} standard width`;
  return `${out}.`;
}

const EPS = 1e-6;

function differs(a: unknown, b: unknown): boolean {
  return typeof a === 'number' && typeof b === 'number' && Number.isFinite(b) && !(Math.abs(a - b) <= EPS);
}

/**
 * The fields to change so `c` takes its matched standard part's shape: outer radii only (wall
 * thickness is kept, and only clamped when it would no longer fit). Length, mass, density, name, colour, position, motor, fin and parachute sizes stay the
 * imported rocket's own. Null when there is no match, nothing would change, or the kind has no
 * radius to snap.
 */
export function standardShapePatch(c: Component): Partial<Component> | null {
  try {
    const match = matchPreset(c);
    if (!match) return null;
    const p = match.preset.create();
    if (p.kind !== c.kind) return null;
    const out: Record<string, number> = {};
    const take = (key: string, cur: unknown, std: unknown): void => {
      if (differs(cur, std)) out[key] = std as number;
    };
    // Wall thickness is never copied from the preset (the part keeps its own density, so that
    // would change its weight). It is only clamped when the part's own wall would no longer fit.
    const clampWall = (cur: number, newMaxRadius: number): void => {
      if (cur > newMaxRadius) out.thickness = newMaxRadius;
    };
    switch (c.kind) {
      case 'nosecone':
        if (p.kind !== 'nosecone') return null;
        take('baseRadius', c.baseRadius, p.baseRadius);
        if ('baseRadius' in out) clampWall(c.thickness, out.baseRadius);
        break;
      case 'bodytube':
        if (p.kind !== 'bodytube') return null;
        take('outerRadius', c.outerRadius, p.outerRadius);
        if ('outerRadius' in out) clampWall(c.thickness, out.outerRadius);
        break;
      case 'transition': {
        if (p.kind !== 'transition') return null;
        take('foreRadius', c.foreRadius, p.foreRadius);
        take('aftRadius', c.aftRadius, p.aftRadius);
        if (Object.keys(out).length > 0) {
          clampWall(c.thickness, Math.min(out.foreRadius ?? c.foreRadius, out.aftRadius ?? c.aftRadius));
        }
        break;
      }
      case 'innertube': {
        if (p.kind !== 'innertube') return null;
        take('outerRadius', c.outerRadius, p.outerRadius);
        if ('outerRadius' in out) {
          const newR = out.outerRadius;
          // The motor must still fit through the bore left by the part's own wall.
          const bore = 2 * (newR - Math.min(c.thickness, newR));
          if (c.isMotorMount && c.motor && c.motor.diameter > bore + EPS) return null;
          clampWall(c.thickness, newR);
        }
        break;
      }
      case 'ring': {
        if (p.kind !== 'ring') return null;
        take('outerRadius', c.outerRadius, p.outerRadius);
        take('innerRadius', c.innerRadius, p.innerRadius);
        const newOuter = out.outerRadius ?? c.outerRadius;
        const newInner = out.innerRadius ?? c.innerRadius;
        if (!(newInner < newOuter) && Object.keys(out).length > 0) return null;
        break;
      }
      default:
        return null;
    }
    return Object.keys(out).length > 0 ? (out as Partial<Component>) : null;
  } catch {
    return null;
  }
}
