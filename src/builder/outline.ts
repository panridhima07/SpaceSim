// Flat "where is everything" view of a design: one row per part, grouped by stage, with the
// plain, checkable problems next to the part they belong to. Pure TypeScript, no DOM.

import type { Component, RocketModel } from '../types';
import { massProps } from '../physics/massprops';
import {
  aftRadiusOf,
  foreRadiusOf,
  innerRadiusOf,
  toRocketModel,
  type Design,
  type ExternalComponent,
  type StackNode,
} from './design';
import { friendlyName } from './friendly';

export interface OutlineRow {
  id: string;
  parentId: string | null;
  depth: 0 | 1;
  kind: Component['kind'];
  /** Plain-language name. */
  name: string;
  /** Zero-based stage index (stage 0 is the top stage). */
  stage: number;
  /** Distance of the part's front end from the nose tip, metres. */
  startM: number;
  lengthM: number;
  /** Outer width in mm; null where a width means nothing (fins, parachutes, weights). */
  widthMm: number | null;
  /** The part's own mass in grams (not cumulative). */
  massG: number;
  issues: string[];
}

export interface OutlineStage {
  index: number;
  label: string;
  rows: OutlineRow[];
  lengthM: number;
  massG: number;
}

/** Widths closer than this (mm) count as the same: 1.2 mm in diameter, the 0.6 mm radial tolerance of snap.ts (not exported there). */
const WIDTH_TOLERANCE_MM = 1.2;

const mm = (radiusM: number): number => radiusM * 2000;

function fmtMm(value: number): string {
  return `${Math.round(value * 10) / 10} mm`;
}

/** Front-end radius, with a flipped nose (a tail cone) wide at the front. */
function foreRadius(c: ExternalComponent): number {
  return c.kind === 'nosecone' && c.flipped ? c.baseRadius : foreRadiusOf(c);
}

function aftRadius(c: ExternalComponent): number {
  return c.kind === 'nosecone' && c.flipped ? 0 : aftRadiusOf(c);
}

function widthMmOf(c: Component): number | null {
  switch (c.kind) {
    case 'nosecone':
    case 'bodytube':
    case 'innertube':
    case 'ring':
      return mm(c.kind === 'nosecone' ? c.baseRadius : c.outerRadius);
    case 'transition':
      return mm(Math.max(c.foreRadius, c.aftRadius));
    default:
      return null;
  }
}

function ownMassG(c: Component): number {
  const model: RocketModel = {
    name: '',
    components: [c],
    length: c.length,
    maxRadius: 0,
    stageCount: 1,
    warnings: [],
  };
  const g = massProps(model, null, 0).mass * 1000;
  return Number.isFinite(g) && g > 0 ? g : 0;
}

function startsStage(node: StackNode, i: number): boolean {
  return i === 0 || !!node.stage || (node.part.kind === 'bodytube' && !!node.part.isDecoupler);
}

function stageLabel(node: StackNode, index: number, multi: boolean): string {
  if (!multi) return 'Whole rocket';
  const name = node.stage?.name || (index === 0 ? 'Top stage' : `Booster ${index}`);
  return `Stage ${index + 1} · ${name}`;
}

/** Problems with how this part meets the one before it in the stack. */
function jointIssue(prev: ExternalComponent, cur: ExternalComponent): string | null {
  const above = aftRadius(prev);
  const here = foreRadius(cur);
  // A point (nose tip) has no width to compare.
  if (!(above > 0) || !(here > 0)) return null;
  if (Math.abs(mm(above) - mm(here)) <= WIDTH_TOLERANCE_MM) return null;
  return `Front end is ${fmtMm(mm(here))} wide, but ${friendlyName(prev.name)} above it ends at ${fmtMm(mm(above))}.`;
}

