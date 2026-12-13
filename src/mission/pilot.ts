// A flight flown live, with a person at the controls.
//
// flyMission() computes a whole flight ahead of time. This steps the same simulation a frame
// at a time instead, and grows a FlightRecord as it goes, so the mission view and HUD read it
// exactly as they read a replay. The ascent autopilot still runs underneath and keeps the
// sequencing (ignition, staging, fairing, cutoff). With manual control on, the pilot's
// attitude and throttle replace the autopilot's commands; with it off, the autopilot flies.

import {
  COUNTDOWN_SAMPLE_S,
  LIFTOFF_TWR_AT_S,
  PAD_SAMPLE_S,
  padSampleAt,
  padStartTime,
  toMarkers,
  toSample,
} from './adapter';
import {
  AscentAutopilot,
  FaultMonitor,
  OMEGA_EARTH,
  RE,
  Simulation,
  classifyOutcome,
  monitored,
  noseDirection,
} from './engine';
import type { FlightFault, FlightRecord, FlightSample } from './record';
import type { MissionDef } from './vehicles';

type V3 = [number, number, number];

const DEG = Math.PI / 180;
/**
 * How fast a held key swings the nose, deg/s, whichever way it goes. Turning left or right
 * moves the nose sideways at this same rate: near vertical that takes a fast change of
 * compass heading, so heading changes are capped at PILOT_MAX_HEADING_RATE.
 */
export const PILOT_TILT_RATE = 6;
export const PILOT_MAX_HEADING_RATE = 30;
/**
 * A key is a switch, but a hand on a stick is not: the steering input eases in over about
 * this long after a key goes down, and lets go a little faster, seconds.
 */
export const PILOT_INPUT_RISE = 0.3;
export const PILOT_INPUT_FALL = 0.1;
/** Below this airspeed, m/s, the airflow says nothing about direction, so prograde hold flies straight up. */
const PROGRADE_MIN_SPEED = 30;
/** Throttle change while a key is held, fraction per second. */
export const PILOT_THROTTLE_RATE = 0.5;
/**
 * How far the commanded direction may run ahead of the nose, degrees. The vehicle turns at a
 * few degrees a second, slower than a held key asks for; without this the command winds up and
 * the nose keeps swinging for seconds after the key is let go.
 */
export const PILOT_MAX_LEAD = 5;
/** Past this the airframe cannot survive: dynamic pressure (Pa) with the nose this far off the airflow. */
const BREAKUP_Q = 5000;
const BREAKUP_ALPHA = 30 * DEG;
/** Nose-off-airflow angles, while the air is thick, at which the readout turns amber and red. */
const AIRFLOW_WARN = 10 * DEG;
const AIRFLOW_DANGER = 20 * DEG;
/** Samples kept in the record are at least this far apart; frames in between replace the newest one. */
const KEEP_INTERVAL = 0.25;

export interface PilotInput {
  /** +1 tips the nose toward the horizon, -1 back toward vertical. */
  pitch: number;
  /** +1 swings the heading clockwise seen from above (toward east from north). */
  yaw: number;
  /** +1 opens the throttle, -1 closes it. */
  throttle: number;
}

/**
 * What the pilot's steering holds when no key is pressed.
 * - attitude: the nose stays where it was left.
 * - prograde: the nose follows the oncoming air, the zero-angle-of-attack gravity turn real
 *   launchers fly through the thick air. Pressing a steering key switches back to attitude.
 * - retrograde: the nose points against the oncoming air (tail first), for a braking burn.
 *   Pressing a steering key switches back to attitude.
 */
export type PilotHold = 'attitude' | 'prograde' | 'retrograde';

/** What the attitude ball needs, in the simulation's inertial axes. Velocity is the one relative to the air. */
export interface PilotNav {
  nose: V3;
  /** A body-fixed vector perpendicular to the nose, the roll reference. */
  rollUp: V3;
  up: V3;
  north: V3;
  /** Velocity relative to the air (what the holds follow), all altitudes; null when it is too small to mean anything. */
  velocity: V3 | null;
}

