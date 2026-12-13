// Flying a mission by hand, on the shared flight deck: throttle lever bottom left, hold-to-steer
// arrows bottom right, the autopilot chip and the readouts along the top. The deck is shown
// while a piloted flight is running; the mission's transport bar keeps the time controls.

import { coachAdvice, type CoachInput } from '../mission/coach';
import type { PilotCheckpoint, PilotState, PilotedFlight } from '../mission/pilot';
import { snapshotAt } from '../mission/snapshot';
import { DECK_FINE_SCALE, createFlightDeck, type DeckInput, type DeckState } from './flightDeck';
import { createNavball } from './navball';
import { navballAttitude } from './navballMath';
import { createPilotCoach } from './pilotCoach';

/** The orbit the mission aims for, altitudes in metres. The coach reads its advice against it. */
export interface PilotTarget {
  periapsis: number;
  apoapsis: number;
}

/** Used when the caller does not say what the mission aims for. */
export const DEFAULT_PILOT_TARGET: PilotTarget = { periapsis: 170e3, apoapsis: 170e3 };

/** The coach text is refreshed at most this often, ms: advice changes slowly and the DOM should not churn. */
export const COACH_INTERVAL_MS = 250;

export interface PilotControls {
  /** The flight being flown, or null when none is. Shows or hides the deck. `target` is the mission's orbit, for the coach. A different flight forgets the save point. */
  setFlight(flight: PilotedFlight | null, target?: PilotTarget): void;
  /** Refresh the readouts. Call once a frame while a flight is running. */
  update(): void;
  /** True while a save point of the current flight exists. */
  hasSave(): boolean;
}

export interface PilotControlCallbacks {
  onStart(): void;
  onEnd(): void;
  /** The flight was put back to the save point; refresh whatever shows the record. */
  onLoad?(): void;
  /** A save point was just taken. */
  onSave?(): void;
}

/** How long "Saved at ..." stays up, ms. */
export const SAVE_NOTE_MS = 2000;
const FLIGHT_OVER_NOTE = 'Flight over. Load save to try again, or close to see the report.';

