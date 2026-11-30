import type { ExhaustCues } from '../render/effects';
import type { FlightEvent } from '../types';

/** Latest event of the given types at or before time `t`, or undefined. */
function latest(events: readonly FlightEvent[], types: readonly FlightEvent['type'][], t: number): FlightEvent | undefined {
  let best: FlightEvent | undefined;
  for (const e of events) {
    if (e.t <= t && types.includes(e.type) && (!best || e.t >= best.t)) best = e;
  }
  return best;
}

/**
 * Motor-effect cues for playback time `t` (flight seconds). Pure: depends only on the events and
 * `t`, so pausing, scrubbing backwards and replay all show the same frame for the same time.
 * Events used: 'ignition' / 'stage ignition', 'burnout', 'ejection'. Without an ejection event
 * no ejection cue is set, so the tracking smoke behaves as before.
 */
export function exhaustCuesAt(events: readonly FlightEvent[], t: number, bodyLength?: number): ExhaustCues {
  const ig = latest(events, ['ignition', 'stage ignition'], t);
  const bo = latest(events, ['burnout'], t);
  const ej = latest(events, ['ejection'], t);
  const cues: ExhaustCues = {};
  if (ig) cues.sinceIgnition = t - ig.t;
  if (bo && (!ig || bo.t >= ig.t)) cues.sinceBurnout = t - bo.t;
  if (ej) {
    cues.sinceEjection = t - ej.t;
    cues.ejected = true;
  }
  if (bodyLength !== undefined && bodyLength > 0) cues.bodyLength = bodyLength;
  return cues;
}

/** The touchdown event ('landing' soft, 'crash' hard), if the flight has one. */
export function touchdownEvent(events: readonly FlightEvent[]): { t: number; crash: boolean } | null {
  for (const e of events) {
    if (e.type === 'crash') return { t: e.t, crash: true };
    if (e.type === 'landing') return { t: e.t, crash: false };
  }
  return null;
}

/** Dust cue for playback time `t`: seconds since touchdown, or null before it. */
export function touchdownCueAt(
  events: readonly FlightEvent[],
  t: number,
): { sinceTouchdown: number; crash: boolean } | null {
  const td = touchdownEvent(events);
  if (!td || t < td.t) return null;
  return { sinceTouchdown: t - td.t, crash: td.crash };
}