export interface PilotState {
  manual: boolean;
  hold: PilotHold;
  /** Commanded nose angle from straight up, degrees. */
  tiltDeg: number;
  /** Commanded compass heading, degrees clockwise from north. */
  headingDeg: number;
  /** Commanded throttle, 0..1. */
  throttle: number;
  /** What the burning liquid engines are really running at, 0..1; null when none burns. */
  engineThrottle: number | null;
  /** The lowest setting the burning liquid engines can run at; 1 means they cannot be throttled. Null when none burns. */
  throttleMin: number | null;
  /** True while a solid motor burns: it follows its own thrust curve and ignores the throttle. */
  solidBurning: boolean;
  /** Where the nose really points now, degrees from straight up. */
  noseTiltDeg: number;
  /** Angle between the nose and the oncoming air, degrees. */
  alphaDeg: number;
  /** Dynamic pressure, Pa. */
  q: number;
  /** How close the vehicle is to breaking up from flying off the airflow. */
  airflow: 'ok' | 'warn' | 'danger';
  ended: boolean;
  /** Vectors for the attitude ball. */
  nav?: PilotNav;
}

/**
 * A saved moment of a piloted flight. Opaque: hand it back to restore() of the flight that made it.
 */
export interface PilotCheckpoint {
  /** Mission time of the saved moment, s (0 is liftoff). */
  readonly t: number;
  /** Altitude at the saved moment, m. */
  readonly altitude: number;
}

export interface PilotedFlight {
  /** Grows as the flight goes. The same object for the whole flight, restores included. */
  readonly record: FlightRecord;
  readonly ended: boolean;
  /** Bumped whenever the timeline markers change. */
  readonly markerVersion: number;
  state(): PilotState;
  setManual(on: boolean): void;
  setHold(hold: PilotHold): void;
  setInput(input: Partial<PilotInput>): void;
  setThrottle(level: number): void;
  /** Fly `dt` more seconds of simulated time. */
  advance(dt: number): void;
  /**
   * Save the flight as it is now. Null before liftoff and once the flight has ended (or been
   * finished): there is nothing worth coming back to. Taking one does not change the flight.
   */
  checkpoint(): PilotCheckpoint | null;
  /**
   * Go back to a checkpoint of this flight, also after the flight has ended. Puts back the
   * whole simulation, the pilot's mode, hold, command and throttle, and cuts the record back to
   * the saved moment; the same record object stays in use and markerVersion changes. Held
   * steering keys read as released afterwards. Throws for another flight's checkpoint, after
   * finish() and while a restoreAsync() is running. Replays the flight from the pad in one go,
   * so a long flight freezes the page for a moment (about 0.5 s per 100 s flown): prefer
   * restoreAsync() in a UI.
   */
  restore(checkpoint: PilotCheckpoint): void;
  /**
   * Same result as restore(), but the replay runs on a spare simulation in slices of at most
   * `budgetMs` of wall time (default 12), yielding with setTimeout(0) between them, so the page
   * keeps painting. `onProgress` gets 0..1 after each slice (the last call is 1).
   *
   * While it runs the flight is inert: advance, setInput, setHold, setManual, setThrottle and
   * checkpoint do nothing (nothing is logged) and `restoring` is true. state() and `record`
   * show the flight as it was before the call, unchanged; the record only changes in the one
   * synchronous step that finishes the load, so it never shows a half state.
   *
   * Aborting through `signal` (or calling finish()) leaves the flight exactly as it was and
   * rejects with an AbortError. Rejects (does not throw) for another flight's checkpoint, after
   * finish(), and when a restore is already running.
   */
  restoreAsync(
    checkpoint: PilotCheckpoint,
    opts?: { budgetMs?: number; onProgress?(fraction: number): void; signal?: AbortSignal },
  ): Promise<void>;
  /** True while restoreAsync() is replaying; the flight ignores controls until it settles. */
  readonly restoring: boolean;
  /** Fill in the orbit, outcome and fault report. Call once, when the flight has ended. */
  finish(): FlightRecord;
}

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));

