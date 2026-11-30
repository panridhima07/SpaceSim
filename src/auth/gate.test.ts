// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest';
import * as client from './client';
import { requireAuth, showDeleteAccountDialog } from './gate';

// Mutable holder so each test can switch between "configured" and "not configured".
const state = vi.hoisted(() => ({ supabase: null as unknown }));

vi.mock('./client', () => ({
  get supabase() {
    return state.supabase;
  },
  NATIVE_REDIRECT: 'com.astra.spaceflightbuilder://auth-callback',
  currentSession: vi.fn(async () => null),
  listenForNativeCallback: vi.fn(async () => {}),
  onSignedIn: vi.fn(() => () => {}),
  parseAuthCallback: vi.fn(() => ({})),
  resendConfirmation: vi.fn(async () => {}),
  signInWithEmail: vi.fn(async () => 'ok'),
  signInWithGoogle: vi.fn(async () => {}),
  signInWithApple: vi.fn(async () => {}),
  offersAppleSignIn: vi.fn(() => false),
  signOut: vi.fn(async () => {}),
  deleteAccount: vi.fn(async () => 'deleted'),
  signUpWithEmail: vi.fn(async () => 'verify'),
}));

// The 3D journey needs WebGL, which jsdom does not have. The gate only uses a few members.
vi.mock('./journey', () => ({
  createJourney: () => ({
    el: document.createElement('div'),
    setProgress() {},
    jumpTo() {},
    focusSite() {},
    onFrame: null,
    dispose() {},
  }),
}));

const GUEST_KEY = 'astra-guest';

beforeAll(() => {
  // jsdom lacks these; the gate uses them for layout and scrolling.
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  // Node's own (file-less) localStorage can shadow jsdom's: give the window a working one.
  if (!window.localStorage) {
    const m = new Map<string, string>();
    const ls = {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, String(v)),
      removeItem: (k: string) => void m.delete(k),
      clear: () => m.clear(),
      key: (i: number) => Array.from(m.keys())[i] ?? null,
      get length() {
        return m.size;
      },
    };
    Object.defineProperty(window, 'localStorage', { value: ls, configurable: true });
  }
  if (!Element.prototype.scrollTo) Element.prototype.scrollTo = () => {};
  if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
});

beforeEach(() => {
  document.body.replaceChildren();
  window.sessionStorage.clear();
  window.localStorage.clear();
  state.supabase = null;
  vi.mocked(client.currentSession).mockReset().mockResolvedValue(null);
  vi.mocked(client.parseAuthCallback).mockReset().mockReturnValue({});
  vi.mocked(client.onSignedIn).mockReset().mockImplementation(() => () => {});
});

/** Lets pending promise callbacks run. */
const flush = () => new Promise((r) => setTimeout(r, 0));

const findGuestButton = (): HTMLButtonElement | undefined =>
  Array.from(document.querySelectorAll('button')).find((b) => b.textContent === 'Continue as guest');

describe('requireAuth without sign-in configured', () => {
  it('shows the guest button and resolves to a guest session when clicked', async () => {
    const settled = vi.fn();
    const promise = requireAuth().then((s) => {
      settled();
      return s;
    });
    await flush();
    expect(settled).not.toHaveBeenCalled();

    const guest = findGuestButton();
    expect(guest).toBeDefined();
    guest!.click();

    const session = await promise;
    expect(session.user.email).toBe('Guest');
    expect(window.localStorage.getItem(GUEST_KEY)).toBe('1');
  });

  it('resolves straight to the guest session when the guest flag is already set', async () => {
    window.localStorage.setItem(GUEST_KEY, '1');
    const session = await requireAuth();
    expect(session.user.email).toBe('Guest');
    expect(findGuestButton()).toBeUndefined();
  });
});

describe('requireAuth with sign-in configured', () => {
  beforeEach(() => {
    state.supabase = {};
  });

  it('resolves to the remembered guest without showing the gate', async () => {
    window.localStorage.setItem(GUEST_KEY, '1');
    const session = await requireAuth();
    expect(session.user.email).toBe('Guest');
    expect(findGuestButton()).toBeUndefined();
    expect(document.querySelector('.auth-card')).toBeNull();
  });

  it('a real session replaces the guest choice and clears the guest flag', async () => {
    window.localStorage.setItem(GUEST_KEY, '1');
    const real = { user: { email: 'a@b.c' } };
    vi.mocked(client.currentSession).mockResolvedValue(real as never);
    const session = await requireAuth();
    expect(session).toBe(real);
    expect(window.localStorage.getItem(GUEST_KEY)).toBeNull();
    expect(document.querySelector('.auth-chip-email')?.textContent).toBe('a@b.c');
  });
});

describe('delete account dialog', () => {
  const field = () => document.querySelector('.auth-delete input') as HTMLInputElement;
  const buttons = () => Array.from(document.querySelectorAll('.auth-delete-actions button')) as HTMLButtonElement[];
  const confirmBtn = () => buttons().find((b) => b.textContent === 'Delete account')!;
  const type = (v: string) => {
    field().value = v;
    field().dispatchEvent(new Event('input', { bubbles: true }));
  };

  it('locks the field and button while deleting, and unlocks them when it fails', async () => {
    let reject!: (e: Error) => void;
    const pending = new Promise<'deleted'>((_, rej) => {
      reject = rej;
    });
    vi.mocked(client.deleteAccount).mockReset().mockReturnValue(pending);
    showDeleteAccountDialog('a@b.c');
    expect(confirmBtn().disabled).toBe(true);
    type('DELETE');
    expect(confirmBtn().disabled).toBe(false);
    confirmBtn().click();
    expect(client.deleteAccount).toHaveBeenCalledTimes(1);
    expect(field().disabled).toBe(true);
    expect(confirmBtn().disabled).toBe(true);

    type('DELETEX');
    type('DELETE');
    expect(confirmBtn().disabled).toBe(true);
    confirmBtn().click();
    expect(client.deleteAccount).toHaveBeenCalledTimes(1);

    reject(new Error('Try again in a minute.'));
    await flush();
    expect(field().disabled).toBe(false);
    expect(confirmBtn().disabled).toBe(false);
    expect(document.querySelector('.auth-status')?.textContent).toContain('Try again in a minute.');
  });
});
