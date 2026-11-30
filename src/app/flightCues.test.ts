import { describe, expect, it } from 'vitest';
import type { FlightEvent } from '../types';
import { exhaustCuesAt, touchdownCueAt } from './flightCues';

const ev = (t: number, type: FlightEvent['type']): FlightEvent => ({ t, type, altitude: 0, speed: 0, message: '' });

describe('exhaustCuesAt', () => {
  const events = [ev(0, 'ignition'), ev(1.5, 'burnout'), ev(5, 'ejection'), ev(9, 'landing')];

  it('is empty before any event', () => {
    expect(exhaustCuesAt([], 3)).toEqual({});
  });

  it('gives seconds since each event', () => {
    const c = exhaustCuesAt(events, 6, 0.4);
    expect(c.sinceIgnition).toBeCloseTo(6);
    expect(c.sinceBurnout).toBeCloseTo(4.5);
    expect(c.sinceEjection).toBeCloseTo(1);
    expect(c.ejected).toBe(true);
    expect(c.bodyLength).toBe(0.4);
  });

  it('has no ejection cue without an ejection event or before it', () => {
    expect(exhaustCuesAt(events, 3).ejected).toBeUndefined();
    expect(exhaustCuesAt(events.filter((e) => e.type !== 'ejection'), 8).sinceEjection).toBeUndefined();
  });

  it('is pure under scrubbing backwards', () => {
    const a = exhaustCuesAt(events, 2);
    exhaustCuesAt(events, 8);
    expect(exhaustCuesAt(events, 2)).toEqual(a);
  });
});

describe('touchdownCueAt', () => {
  it('is null before touchdown and with no touchdown event', () => {
    expect(touchdownCueAt([ev(9, 'landing')], 8.9)).toBeNull();
    expect(touchdownCueAt([ev(1, 'ignition')], 20)).toBeNull();
  });

  it('reports soft and crash touchdowns', () => {
    expect(touchdownCueAt([ev(9, 'landing')], 9.5)).toEqual({ sinceTouchdown: 0.5, crash: false });
    expect(touchdownCueAt([ev(4, 'crash')], 5)).toEqual({ sinceTouchdown: 1, crash: true });
  });
});