/** The body's +Y axis in world axes, from the attitude quaternion [x, y, z, w]; the roll reference. */
function bodyY(q: readonly number[]): V3 {
  const [ux, uy, uz, w] = q;
  // Rotating (0, 1, 0): v + 2w (u x v) + 2 u x (u x v).
  const tx = -2 * uz, ty = 0, tz = 2 * ux;
  return [tx * w + (uy * tz - uz * ty), 1 + ty * w + (uz * tx - ux * tz), tz * w + (ux * ty - uy * tx)];
}

function unit(v: V3): V3 {
  const n = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / n, v[1] / n, v[2] / n];
}

/**
 * When the clamps will let go, s after ignition. Found by running the countdown on a spare
 * simulation: nothing the pilot does changes it, and the clock needs it to count down.
 */
function padLiftoffTime(def: MissionDef, step: number): number {
  const autopilot = new AscentAutopilot(def.ascent);
  const sim = new Simulation(def.vehicle(), def.config, autopilot);
  while (sim.held && !sim.ended && autopilot.phase !== 'aborted' && sim.t < def.tMax) sim.step(step);
  if (sim.held) throw new Error('The vehicle never left the pad.');
  return sim.liftoffTime;
}

type CoreFlight = Omit<PilotedFlight, 'checkpoint' | 'restore' | 'restoreAsync' | 'restoring'> & {
  /**
   * Make `target` (the flight's shared record object) hold this flight's record, keeping the
   * identity of the target and of its arrays, and write into it from now on. For a flight built
   * on a spare record.
   */
  adopt(target: FlightRecord): void;
};

