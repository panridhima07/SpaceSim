// "What do I do next?" for someone building a rocket. Pure TypeScript, no DOM.
// Reuses the app's own stability and thrust-to-weight figures; no physics is written here.

import type { InnerTube } from '../types';
import { findMotor } from '../ork/motors';
import { aeroProps } from '../physics/aero';
import { liftoffStats } from '../physics/liftoff';
import { massProps } from '../physics/massprops';
import { aftRadiusOf, foreRadiusOf, toRocketModel, type Design } from './design';
import type { PartCategory } from './parts';

export type StepId =
  | 'add-nose'
  | 'add-body'
  | 'add-fins'
  | 'add-motor'
  | 'add-recovery'
  | 'fix-fit'
  | 'fix-stability'
  | 'fix-thrust'
  | 'ready';

export interface NextStep {
  id: StepId;
  /** An instruction, at most 8 words. */
  title: string;
  /** One sentence of reason. */
  why: string;
  /** Palette category to open for this step; null when the step is not about adding a part. */
  category: PartCategory | null;
  /** The part to show the user (the offending one for a fix); null when there is none. */
  partId: string | null;
  /** Progress steps already complete. */
  done: StepId[];
  total: number;
}

/** Stability margin (body widths) below which the flaw report calls the rocket unstable. src/app/main.ts:425 */
export const MIN_STABILITY_CAL = 1;
/** Stability margin above which the flaw report calls it overstable. src/app/main.ts:453 */
export const MAX_STABILITY_CAL = 3;
/** Thrust-to-weight over the first half second the flaw report wants. src/app/main.ts:126 (TWR_TARGET) */
export const MIN_TWR = 5;
/** Launch rail length the app starts with, metres. src/app/ui.ts:476 */
const DEFAULT_RAIL_M = 1;
/** Radial tolerance for "same width" at a joint, metres. src/builder/snap.ts:47 */
const JOINT_TOLERANCE_M = 0.0006;

const PROGRESS_LABELS: { id: StepId; label: string }[] = [
  { id: 'add-nose', label: 'Nose cone' },
  { id: 'add-body', label: 'Body tube' },
  { id: 'add-fins', label: 'Fins' },
  { id: 'add-motor', label: 'Engine' },
  { id: 'add-recovery', label: 'Parachute' },
  { id: 'ready', label: 'Ready to fly' },
];

type Fix = { id: 'fix-fit' | 'fix-stability' | 'fix-thrust'; why: string; partId: string | null; title: string };

interface Analysis {
  hasNose: boolean;
  hasBody: boolean;
  hasFins: boolean;
  hasMotor: boolean;
  hasRecovery: boolean;
  finsId: string | null;
  mountId: string | null;
  /** Motor mounts that carry an engine; a cluster on one mount is still one mount. */
  motorMounts: number;
  fix: Fix | null;
}

const EMPTY: Analysis = {
  hasNose: false, hasBody: false, hasFins: false, hasMotor: false, hasRecovery: false,
  finsId: null, mountId: null, motorMounts: 0, fix: null,
};

function ratio(n: number): string {
  return n.toFixed(1);
}

const analysisCache = new WeakMap<Design, Analysis>();

/** Memoised per design object, so nextStep() and buildProgress() compute once. */
function analyze(design: Design): Analysis {
  if (design !== null && typeof design === 'object') {
    let a = analysisCache.get(design);
    if (!a) {
      a = computeAnalysis(design);
      analysisCache.set(design, a);
    }
    return a;
  }
  return computeAnalysis(design);
}

function computeAnalysis(design: Design): Analysis {
  try {
    const stack = Array.isArray(design?.stack) ? design.stack : [];
    const a: Analysis = { ...EMPTY };
    let mount: InnerTube | null = null;
    for (const node of stack) {
      const kind = node?.part?.kind;
      if (kind === 'nosecone') a.hasNose = true;
      if (kind === 'bodytube') a.hasBody = true;
      for (const ch of Array.isArray(node?.children) ? node.children : []) {
        const c = ch?.part;
        if (!c) continue;
        if (c.kind === 'finset') {
          a.hasFins = true;
          a.finsId ??= ch.id;
        } else if (c.kind === 'innertube' && c.isMotorMount) {
          a.mountId ??= ch.id;
          if (c.motor) {
            a.motorMounts++;
            a.hasMotor = true;
            mount ??= c;
          }
        } else if (c.kind === 'parachute') {
          a.hasRecovery = true;
        }
      }
    }
    if (!(a.hasNose && a.hasBody && a.hasFins && a.hasMotor && a.hasRecovery)) return a;

    a.fix = findFix(design, a, mount);
    return a;
  } catch {
    return { ...EMPTY };
  }
}

