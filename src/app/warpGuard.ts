// Time-warp limits for hand flying: the warp drops by itself before something that needs the
// pilot's attention. Pure, so the rules can be tested without a simulator.

export interface WarpGuardInput {
  /** Height above the ground, m. */
  altitude: number;
  /** Climb rate, m/s; negative when coming down. */
  verticalSpeed: number;
  engineBurning: boolean;
  /** Simulated seconds to the predicted burnout, when known. */
  secondsToBurnout?: number | null;
  /** Simulated seconds to apogee, when known. */
  secondsToApogee?: number | null;
  /** A parachute is still packed and can be opened on the way down. */
  chuteToDeploy: boolean;
  /** An arrow (or any steering input) is held right now. */
  steering: boolean;
}

export interface WarpLimit {
  /** The highest warp factor allowed; never below 1. Infinity when nothing limits it. */
  max: number;
  /** Short reason for the limit, or null when there is none. */
  reason: string | null;
}

/** Height above ground at which the parachute is expected to be opened, m. */
export const CHUTE_HEIGHT = 300;
/** Real seconds the pilot must have left when coming down toward the chute height or the ground. */
export const MIN_REAL_SECONDS = 4;
/** Within this many simulated seconds of burnout or apogee the warp is held to MOMENT_WARP. */
export const MOMENT_WINDOW = 5;
export const BURN_WARP = 2;
export const MOMENT_WARP = 4;

const known = (v: number | null | undefined): v is number => v !== null && v !== undefined;

export function maxSafeWarp(input: WarpGuardInput): WarpLimit {
  const { altitude, verticalSpeed, secondsToBurnout, secondsToApogee } = input;
  if (!Number.isFinite(altitude) || !Number.isFinite(verticalSpeed)) return { max: 1, reason: 'unclear flight data' };
  if ((known(secondsToBurnout) && Number.isNaN(secondsToBurnout))
    || (known(secondsToApogee) && Number.isNaN(secondsToApogee))) {
    return { max: 1, reason: 'unclear flight data' };
  }

  if (input.steering) return { max: 1, reason: 'steering' };

  let best: WarpLimit = { max: Infinity, reason: null };
  const cap = (max: number, reason: string): void => {
    const m = Math.max(1, max);
    if (m < best.max) best = { max: m, reason };
  };

  if (input.engineBurning) cap(BURN_WARP, 'engine burning');
  if (known(secondsToBurnout) && secondsToBurnout >= 0 && secondsToBurnout <= MOMENT_WINDOW) {
    cap(MOMENT_WARP, 'burnout soon');
  }
  if (known(secondsToApogee) && secondsToApogee >= 0 && secondsToApogee <= MOMENT_WINDOW) {
    cap(MOMENT_WARP, 'apogee soon');
  }

  if (verticalSpeed < 0) {
    const floor = input.chuteToDeploy ? CHUTE_HEIGHT : 0;
    const above = altitude - floor;
    const reason = input.chuteToDeploy ? 'chute height soon' : 'landing soon';
    if (above <= 0) cap(1, reason);
    else cap(above / -verticalSpeed / MIN_REAL_SECONDS, reason);
  }

  return best;
}
