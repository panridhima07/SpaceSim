import { describe, it, expect } from 'vitest';
import { coachAdvice, orbitPeriapsis, type CoachInput } from './coach';

/** A rocket mid-climb at 30 km with nothing wrong, aiming for 170 km. */
const base: CoachInput = {
  launched: true,
  secondsToLiftoff: null,
  ended: false,
  manual: true,
  hold: 'prograde',
  altitude: 30e3,
  speed: 1200,
  verticalSpeed: 400,
  apoapsis: 60e3,
  periapsis: -4000e3,
  noseTiltDeg: 30,
  airflow: 'ok',
  q: 5000,
  thrusting: true,
  targetPeriapsis: 170e3,
  targetApoapsis: 170e3,
};
const at = (patch: Partial<CoachInput>): CoachInput => ({ ...base, ...patch });
const id = (patch: Partial<CoachInput>): string => coachAdvice(at(patch)).id;

describe('coachAdvice rules', () => {
  it('1 ended', () => {
    const a = coachAdvice(at({ ended: true }));
    expect(a.id).toBe('ended');
    expect(a.tone).toBe('good');
    expect(a.text).toBe('Flight over. The report below shows how it went.');
  });

  it('2 countdown, with and without a number', () => {
    const a = coachAdvice(at({ launched: false, secondsToLiftoff: 7.2 }));
    expect(a.id).toBe('countdown');
    expect(a.tone).toBe('info');
    expect(a.text).toBe('Liftoff in 8 s. Nothing to do yet: the rocket leaves the pad by itself.');
    expect(coachAdvice(at({ launched: false, secondsToLiftoff: null })).text).toBe(
      'Nothing to do yet: the rocket leaves the pad by itself.',
    );
    expect(coachAdvice(at({ launched: false, secondsToLiftoff: 0.3 })).text).not.toMatch(/Liftoff in/);
  });

  it('3 autopilot flying names the chip', () => {
    const a = coachAdvice(at({ manual: false }));
    expect(a.id).toBe('auto');
    expect(a.tone).toBe('info');
    expect(a.text).toContain('Autopilot chip');
  });

  it('4 airflow danger', () => {
    const a = coachAdvice(at({ airflow: 'danger' }));
    expect(a).toMatchObject({ id: 'airflow-danger', tone: 'warn' });
    expect(a.text).toContain('Press Airflow');
  });

  it('5 airflow warn', () => {
    expect(coachAdvice(at({ airflow: 'warn' }))).toMatchObject({ id: 'airflow-warn', tone: 'warn' });
  });

  it('6 orbit, while burning and not', () => {
    const burning = coachAdvice(at({ periapsis: 200e3, altitude: 200e3, apoapsis: 210e3 }));
    expect(burning).toMatchObject({ id: 'orbit', tone: 'good' });
    expect(burning.text).toContain('Close the throttle');
    const coasting = coachAdvice(at({ periapsis: 200e3, altitude: 200e3, thrusting: false }));
    expect(coasting.id).toBe('orbit');
    expect(coasting.text).not.toContain('Close the throttle');
  });

  it('6 orbit on a long ellipse keeps burning toward the far end', () => {
    const lvm3 = coachAdvice(at({
      periapsis: 170e3, apoapsis: 5000e3, altitude: 300e3, targetPeriapsis: 170e3, targetApoapsis: 36500e3,
    }));
    expect(lvm3.id).toBe('orbit');
    expect(lvm3.text).toContain('36,500 km');
    expect(lvm3.text).toContain('now 5,000 km');
    const reached = coachAdvice(at({
      periapsis: 170e3, apoapsis: 36500e3, altitude: 300e3, targetPeriapsis: 170e3, targetApoapsis: 36500e3,
    }));
    expect(reached.text).toContain('Close the throttle');
  });

  it('7 falling back', () => {
    const a = coachAdvice(at({ verticalSpeed: -120, altitude: 60e3, speed: 900 }));
    expect(a).toMatchObject({ id: 'falling', tone: 'warn' });
  });

  it('8 climb straight up, low or slow', () => {
    expect(id({ altitude: 500, speed: 300 })).toBe('climb');
    expect(id({ altitude: 5000, speed: 40 })).toBe('climb');
    expect(coachAdvice(at({ altitude: 10, speed: 5 })).tone).toBe('do');
  });

  it('9 pitch over names Nose down and Airflow', () => {
    const a = coachAdvice(at({ altitude: 3000, speed: 200, noseTiltDeg: 1 }));
    expect(a).toMatchObject({ id: 'pitch-over', tone: 'do' });
    expect(a.text).toContain('Nose down');
    expect(a.text).toContain('Airflow');
  });

  it('10 thickest air', () => {
    expect(id({ altitude: 14e3, q: 30_000 })).toBe('max-q');
  });

  it('press Airflow when the turn is started but the nose is not following the path', () => {
    expect(id({ hold: 'attitude', altitude: 20e3 })).toBe('press-airflow');
    expect(id({ hold: 'retrograde', altitude: 20e3 })).toBe('press-airflow');
  });

  it('11 let it lean over', () => {
    expect(id({ hold: 'prograde', altitude: 40e3 })).toBe('gravity-turn');
  });

  it('12 raise apoapsis names the target', () => {
    const a = coachAdvice(at({ altitude: 90e3, apoapsis: 90e3, speed: 3000, periapsis: -3000e3 }));
    expect(a).toMatchObject({ id: 'raise-apoapsis', tone: 'do' });
    expect(a.text).toContain('170 km');
    expect(a.text).toContain('Now 90 km.');
  });

  it('13 circularise', () => {
    const a = coachAdvice(at({ altitude: 150e3, apoapsis: 170e3, speed: 5000, periapsis: -1000e3, verticalSpeed: 20 }));
    expect(a).toMatchObject({ id: 'circularise', tone: 'do' });
    expect(a.text).toBe(
      'Apoapsis is high enough (170 km). Lower the nose to the horizon and burn. Periapsis is -1,000 km: get it above 114 km.',
    );
  });

  it('uses the mission target in the apoapsis advice', () => {
    const a = coachAdvice(at({ altitude: 90e3, apoapsis: 100e3, targetPeriapsis: 529e3, targetApoapsis: 529e3 }));
    expect(a.text).toContain('529 km');
  });
});

