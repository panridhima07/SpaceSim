import { describe, it, expect } from 'vitest';
import { flightStats } from './flightStats';
import type { FlightRecord, FlightSample } from './record';

function sample(t: number, over: Partial<FlightSample> = {}): FlightSample {
  return {
    t, pos: [6_378_137 + (over.altitude ?? 0), 0, 0], quat: [0, 0, 0, 1], vel: [0, 0, 0],
    altitude: 0, speed: 0, mach: 0, q: 0, accelG: 1, mass: 1000, thrust: 0, stage: 0,
    ...over,
  };
}

describe('flightStats', () => {
  it('returns zeros and nulls for an empty record without throwing', () => {
    const s = flightStats({ source: 'mission', samples: [], markers: [] });
    expect(s).toEqual({
      durationS: 0, maxAltitude: 0, maxSpeed: 0, maxQ: 0, maxAccelG: null, downrange: null,
      finalApoapsis: null, finalPeriapsis: null,
    });
  });

  it('takes maxima in one pass and the duration from liftoff to the last sample', () => {
    const rec: FlightRecord = {
      source: 'mission', markers: [],
      samples: [
        sample(-5),
        sample(0),
        sample(30, { altitude: 5_000, speed: 300, q: 20_000, accelG: 3, downrange: 1_000 }),
        sample(60, { altitude: 40_000, speed: 900, q: 35_000, accelG: 2, downrange: 20_000 }),
        sample(90, { altitude: 120_000, speed: 2_500, q: 100, accelG: 4.5, downrange: 90_000 }),
      ],
    };
    const s = flightStats(rec);
    expect(s.durationS).toBe(90);
    expect(s.maxAltitude).toBe(120_000);
    expect(s.maxSpeed).toBe(2_500);
    expect(s.maxQ).toBe(35_000);
    expect(s.maxAccelG).toBe(4.5);
    expect(s.downrange).toBe(90_000);
  });

  it('leaves downrange null when no sample has it', () => {
    expect(flightStats({ source: 'mission', markers: [], samples: [sample(0), sample(10)] }).downrange).toBeNull();
  });

  it('prefers the outcome apsides, then record.orbit, then the last snapshot', () => {
    const samples = [sample(0), sample(10, { apoapsis: 300_000, periapsis: 150_000 })];
    const base: FlightRecord = { source: 'mission', markers: [], samples };
    expect(flightStats(base)).toMatchObject({ finalApoapsis: 300_000, finalPeriapsis: 150_000 });
    const withOrbit = { ...base, orbit: { apoapsis: 400_000, periapsis: 200_000, inclinationDeg: 20 } };
    expect(flightStats(withOrbit)).toMatchObject({ finalApoapsis: 400_000, finalPeriapsis: 200_000 });
    const withOutcome: FlightRecord = {
      ...withOrbit,
      outcome: { outcome: 'nominal', summary: '', perigeeAltitude: 170_000, apogeeAltitude: 36_500_000, apogeeShortfall: 0, impact: null },
    };
    expect(flightStats(withOutcome)).toMatchObject({ finalApoapsis: 36_500_000, finalPeriapsis: 170_000 });
  });

  it('gives null apsides when nothing carries them', () => {
    const s = flightStats({ source: 'mission', markers: [], samples: [sample(0), sample(10)] });
    expect(s.finalApoapsis).toBeNull();
    expect(s.finalPeriapsis).toBeNull();
  });
});
