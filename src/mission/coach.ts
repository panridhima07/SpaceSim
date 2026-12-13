// Flight coach for hand flying: one short line that says what a first-time pilot should do now.
// Pure logic, no DOM. The control names are the ones on the flight deck (pilotControls.ts):
// Nose down / Nose up, Left / Right, Airflow, Retrograde, the throttle lever and the Autopilot chip.

export type CoachTone = 'info' | 'do' | 'warn' | 'good';

export interface CoachAdvice {
  id: string;
  text: string;
  tone: CoachTone;
}

export interface CoachInput {
  /** False while counting down on the pad. */
  launched: boolean;
  secondsToLiftoff: number | null;
  ended: boolean;
  /** The player has control (false = the autopilot is flying). */
  manual: boolean;
  hold: 'attitude' | 'prograde' | 'retrograde';
  /** m */
  altitude: number;
  /** m/s */
  speed: number;
  /** m/s, positive up. */
  verticalSpeed: number;
  /** m altitude, null when unknown. */
  apoapsis: number | null;
  /** m altitude, null when unknown. */
  periapsis: number | null;
  /** Degrees from straight up. */
  noseTiltDeg: number;
  airflow: 'ok' | 'warn' | 'danger';
  /** Dynamic pressure, Pa. */
  q: number;
  thrusting: boolean;
  /** m */
  targetPeriapsis: number;
  /** m */
  targetApoapsis: number;
}

/** Periapsis (m) from which the flight counts as an orbit: 95% of the target, capped at 120 km, never under 80 km. */
const ORBIT_FLOOR = 80e3;
const ORBIT_CAP = 120e3;
const ORBIT_FRACTION = 0.95;

/**
 * Altitude as words: whole km below 1,000 km, nearest 10 km above (so the sentence changes about once a
 * second in normal flight), thousands separator from 4 digits up.
 */
function km(m: number): string {
  const v = m / 1000;
  const r = Math.abs(v) < 1000 ? Math.round(v) : Math.round(v / 10) * 10;
  const n = r === 0 ? 0 : r;
  const body = Math.abs(n) >= 1000 ? Math.abs(n).toLocaleString('en-US') : String(Math.abs(n));
  return `${n < 0 ? '-' : ''}${body} km`;
}

const kmOrNull = (m: number | null): string | null => (m === null ? null : km(m));

/** The periapsis, m, at which the coach says the rocket is in orbit. */
export function orbitPeriapsis(targetPeriapsis: number): number {
  return Math.max(ORBIT_FLOOR, Math.min(targetPeriapsis, ORBIT_CAP) * ORBIT_FRACTION);
}

export function coachAdvice(i: CoachInput): CoachAdvice {
  if (i.ended) {
    return { id: 'ended', tone: 'good', text: 'Flight over. The report below shows how it went.' };
  }
  if (!i.launched) {
    const n = i.secondsToLiftoff;
    const lead = n !== null && n > 0.5 ? `Liftoff in ${Math.ceil(n)} s. ` : '';
    return { id: 'countdown', tone: 'info', text: `${lead}Nothing to do yet: the rocket leaves the pad by itself.` };
  }
  if (!i.manual) {
    return {
      id: 'auto',
      tone: 'info',
      text: 'Autopilot is flying. Tap the Autopilot chip at the top to take over, or watch how it turns.',
    };
  }
  if (i.airflow === 'danger') {
    return {
      id: 'airflow-danger',
      tone: 'warn',
      text: 'Too far off the airflow: the rocket can break up. Press Airflow now.',
    };
  }
  if (i.airflow === 'warn') {
    return {
      id: 'airflow-warn',
      tone: 'warn',
      text: 'Nose is drifting off the airflow. Press Airflow or steer back gently.',
    };
  }
  if (i.periapsis !== null && i.periapsis >= orbitPeriapsis(i.targetPeriapsis)) {
    if (!i.thrusting) {
      return { id: 'orbit', tone: 'good', text: 'You are in orbit. The engines are off, so the flight can finish.' };
    }
    const far = i.targetApoapsis > i.targetPeriapsis * 1.5 && (i.apoapsis === null || i.apoapsis < i.targetApoapsis * 0.95);
    return {
      id: 'orbit',
      tone: 'good',
      text: far
        ? `You are in orbit. Burn along the horizon until Apoapsis reaches ${km(i.targetApoapsis)}${i.apoapsis === null ? '' : ` (now ${km(i.apoapsis)})`}, then close the throttle.`
        : 'You are in orbit. Close the throttle: anything more only raises the far side.',
    };
  }
  if (i.verticalSpeed < -50 && i.altitude < 100e3 && (i.periapsis ?? -1) < 80e3 && i.speed < 7000) {
    return {
      id: 'falling',
      tone: 'warn',
      text: 'Falling back into the air. Nose up and full throttle if any fuel is left.',
    };
  }
  if (i.altitude < 1000 || i.speed < 80) {
    return { id: 'climb', tone: 'do', text: 'Climb straight up. Do not steer yet.' };
  }
  if (i.altitude < 12e3 && i.noseTiltDeg < 3) {
    return {
      id: 'pitch-over',
      tone: 'do',
      text: 'Start the turn: hold Nose down for about a second, then press Airflow so the nose follows the path.',
    };
  }
  if (i.q > 15_000) {
    return {
      id: 'max-q',
      tone: 'info',
      text: 'Thickest air. Keep Airflow on and hands off the arrows until it thins.',
    };
  }
  if (i.altitude < 70e3) {
    if (i.hold !== 'prograde') {
      return {
        id: 'press-airflow',
        tone: 'do',
        text: 'Nose is tipped. Press Airflow so it follows the path while the rocket turns by itself.',
      };
    }
    const ap = kmOrNull(i.apoapsis);
    return {
      id: 'gravity-turn',
      tone: 'info',
      text: `Let the rocket lean over by itself. ${ap === null ? 'Watch Apoapsis climb.' : `Apoapsis is ${ap} and climbing.`}`,
    };
  }
  if (i.apoapsis === null || i.apoapsis < i.targetPeriapsis * 0.9) {
    const now = i.apoapsis === null ? '' : ` Now ${km(i.apoapsis)}.`;
    return {
      id: 'raise-apoapsis',
      tone: 'do',
      text: `Air is thin, steer freely. Keep the nose about 20 degrees above the horizon until Apoapsis reaches ${km(i.targetPeriapsis)}.${now}`,
    };
  }
  const pe = kmOrNull(i.periapsis);
  return {
    id: 'circularise',
    tone: 'do',
    text: `Apoapsis is high enough (${km(i.apoapsis)}). Lower the nose to the horizon and burn. ${
      pe === null ? 'Watch Periapsis rise.' : `Periapsis is ${pe}: get it above ${km(orbitPeriapsis(i.targetPeriapsis))}.`
    }`,
  };
}