/** Rings, inner tubes and similar parts that must fit inside their tube. */
function fitIssue(child: Component, parent: ExternalComponent): string | null {
  let outer: number;
  if (child.kind === 'innertube') {
    // Side pods sit beside the body, not inside it.
    if (child.radialCount && child.radialCount >= 2) return null;
    outer = child.outerRadius;
  } else if (child.kind === 'ring') {
    if (child.external) return null;
    outer = child.outerRadius;
  } else {
    return null;
  }
  const room = innerRadiusOf(parent);
  if (mm(outer) - mm(room) <= WIDTH_TOLERANCE_MM) return null;
  return `Is ${fmtMm(mm(outer))} wide, but ${friendlyName(parent.name)} is only ${fmtMm(mm(room))} wide inside.`;
}

const outlineCache = new WeakMap<Design, OutlineStage[]>();

/** Memoised per design object (designs are replaced, not mutated). */
export function buildOutline(design: Design): OutlineStage[] {
  let out = outlineCache.get(design);
  if (!out) {
    out = computeOutline(design);
    outlineCache.set(design, out);
  }
  return out;
}

function computeOutline(design: Design): OutlineStage[] {
  if (design.stack.length === 0) return [];

  const model = toRocketModel(design);
  const placed = new Map<string, Component>();
  for (const c of model.components) placed.set(c.id, c);

  const multi = design.stack.filter(startsStage).length > 1;
  const stages: OutlineStage[] = [];
  let current: OutlineStage | null = null;
  let stageFirstX = 0;
  let stageAftX = 0;
  let stageHasFins = false;
  let hasRecovery = false;

  const closeStage = (): void => {
    if (!current) return;
    current.lengthM = Math.max(0, stageAftX - stageFirstX);
    current.massG = current.rows.reduce((sum, r) => sum + r.massG, 0);
    if (!stageHasFins) {
      current.rows[0].issues.push('This stage has no fins.');
    }
  };

  design.stack.forEach((node, i) => {
    if (startsStage(node, i)) {
      closeStage();
      current = { index: stages.length, label: stageLabel(node, stages.length, multi), rows: [], lengthM: 0, massG: 0 };
      stages.push(current);
      stageHasFins = false;
      stageFirstX = placed.get(node.id)?.x ?? 0;
      stageAftX = stageFirstX;
    }
    const stage = current as unknown as OutlineStage;
    const part = placed.get(node.id) ?? node.part;

    const row: OutlineRow = {
      id: node.id,
      parentId: null,
      depth: 0,
      kind: node.part.kind,
      name: friendlyName(node.part.name),
      stage: stage.index,
      startM: part.x,
      lengthM: part.length,
      widthMm: widthMmOf(part),
      massG: ownMassG(part),
      issues: [],
    };
    if (i === 0 && node.part.kind !== 'nosecone') row.issues.push('No nose cone at the top.');
    if (i > 0) {
      const issue = jointIssue(design.stack[i - 1].part, node.part);
      if (issue) row.issues.push(issue);
    }
    if (!(part.length > 0)) row.issues.push('This part has no length.');
    stage.rows.push(row);
    stageAftX = Math.max(stageAftX, part.x + part.length);

    for (const ch of node.children) {
      const cpart = placed.get(ch.id) ?? ch.part;
      const crow: OutlineRow = {
        id: ch.id,
        parentId: node.id,
        depth: 1,
        kind: ch.part.kind,
        name: friendlyName(ch.part.name),
        stage: stage.index,
        startM: cpart.x,
        lengthM: cpart.length,
        widthMm: widthMmOf(cpart),
        massG: ownMassG(cpart),
        issues: [],
      };
      const fit = fitIssue(cpart, node.part);
      if (fit) crow.issues.push(fit);
      if (ch.part.kind === 'innertube' && ch.part.isMotorMount && !ch.part.motor) {
        crow.issues.push('This engine holder has no engine in it.');
      }
      if (!(cpart.length > 0)) crow.issues.push('This part has no length.');
      if (ch.part.kind === 'finset') stageHasFins = true;
      if (ch.part.kind === 'parachute') hasRecovery = true;
      stage.rows.push(crow);
    }
  });
  closeStage();

  if (!hasRecovery) stages[0].rows[0].issues.push('No parachute or other way to bring it down.');
  return stages;
}