/** One run of the simulation from the pad, growing a record of its own (see adopt()). */
function buildFlight(def: MissionDef, liftoffAt: number): CoreFlight {
  const padStep = def.config.dt ?? 0.02;
  const vehicle = def.vehicle();
  const autopilot = new AscentAutopilot(def.ascent);
  const monitor = def.faults ? new FaultMonitor(vehicle, def.faults()) : undefined;
  const inner = monitor ? monitored(autopilot, monitor) : autopilot;

  const input: PilotInput = { pitch: 0, yaw: 0, throttle: 0 };
  /** The steering input as the stick has it now, easing toward `input`. */
  const stick = { pitch: 0, yaw: 0 };
  let manual = false;
  let hold: PilotHold = 'attitude';
  let tilt = 0;          // rad from local vertical
  let heading = 90 * DEG; // rad clockwise from north
  let throttle = 1;
  let lastT = NaN;
  let brokeUp = false;

  /** Read the commanded attitude off where the nose points now, so taking over does not jerk. */
  const syncToVehicle = (sim: Simulation): void => {
    const d = sim.diag;
    const nose = noseDirection(sim) as V3;
    tilt = Math.acos(clamp(dot(nose, d.up as V3), -1, 1));
    if (tilt > 2 * DEG) {
      heading = Math.atan2(dot(nose, d.east as V3), dot(nose, d.north as V3));
    } else if (d.speedRel > 30) {
      const v = d.vRel as V3;
      const e = dot(v, d.east as V3), n = dot(v, d.north as V3);
      if (Math.hypot(e, n) > 5) heading = Math.atan2(e, n);
    }
    throttle = sim.held ? 1 : clamp(sim.cmd.throttle, 0, 1);
  };

  /** The liquid engines burning now: the throttle range they share and where they have spooled to. */
  const engines = (s: Simulation): { min: number; actual: number; solid: boolean } | { min: null; actual: null; solid: boolean } => {
    let min = 0, actual = NaN, solid = false;
    s.rt.stages.forEach((st, i) => {
      if (!st.attached || !st.engineOn) return;
      const e = vehicle.stages[i].engine;
      if (e.thrustCurve) { solid = true; return; }
      min = Math.max(min, e.minThrottle ?? 1);
      if (!Number.isFinite(actual)) actual = st.throttle;
    });
    return Number.isFinite(actual) ? { min, actual, solid } : { min: null, actual: null, solid };
  };

  const ease = (cur: number, target: number, dt: number): number => {
    const tau = Math.abs(target) > Math.abs(cur) && Math.sign(target) !== -Math.sign(cur) ? PILOT_INPUT_RISE : PILOT_INPUT_FALL;
    return cur + (target - cur) * (1 - Math.exp(-dt / tau));
  };

  const sim = new Simulation(vehicle, def.config, {
    update(s: Simulation): number | void {
      const hint = inner.update(s);
      const dt = Number.isFinite(lastT) ? clamp(s.t - lastT, 0, 0.5) : 0;
      lastT = s.t;
      if (!Number.isFinite(s.liftoffTime)) return hint;

      if (manual) {
        const d = s.diag;
        const up = d.up as V3, east = d.east as V3, north = d.north as V3;
        const direction = (tl: number, hd: number): V3 => {
          const ch = Math.cos(hd), sh = Math.sin(hd);
          const ct = Math.cos(tl), st = Math.sin(tl);
          return unit([
            up[0] * ct + (north[0] * ch + east[0] * sh) * st,
            up[1] * ct + (north[1] * ch + east[1] * sh) * st,
            up[2] * ct + (north[2] * ch + east[2] * sh) * st,
          ]);
        };
        stick.pitch = ease(stick.pitch, input.pitch, dt);
        stick.yaw = ease(stick.yaw, input.yaw, dt);
        if (hold !== 'attitude' && (input.pitch !== 0 || input.yaw !== 0)) hold = 'attitude';

        if (hold === 'prograde' || hold === 'retrograde') {
          // Point along the oncoming air (or straight against it); on the pad and just off it, straight up.
          const v = d.vRel as V3;
          if (d.speedRel > PROGRADE_MIN_SPEED) {
            const dir = unit(hold === 'retrograde' ? [-v[0], -v[1], -v[2]] : v);
            tilt = Math.acos(clamp(dot(dir, up), -1, 1));
            const e = dot(dir, east), n = dot(dir, north);
            if (Math.hypot(e, n) > 1e-3) heading = Math.atan2(e, n);
          } else {
            tilt = 0;
          }
        } else {
          const nose = noseDirection(s) as V3;
          const lead = (v: V3): number => Math.acos(clamp(dot(v, nose), -1, 1));
          const rate = PILOT_TILT_RATE * DEG * dt;
          const headingRate = Math.min(rate / Math.max(Math.sin(tilt), 1e-3), PILOT_MAX_HEADING_RATE * DEG * dt);
          const nextTilt = clamp(tilt + stick.pitch * rate, 0, 150 * DEG);
          const nextHeading = heading + stick.yaw * headingRate;
          const next = direction(nextTilt, nextHeading);
          // Steer only while the nose is keeping up, or when the input brings the command back to it.
          if (lead(next) <= PILOT_MAX_LEAD * DEG || lead(next) <= lead(direction(tilt, heading))) {
            tilt = nextTilt;
            heading = nextHeading;
          }
        }
        throttle = clamp(throttle + input.throttle * PILOT_THROTTLE_RATE * dt, 0, 1);
        // The engines cannot go below their lowest setting, so neither does the lever.
        const eng = engines(s);
        if (eng.min !== null) throttle = clamp(throttle, eng.min, 1);
        s.cmd.attitude = direction(tilt, heading);
        s.cmd.throttle = throttle;
      }

      // Flying sideways through thick air tears the vehicle apart, whoever is steering.
      if (!brokeUp && s.diag.q > BREAKUP_Q && Math.abs(s.diag.alpha) > BREAKUP_ALPHA) {
        brokeUp = true;
        s.event('breakup', 'Aerodynamic breakup: nose too far off the airflow at high dynamic pressure');
        s.ended = true;
      }
      return hint;
    },
  });

  let samples: FlightSample[] = [];
  let stageSeparation: (number | null)[] = [];
  for (let i = 0; i < sim.rt.stages.length; i++) stageSeparation.push(null);
  let iipTrack: NonNullable<FlightRecord['iipTrack']> = [];
  let record: FlightRecord = {
    source: 'mission',
    samples,
    markers: [],
    vehicleName: def.name,
    stageSeparation,
    fairingSeparation: null,
    earth: { angleAtLiftoff: sim.earthAngle + OMEGA_EARTH * liftoffAt, rate: OMEGA_EARTH },
    epochJD: sim.epochJD,
    liftoffSimTime: liftoffAt,
    iipTrack,
  };

  const adopt = (target: FlightRecord): void => {
    if (target === record) return;
    // Keep the target's arrays (callers may hold them): fill them with this flight's contents.
    const into = <T>(old: T[] | undefined, from: T[]): T[] => {
      const arr = old ?? [];
      arr.length = 0;
      for (const x of from) arr.push(x);
      return arr;
    };
    const nextSamples = into(target.samples, samples);
    const nextSeparation = into(target.stageSeparation, stageSeparation);
    const nextIip = into(target.iipTrack, iipTrack);
    // Drop whatever finish() or the old run left on it (outcome, orbit, faults ...).
    for (const key of Object.keys(target)) delete (target as unknown as Record<string, unknown>)[key];
    Object.assign(target, record, { samples: nextSamples, stageSeparation: nextSeparation, iipTrack: nextIip });
    samples = nextSamples;
    stageSeparation = nextSeparation;
    iipTrack = nextIip;
    record = target;
  };

  let priorAttached = sim.rt.stages.map((st) => st.attached);
  let priorFairing = sim.rt.fairingAttached;
  let eventCount = 0;
  let markerVersion = 0;
  let lastKeptT = -Infinity;
  let newestIsProvisional = false;
  let twrQuoted = false;
  /** False during the countdown, before the engines light. */
  let lit = false;
  /** Pad time asked for but not yet stepped. */
  let padOwed = 0;

  const done = (): boolean =>
    sim.ended || autopilot.phase === 'done' || autopilot.phase === 'aborted' || sim.t >= def.tMax;

  const keep = (sample: FlightSample, interval: number): void => {
    // Between kept samples the newest one is only the current frame: replace it.
    if (newestIsProvisional) samples.pop();
    samples.push(sample);
    if (sample.t - lastKeptT >= interval - 1e-9 || samples.length === 1) {
      lastKeptT = sample.t;
      newestIsProvisional = false;
    } else {
      newestIsProvisional = true;
    }
  };

  const readSim = (): FlightSample => {
    const sample = toSample(sim);
    // Before release the library has no mission time yet: count back from the known liftoff.
    if (sim.held) sample.t = sim.t - liftoffAt;
    sample.stageThrottle = sim.rt.stages.map((st) => (st.attached && st.engineOn ? st.throttle : 0));
    sample.phase = manual ? 'manual' : autopilot.phase;
    if (monitor) {
      sample.skinTemp = monitor.channels.skinTemp;
      sample.fairingDeltaP = monitor.channels.fairingDeltaP;
      sample.heatFlux = sim.diag.heatFlux;
      sample.ambientPressure = sim.diag.pressure;
      sample.health = { ...monitor.health };
    }
    return sample;
  };

  /** The unlit vehicle at ignition; the countdown samples are this one turned with the Earth. */
  const ignition = readSim();
  const padStart = padStartTime(liftoffAt);
  keep(padSampleAt(ignition, padStart, OMEGA_EARTH), COUNTDOWN_SAMPLE_S);

  const markersNow = (): FlightRecord['markers'] =>
    toMarkers(sim.events, Number.isFinite(sim.liftoffTime) ? sim.liftoffTime : liftoffAt, def.reference, samples);

  const afterStep = (wasHeld: boolean): void => {
    sim.rt.stages.forEach((st, i) => {
      if (priorAttached[i] && !st.attached && Number.isFinite(sim.missionTime)) {
        stageSeparation[i] = sim.missionTime;
      }
      priorAttached[i] = st.attached;
    });
    if (priorFairing && !sim.rt.fairingAttached && Number.isFinite(sim.missionTime)) {
      record.fairingSeparation = sim.missionTime;
    }
    priorFairing = sim.rt.fairingAttached;

    const sample = readSim();
    // The sample at release is always kept.
    keep(sample, sim.held ? PAD_SAMPLE_S : wasHeld ? 0 : KEEP_INTERVAL);
    const twrDue = !twrQuoted && sample.t >= LIFTOFF_TWR_AT_S;
    if (sim.events.length !== eventCount || twrDue) {
      eventCount = sim.events.length;
      twrQuoted ||= twrDue;
      record.markers = markersNow();
      markerVersion++;
    }
  };

  let countdown = padStart;
  const advance = (dt: number): void => {
    if (done() || !(dt > 0)) return;
    if (!lit) {
      const wait = ignition.t - countdown;
      if (dt < wait) {
        countdown += dt;
        keep(padSampleAt(ignition, countdown, OMEGA_EARTH), COUNTDOWN_SAMPLE_S);
        return;
      }
      lit = true;
      dt -= wait;
      keep(ignition, 0);
    }
    if (sim.held) {
      // Whole physics steps only, so release comes at the same instant at any frame rate.
      padOwed += dt;
      while (sim.held && !done() && padOwed > padStep - 1e-9) {
        sim.step(padStep);
        padOwed -= padStep;
        afterStep(true);
      }
      if (sim.held) return;
      dt = padOwed;
      padOwed = 0;
    }
    if (dt > 1e-9) {
      sim.step(dt);
      afterStep(false);
    }
  };

  let finished = false;
  const finish = (): FlightRecord => {
    if (finished) return record;
    finished = true;
    // The frame-by-frame newest sample becomes the flight's last one.
    newestIsProvisional = false;
    const el = sim.elements();
    record.orbit = {
      apoapsis: el.ra - RE,
      periapsis: el.rp - RE,
      inclinationDeg: (el.i * 180) / Math.PI,
    };
    record.reachedTarget = autopilot.reachedTarget;
    record.outcome = classifyOutcome(sim, autopilot);
    // Stopped during the countdown: the pilot called it off, the vehicle did not fail.
    if (sim.held) record.outcome.summary = 'Flight ended before liftoff.';
    record.markers = markersNow();
    if (monitor) {
      const faults: FlightFault[] = monitor.report();
      record.faults = faults;
      record.healthPeaks = monitor.peaks();
      for (const fault of faults) {
        record.markers.push({ t: fault.t, kind: 'flaw', label: fault.title, severity: fault.severity });
      }
      record.markers.sort((a, b) => a.t - b.t);
    }
    markerVersion++;
    return record;
  };

  return {
    get record() { return record; },
    adopt,
    get ended() { return done(); },
    get markerVersion() { return markerVersion; },
    state: (): PilotState => {
      const d = sim.diag;
      const alpha = Math.abs(d.alpha);
      const thick = d.q > BREAKUP_Q;
      const eng = engines(sim);
      return {
        manual,
        hold,
        tiltDeg: tilt / DEG,
        headingDeg: (((heading / DEG) % 360) + 360) % 360,
        throttle,
        engineThrottle: eng.actual,
        throttleMin: eng.min,
        solidBurning: eng.solid,
        noseTiltDeg: Math.acos(clamp(dot(noseDirection(sim) as V3, d.up as V3), -1, 1)) / DEG,
        alphaDeg: alpha / DEG,
        q: d.q,
        airflow: thick && alpha > AIRFLOW_DANGER ? 'danger' : thick && alpha > AIRFLOW_WARN ? 'warn' : 'ok',
        ended: done(),
        nav: {
          nose: noseDirection(sim) as V3,
          rollUp: bodyY(sim.q),
          up: d.up as V3,
          north: d.north as V3,
          velocity: d.speedRel > 1 ? ([d.vRel[0], d.vRel[1], d.vRel[2]] as V3) : null,
        },
      };
    },
    setManual(on: boolean): void {
      if (on === manual) return;
      if (on) {
        syncToVehicle(sim);
        stick.pitch = 0;
        stick.yaw = 0;
        hold = 'attitude';
      }
      manual = on;
    },
    setHold(next: PilotHold): void {
      hold = next;
    },
    setInput(next: Partial<PilotInput>): void {
      Object.assign(input, next);
    },
    setThrottle(level: number): void {
      // The engines run at full power until the clamps let go.
      if (sim.held) return;
      const eng = engines(sim);
      throttle = clamp(level, eng.min ?? 0, 1);
    },
    advance,
    finish,
  };
}

