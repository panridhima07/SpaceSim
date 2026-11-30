// Ready-made starter rockets. Every template is an ordinary editable Design assembled from the
// part catalogue with the builder's own add functions, so a beginner can open one, fly it, and
// then change any part. A template whose catalogue parts are missing is left out of the list.

import {
  addExternalPart,
  addInternalPart,
  createEmptyDesign,
  updatePart,
  type Design,
  type ExternalComponent,
  type InternalComponent,
} from './design';
import { findPreset, type AnchorMode } from './parts';

export interface RocketTemplate {
  id: string;
  name: string;
  blurb: string;
  level: 'first' | 'next' | 'advanced';
  build(): Design;
}

/** One internal part: catalogue id, then optionally where it sits on its parent. */
type ChildSpec = [presetId: string, anchor?: AnchorMode, offset?: number];

/** One external part of the stack, fore to aft, with the parts attached to it. */
interface StackSpec {
  part: string;
  children?: ChildSpec[];
}

interface TemplateSpec {
  id: string;
  name: string;
  blurb: string;
  level: RocketTemplate['level'];
  stack: StackSpec[];
  /** Motor ejection delay in seconds, when the catalogue mount's stock delay does not suit the rocket. */
  ejectionDelay?: number;
}

function specPresetIds(spec: TemplateSpec): string[] {
  return spec.stack.flatMap((s) => [s.part, ...(s.children ?? []).map((c) => c[0])]);
}

/** Build the design, or null if any catalogue part is missing. */
function assemble(spec: TemplateSpec): Design | null {
  let design = createEmptyDesign(spec.name);
  for (const node of spec.stack) {
    const preset = findPreset(node.part);
    if (!preset) return null;
    const added = addExternalPart(design, preset.create() as ExternalComponent);
    design = added.design;
    for (const [childId, anchor, offset] of node.children ?? []) {
      const child = findPreset(childId);
      if (!child) return null;
      const res = addInternalPart(
        design,
        added.id,
        child.create() as InternalComponent,
        anchor ?? child.defaultAnchor,
        offset ?? child.defaultOffset,
      );
      if (!res) return null;
      design = res.design;
    }
  }
  if (spec.ejectionDelay !== undefined) {
    // The catalogue mount names a stock delay; a fast rocket coasts longer, so the chute waits.
    for (const node of design.stack) {
      for (const ch of node.children) {
        if (ch.part.kind === 'innertube' && ch.part.isMotorMount && ch.part.motor) {
          design = updatePart(design, ch.id, {
            part: { motor: { ...ch.part.motor, delay: spec.ejectionDelay } } as Partial<InternalComponent>,
          });
        }
      }
    }
  }
  return design;
}

const SPECS: TemplateSpec[] = [
  {
    id: 'first-rocket',
    name: 'First rocket',
    blurb: 'The simplest model rocket: a small engine and a parachute, flying gently to about 90 m.',
    level: 'first',
    stack: [
      { part: 'nose-ogive-bt50' },
      {
        part: 'tube-bt50-240',
        children: [
          ['chute-30cm'],
          ['fins-trap-3-bt50'],
          ['mount-18mm-a8'],
        ],
      },
    ],
  },
  {
    id: 'higher-flyer',
    name: 'Higher flyer',
    blurb: 'The same small rocket with a stronger C engine and a streamer, flying to about 370 m.',
    level: 'first',
    stack: [
      { part: 'nose-ogive-bt50' },
      {
        part: 'tube-bt50-240',
        children: [
          ['streamer-5x50'],
          ['fins-trap-3-bt50'],
          ['mount-18mm-c6'],
        ],
      },
    ],
  },
  {
    id: 'payload-carrier',
    name: 'Payload carrier',
    blurb: 'A wider payload bay carrying a 50 g payload on an E engine, flying to about 580 m.',
    level: 'next',
    stack: [
      { part: 'nose-ogive-bt50' },
      { part: 'trans-bt50-bt55' },
      {
        part: 'tube-bt55-300',
        children: [
          ['mass-camera-50g', 'top', 0.02],
          ['chute-60cm', 'top', 0.1],
          ['fins-swept-3-bt20'],
          ['mount-24mm-e12'],
        ],
      },
    ],
  },
  {
    id: 'sport-rocket',
    name: 'Sport rocket',
    blurb: 'A wide 41.6 mm rocket on a 24 mm E engine with four fins, flying to about 460 m.',
    level: 'next',
    stack: [
      { part: 'nose-ogive-bt60' },
      {
        part: 'tube-bt60-380',
        children: [
          ['chute-45cm'],
          ['fins-trap-4-bt55'],
          ['mount-24mm-e12'],
        ],
      },
    ],
  },
  {
    id: 'two-stage',
    name: 'Two-stage rocket',
    blurb: 'A booster with its own engine drops away and lights the sustainer, reaching about 410 m.',
    level: 'advanced',
    stack: [
      { part: 'nose-ogive-bt50' },
      {
        part: 'tube-bt50-240',
        children: [
          ['chute-30cm'],
          ['fins-trap-3-bt50'],
          ['mount-18mm-b6'],
        ],
      },
      { part: 'decoupler-bt50' },
      {
        part: 'tube-bt50-140',
        children: [
          ['fins-clipped-delta-3'],
          ['mount-18mm-c6'],
        ],
      },
    ],
  },
  {
    id: 'high-power',
    name: 'High-power rocket',
    blurb: 'A 57 mm fibreglass rocket on a 38 mm H engine with a big parachute, flying to about 1180 m.',
    level: 'advanced',
    stack: [
      { part: 'nose-ogive-54' },
      {
        part: 'tube-54-500',
        children: [
          ['chute-120cm', 'top', 0.1],
          ['mass-nose-weight-20g', 'top', 0],
          ['fins-hpr-4-fg'],
          ['mount-38mm-h125'],
        ],
      },
    ],
  },
  {
    id: 'speed-rocket',
    name: 'Speed rocket',
    blurb: 'A slim 18.7 mm rocket with a long nose and swept fins, built for speed and about 500 m.',
    level: 'advanced',
    ejectionDelay: 7,
    stack: [
      { part: 'nose-ogive-bt20' },
      {
        part: 'tube-bt20-180',
        children: [
          ['streamer-5x50'],
          ['mass-10g', 'top', 0],
          ['fins-swept-3-bt20'],
          ['mount-18mm-c6'],
        ],
      },
    ],
  },
];

/** Templates whose catalogue parts all exist today; the rest are left out. */
export const ROCKET_TEMPLATES: RocketTemplate[] = SPECS.filter((spec) =>
  specPresetIds(spec).every((id) => findPreset(id) !== undefined),
).map((spec) => ({
  id: spec.id,
  name: spec.name,
  blurb: spec.blurb,
  level: spec.level,
  build: (): Design => {
    const design = assemble(spec);
    // Unreachable: every id was checked above. A plain empty design beats throwing in the menu.
    return design ?? createEmptyDesign(spec.name);
  },
}));

/** A fresh design for the template with this id, or null if there is none. */
export function buildTemplate(id: string): Design | null {
  const template = ROCKET_TEMPLATES.find((t) => t.id === id);
  return template ? template.build() : null;
}