/** Mission time as T+m:ss. */
export function saveTimeText(t: number): string {
  const s = Math.max(0, Math.floor(t));
  return `T+${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Altitude for a label: metres under a kilometre, whole kilometres from 10 km. */
export function saveAltitudeText(m: number): string {
  if (m < 1000) return `${Math.round(m)} m`;
  const km = m / 1000;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

/** The throttle as the engines have it: solid motors and fixed-thrust engines say so. */
export function throttleText(s: PilotState): string {
  if (s.engineThrottle === null || s.throttleMin === null) return s.solidBurning ? 'solid motors' : 'engines off';
  const actual = Math.round(s.engineThrottle * 100);
  if (s.throttleMin >= 0.999) return `${actual}% · fixed`;
  const cmd = Math.round(s.throttle * 100);
  return s.manual && Math.abs(cmd - actual) >= 2 ? `${actual}% → ${cmd}%` : `${actual}%`;
}
/** Steering and throttle rates are cut to this while Shift is held, for small corrections. */
export const FINE_SCALE = DECK_FINE_SCALE;

const NO_INPUT: DeckInput = { rotate: 0, tilt: 0, throttle: 0 };

/** A control newly pushed in a direction. Letting go, or Shift changing the rate, is not one. */
const pushed = (now: number, before: number): boolean => now !== 0 && Math.sign(now) !== Math.sign(before);

function deckState(s: PilotState, onPad: boolean, toLiftoffS = 0, loading = false): DeckState {
  const prograde = s.manual && s.hold === 'prograde';
  const retrograde = s.manual && s.hold === 'retrograde';
  // The nose as it is; the arrow shows where it is still heading while it catches the command up.
  const nose = s.noseTiltDeg.toFixed(0), want = s.tiltDeg.toFixed(0);
  const burning = s.engineThrottle !== null || s.solidBurning;
  return {
    // By hand the lever shows the pilot's command; under the autopilot it follows the engines.
    throttle: s.manual ? s.throttle : (s.engineThrottle ?? (s.solidBurning ? 1 : 0)),
    throttleText: throttleText(s),
    // Staging is automatic, so the engine switch only reports whether anything is burning.
    engineOn: burning,
    engineText: 'Auto',
    engineDisabled: true,
    activeToggles: prograde ? ['airflow'] : retrograde ? ['retrograde'] : [],
    // The arrows are greyed out on the pad: say when they come alive.
    modeText: onPad ? (toLiftoffS > 0.5 ? `Liftoff in ${Math.ceil(toLiftoffS)} s` : 'Liftoff') : !s.manual ? 'Autopilot' : prograde ? 'Manual · airflow' : retrograde ? 'Manual · retrograde' : 'Manual',
    // Clamped to the pad, steering does nothing until release.
    steerDisabled: onPad || loading,
    manual: s.manual,
    readouts: [
      { label: 'Nose from vertical', value: s.manual && want !== nose ? `${nose}° → ${want}°` : `${nose}°` },
      { label: 'Heading', value: s.manual ? `${s.headingDeg.toFixed(0)}°` : 'auto' },
      {
        label: 'Off airflow',
        // In thin air the angle to the airflow stops mattering.
        value: s.q > 500 ? `${s.alphaDeg.toFixed(0)}°` : '—',
        tone: s.airflow === 'ok' ? undefined : s.airflow,
      },
    ],
  };
}

/** What the coach needs, read off the flight as it is now; null before the first sample exists. */
function coachInput(flight: PilotedFlight, state: PilotState, target: PilotTarget): CoachInput | null {
  const samples = flight.record.samples;
  if (!samples || samples.length === 0) return null;
  const newest = samples[samples.length - 1];
  const snap = snapshotAt(flight.record, newest.t);
  const r = Math.hypot(snap.pos[0], snap.pos[1], snap.pos[2]);
  const radial = r > 0 ? (snap.pos[0] * snap.vel[0] + snap.pos[1] * snap.vel[1] + snap.pos[2] * snap.vel[2]) / r : 0;
  const launched = newest.t >= 0;
  return {
    launched,
    secondsToLiftoff: launched ? null : -newest.t,
    ended: state.ended,
    manual: state.manual,
    hold: state.hold,
    altitude: snap.altitude,
    speed: snap.speed,
    verticalSpeed: snap.verticalSpeed ?? radial,
    apoapsis: snap.apoapsis ?? null,
    periapsis: snap.periapsis ?? null,
    noseTiltDeg: state.noseTiltDeg,
    airflow: state.airflow,
    q: state.q,
    thrusting: snap.thrust > 1,
    targetPeriapsis: target.periapsis,
    targetApoapsis: target.apoapsis,
  };
}

export function createPilotControls(missionRoot: HTMLElement, cb: PilotControlCallbacks): PilotControls {
  let flight: PilotedFlight | null = null;
  let last = NO_INPUT;
  /** True while "Load save" is replaying the flight in the background: the controls are dead. */
  let loading = false;
  let loadAbort: AbortController | null = null;

  // ---------- Start button, in the mission header next to Fly ----------
  const startBtn = document.createElement('button');
  startBtn.className = 'sfb-btn msn-pilot-start';
  startBtn.textContent = 'Fly it yourself';
  startBtn.type = 'button';
  startBtn.title = 'Launch now and steer it by hand';
  startBtn.addEventListener('click', () => { startBtn.blur(); cb.onStart(); });
  const headerRight = missionRoot.querySelector('.msn-header-right');
  const flyBtn = headerRight?.querySelector('.sfb-btn-primary');
  if (headerRight && flyBtn) headerRight.insertBefore(startBtn, flyBtn);
  else headerRight?.append(startBtn);

  // ---------- Flight deck ----------
  const takeManual = (): void => { flight?.setManual(true); };

  const deck = createFlightDeck({
    root: missionRoot,
    // Tilt +1 (W) tips the nose toward the horizon.
    tiltLabels: ['Nose down', 'Nose up'],
    rotateLabels: ['Left', 'Right'],
    toggles: [{
      id: 'airflow',
      label: 'Airflow',
      key: 'g',
      title: 'G: keep the nose on the oncoming air, like a real gravity turn',
    }, {
      id: 'retrograde',
      label: 'Retrograde',
      key: 'h',
      title: 'H: point the tail along the flight path, nose against the oncoming air',
    }],
    onInput(input) {
      if (loading) return;
      const takeOver = pushed(input.rotate, last.rotate) || pushed(input.tilt, last.tilt) || pushed(input.throttle, last.throttle);
      last = { ...input };
      if (takeOver) takeManual();
      flight?.setInput({ pitch: input.tilt, yaw: input.rotate, throttle: input.throttle });
    },
    onThrottle(level) {
      if (loading) return;
      takeManual();
      flight?.setThrottle(level);
    },
    onToggle(id) {
      const target = id === 'airflow' ? 'prograde' : id === 'retrograde' ? 'retrograde' : null;
      if (!target || !flight || loading) return;
      const s = flight.state();
      if (!s.manual) flight.setManual(true);
      // One hold at a time: pressing the one already on lets go of it.
      flight.setHold(s.manual && s.hold === target ? 'attitude' : target);
    },
    // The switch is shown disabled: the autopilot lights and stages the engines.
    onEngine() {},
    onMode() { if (!loading) flight?.setManual(!flight.state().manual); },
    onExit: () => cb.onEnd(),
    isActive: () => flight !== null && !missionRoot.classList.contains('sfb-hidden'),
  });

  // ---------- Save point: two small buttons and a note in the top bar, beside the mode chip ----------
  let saved: PilotCheckpoint | null = null;
  let noteTimer = 0;
  let noteShown = '';
  const saveGroup = document.createElement('div');
  saveGroup.className = 'msn-save';
  const saveButton = (label: string, text: string): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'fdk-btn msn-save-btn';
    b.textContent = text;
    b.setAttribute('aria-label', label);
    return b;
  };
  const saveBtn = saveButton('Save point', 'Save point');
  saveBtn.title = 'Save the flight here; Load save comes back to this moment';
  const loadBtn = saveButton('Load save', 'Load save');
  loadBtn.disabled = true;
  const saveNote = document.createElement('span');
  saveNote.className = 'msn-save-note';
  saveNote.setAttribute('role', 'status');
  saveNote.hidden = true;
  saveGroup.append(saveBtn, loadBtn, saveNote);
  const deckTop = missionRoot.querySelector('.fdk-top');
  deckTop?.insertBefore(saveGroup, deckTop.querySelector('.fdk-time'));

  const showNote = (text: string): void => {
    if (text === noteShown) return;
    noteShown = text;
    saveNote.textContent = text;
    saveNote.hidden = text === '';
  };
  const flashNote = (text: string): void => {
    window.clearTimeout(noteTimer);
    showNote(text);
    noteTimer = window.setTimeout(() => { noteTimer = 0; showNote(''); }, SAVE_NOTE_MS);
  };
  const refreshSaveButtons = (): void => {
    loadBtn.disabled = saved === null || loading;
    const label = saved ? `Load save from ${saveTimeText(saved.t)}, ${saveAltitudeText(saved.altitude)}` : 'Load save';
    loadBtn.setAttribute('aria-label', label);
    loadBtn.title = label;
  };
  /** Like the deck's buttons: a second finger's tap sends no click, so act on its pointerup. */
  const tapButton = (node: HTMLButtonElement, action: () => void): void => {
    let firedAt = -Infinity;
    node.addEventListener('pointerup', (e) => {
      if (e.isPrimary !== false || node.disabled) return;
      firedAt = e.timeStamp;
      action();
    });
    node.addEventListener('click', (e) => {
      node.blur();
      if (e.timeStamp - firedAt < 700) return;
      action();
    });
  };
  tapButton(saveBtn, () => {
    if (!flight) return;
    const cp = flight.checkpoint();
    if (!cp) {
      flashNote('Nothing to save yet.');
      return;
    }
    saved = cp;
    refreshSaveButtons();
    flashNote(`Saved at ${saveTimeText(cp.t)}`);
    cb.onSave?.();
  });
  tapButton(loadBtn, () => {
    if (!flight || !saved || loading) return;
    // Keys held now were not held then: let go, so the restored flight starts with nothing pressed.
    deck.release();
    last = NO_INPUT;
    const target = flight;
    const point = saved;
    const controller = new AbortController();
    loadAbort = controller;
    loading = true;
    window.clearTimeout(noteTimer);
    noteTimer = 0;
    showNote('Loading save… 0%');
    refreshSaveButtons();
    controls.update();
    /** True while this load is still the current one (not closed or replaced meanwhile). */
    const current = (): boolean => loadAbort === controller;
    const settle = (): void => {
      loading = false;
      loadAbort = null;
      refreshSaveButtons();
    };
    target
      .restoreAsync(point, {
        signal: controller.signal,
        onProgress: (fraction) => {
          if (current()) showNote(`Loading save… ${Math.min(99, Math.floor(fraction * 100))}%`);
        },
      })
      .then(
        () => {
          if (!current()) return;
          settle();
          target.setInput({ pitch: 0, yaw: 0, throttle: 0 });
          flashNote(`Loaded ${saveTimeText(point.t)}`);
          cb.onLoad?.();
          controls.update();
        },
        (err: unknown) => {
          if (!current()) return;
          settle();
          if ((err as { name?: string } | null)?.name === 'AbortError') {
            showNote('');
            return;
          }
          flashNote('Could not load the save.');
        },
      );
  });

  // ---------- Attitude ball: above the toggles and steering arrows, shown while hand-flying ----------
  const navball = createNavball();
  navball.el.hidden = true;
  const deckRight = missionRoot.querySelector('.fdk-right');
  if (deckRight) deckRight.prepend(navball.el);
  let lastHeading = 0;

  // ---------- Coach: one line of advice between the readouts and the controls ----------
  const coach = createPilotCoach();
  coach.el.hidden = true;
  const deckEl = missionRoot.querySelector('.fdk');
  const deckBody = deckEl?.querySelector('.fdk-body');
  if (deckEl && deckBody) deckEl.insertBefore(coach.el, deckBody);
  else deckEl?.append(coach.el);
  let target = DEFAULT_PILOT_TARGET;
  let lastCoachMs = -Infinity;

  const controls: PilotControls = {
    hasSave: () => saved !== null,
    setFlight(next: PilotedFlight | null, nextTarget?: PilotTarget): void {
      // Let go on the outgoing flight; the next one starts with nothing held.
      deck.release();
      last = NO_INPUT;
      if (next !== flight) {
        // A load in progress belongs to the flight being left: drop it.
        if (loadAbort) {
          const controller = loadAbort;
          loadAbort = null;
          loading = false;
          controller.abort();
        }
        // A save point belongs to its flight.
        saved = null;
        window.clearTimeout(noteTimer);
        noteTimer = 0;
        showNote('');
        refreshSaveButtons();
      }
      flight = next;
      target = nextTarget ?? DEFAULT_PILOT_TARGET;
      lastCoachMs = -Infinity;
      coach.el.hidden = next === null;
      if (next === null) coach.update(null);
      deck.setVisible(next !== null);
      navball.el.hidden = next === null;
      missionRoot.classList.toggle('msn-piloting', next !== null);
      startBtn.textContent = next ? 'Restart flight' : 'Fly it yourself';
    },
    update(): void {
      if (!flight) return;
      const newest = flight.record.samples?.[flight.record.samples.length - 1];
      const onPad = newest !== undefined && newest.t < 0;
      const state = flight.state();
      deck.update(deckState(state, onPad, onPad ? -newest.t : 0, loading));
      saveBtn.disabled = onPad || state.ended || loading;
      // A flight that is over with a save to go back to says so until it is loaded or closed.
      if (loading) {
        // The progress note owns the line until the load settles.
      } else if (state.ended && saved) {
        window.clearTimeout(noteTimer);
        noteTimer = 0;
        showNote(FLIGHT_OVER_NOTE);
      } else if (noteShown === FLIGHT_OVER_NOTE) {
        showNote('');
      }
      if (state.nav) {
        const att = navballAttitude({ ...state.nav, lastHeadingDeg: lastHeading });
        lastHeading = att.headingDeg;
        navball.update(att);
      }
      const now = performance.now();
      if (now - lastCoachMs >= COACH_INTERVAL_MS) {
        lastCoachMs = now;
        const input = coachInput(flight, state, target);
        coach.update(input ? coachAdvice(input) : null);
      }
    },
  };
  return controls;
}