/** A control change; the log keeps these apart from the step sizes. */
type LogOp =
  | { k: 'manual'; on: boolean }
  | { k: 'hold'; hold: PilotHold }
  | { k: 'input'; input: Partial<PilotInput> }
  | { k: 'throttle'; level: number };

/**
 * How many step sizes (or control changes) a log segment holds before it is sealed. Also the
 * most a checkpoint ever has to copy.
 */
export const LOG_CHUNK = 4096;

/**
 * A sealed, immutable stretch of the log. `dts` are the advance(dt) step sizes in order (a
 * Float64Array, 8 bytes each: 10 minutes at 60 fps is about 290 kB). `ops` are the control
 * changes, sparse, each applied just before step number `at` of this segment (at === dts.length
 * means after the last step). Segments link back to the one before, so a checkpoint is a single
 * pointer and several checkpoints, also of branches that were abandoned by a restore, share
 * everything they have in common.
 */
interface LogSegment {
  readonly parent: LogSegment | null;
  readonly dts: Float64Array;
  readonly ops: readonly { readonly at: number; readonly op: LogOp }[];
  /** Total step sizes from the start of the flight through this segment. */
  readonly steps: number;
}

const checkpoints = new WeakMap<PilotCheckpoint, { owner: object; head: LogSegment | null }>();

