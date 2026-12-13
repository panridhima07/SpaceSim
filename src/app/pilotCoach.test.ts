// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { CoachAdvice } from '../mission/coach';
import { COACH_KEY, createPilotCoach } from './pilotCoach';

const advice = (over: Partial<CoachAdvice> = {}): CoachAdvice => ({ id: 'climb', tone: 'do', text: 'Climb straight up. Do not steer yet.', ...over });

const strip = (c: ReturnType<typeof createPilotCoach>): HTMLElement => c.el.querySelector<HTMLElement>('.msn-coach')!;
const text = (c: ReturnType<typeof createPilotCoach>): HTMLElement => c.el.querySelector<HTMLElement>('.msn-coach-text')!;
const pill = (c: ReturnType<typeof createPilotCoach>): HTMLButtonElement => c.el.querySelector<HTMLButtonElement>('button.msn-coach-open')!;
const closeBtn = (c: ReturnType<typeof createPilotCoach>): HTMLButtonElement => c.el.querySelector<HTMLButtonElement>('button[aria-label="Hide coach"]')!;

/** Node 26 exposes a broken global localStorage that shadows jsdom's, so install an in-memory one. */
function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    getItem: (k: string) => map.get(k) ?? null,
    key: (i: number) => [...map.keys()][i] ?? null,
    removeItem: (k: string) => { map.delete(k); },
    setItem: (k: string, v: string) => { map.set(k, String(v)); },
  };
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage());
  document.body.innerHTML = '';
});

afterEach(() => vi.unstubAllGlobals());

describe('pilot coach strip', () => {
  it('is a polite status region with a label and a close button', () => {
    const c = createPilotCoach();
    document.body.append(c.el);
    expect(strip(c).getAttribute('role')).toBe('status');
    expect(strip(c).getAttribute('aria-live')).toBe('polite');
    expect(strip(c).querySelector('.msn-coach-label')!.textContent).toBe('Coach');
    expect(closeBtn(c)).not.toBeNull();
  });

  it('renders the text and the tone', () => {
    const c = createPilotCoach();
    c.update(advice());
    expect(text(c).textContent).toBe('Climb straight up. Do not steer yet.');
    expect(strip(c).dataset.tone).toBe('do');
    c.update(advice({ id: 'airflow-danger', tone: 'warn', text: 'Press Airflow now.' }));
    expect(text(c).textContent).toBe('Press Airflow now.');
    expect(strip(c).dataset.tone).toBe('warn');
  });

  it('does not rewrite the text while the advice is unchanged', () => {
    const c = createPilotCoach();
    c.update(advice());
    const node = text(c).firstChild;
    const spy = vi.fn();
    new MutationObserver(spy).observe(c.el, { childList: true, characterData: true, subtree: true });
    c.update(advice());
    c.update({ ...advice() });
    expect(text(c).firstChild).toBe(node);
    return Promise.resolve().then(() => expect(spy).not.toHaveBeenCalled());
  });

  it('rewrites when only the text changes under the same id', () => {
    const c = createPilotCoach();
    c.update(advice({ id: 'countdown', text: 'Liftoff in 9 s.' }));
    c.update(advice({ id: 'countdown', text: 'Liftoff in 8 s.' }));
    expect(text(c).textContent).toBe('Liftoff in 8 s.');
  });

  it('closes to a pill and opens again', () => {
    const c = createPilotCoach();
    expect(c.isOpen()).toBe(true);
    expect(strip(c).hidden).toBe(false);
    expect(pill(c).hidden).toBe(true);
    closeBtn(c).click();
    expect(c.isOpen()).toBe(false);
    expect(strip(c).hidden).toBe(true);
    expect(pill(c).hidden).toBe(false);
    pill(c).click();
    expect(c.isOpen()).toBe(true);
    expect(strip(c).hidden).toBe(false);
    expect(pill(c).hidden).toBe(true);
  });

  it('keeps updating the text while closed, so it is right when reopened', () => {
    const c = createPilotCoach();
    c.setOpen(false);
    c.update(advice());
    c.setOpen(true);
    expect(text(c).textContent).toBe('Climb straight up. Do not steer yet.');
  });

  it('remembers the choice', () => {
    const c = createPilotCoach();
    c.setOpen(false);
    expect(localStorage.getItem(COACH_KEY)).toBe('off');
    expect(COACH_KEY).toBe('astra.missionCoach');
    const again = createPilotCoach();
    expect(again.isOpen()).toBe(false);
    expect(strip(again).hidden).toBe(true);
    again.setOpen(true);
    expect(localStorage.getItem(COACH_KEY)).not.toBe('off');
    expect(createPilotCoach().isOpen()).toBe(true);
  });

  it('opens by default, and does not throw, when storage is unusable', () => {
    const denied = (): never => { throw new Error('denied'); };
    vi.stubGlobal('localStorage', { getItem: denied, setItem: denied, removeItem: denied });
    const c = createPilotCoach();
    expect(c.isOpen()).toBe(true);
    expect(() => c.setOpen(false)).not.toThrow();
    expect(c.isOpen()).toBe(false);
    expect(() => c.setOpen(true)).not.toThrow();
  });

  it('clears the text on update(null) without throwing', () => {
    const c = createPilotCoach();
    c.update(advice());
    expect(() => c.update(null)).not.toThrow();
    expect(text(c).textContent).toBe('');
    expect(strip(c).classList.contains('is-empty')).toBe(true);
    c.update(advice());
    expect(text(c).textContent).toBe('Climb straight up. Do not steer yet.');
    expect(strip(c).classList.contains('is-empty')).toBe(false);
  });

  it('dispose takes the strip out of the page', () => {
    const c = createPilotCoach();
    document.body.append(c.el);
    c.dispose();
    expect(document.body.contains(c.el)).toBe(false);
  });
});
