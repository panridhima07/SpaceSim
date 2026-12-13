// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { PilotInput, PilotState, PilotedFlight } from '../mission/pilot';
import { FINE_SCALE, createPilotControls, throttleText, type PilotControls } from './pilotControls';

function fakeFlight() {
  const input: PilotInput = { pitch: 0, yaw: 0, throttle: 0 };
  const st: PilotState = {
    manual: false, hold: 'attitude', tiltDeg: 0, headingDeg: 90, throttle: 1,
    engineThrottle: null, throttleMin: null, solidBurning: true, noseTiltDeg: 0, alphaDeg: 0, q: 0, airflow: 'ok', ended: false,
  };
  const flight = {
    record: {} as PilotedFlight['record'],
    ended: false,
    markerVersion: 0,
    state: () => st,
    setManual: vi.fn((on: boolean) => { st.manual = on; if (on) st.hold = 'attitude'; }),
    setHold: vi.fn((hold: PilotState['hold']) => { st.hold = hold; }),
    setInput: (next: Partial<PilotInput>) => { Object.assign(input, next); },
    setThrottle: vi.fn((level: number) => { st.throttle = level; }),
    advance: vi.fn(),
    finish: vi.fn(),
    checkpoint: vi.fn(() => ({ t: 92, altitude: 48400 })),
    restore: vi.fn(),
    restoring: false,
    restoreAsync: vi.fn((_cp: unknown, _opts?: unknown) => Promise.resolve()),
  };
  return { flight: flight as unknown as PilotedFlight, input, st, spies: flight };
}

const key = (type: 'keydown' | 'keyup', k: string, init: KeyboardEventInit = {}): KeyboardEvent => {
  const e = new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true, ...init });
  window.dispatchEvent(e);
  return e;
};

/** jsdom has no PointerEvent; the deck only needs the id, the button and where it is. */
const pointer = (node: Element, type: string, clientY = 0): void => {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientY });
  Object.defineProperty(e, 'pointerId', { value: 1 });
  node.dispatchEvent(e);
};

let root: HTMLElement;
let controls: PilotControls;
let f: ReturnType<typeof fakeFlight>;
let onStart: () => void;
let onEnd: () => void;
let onSave: () => void;
let onLoad: () => void;

const find = <T extends HTMLElement = HTMLButtonElement>(selector: string): T => root.querySelector<T>(selector)!;
const labelled = (label: string): HTMLButtonElement => find(`button[aria-label="${label}"]`);
const readout = (label: string): HTMLElement =>
  [...root.querySelectorAll<HTMLElement>('.fdk-readout')].find((n) => n.querySelector('.fdk-readout-label')!.textContent === label)!;

beforeEach(() => {
  document.body.innerHTML = '<div class="msn-root"><div class="msn-header-right"><button class="sfb-btn-primary">Fly</button></div></div>';
  root = document.querySelector<HTMLElement>('.msn-root')!;
  onStart = vi.fn();
  onEnd = vi.fn();
  onSave = vi.fn();
  onLoad = vi.fn();
  controls = createPilotControls(root, { onStart, onEnd, onSave, onLoad });
  f = fakeFlight();
  controls.setFlight(f.flight);
  controls.update();
});

// A deck left showing would go on taking the next test's keys.
afterEach(() => controls.setFlight(null));