describe('coachAdvice priority', () => {
  const lowAndOk = { altitude: 200, speed: 20 };
  it('ended beats everything', () => {
    expect(id({ ended: true, launched: false, manual: false, airflow: 'danger', ...lowAndOk })).toBe('ended');
  });
  it('countdown beats autopilot and airflow', () => {
    expect(id({ launched: false, manual: false, airflow: 'danger' })).toBe('countdown');
  });
  it('autopilot beats airflow warnings and climb', () => {
    expect(id({ manual: false, airflow: 'danger', ...lowAndOk })).toBe('auto');
  });
  it('airflow danger beats climb, and beats warn', () => {
    expect(id({ airflow: 'danger', ...lowAndOk })).toBe('airflow-danger');
  });
  it('airflow warn beats orbit and falling', () => {
    expect(id({ airflow: 'warn', periapsis: 300e3 })).toBe('airflow-warn');
    expect(id({ airflow: 'warn', verticalSpeed: -300 })).toBe('airflow-warn');
  });
  it('orbit beats falling and climb', () => {
    expect(id({ periapsis: 300e3, verticalSpeed: -300, altitude: 90e3 })).toBe('orbit');
    expect(id({ periapsis: 300e3, ...lowAndOk })).toBe('orbit');
  });
  it('falling beats climb', () => {
    expect(id({ verticalSpeed: -300, altitude: 500, speed: 70 })).toBe('falling');
  });
  it('climb beats pitch-over, pitch-over beats max-q, max-q beats the turn', () => {
    expect(id({ altitude: 500, noseTiltDeg: 0 })).toBe('climb');
    expect(id({ altitude: 5000, noseTiltDeg: 0, q: 30_000 })).toBe('pitch-over');
    expect(id({ altitude: 14e3, q: 30_000, hold: 'attitude' })).toBe('max-q');
  });
});

