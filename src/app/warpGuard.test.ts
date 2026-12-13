import { describe, expect, it } from 'vitest';
import { maxSafeWarp, type WarpGuardInput } from './warpGuard';

const calm: WarpGuardInput = {
  altitude: 2000, verticalSpeed: 10, engineBurning: false, chuteToDeploy: true, steering: false,
};
const g = (over: Partial<WarpGuardInput>): ReturnType<typeof maxSafeWarp> => maxSafeWarp({ ...calm, ...over });

describe('maxSafeWarp', () => {
  it('allows anything when nothing is happening', () => {
    expect(g({})).toEqual({ max: Infinity, reason: null });
  });

  it('holds 1x while steering, even over other limits', () => {
    expect(g({ steering: true })).toEqual({ max: 1, reason: 'steering' });
    expect(g({ steering: true, engineBurning: true }).max).toBe(1);
  });

  it('holds 2x while an engine burns', () => {
    expect(g({ engineBurning: true })).toEqual({ max: 2, reason: 'engine burning' });
  });

  it('holds 4x within 5 s of burnout, boundary included', () => {
    expect(g({ secondsToBurnout: 5 })).toEqual({ max: 4, reason: 'burnout soon' });
    expect(g({ secondsToBurnout: 0 }).max).toBe(4);
    expect(g({ secondsToBurnout: 5.01 }).max).toBe(Infinity);
    expect(g({ secondsToBurnout: -1 }).max).toBe(Infinity);
    expect(g({ secondsToBurnout: null }).max).toBe(Infinity);
  });

  it('holds 4x within 5 s of apogee, boundary included', () => {
    expect(g({ secondsToApogee: 5 })).toEqual({ max: 4, reason: 'apogee soon' });
    expect(g({ secondsToApogee: 5.01 }).max).toBe(Infinity);
    expect(g({ secondsToApogee: undefined }).max).toBe(Infinity);
  });

  it('takes the tightest limit: burning beats burnout soon', () => {
    expect(g({ engineBurning: true, secondsToBurnout: 3 })).toEqual({ max: 2, reason: 'engine burning' });
  });

  it('leaves 4 real seconds before the chute height when coming down', () => {
    // 400 m above 300 m at 50 m/s: 8 s of sim time, so up to 2x leaves 4 real seconds.
    expect(g({ altitude: 700, verticalSpeed: -50 })).toEqual({ max: 2, reason: 'chute height soon' });
    // 4 s to go: only 1x leaves 4 real seconds.
    expect(g({ altitude: 500, verticalSpeed: -50 }).max).toBe(1);
    // Plenty of height: 5000-300 m at 20 m/s is 235 s, so 58.75x.
    expect(g({ altitude: 5000, verticalSpeed: -20 }).max).toBeCloseTo(58.75);
  });

  it('is at 1x once at or under the chute height with the chute still packed', () => {
    expect(g({ altitude: 300, verticalSpeed: -20 }).max).toBe(1);
    expect(g({ altitude: 100, verticalSpeed: -20 }).max).toBe(1);
  });

  it('aims at the ground when no chute is left to open', () => {
    expect(g({ altitude: 400, verticalSpeed: -50, chuteToDeploy: false })).toEqual({ max: 2, reason: 'landing soon' });
    expect(g({ altitude: 100, verticalSpeed: -50, chuteToDeploy: false }).max).toBe(1);
    expect(g({ altitude: 0, verticalSpeed: -5, chuteToDeploy: false }).max).toBe(1);
  });

  it('does not limit a climb by height', () => {
    expect(g({ altitude: 10, verticalSpeed: 0 }).max).toBe(Infinity);
    expect(g({ altitude: 10, verticalSpeed: 30 }).max).toBe(Infinity);
  });

  it('never goes below 1', () => {
    const lows = [
      g({ altitude: 301, verticalSpeed: -500 }),
      g({ altitude: -5, verticalSpeed: -1, chuteToDeploy: false }),
      g({ steering: true }),
    ];
    for (const l of lows) expect(l.max).toBeGreaterThanOrEqual(1);
  });

  it.each([
    { altitude: NaN }, { altitude: Infinity }, { verticalSpeed: NaN }, { verticalSpeed: -Infinity },
    { secondsToBurnout: NaN }, { secondsToApogee: NaN },
  ])('gives 1 for non-finite input %o', (over) => {
    expect(g(over).max).toBe(1);
  });
});