/**
 * What a checkpoint costs to make and to hold, for tests: the entries in its newest segment
 * (never more than LOG_CHUNK, whatever the flight length), and how many it shares with others.
 */
export function checkpointCost(cp: PilotCheckpoint): { ownEntries: number; segments: number } {
  const saved = checkpoints.get(cp);
  let segments = 0;
  for (let n = saved?.head ?? null; n; n = n.parent) segments++;
  return { ownEntries: saved?.head ? saved.head.dts.length + saved.head.ops.length : 0, segments };
}

/** Walks a saved log from the pad, one step size at a time, applying the control changes between. */
function logCursor(head: LogSegment | null): { steps: number; step(core: CoreFlight): boolean } {
  const chain: LogSegment[] = [];
  for (let n = head; n; n = n.parent) chain.push(n);
  chain.reverse();
  let ni = 0, i = 0, oi = 0;
  return {
    steps: head?.steps ?? 0,
    step(core: CoreFlight): boolean {
      while (ni < chain.length) {
        const seg = chain[ni];
        while (oi < seg.ops.length && seg.ops[oi].at <= i) play(core, seg.ops[oi++].op);
        if (i < seg.dts.length) {
          core.advance(seg.dts[i++]);
          return true;
        }
        ni++; i = 0; oi = 0;
      }
      return false;
    },
  };
}

