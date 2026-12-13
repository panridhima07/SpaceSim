// Standard orbit burns for the burn planner. All burns are impulsive, made at an apsis and along
// the velocity, so each one is a vis-viva difference. Radii are altitude + R_EARTH.

import { MU_EARTH, R_EARTH } from '../types';

export type BurnAt = 'apoapsis' | 'periapsis' | 'now';
export type BurnDirection = 'prograde' | 'retrograde';

export interface PlannedBurn {
  id: 'circularise' | 'raise-apoapsis' | 'raise-periapsis' | 'deorbit';
  label: string;
  at: BurnAt;
  direction: BurnDirection;
  /** m/s, always >= 0 */
  dv: number;
  /** Seconds until the burn point; null if unknown. */
  timeToBurnS: number | null;
  /** m altitude after the burn */
  resultApoapsis: number;
  /** m altitude after the burn */
  resultPeriapsis: number;
}

export interface ManoeuvreInput {
  apoapsis: number | null;
  periapsis: number | null;
  timeToApoapsisS: number | null;
  timeToPeriapsisS: number | null;
  targetApoapsis?: number;
  targetPeriapsis?: number;
}

const MIN_SPACE_ALT = 80e3;
const DEORBIT_PERIAPSIS = 50e3;
const TOLERANCE = 5e3;

/** Speed at radius r on an orbit of semi-major axis a (vis-viva). */
export function visVivaSpeed(r: number, a: number, mu: number = MU_EARTH): number {
  return Math.sqrt(Math.max(0, mu * (2 / r - 1 / a)));
}

/** Two-burn Hohmann transfer between circular orbits of radius r1 and r2 (metres from the centre). */
export function hohmannDv(
  r1: number,
  r2: number,
  mu: number = MU_EARTH,
): { dv1: number; dv2: number; total: number; transferTimeS: number } {
  const at = (r1 + r2) / 2;
  const dv1 = Math.abs(visVivaSpeed(r1, at, mu) - Math.sqrt(mu / r1));
  const dv2 = Math.abs(Math.sqrt(mu / r2) - visVivaSpeed(r2, at, mu));
  return { dv1, dv2, total: dv1 + dv2, transferTimeS: Math.PI * Math.sqrt((at * at * at) / mu) };
}

function finiteOrNull(v: number | null | undefined): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export function planBurns(input: ManoeuvreInput): PlannedBurn[] {
  const apo = finiteOrNull(input.apoapsis);
  if (apo === null || apo < MIN_SPACE_ALT) return [];
  const peri = finiteOrNull(input.periapsis);
  if (peri === null) return [];
  const tApo = finiteOrNull(input.timeToApoapsisS);
  const tPeri = finiteOrNull(input.timeToPeriapsisS);

  const ra = apo + R_EARTH;
  const rp = Math.max(peri + R_EARTH, 1);
  const aCur = (ra + rp) / 2;
  const vApoCur = visVivaSpeed(ra, aCur);
  const burns: PlannedBurn[] = [];
  const push = (b: PlannedBurn): void => {
    if (Number.isFinite(b.dv) && b.dv >= 0) burns.push(b);
  };

  let circDv: number | null = null;
  if (peri < apo - TOLERANCE) {
    circDv = Math.max(0, Math.sqrt(MU_EARTH / ra) - vApoCur);
    push({
      id: 'circularise',
      label: 'Circularise at apoapsis',
      at: 'apoapsis',
      direction: 'prograde',
      dv: circDv,
      timeToBurnS: tApo,
      resultApoapsis: apo,
      resultPeriapsis: apo,
    });
  }

  const tp = input.targetPeriapsis;
  if (tp !== undefined && Number.isFinite(tp) && peri < tp - TOLERANCE && apo >= tp) {
    const aNew = (ra + tp + R_EARTH) / 2;
    const dv = Math.max(0, visVivaSpeed(ra, aNew) - vApoCur);
    if (circDv === null || Math.abs(dv - circDv) >= 1) {
      push({
        id: 'raise-periapsis',
        label: 'Raise periapsis at apoapsis',
        at: 'apoapsis',
        direction: 'prograde',
        dv,
        timeToBurnS: tApo,
        resultApoapsis: apo,
        resultPeriapsis: tp,
      });
    }
  }

  const ta = input.targetApoapsis;
  if (ta !== undefined && Number.isFinite(ta) && peri >= MIN_SPACE_ALT && apo < ta - TOLERANCE) {
    const aNew = (rp + ta + R_EARTH) / 2;
    const dv = Math.max(0, visVivaSpeed(rp, aNew) - visVivaSpeed(rp, aCur));
    push({
      id: 'raise-apoapsis',
      label: 'Raise apoapsis at periapsis',
      at: 'periapsis',
      direction: 'prograde',
      dv,
      timeToBurnS: tPeri,
      resultApoapsis: ta,
      resultPeriapsis: peri,
    });
  }

  if (peri >= MIN_SPACE_ALT) {
    const aNew = (ra + DEORBIT_PERIAPSIS + R_EARTH) / 2;
    push({
      id: 'deorbit',
      label: 'Deorbit at apoapsis',
      at: 'apoapsis',
      direction: 'retrograde',
      dv: Math.max(0, vApoCur - visVivaSpeed(ra, aNew)),
      timeToBurnS: tApo,
      resultApoapsis: apo,
      resultPeriapsis: DEORBIT_PERIAPSIS,
    });
  }

  return burns;
}