function findFix(design: Design, a: Analysis, mount: InnerTube | null): Fix | null {
  // Joints whose widths differ. The offending part is the one below the joint.
  for (let i = 1; i < design.stack.length; i++) {
    const prev = design.stack[i - 1].part;
    const next = design.stack[i].part;
    if (next.kind === 'nosecone') continue;
    const gap = Math.abs(aftRadiusOf(prev) - foreRadiusOf(next));
    if (Number.isFinite(gap) && gap > JOINT_TOLERANCE_M) {
      return {
        id: 'fix-fit',
        title: 'Match the widths at one joint',
        why: `"${next.name}" is a different width from the part above it, so resize one or add an adapter.`,
        partId: design.stack[i].id,
      };
    }
  }

  let rocket;
  let motor = null;
  try {
    rocket = toRocketModel(design);
    motor = mount?.motor ? findMotor(mount.motor) : null;
  } catch {
    return null;
  }

  // Stability, in body widths, the way refreshRocketInfo in src/app/main.ts computes it.
  try {
    const mp = massProps(rocket, motor, 0);
    const ap = aeroProps(rocket, 0.1, mp.cgX);
    const cal = (ap.cpX - mp.cgX) / (2 * rocket.maxRadius);
    if (rocket.maxRadius > 0 && Number.isFinite(cal)) {
      if (cal < MIN_STABILITY_CAL) {
        return {
          id: 'fix-stability',
          title: 'Add or enlarge fins, or add nose weight',
          why: `Its stability margin is ${ratio(cal)} body widths and it needs at least ${MIN_STABILITY_CAL}, or it will tumble.`,
          partId: a.finsId,
        };
      }
      if (cal > MAX_STABILITY_CAL) {
        return {
          id: 'fix-stability',
          title: 'Shrink the fins, it is over-stable',
          why: `Its stability margin is ${ratio(cal)} body widths and over ${MAX_STABILITY_CAL} it will weathercock, turning hard into the wind.`,
          partId: a.finsId,
        };
      }
    }
  } catch {
    /* skip this check */
  }

  // Thrust-to-weight. A staged rocket or one with several loaded mounts needs engines this module cannot resolve, so skip it.
  try {
    // With several loaded mounts only the first is resolved here, so skip rather than guess.
    if (motor && a.motorMounts <= 1 && !(rocket.stages && rocket.stages.length > 1)) {
      const lift = liftoffStats(rocket, motor, DEFAULT_RAIL_M);
      if (Number.isFinite(lift.twr) && lift.twr < MIN_TWR) {
        return {
          id: 'fix-thrust',
          title: 'Pick a stronger engine or make it lighter',
          why: `The engine pushes ${ratio(lift.twr)} times the rocket's weight and it should push at least ${MIN_TWR}.`,
          partId: a.mountId,
        };
      }
    }
  } catch {
    /* skip this check */
  }
  return null;
}

function doneIds(a: Analysis): StepId[] {
  const done: StepId[] = [];
  if (a.hasNose) done.push('add-nose');
  if (a.hasBody) done.push('add-body');
  if (a.hasFins) done.push('add-fins');
  if (a.hasMotor) done.push('add-motor');
  if (a.hasRecovery) done.push('add-recovery');
  if (done.length === 5 && !a.fix) done.push('ready');
  return done;
}

/** One entry per step dot: the five parts, then a final "ready to fly" check. */
export function buildProgress(design: Design): { id: StepId; label: string; done: boolean }[] {
  const done = new Set(doneIds(analyze(design)));
  return PROGRESS_LABELS.map((p) => ({ ...p, done: done.has(p.id) }));
}

/** The single next thing to do. Never throws. */
export function nextStep(design: Design): NextStep {
  const a = analyze(design);
  const done = doneIds(a);
  const total = PROGRESS_LABELS.length;
  const make = (id: StepId, title: string, why: string, category: PartCategory | null, partId: string | null = null): NextStep =>
    ({ id, title, why, category, partId, done, total });

  if (!a.hasNose) return make('add-nose', 'Add a nose cone', 'The nose cone is the pointed tip that lets the rocket slip through the air.', 'nose');
  if (!a.hasBody) return make('add-body', 'Add a body tube', 'The body holds the engine, the parachute and the fins.', 'tube');
  if (!a.hasFins) return make('add-fins', 'Add fins to keep it flying straight', 'Without fins the rocket tumbles instead of climbing.', 'fins');
  if (!a.hasMotor) return make('add-motor', 'Add an engine', 'The engine is what pushes the rocket up.', 'motor');
  if (!a.hasRecovery) return make('add-recovery', 'Add a parachute or streamer', 'Without one the rocket comes down hard.', 'recovery');
  if (a.fix) {
    const cat: PartCategory | null = a.fix.id === 'fix-stability' ? 'fins' : a.fix.id === 'fix-thrust' ? 'motor' : null;
    return make(a.fix.id, a.fix.title, a.fix.why, cat, a.fix.partId);
  }
  return make('ready', 'Ready to fly. Press Launch.', 'It has every part and should fly straight.', null);
}