function play(flight: CoreFlight, op: LogOp): void {
  if (op.k === 'manual') flight.setManual(op.on);
  else if (op.k === 'hold') flight.setHold(op.hold);
  else if (op.k === 'input') flight.setInput(op.input);
  else flight.setThrottle(op.level);
}

const abortError = (): Error => new DOMException('The load was cancelled.', 'AbortError');

/**
 * Save points work by replay: the simulation (its autopilot, fault monitor and solver state
 * are private to the physics library) cannot be copied, but it is deterministic, so a flight is
 * its sequence of control changes and step sizes. That log is append-only and stored compactly
 * (see LogSegment); a checkpoint is a pointer into it, and restore() flies a fresh simulation
 * through it again.
 *
 * The step sizes cannot be merged: the integrator's result depends on the exact dt sequence.
 */
export function startPilotedFlight(def: MissionDef): PilotedFlight {
  const liftoffAt = padLiftoffTime(def, def.config.dt ?? 0.02);
  let core = buildFlight(def, liftoffAt);
  const record = core.record;
  const owner = {};
  /** The sealed part of the log; the live tail below follows it. */
  let head: LogSegment | null = null;
  let tailDts = new Float64Array(LOG_CHUNK);
  let tailN = 0;
  let tailOps: { at: number; op: LogOp }[] = [];
  /** Added to the core's marker counter so it never repeats across restores. */
  let versionBase = 0;
  let finished = false;
  let restoring = false;
  /** Stops the restoreAsync that is running, if any. */
  let cancelRestore: (() => void) | null = null;

  /** Move the tail into an immutable segment; returns the log's head. */
  const seal = (): LogSegment | null => {
    if (tailN === 0 && tailOps.length === 0) return head;
    head = { parent: head, dts: tailDts.slice(0, tailN), ops: tailOps, steps: (head?.steps ?? 0) + tailN };
    tailN = 0;
    tailOps = [];
    return head;
  };
  const logOp = (op: LogOp): void => {
    if (tailOps.length >= LOG_CHUNK) seal();
    tailOps.push({ at: tailN, op });
  };
  const logStep = (dt: number): void => {
    tailDts[tailN++] = dt;
    if (tailN === LOG_CHUNK) seal();
  };

  /** Swap a replayed flight in: the shared record takes its contents, the log continues from `to`. */
  const commit = (next: CoreFlight, to: LogSegment | null): void => {
    next.adopt(record);
    versionBase += core.markerVersion + 1;
    core = next;
    head = to;
    tailN = 0;
    tailOps = [];
  };

  const validate = (cp: PilotCheckpoint): { owner: object; head: LogSegment | null } => {
    const saved = checkpoints.get(cp);
    if (!saved || saved.owner !== owner) throw new Error('That save belongs to another flight.');
    if (finished) throw new Error('The flight has been finished and cannot be restored.');
    if (restoring) throw new Error('A load is already in progress.');
    return saved;
  };

  const flight: PilotedFlight = {
    record,
    get ended() { return core.ended; },
    get markerVersion() { return versionBase + core.markerVersion; },
    get restoring() { return restoring; },
    state: () => core.state(),
    setManual(on: boolean): void {
      if (restoring) return;
      logOp({ k: 'manual', on });
      core.setManual(on);
    },
    setHold(hold: PilotHold): void {
      if (restoring) return;
      logOp({ k: 'hold', hold });
      core.setHold(hold);
    },
    setInput(input: Partial<PilotInput>): void {
      if (restoring) return;
      logOp({ k: 'input', input: { ...input } });
      core.setInput(input);
    },
    setThrottle(level: number): void {
      if (restoring) return;
      logOp({ k: 'throttle', level });
      core.setThrottle(level);
    },
    advance(dt: number): void {
      if (restoring || core.ended || !(dt > 0)) return;
      logStep(dt);
      core.advance(dt);
    },
    checkpoint(): PilotCheckpoint | null {
      const newest = record.samples[record.samples.length - 1];
      if (restoring || finished || core.ended || !newest || !(newest.t >= 0)) return null;
      const cp: PilotCheckpoint = Object.freeze({ t: newest.t, altitude: newest.altitude });
      checkpoints.set(cp, { owner, head: seal() });
      return cp;
    },
    restore(cp: PilotCheckpoint): void {
      const saved = validate(cp);
      const next = buildFlight(def, liftoffAt);
      const cursor = logCursor(saved.head);
      while (cursor.step(next)) { /* replay */ }
      commit(next, saved.head);
    },
    async restoreAsync(cp, opts = {}): Promise<void> {
      const saved = validate(cp);
      const { signal, onProgress } = opts;
      const budget = Math.max(0, opts.budgetMs ?? 12);
      if (signal?.aborted) throw abortError();
      const next = buildFlight(def, liftoffAt);
      const cursor = logCursor(saved.head);
      let aborted = false;
      const cancel = (): void => { aborted = true; };
      signal?.addEventListener('abort', cancel);
      cancelRestore = cancel;
      restoring = true;
      let played = 0;
      try {
        for (;;) {
          const sliceStart = performance.now();
          let more = true;
          // At least one step per slice, so a tiny budget still gets there.
          do {
            more = cursor.step(next);
            if (more) played++;
          } while (more && !aborted && performance.now() - sliceStart < budget);
          if (aborted) throw abortError();
          if (!more) break;
          onProgress?.(Math.min(1, played / Math.max(1, cursor.steps)));
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
          if (aborted) throw abortError();
        }
        commit(next, saved.head);
      } finally {
        signal?.removeEventListener('abort', cancel);
        if (cancelRestore === cancel) cancelRestore = null;
        restoring = false;
      }
      onProgress?.(1);
    },
    finish(): FlightRecord {
      // A load in progress is dropped: the flight as it is now is the one that ends.
      cancelRestore?.();
      finished = true;
      return core.finish();
    },
  };
  return flight;
}