describe('coachAdvice boundaries', () => {
  it('orbit threshold is 95% of the target periapsis, capped at 120 km, floored at 80 km', () => {
    expect(orbitPeriapsis(170e3)).toBeCloseTo(114e3);
    expect(orbitPeriapsis(529e3)).toBeCloseTo(114e3);
    expect(orbitPeriapsis(100e3)).toBeCloseTo(95e3);
    expect(orbitPeriapsis(50e3)).toBe(80e3);
    expect(id({ periapsis: 113.9e3, altitude: 150e3, apoapsis: 300e3, speed: 7000 })).not.toBe('orbit');
    expect(id({ periapsis: 114e3, altitude: 150e3, apoapsis: 300e3, speed: 7000 })).toBe('orbit');
  });
  it('falling needs more than 50 m/s down, under 100 km, no orbit, under 7000 m/s', () => {
    const f = { verticalSpeed: -60, altitude: 50e3, speed: 2000 };
    expect(id(f)).toBe('falling');
    expect(id({ ...f, verticalSpeed: -50 })).not.toBe('falling');
    expect(id({ ...f, altitude: 100e3 })).not.toBe('falling');
    expect(id({ ...f, speed: 7000 })).not.toBe('falling');
    expect(id({ ...f, periapsis: 80e3 })).not.toBe('falling');
    expect(id({ ...f, periapsis: null })).toBe('falling');
  });
  it('climb ends at 1 km and 80 m/s', () => {
    expect(id({ altitude: 999, speed: 500 })).toBe('climb');
    expect(id({ altitude: 1000, speed: 500, noseTiltDeg: 0 })).toBe('pitch-over');
    expect(id({ altitude: 5000, speed: 79 })).toBe('climb');
    expect(id({ altitude: 5000, speed: 80, noseTiltDeg: 0 })).toBe('pitch-over');
  });
  it('pitch-over needs under 12 km and under 3 degrees', () => {
    expect(id({ altitude: 11_999, noseTiltDeg: 2.9 })).toBe('pitch-over');
    expect(id({ altitude: 11_999, noseTiltDeg: 3 })).not.toBe('pitch-over');
    expect(id({ altitude: 12e3, noseTiltDeg: 0 })).not.toBe('pitch-over');
  });
  it('max-q is above 15 kPa', () => {
    expect(id({ altitude: 15e3, q: 15_000 })).not.toBe('max-q');
    expect(id({ altitude: 15e3, q: 15_001 })).toBe('max-q');
  });
  it('the thin-air rules start at 70 km, and the apoapsis cut is 90% of the target', () => {
    expect(id({ altitude: 69_999, hold: 'prograde' })).toBe('gravity-turn');
    expect(id({ altitude: 70e3, apoapsis: 152.9e3 })).toBe('raise-apoapsis');
    expect(id({ altitude: 70e3, apoapsis: 153e3 })).toBe('circularise');
  });
  it('null apoapsis and periapsis do not throw', () => {
    expect(id({ apoapsis: null, periapsis: null, altitude: 100e3 })).toBe('raise-apoapsis');
    expect(id({ apoapsis: null, periapsis: null, altitude: 20e3, hold: 'attitude' })).toBe('press-airflow');
    expect(() => coachAdvice(at({ apoapsis: null, periapsis: null, verticalSpeed: -500, altitude: 50e3 }))).not.toThrow();
  });
});

