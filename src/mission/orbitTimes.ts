// Time to apoapsis / periapsis and orbital period from an inertial state vector (Kepler's equation).

import type { Vec3 } from '../types';

export interface OrbitTimes {
  /** Seconds until the next apoapsis; null for open or circular orbits. */
  timeToApoapsisS: number | null;
  /** Seconds until the next periapsis; null for circular orbits and for outbound open orbits. */
  timeToPeriapsisS: number | null;
  /** Orbital period; null for open orbits. */
  periodS: number | null;
}

const TWO_PI = 2 * Math.PI;
const CIRCULAR_E = 1e-6;

/**
 * r in metres and v in m/s, both in the same inertial frame, mu in m^3/s^2.
 * Elliptic orbits give all three values (times null when circular). A hyperbola gives only the
 * time to periapsis, and only while inbound. Non-finite input gives all null.
 */
export function orbitTimes(r: Vec3, v: Vec3, mu: number): OrbitTimes {
  const rx = r[0], ry = r[1], rz = r[2];
  const vx = v[0], vy = v[1], vz = v[2];
  const rMag = Math.sqrt(rx * rx + ry * ry + rz * rz);
  const v2 = vx * vx + vy * vy + vz * vz;
  const rv = rx * vx + ry * vy + rz * vz;
  if (!Number.isFinite(rMag) || !Number.isFinite(v2) || !Number.isFinite(rv) || !(mu > 0) || !(rMag > 0)) {
    return { timeToApoapsisS: null, timeToPeriapsisS: null, periodS: null };
  }

  const energy = v2 / 2 - mu / rMag;
  // Eccentricity vector.
  const k = v2 - mu / rMag;
  const ex = (k * rx - rv * vx) / mu;
  const ey = (k * ry - rv * vy) / mu;
  const ez = (k * rz - rv * vz) / mu;
  const e = Math.sqrt(ex * ex + ey * ey + ez * ez);

  // Parabolic and hyperbolic: no apoapsis, no period.
  if (energy >= -1e-9 * (mu / rMag)) {
    if (energy <= 0 || !(rv < 0) || !(e > 1)) {
      return { timeToApoapsisS: null, timeToPeriapsisS: null, periodS: null };
    }
    const a = mu / (2 * energy); // positive semi-major axis magnitude
    const n = Math.sqrt(mu / (a * a * a));
    const sinhF = rv / (e * Math.sqrt(mu * a));
    const F = Math.log(sinhF + Math.sqrt(sinhF * sinhF + 1));
    const mh = e * sinhF - F;
    const t = -mh / n;
    return {
      timeToApoapsisS: null,
      timeToPeriapsisS: Number.isFinite(t) && t >= 0 ? t : null,
      periodS: null,
    };
  }

  const a = -mu / (2 * energy);
  const n = Math.sqrt(mu / (a * a * a));
  const period = TWO_PI / n;
  if (!Number.isFinite(period)) {
    return { timeToApoapsisS: null, timeToPeriapsisS: null, periodS: null };
  }
  if (e < CIRCULAR_E) {
    return { timeToApoapsisS: null, timeToPeriapsisS: null, periodS: period };
  }

  const eCosE = 1 - rMag / a;
  const eSinE = rv / Math.sqrt(mu * a);
  const E = Math.atan2(eSinE, eCosE);
  const M = E - e * Math.sin(E);

  let toPeri = (-M) % TWO_PI;
  if (toPeri < 0) toPeri += TWO_PI;
  let toApo = (Math.PI - M) % TWO_PI;
  if (toApo < 0) toApo += TWO_PI;
  // Rounding noise right at a node would otherwise read as a whole period.
  if (TWO_PI - toPeri < 1e-9) toPeri = 0;
  if (TWO_PI - toApo < 1e-9) toApo = 0;

  return {
    timeToApoapsisS: toApo / n,
    timeToPeriapsisS: toPeri / n,
    periodS: period,
  };
}