describe('mission flight deck', () => {
  it('shows with a flight and goes away with it, along with the header button caption', () => {
    const start = find('.msn-pilot-start');
    expect(find('.fdk').classList.contains('fdk-hidden')).toBe(false);
    expect(root.classList.contains('msn-piloting')).toBe(true);
    expect(start.textContent).toBe('Restart flight');
    expect(start.nextElementSibling?.textContent).toBe('Fly');
    start.click();
    expect(onStart).toHaveBeenCalledOnce();

    controls.setFlight(null);
    expect(find('.fdk').classList.contains('fdk-hidden')).toBe(true);
    expect(root.classList.contains('msn-piloting')).toBe(false);
    expect(start.textContent).toBe('Fly it yourself');
    expect(key('keydown', 'w').defaultPrevented).toBe(false);
  });

  it('steers while a key is held and stops when it is let go', () => {
    key('keydown', 'w');
    expect(f.st.manual).toBe(true);
    expect(f.input.pitch).toBe(1);
    key('keydown', 'd');
    expect(f.input).toMatchObject({ pitch: 1, yaw: 1 });
    key('keyup', 'w');
    expect(f.input).toMatchObject({ pitch: 0, yaw: 1 });
    key('keyup', 'd');
    expect(f.input).toMatchObject({ pitch: 0, yaw: 0, throttle: 0 });
  });

  it('takes control from an on-screen button held down', () => {
    for (const [label, axis, value] of [['Nose down', 'pitch', 1], ['Nose up', 'pitch', -1], ['Left', 'yaw', -1], ['Right', 'yaw', 1]] as const) {
      f.st.manual = false;
      pointer(labelled(label), 'pointerdown');
      expect(f.st.manual).toBe(true);
      expect(f.input[axis]).toBe(value);
      pointer(labelled(label), 'pointerup');
      expect(f.input[axis]).toBe(0);
    }
  });

  it('opens and closes the throttle with E and Q, taking control', () => {
    key('keydown', 'e');
    expect(f.st.manual).toBe(true);
    expect(f.input.throttle).toBe(1);
    key('keyup', 'e');
    key('keydown', 'q');
    expect(f.input.throttle).toBe(-1);
  });

  it('does not take control back when a key held through T is let go', () => {
    key('keydown', 'w');
    key('keydown', 'd');
    key('keydown', 't');
    expect(f.st.manual).toBe(false);
    key('keyup', 'w');
    key('keyup', 'd');
    expect(f.st.manual).toBe(false);
    expect(f.input).toMatchObject({ pitch: 0, yaw: 0 });
  });

  it('leaves Ctrl combinations to the browser', () => {
    const e = key('keydown', 'w', { ctrlKey: true });
    expect(f.st.manual).toBe(false);
    expect(f.input.pitch).toBe(0);
    expect(e.defaultPrevented).toBe(false);
    key('keydown', 'Control');
    expect(f.input.throttle).toBe(0);
  });

  it('steers gently with Shift held', () => {
    key('keydown', 'Shift', { shiftKey: true });
    expect(f.st.manual).toBe(false);
    key('keydown', 'W', { shiftKey: true });
    expect(f.input.pitch).toBeCloseTo(FINE_SCALE);
    key('keyup', 'Shift');
    expect(f.input.pitch).toBe(1);
    key('keyup', 'w');
    expect(f.input.pitch).toBe(0);
  });

  it('keeps arrow keys from scrolling and ignores typing in fields', () => {
    expect(key('keydown', 'ArrowUp').defaultPrevented).toBe(true);
    expect(f.input.pitch).toBe(1);
    key('keyup', 'ArrowUp');

    const field = document.createElement('input');
    root.append(field);
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    expect(f.input.yaw).toBe(0);
  });

  it('ignores keys while the mission view is hidden', () => {
    root.classList.add('sfb-hidden');
    expect(key('keydown', 'w').defaultPrevented).toBe(false);
    expect(f.st.manual).toBe(false);
  });

  it('drops every held key when the window loses focus', () => {
    key('keydown', 'w');
    key('keydown', 'e');
    window.dispatchEvent(new Event('blur'));
    expect(f.input).toMatchObject({ pitch: 0, yaw: 0, throttle: 0 });
  });

  it('starts a new flight with nothing held', () => {
    key('keydown', 'w');
    const next = fakeFlight();
    controls.setFlight(next.flight);
    expect(f.input.pitch).toBe(0);
    expect(next.st.manual).toBe(false);
    expect(next.input.pitch).toBe(0);
  });

  it('G takes control and follows the airflow, and G again holds the attitude', () => {
    key('keydown', 'g');
    expect(f.st.manual).toBe(true);
    expect(f.st.hold).toBe('prograde');
    controls.update();
    expect(labelled('Airflow').getAttribute('aria-pressed')).toBe('true');
    expect(find('.fdk-mode').textContent).toBe('Manual · airflow');
    key('keyup', 'g');
    labelled('Airflow').click();
    expect(f.st.hold).toBe('attitude');
    controls.update();
    expect(labelled('Airflow').getAttribute('aria-pressed')).toBe('false');
  });

  it('H holds retrograde, and the two holds replace each other', () => {
    key('keydown', 'h');
    key('keyup', 'h');
    expect(f.st.manual).toBe(true);
    expect(f.st.hold).toBe('retrograde');
    controls.update();
    expect(labelled('Retrograde').getAttribute('aria-pressed')).toBe('true');
    expect(labelled('Airflow').getAttribute('aria-pressed')).toBe('false');
    expect(find('.fdk-mode').textContent).toBe('Manual · retrograde');
    key('keydown', 'g');
    key('keyup', 'g');
    expect(f.st.hold).toBe('prograde');
    labelled('Retrograde').click();
    expect(f.st.hold).toBe('retrograde');
    labelled('Retrograde').click();
    expect(f.st.hold).toBe('attitude');
  });

  it('shows the attitude ball only while a flight is flown, with a readout', () => {
    const ball = find<HTMLElement>('.sfb-navball');
    expect(ball.hidden).toBe(false);
    f.st.nav = { nose: [0, 1, 0], rollUp: [0, 0, 1], up: [0, 0, 1], north: [0, 1, 0], velocity: [100, 0, 0] };
    controls.update();
    expect(find('.sfb-navball-readout').textContent).toBe('Pitch 0°  Hdg 000°');
    controls.setFlight(null);
    expect(ball.hidden).toBe(true);
  });

  it('sets the throttle outright with Z, X, the lever and its end buttons', () => {
    key('keydown', 'x');
    expect(f.spies.setThrottle).toHaveBeenLastCalledWith(0);
    expect(f.st.manual).toBe(true);
    key('keydown', 'z');
    expect(f.spies.setThrottle).toHaveBeenLastCalledWith(1);

    f.st.manual = false;
    labelled('Minimum throttle').click();
    expect(f.spies.setThrottle).toHaveBeenLastCalledWith(0);
    expect(f.st.manual).toBe(true);
    labelled('Maximum throttle').click();
    expect(f.spies.setThrottle).toHaveBeenLastCalledWith(1);

    f.st.manual = false;
    find('.fdk-track').getBoundingClientRect = () => ({ top: 0, bottom: 100, height: 100 }) as DOMRect;
    pointer(find('.fdk-lever'), 'pointerdown', 25);
    expect(f.spies.setThrottle).toHaveBeenLastCalledWith(0.75);
    expect(f.st.manual).toBe(true);
  });

  it('switches the autopilot with T and with the mode chip', () => {
    const chip = find('button.fdk-mode');
    expect(chip.textContent).toBe('Autopilot');
    key('keydown', 't');
    expect(f.st.manual).toBe(true);
    controls.update();
    expect(chip.textContent).toBe('Manual');
    chip.click();
    expect(f.st.manual).toBe(false);
  });

  it('reports the engines on a switch that cannot be pressed, and has no stage button', () => {
    const engine = find('.fdk-engine');
    expect(engine.disabled).toBe(true);
    expect(engine.textContent).toBe('Auto');
    expect(engine.getAttribute('aria-pressed')).toBe('true');
    f.st.solidBurning = false;
    controls.update();
    expect(engine.getAttribute('aria-pressed')).toBe('false');
    expect(root.querySelector('.fdk-stage')).toBeNull();
    expect(key('keydown', ' ').defaultPrevented).toBe(false);
  });

  it('shows where the nose is, where it is heading and how far off the airflow', () => {
    const value = (label: string): string => readout(label).querySelector('b')!.textContent!;
    expect(value('Nose from vertical')).toBe('0°');
    expect(value('Heading')).toBe('auto');
    expect(value('Off airflow')).toBe('—');

    Object.assign(f.st, { manual: true, noseTiltDeg: 5, tiltDeg: 12, headingDeg: 95, q: 20000, alphaDeg: 14, airflow: 'warn' });
    controls.update();
    expect(value('Nose from vertical')).toBe('5° → 12°');
    expect(value('Heading')).toBe('95°');
    expect(value('Off airflow')).toBe('14°');
    expect(readout('Off airflow').classList.contains('is-warn')).toBe(true);

    f.st.airflow = 'danger';
    controls.update();
    expect(readout('Off airflow').classList.contains('is-danger')).toBe(true);
    expect(readout('Off airflow').classList.contains('is-warn')).toBe(false);
  });

  it('shows the coach strip with a flight, tells the pad from the climb, and drops it with the flight', () => {
    const host = (): HTMLElement => find<HTMLElement>('.msn-coach-host');
    const text = (): string => find('.msn-coach-text').textContent ?? '';
    // The fake flight has no samples yet: the strip is there but says nothing.
    expect(host().hidden).toBe(false);
    expect(host().parentElement).toBe(find('.fdk'));
    expect(text()).toBe('');

    const sample = (t: number, altitude: number, speed: number) => ({
      t, pos: [6.4e6 + altitude, 0, 0], quat: [0, 0, 0, 1], vel: [speed, 0, 0], altitude, speed, mach: 0, q: 0, accelG: 1,
      mass: 1e5, thrust: 1e6, stage: 0, apoapsis: altitude, periapsis: -6e6,
    });
    const samples: unknown[] = [sample(-6, 0, 0)];
    (f.flight.record as unknown as { samples: unknown[]; markers: unknown[] }).samples = samples;
    (f.flight.record as unknown as { markers: unknown[] }).markers = [];
    vi.spyOn(performance, 'now').mockReturnValue(1000);
    controls.setFlight(f.flight);
    controls.update();
    expect(text()).toMatch(/^Liftoff in 6 s\./);

    // Within 250 ms of real time nothing is recomputed; later it is.
    samples.push(sample(30, 4000, 300));
    vi.mocked(performance.now).mockReturnValue(1100);
    controls.update();
    expect(text()).toMatch(/^Liftoff in 6 s\./);
    vi.mocked(performance.now).mockReturnValue(1300);
    controls.update();
    expect(text()).toContain('Autopilot');

    f.st.manual = true;
    vi.mocked(performance.now).mockReturnValue(1600);
    controls.update();
    expect(text()).toContain('Nose down');

    controls.setFlight(null);
    expect(host().hidden).toBe(true);
    expect(text()).toBe('');
    vi.restoreAllMocks();
  });

  it('gives the coach the mission target when one is passed', () => {
    const rec = f.flight.record as unknown as { samples: unknown[]; markers: unknown[] };
    rec.markers = [];
    rec.samples = [{
      t: 200, pos: [6.5e6, 0, 0], quat: [0, 0, 0, 1], vel: [4000, 0, 0], altitude: 100e3, speed: 4000, mach: 0, q: 0,
      accelG: 1, mass: 1e4, thrust: 1e5, stage: 1, apoapsis: 90e3, periapsis: -3e6,
    }];
    f.st.manual = true;
    f.st.noseTiltDeg = 70;
    controls.setFlight(f.flight, { periapsis: 529e3, apoapsis: 529e3 });
    controls.update();
    expect(find('.msn-coach-text').textContent).toContain('529 km');
  });

  it('ends the flight from the close button', () => {
    labelled('Close flight controls').click();
    expect(onEnd).toHaveBeenCalledOnce();
  });
});