describe('coachAdvice numbers in the words', () => {
  it('gravity-turn says the apoapsis, and falls back without it', () => {
    expect(coachAdvice(at({ altitude: 40e3, apoapsis: 85_400 })).text).toBe(
      'Let the rocket lean over by itself. Apoapsis is 85 km and climbing.',
    );
    expect(coachAdvice(at({ altitude: 40e3, apoapsis: null })).text).toBe(
      'Let the rocket lean over by itself. Watch Apoapsis climb.',
    );
  });
  it('raise-apoapsis says the current value, and drops it when unknown', () => {
    const a = coachAdvice(at({ altitude: 90e3, apoapsis: 120_400 }));
    expect(a.text).toContain('until Apoapsis reaches 170 km. Now 120 km.');
    expect(coachAdvice(at({ altitude: 90e3, apoapsis: null })).text).toMatch(/reaches 170 km\.$/);
  });
  it('circularise says apoapsis and periapsis, and falls back on a null periapsis', () => {
    const a = coachAdvice(at({ altitude: 150e3, apoapsis: 182_000, periapsis: -1_200_000 }));
    expect(a.text).toContain('Apoapsis is high enough (182 km).');
    expect(a.text).toContain('Periapsis is -1,200 km: get it above 114 km.');
    expect(coachAdvice(at({ altitude: 150e3, apoapsis: 182_000, periapsis: null })).text).toContain('Watch Periapsis rise.');
  });
  it('rounds to 1 km below 1,000 km, to 10 km above, with a thousands separator', () => {
    const t = (apoapsis: number): string => coachAdvice(at({ altitude: 40e3, apoapsis })).text;
    expect(t(999_400)).toContain('is 999 km');
    expect(t(1_004_000)).toContain('is 1,000 km');
    expect(t(1_234_000)).toContain('is 1,230 km');
    expect(t(36_487_000)).toContain('is 36,490 km');
    expect(t(0)).toContain('is 0 km');
    expect(t(-300)).toContain('is 0 km');
  });
  it('text stays the same while the value moves less than the rounding step', () => {
    const t = (apoapsis: number): string => coachAdvice(at({ altitude: 40e3, apoapsis })).text;
    expect(t(2_000_000)).toBe(t(2_004_000));
    expect(t(50_100)).toBe(t(50_400));
  });
});

describe('coachAdvice texts', () => {
  it('stay within 140 characters, without em dashes, over a sweep of inputs', () => {
    const texts = new Set<string>();
    const targets = [
      [170e3, 36500e3],
      [365e3, 373e3],
      [529e3, 529e3],
      [170e3, 170e3],
    ];
    let seed = 12345;
    const rnd = (): number => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
    for (let n = 0; n < 40_000; n++) {
      const launched = rnd() < 0.9;
      const [tp, ta] = pick(targets);
      const a = coachAdvice({
        launched,
        secondsToLiftoff: launched ? null : pick([null, 0, 0.4, 12, 300]),
        ended: rnd() < 0.05,
        manual: rnd() < 0.8,
        hold: pick(['attitude', 'prograde', 'retrograde'] as const),
        altitude: pick([0, 500, 5e3, 20e3, 60e3, 90e3, 150e3, 400e3, 40000e3]),
        speed: pick([0, 100, 1500, 4000, 7600]),
        verticalSpeed: pick([-400, 0, 400]),
        apoapsis: pick([null, 50e3, 160e3, 600e3, 36487e3, 40000e3]),
        periapsis: pick([null, -6400e3, -3000e3, 50e3, 200e3, 600e3, 40000e3]),
        noseTiltDeg: pick([0, 20, 80]),
        airflow: pick(['ok', 'ok', 'ok', 'warn', 'danger'] as const),
        q: pick([0, 20_000]),
        thrusting: rnd() < 0.5,
        targetPeriapsis: tp,
        targetApoapsis: ta,
      });
      texts.add(`${a.id}|${a.tone}|${a.text}`);
    }
    expect(texts.size).toBeGreaterThan(10);
    for (const entry of texts) {
      const text = entry.split('|').slice(2).join('|');
      expect(text.length, text).toBeLessThanOrEqual(140);
      expect(text).not.toMatch(/—|–/);
      expect(text.trim()).toBe(text);
    }
  });

  it('uses one id per rule and one tone per id', () => {
    const seen = new Map<string, string>();
    const samples: Partial<CoachInput>[] = [
      { ended: true },
      { launched: false, secondsToLiftoff: 5 },
      { manual: false },
      { airflow: 'danger' },
      { airflow: 'warn' },
      { periapsis: 300e3 },
      { verticalSpeed: -200, altitude: 50e3 },
      { altitude: 100, speed: 10 },
      { altitude: 5000, noseTiltDeg: 0 },
      { altitude: 14e3, q: 30_000 },
      { altitude: 20e3, hold: 'attitude' },
      { altitude: 40e3, hold: 'prograde' },
      { altitude: 90e3, apoapsis: 90e3 },
      { altitude: 150e3, apoapsis: 300e3 },
    ];
    for (const s of samples) {
      const a = coachAdvice(at(s));
      seen.set(a.id, a.tone);
    }
    expect(seen.size).toBe(samples.length);
  });
});
