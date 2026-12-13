// Predicted Kepler path from the current state with engines off. Pure math, frame-agnostic:
// everything is derived from r and v, so the result lives in whatever frame the inputs use.
import { MU_EARTH, R_EARTH } from '../types';

export type V3 = [number, number, number];

export interface PredictedPath {
  /** Points in the input frame (Earth-centred, metres), starting at the current position, forward in time. */
  points: V3[];
  /** True when the path is a whole orbit that never meets the surface (points end back at the start). */
  closed: boolean;
  /** Apoapsis point, or null (hyperbolic, or not on the drawn part). */
  apoapsis: V3 | null;
  /** Periapsis point; null when it lies below the surface or is not on the drawn part. */
  periapsis: V3 | null;
  apoapsisAltitude: number | null;
  periapsisAltitude: number | null;
  /** True for an unbound (parabolic / hyperbolic) path: the outgoing branch up to maxRadius or the surface. */
  escapes: boolean;
}

function empty(): PredictedPath {
  return { points: [], closed: false, apoapsis: null, periapsis: null, apoapsisAltitude: null, periapsisAltitude: null, escapes: false };
}

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): number => Math.hypot(a[0], a[1], a[2]);

export function predictPath(
  pos: V3,
  vel: V3,
  opts: { mu?: number; bodyRadius?: number; segments?: number; maxRadius?: number } = {},
): PredictedPath {
  const mu = opts.mu ?? MU_EARTH;
  const R = opts.bodyRadius ?? R_EARTH;
  const segments = Math.max(8, Math.floor(opts.segments ?? 180));

  for (let i = 0; i < 3; i++) {
    if (!Number.isFinite(pos[i]) || !Number.isFinite(vel[i])) return empty();
  }
  const r = norm(pos);
  if (!(r > 0)) return empty();
  const h = cross(pos, vel);
  const hMag = norm(h);
  if (!(hMag >= 1)) return empty();

  const v2 = dot(vel, vel);
  const rv = dot(pos, vel);
  const k = v2 - mu / r;
  const eVec: V3 = [(k * pos[0] - rv * vel[0]) / mu, (k * pos[1] - rv * vel[1]) / mu, (k * pos[2] - rv * vel[2]) / mu];
  const e = norm(eVec);
  if (!Number.isFinite(e)) return empty();
  const p = (hMag * hMag) / mu;
  if (!Number.isFinite(p) || !Number.isFinite(e)) return empty();

  const P: V3 = e < 1e-8 ? [pos[0] / r, pos[1] / r, pos[2] / r] : [eVec[0] / e, eVec[1] / e, eVec[2] / e];
  const hHat: V3 = [h[0] / hMag, h[1] / hMag, h[2] / hMag];
  const Q = cross(hHat, P);
  const nu0 = Math.atan2(dot(pos, Q), dot(pos, P));

  const radiusAt = (nu: number): number => p / (1 + e * Math.cos(nu));
  const pointAt = (nu: number): V3 => {
    const rr = radiusAt(nu);
    const c = Math.cos(nu) * rr;
    const s = Math.sin(nu) * rr;
    return [c * P[0] + s * Q[0], c * P[1] + s * Q[1], c * P[2] + s * Q[2]];
  };

  const rp = p / (1 + e);
  const points: V3[] = [];

  if (e >= 1) {
    // Unbound: outgoing branch from nu0 forward, uniform in true anomaly.
    if (r < R + 1 && rv <= 0) return empty();
    const nuInf = Math.acos(Math.max(-1, Math.min(1, -1 / e)));
    let nuEnd = nuInf - 1e-3;
    let hit = false;
    if (rp < R && nu0 < 0 && r >= R) {
      nuEnd = -Math.acos(Math.max(-1, Math.min(1, (p / R - 1) / e)));
      hit = true;
    } else {
      const maxR = Math.max(opts.maxRadius ?? 10 * R, r * 1.05);
      const c = (p / maxR - 1) / e;
      if (c >= -1 && c <= 1) nuEnd = Math.min(nuEnd, Math.acos(c));
    }
    if (!(nuEnd > nu0)) return empty();
    const escStep = (nuEnd - nu0) / segments;
    points.push([pos[0], pos[1], pos[2]]);
    for (let i = 1; i <= segments; i++) points.push(pointAt(i === segments ? nuEnd : nu0 + i * escStep));
    const periAhead = !hit && rp > R && nu0 <= 0 && nuEnd >= 0;
    return {
      points,
      closed: false,
      apoapsis: null,
      periapsis: periAhead ? pointAt(0) : null,
      apoapsisAltitude: null,
      periapsisAltitude: rp - R,
      escapes: true,
    };
  }

  const ra = p / (1 - e);
  const step = (2 * Math.PI) / segments;

  if (rp > R) {
    for (let i = 0; i < segments; i++) points.push(pointAt(nu0 + i * step));
    points.push([points[0][0], points[0][1], points[0][2]]);
    return {
      points,
      closed: true,
      apoapsis: pointAt(Math.PI),
      periapsis: pointAt(0),
      apoapsisAltitude: ra - R,
      periapsisAltitude: rp - R,
      escapes: false,
    };
  }

  // Path meets the surface.
  if (r < R + 1 && rv <= 0) return empty();

  points.push([pos[0], pos[1], pos[2]]);
  let prevNu = nu0;
  let prevR = r;
  let hit = false;
  for (let i = 1; i <= segments; i++) {
    const nu = nu0 + i * step;
    const rr = radiusAt(nu);
    if (rr < R && prevR >= R) {
      let lo = prevNu;
      let hi = nu;
      for (let j = 0; j < 40; j++) {
        const mid = 0.5 * (lo + hi);
        if (radiusAt(mid) >= R) lo = mid;
        else hi = mid;
      }
      points.push(pointAt(lo));
      hit = true;
      break;
    }
    points.push(pointAt(nu));
    prevNu = nu;
    prevR = rr;
  }
  if (!hit && points.length < 2) return empty();

  const apoAhead = rv >= 0;
  return {
    points,
    closed: false,
    apoapsis: apoAhead ? pointAt(Math.PI) : null,
    periapsis: null,
    apoapsisAltitude: apoAhead ? ra - R : null,
    periapsisAltitude: rp - R,
    escapes: false,
  };
}
