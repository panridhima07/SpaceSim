// @vitest-environment jsdom
// Reopening the privacy dialog from a signed-in session, with the real dialog in the DOM.
// Closing it without choosing must not re-send the earlier answer: a re-send would overwrite
// a withdrawal made on another device after this page loaded.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeLocalConsent } from './consent';
import { initCloud, OPEN_CONSENT_EVENT } from './session';
import { CONSENT_VERSION, type ConsentState } from './types';

const mocks = vi.hoisted(() => {
  const store = {
    enabled: true,
    getConsent: vi.fn(async () => null as ConsentState | null),
    setConsent: vi.fn(async (_c: ConsentState) => true),
  };
  // supabase.from('import_corrections').update(...).eq(...).eq(...) is thenable at the end.
  const update = vi.fn();
  const chain: { eq: () => typeof chain; then: (ok: () => void) => Promise<void> } = {
    eq: () => chain,
    then: (ok) => Promise.resolve().then(ok),
  };
  const from = vi.fn(() => ({
    update: (...args: unknown[]) => {
      update(...args);
      return chain;
    },
  }));
  return { store, update, from };
});

vi.mock('../auth/client', () => ({
  supabase: { from: mocks.from },
  currentSession: vi.fn(async () => ({ user: { id: 'user-B' } })),
}));

vi.mock('./store', () => ({
  createCloudStore: vi.fn(() => mocks.store),
}));

/** Node 26 exposes a broken global localStorage that shadows jsdom's, so install an in-memory one. */
function installMemoryStorage(): void {
  const m = new Map<string, string>();
  const storage = {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: (i: number) => Array.from(m.keys())[i] ?? null,
    get length() {
      return m.size;
    },
  };
  for (const target of [globalThis, typeof window !== 'undefined' ? window : undefined]) {
    if (target) Object.defineProperty(target, 'localStorage', { value: storage, configurable: true, writable: true });
  }
}

const OWNER_KEY = 'sfb.consent.owner.v1';

// Every initCloud() adds a window listener; drop them so one test's cloud does not open dialogs in the next.
const listeners: EventListener[] = [];
const realAdd = window.addEventListener.bind(window);

beforeEach(() => {
  installMemoryStorage();
  localStorage.clear();
  document.body.innerHTML = '';
  vi.clearAllMocks();
  mocks.store.setConsent.mockResolvedValue(true);
  vi.spyOn(window, 'addEventListener').mockImplementation(((type: string, fn: EventListener, opts?: unknown) => {
    if (type === OPEN_CONSENT_EVENT) listeners.push(fn);
    realAdd(type, fn, opts as AddEventListenerOptions);
  }) as typeof window.addEventListener);
});

afterEach(() => {
  for (const fn of listeners.splice(0)) window.removeEventListener(OPEN_CONSENT_EVENT, fn);
  vi.restoreAllMocks();
});

const btn = (label: string) =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('.sfb-consent button')).find((b) => b.textContent === label)!;

const pressEscape = () =>
  document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

/** Start a signed-in session whose account and this device already hold `earlier` (so init sends nothing). */
async function startWith(earlier: ConsentState | null) {
  if (earlier) {
    writeLocalConsent(earlier);
    localStorage.setItem(OWNER_KEY, 'user-B');
  }
  mocks.store.getConsent.mockResolvedValue(earlier ? { ...earlier } : null);
  const cloud = await initCloud();
  expect(cloud.signedIn).toBe(true);
  mocks.store.setConsent.mockClear();
  mocks.update.mockClear();
  return cloud;
}

const reopen = () => window.dispatchEvent(new Event(OPEN_CONSENT_EVENT));
const settle = () => new Promise((r) => setTimeout(r, 0));

describe('signed-in session: reopening the privacy dialog', () => {
  it('Escape without choosing keeps the earlier answer and sends nothing', async () => {
    const earlier: ConsentState = { research: true, version: CONSENT_VERSION, decidedAt: 1000 };
    const cloud = await startWith(earlier);

    reopen();
    expect(document.querySelector('.sfb-consent')).not.toBeNull();
    pressEscape();
    await settle();

    expect(cloud.consent()).toEqual(earlier);
    expect(cloud.mayCollect()).toBe(true);
    expect(mocks.store.setConsent).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(document.querySelector('.sfb-consent')).toBeNull();
  });

  it('Escape on an earlier decline sends nothing and does not run the import_corrections update', async () => {
    const earlier: ConsentState = { research: false, version: CONSENT_VERSION, decidedAt: 1000 };
    const cloud = await startWith(earlier);

    reopen();
    pressEscape();
    await settle();

    expect(cloud.consent()).toEqual(earlier);
    expect(mocks.store.setConsent).not.toHaveBeenCalled();
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('"Save my choice" sends once with a new decidedAt', async () => {
    const earlier: ConsentState = { research: true, version: CONSENT_VERSION, decidedAt: 1000 };
    const cloud = await startWith(earlier);

    reopen();
    const before = Date.now();
    btn('Save my choice').click();
    await settle();

    expect(mocks.store.setConsent).toHaveBeenCalledTimes(1);
    const sent = mocks.store.setConsent.mock.calls[0]![0];
    expect(sent.decidedAt).toBeGreaterThanOrEqual(before);
    expect(sent.decidedAt).not.toBe(earlier.decidedAt);
    expect(sent.research).toBe(true);
    expect(sent.version).toBe(CONSENT_VERSION);
    expect(cloud.consent()).toEqual(sent);
  });

  it('"No thanks" sends a withdrawal once with a new decidedAt and clears training flags', async () => {
    const earlier: ConsentState = { research: true, version: CONSENT_VERSION, decidedAt: 1000 };
    const cloud = await startWith(earlier);

    reopen();
    const before = Date.now();
    btn('No thanks').click();
    await settle();

    expect(mocks.store.setConsent).toHaveBeenCalledTimes(1);
    const sent = mocks.store.setConsent.mock.calls[0]![0];
    expect(sent.research).toBe(false);
    expect(sent.decidedAt).toBeGreaterThanOrEqual(before);
    expect(mocks.update).toHaveBeenCalledWith({ share_for_training: false });
    expect(cloud.mayCollect()).toBe(false);
  });

  it('Escape on a first-time dialog counts as a decline and is sent once', async () => {
    const cloud = await startWith(null);

    reopen();
    const before = Date.now();
    pressEscape();
    await settle();

    expect(mocks.store.setConsent).toHaveBeenCalledTimes(1);
    const sent = mocks.store.setConsent.mock.calls[0]![0];
    expect(sent.research).toBe(false);
    expect(sent.version).toBe(CONSENT_VERSION);
    expect(sent.decidedAt).toBeGreaterThanOrEqual(before);
    expect(cloud.consent()).toEqual(sent);
  });
});
