// The numbers behind the attitude ball: where the nose points against the horizon, and where the
// velocity points against the nose. Pure maths, no DOM. All vectors share one frame (the
// simulation's ECI axes), need not be unit length, and may be any length except zero.

export type Vec3 = readonly [number, number, number];

export interface NavballInput {
  /** The direction the nose points. */
  nose: Vec3;
  /** A vector fixed to the vehicle, perpendicular to the nose, that counts as "up" for roll (the belly side). */
  rollUp: Vec3;
  /** Local vertical, away from the planet. */
  up: Vec3;
  /** Local north (horizontal). East is worked out from it. */
  north: Vec3;
  /** Velocity to mark prograde and retrograde from; null or zero shows no markers. */
  velocity: Vec3 | null;
  /** The heading to report when the nose is straight up or down and has none. Default 0. */
  lastHeadingDeg?: number;
}

/** A direction as the ball shows it: compass heading, 0 = north, 90 = east, and pitch above the horizon. */
export interface NavballMarker {
  headingDeg: number;
  pitchDeg: number;
}

export interface NavballAttitude {
  /** Nose above the horizon, -90..90. */
  pitchDeg: number;
  /** Nose compass heading, 0..360. */
  headingDeg: number;
  /** Roll about the nose, -180..180; 0 when the roll-up vector points as far up as it can. */
  rollDeg: number;
  prograde: NavballMarker | null;
  retrograde: NavballMarker | null;
}

const RAD = 180 / Math.PI;
/** Below this horizontal share of a unit vector, its compass heading is not defined. */
const MIN_HORIZONTAL = 1e-6;

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const scaled = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const finite = (v: Vec3 | null | undefined): v is Vec3 => !!v && v.length === 3 && v.every((x) => Number.isFinite(x));

function unit(v: Vec3): Vec3 | null {
  const n = Math.hypot(v[0], v[1], v[2]);
  return n > 0 && Number.isFinite(n) ? [v[0] / n, v[1] / n, v[2] / n] : null;
}

/** Wrap degrees into [0, 360). */
export const wrap360 = (deg: number): number => ((deg % 360) + 360) % 360;
/** Wrap degrees into (-180, 180]. */
export const wrap180 = (deg: number): number => {
  const w = wrap360(deg);
  return w > 180 ? w - 360 : w;
};

/** Pitch and heading of a unit direction. Heading is null when the direction is vertical. */
function lookAngles(dir: Vec3, up: Vec3, east: Vec3, north: Vec3): { pitchDeg: number; headingDeg: number | null } {
  const pitchDeg = Math.asin(Math.max(-1, Math.min(1, dot(dir, up)))) * RAD;
  const e = dot(dir, east), n = dot(dir, north);
  return { pitchDeg, headingDeg: Math.hypot(e, n) > MIN_HORIZONTAL ? wrap360(Math.atan2(e, n) * RAD) : null };
}

const NONE: NavballAttitude = { pitchDeg: 0, headingDeg: 0, rollDeg: 0, prograde: null, retrograde: null };

/**
 * Attitude and velocity markers for the ball. Anything that is not a usable vector (not finite,
 * zero length) gives the neutral attitude with no markers, never an exception.
 */
export function navballAttitude(input: NavballInput): NavballAttitude {
  const { velocity } = input;
  const nose = finite(input.nose) ? unit(input.nose) : null;
  const up = finite(input.up) ? unit(input.up) : null;
  const northRaw = finite(input.north) ? input.north : null;
  if (!nose || !up || !northRaw) return { ...NONE };
  // Make north exactly horizontal, then east follows (east x north = up).
  const north = unit(minus(northRaw, scaled(up, dot(northRaw, up))));
  if (!north) return { ...NONE };
  const east = cross(north, up);

  const fallback = Number.isFinite(input.lastHeadingDeg) ? wrap360(input.lastHeadingDeg as number) : 0;
  const att = lookAngles(nose, up, east, north);
  const headingDeg = att.headingDeg ?? fallback;

  // Roll: the angle, about the nose, from "as far up as it can point" to the roll-up vector.
  // With the nose vertical there is no such direction; north stands in for it.
  const rollUp = finite(input.rollUp) ? unit(input.rollUp) : null;
  let rollDeg = 0;
  if (rollUp) {
    const refRaw = Math.abs(dot(nose, up)) < 1 - 1e-9 ? up : north;
    const ref = unit(minus(refRaw, scaled(nose, dot(refRaw, nose))));
    const belly = unit(minus(rollUp, scaled(nose, dot(rollUp, nose))));
    if (ref && belly) rollDeg = Math.atan2(dot(cross(ref, belly), nose), dot(ref, belly)) * RAD;
  }

  let prograde: NavballMarker | null = null;
  let retrograde: NavballMarker | null = null;
  const v = finite(velocity) ? unit(velocity) : null;
  if (v) {
    const p = lookAngles(v, up, east, north);
    const r = lookAngles(scaled(v, -1), up, east, north);
    prograde = { headingDeg: p.headingDeg ?? headingDeg, pitchDeg: p.pitchDeg };
    retrograde = { headingDeg: r.headingDeg ?? headingDeg, pitchDeg: r.pitchDeg };
  }
  return { pitchDeg: att.pitchDeg, headingDeg, rollDeg, prograde, retrograde };
}