describe('save point', () => {
  const saveBtn = (): HTMLButtonElement => find('.msn-save-btn[aria-label="Save point"]');
  const loadBtn = (): HTMLButtonElement => find('.msn-save-btn:not([aria-label="Save point"])');
  const note = (): HTMLElement => find<HTMLElement>('.msn-save-note');

  it('has Save point and Load save in the top bar, Load disabled until something is saved', () => {
    expect(saveBtn().parentElement?.parentElement).toBe(find('.fdk-top'));
    expect(saveBtn().textContent).toBe('Save point');
    expect(saveBtn().disabled).toBe(false);
    expect(loadBtn().textContent).toBe('Load save');
    expect(loadBtn().disabled).toBe(true);
    expect(controls.hasSave()).toBe(false);
    loadBtn().click();
    expect(f.spies.restore).not.toHaveBeenCalled();
  });

  it('saves, says so briefly, names the saved moment, and loads it back', async () => {
    vi.useFakeTimers();
    saveBtn().click();
    expect(f.spies.checkpoint).toHaveBeenCalledOnce();
    expect(onSave).toHaveBeenCalledOnce();
    expect(controls.hasSave()).toBe(true);
    expect(note().hidden).toBe(false);
    expect(note().textContent).toBe('Saved at T+1:32');
    expect(loadBtn().disabled).toBe(false);
    expect(loadBtn().getAttribute('aria-label')).toBe('Load save from T+1:32, 48 km');
    vi.advanceTimersByTime(2100);
    expect(note().hidden).toBe(true);

    key('keydown', 'w');
    loadBtn().click();
    await vi.waitFor(() => expect(onLoad).toHaveBeenCalledOnce());
    expect(f.spies.restoreAsync).toHaveBeenCalledWith({ t: 92, altitude: 48400 }, expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(f.spies.restore).not.toHaveBeenCalled();
    expect(note().textContent).toBe('Loaded T+1:32');
    // The steering key held at load time is let go of.
    expect(f.input).toMatchObject({ pitch: 0, yaw: 0, throttle: 0 });
    vi.useRealTimers();
  });

  it('refuses to save when the flight cannot be saved, and offers nothing before liftoff', () => {
    f.spies.checkpoint.mockReturnValueOnce(null as never);
    saveBtn().click();
    expect(controls.hasSave()).toBe(false);
    expect(loadBtn().disabled).toBe(true);
    expect(onSave).not.toHaveBeenCalled();

    (f.flight.record as unknown as { samples: unknown[] }).samples = [{ t: -3 }];
    controls.update();
    expect(saveBtn().disabled).toBe(true);
  });

  it('says the flight is over while a save exists, and clears it on load', async () => {
    saveBtn().click();
    f.st.ended = true;
    controls.update();
    expect(note().textContent).toMatch(/^Flight over\. Load save to try again/);
    expect(saveBtn().disabled).toBe(true);
    expect(loadBtn().disabled).toBe(false);
    f.st.ended = false;
    loadBtn().click();
    await vi.waitFor(() => expect(note().textContent).toBe('Loaded T+1:32'));
  });

  describe('while loading', () => {
    /** A load that stays pending until the test settles it. */
    function pendingLoad() {
      let resolve!: () => void;
      let reject!: (e: unknown) => void;
      let opts!: { signal: AbortSignal; onProgress(x: number): void };
      f.spies.restoreAsync.mockImplementationOnce((_cp: unknown, o?: unknown) => {
        opts = o as typeof opts;
        return new Promise<void>((res, rej) => { resolve = res; reject = rej; });
      });
      saveBtn().click();
      loadBtn().click();
      return { resolve: () => resolve(), reject: (e: unknown) => reject(e), opts: () => opts };
    }
    const steer = (): HTMLButtonElement => labelled('Left');

    it('shows the progress, disables Save, Load and steering, and puts them back when it is done', async () => {
      const load = pendingLoad();
      expect(note().hidden).toBe(false);
      expect(note().textContent).toBe('Loading save… 0%');
      expect(saveBtn().disabled).toBe(true);
      expect(loadBtn().disabled).toBe(true);
      expect(steer().disabled).toBe(true);
      expect(onLoad).not.toHaveBeenCalled();

      load.opts().onProgress(0.42);
      expect(note().textContent).toBe('Loading save… 42%');
      // The per-frame refresh leaves the progress note alone, and the buttons dead.
      controls.update();
      expect(note().textContent).toBe('Loading save… 42%');
      expect(saveBtn().disabled).toBe(true);
      // Keys and a second tap do nothing.
      key('keydown', 'w');
      key('keyup', 'w');
      expect(f.st.manual).toBe(false);
      loadBtn().click();
      expect(f.spies.restoreAsync).toHaveBeenCalledOnce();

      load.opts().onProgress(1);
      expect(note().textContent).toBe('Loading save… 99%');
      load.resolve();
      await vi.waitFor(() => expect(onLoad).toHaveBeenCalledOnce());
      expect(note().textContent).toBe('Loaded T+1:32');
      expect(saveBtn().disabled).toBe(false);
      expect(loadBtn().disabled).toBe(false);
      expect(steer().disabled).toBe(false);
    });

    it('says so when the load fails, and gives the buttons back', async () => {
      const load = pendingLoad();
      load.reject(new Error('boom'));
      await vi.waitFor(() => expect(note().textContent).toBe('Could not load the save.'));
      expect(onLoad).not.toHaveBeenCalled();
      expect(loadBtn().disabled).toBe(false);
    });

    it('aborts when the flight controls are closed or a new flight starts', async () => {
      let load = pendingLoad();
      controls.setFlight(null);
      expect(load.opts().signal.aborted).toBe(true);
      expect(note().hidden).toBe(true);
      load.resolve();
      await Promise.resolve();
      expect(onLoad).not.toHaveBeenCalled();

      controls.setFlight(f.flight);
      controls.update();
      load = pendingLoad();
      const next = fakeFlight();
      controls.setFlight(next.flight);
      expect(load.opts().signal.aborted).toBe(true);
      controls.update();
      expect(loadBtn().disabled).toBe(true); // the new flight has no save
      expect(saveBtn().disabled).toBe(false);
      expect(note().hidden).toBe(true);
      load.reject(Object.assign(new Error('x'), { name: 'AbortError' }));
      await Promise.resolve();
      expect(note().hidden).toBe(true);
      expect(onLoad).not.toHaveBeenCalled();
    });
  });

  it('forgets the save with a new flight or when the flight goes away', () => {
    saveBtn().click();
    expect(controls.hasSave()).toBe(true);
    controls.setFlight(fakeFlight().flight);
    expect(controls.hasSave()).toBe(false);
    expect(loadBtn().disabled).toBe(true);
    expect(note().hidden).toBe(true);
    saveBtn().click();
    controls.setFlight(null);
    expect(controls.hasSave()).toBe(false);
  });
});

describe('throttleText', () => {
  const base: PilotState = {
    manual: true, hold: 'attitude', tiltDeg: 0, headingDeg: 90, throttle: 1,
    engineThrottle: null, throttleMin: null, solidBurning: false,
    noseTiltDeg: 0, alphaDeg: 0, q: 0, airflow: 'ok', ended: false,
  };
  it('says what the engines can really do', () => {
    expect(throttleText({ ...base, solidBurning: true })).toBe('solid motors');
    expect(throttleText(base)).toBe('engines off');
    expect(throttleText({ ...base, engineThrottle: 1, throttleMin: 1 })).toBe('100% · fixed');
    expect(throttleText({ ...base, engineThrottle: 0.9, throttleMin: 0.57, throttle: 0.6 })).toBe('90% → 60%');
    expect(throttleText({ ...base, engineThrottle: 0.6, throttleMin: 0.57, throttle: 0.6 })).toBe('60%');
  });
});
