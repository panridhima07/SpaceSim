// Plain numbers for the end-of-flight summary card. Pure: one pass over the record's samples.

import type { FlightRecord } from './record';
import { snapshotAt } from './snapshot';

export interface FlightStats {
  durationS: number;
  maxAltitude: number;       // m
  maxSpeed: number;          // m/s
  maxQ: number;              // Pa
  maxAccelG: number | null;
  downrange: number | null;  // m, largest reached
  finalApoapsis: number | null;   // m altitude
  finalPeriapsis: number | null;  // m altitude
}

function finite(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n);
}

export function flightStats(record: FlightRecord): FlightStats {
  const samples = record?.samples ?? [];
  const stats: FlightStats = {
    durationS: 0,
    maxAltitude: 0,
    maxSpeed: 0,
    maxQ: 0,
    maxAccelG: null,
    downrange: null,
    finalApoapsis: null,
    finalPeriapsis: null,
  };
  if (samples.length === 0) return stats;

  for (const s of samples) {
    if (finite(s.altitude) && s.altitude > stats.maxAltitude) stats.maxAltitude = s.altitude;
    if (finite(s.speed) && s.speed > stats.maxSpeed) stats.maxSpeed = s.speed;
    if (finite(s.q) && s.q > stats.maxQ) stats.maxQ = s.q;
    if (finite(s.accelG) && (stats.maxAccelG === null || s.accelG > stats.maxAccelG)) stats.maxAccelG = s.accelG;
    if (finite(s.downrange) && (stats.downrange === null || s.downrange > stats.downrange)) stats.downrange = s.downrange;
  }

  // Time in flight runs from liftoff (t = 0), not from the pad wait before it.
  const last = samples[samples.length - 1].t;
  stats.durationS = finite(last) ? Math.max(0, last) : 0;

  const o = record.outcome;
  if (o && finite(o.apogeeAltitude) && finite(o.perigeeAltitude)) {
    stats.finalApoapsis = o.apogeeAltitude;
    stats.finalPeriapsis = o.perigeeAltitude;
  } else if (record.orbit && finite(record.orbit.apoapsis) && finite(record.orbit.periapsis)) {
    stats.finalApoapsis = record.orbit.apoapsis;
    stats.finalPeriapsis = record.orbit.periapsis;
  } else {
    try {
      const snap = snapshotAt(record, last);
      stats.finalApoapsis = finite(snap.apoapsis) ? snap.apoapsis : null;
      stats.finalPeriapsis = finite(snap.periapsis) ? snap.periapsis : null;
    } catch {
      /* leave null */
    }
  }
  return stats;
}
