// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  hasPrivacyAnswer,
  installId,
  isUsageOff,
  logUsage,
  setUsageOff,
  shouldSend,
  usageAllowed,
  type UsageEnv,
} from './usage';

// logUsage end to end: the Supabase rpc is a spy, and the native and app-info modules are stubbed
// so the test runs as the plain website.
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn(async () => ({ data: null, error: null })) }));
vi.mock('../auth/client', () => ({ supabase: { rpc } }));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => false, getPlatform: () => 'web' },
}));
vi.mock('../app/apkUpdater', () => ({ nativeInfo: async () => null }));

const mem = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
};

const broken = {
  getItem: (): string | null => {
    throw new Error('storage disabled');
  },
  setItem: (): void => {
    throw new Error('storage disabled');
  },
};

const web = (over: Partial<UsageEnv> = {}): UsageEnv => ({
  doNotTrack: null,
  globalPrivacyControl: undefined,
  hostname: 'astra-spaceflight.vercel.app',
  native: false,
  nativeDebug: false,
  ...over,
});

const app = (over: Partial<UsageEnv> = {}): UsageEnv => ({
  doNotTrack: null,
  globalPrivacyControl: undefined,
  hostname: 'localhost',
  native: true,
  nativeDebug: false,
  ...over,
});

describe('usageAllowed', () => {
  it('is false when Do Not Track is "1"', () => {
    expect(usageAllowed(web({ doNotTrack: '1' }))).toBe(false);
  });

  it('is false when Do Not Track is "yes"', () => {
    expect(usageAllowed(web({ doNotTrack: 'yes' }))).toBe(false);
  });

  it('is false when Global Privacy Control is set', () => {
    expect(usageAllowed(web({ globalPrivacyControl: true }))).toBe(false);
  });

  it('is true on the website when Do Not Track is null, "0" or undefined', () => {
    expect(usageAllowed(web({ doNotTrack: null }))).toBe(true);
    expect(usageAllowed(web({ doNotTrack: '0' }))).toBe(true);
    expect(usageAllowed(web({ doNotTrack: undefined }))).toBe(true);
  });

  it('is false on the website when served from localhost, 127.0.0.1 or [::1]', () => {
    expect(usageAllowed(web({ hostname: 'localhost' }))).toBe(false);
    expect(usageAllowed(web({ hostname: '127.0.0.1' }))).toBe(false);
    expect(usageAllowed(web({ hostname: '[::1]' }))).toBe(false);
  });

  it('is true inside the release app', () => {
    expect(usageAllowed(app())).toBe(true);
  });

  it('is false inside a debug app build', () => {
    expect(usageAllowed(app({ nativeDebug: true }))).toBe(false);
  });

  it('still honours Do Not Track inside the app', () => {
    expect(usageAllowed(app({ doNotTrack: '1' }))).toBe(false);
  });
});

describe('installId', () => {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

  it('creates a UUID and stores it', () => {
    const store = mem();
    const id = installId(store);
    expect(id).toMatch(UUID);
    expect(store.getItem('astra-install-id')).toBe(id);
  });

  it('returns the same id on the second call', () => {
    const store = mem();
    const first = installId(store);
    const second = installId(store);
    expect(second).toBe(first);
  });

  it('replaces a stored value that is not a UUID', () => {
    const store = mem();
    store.setItem('astra-install-id', 'hello');
    const id = installId(store);
    expect(id).toMatch(UUID);
    expect(id).not.toBe('hello');
    expect(store.getItem('astra-install-id')).toBe(id);
  });

  it('returns null when the store throws', () => {
    expect(installId(broken)).toBeNull();
  });
});

describe('shouldSend', () => {
  it('counts "open" once per session: true the first time, false the second', () => {
    const session = mem();
    expect(shouldSend('open', session)).toBe(true);
    expect(shouldSend('open', session)).toBe(false);
  });

  it('always sends "flight", "mission" and "import"', () => {
    const session = mem();
    for (const event of ['flight', 'mission', 'import'] as const) {
      expect(shouldSend(event, session)).toBe(true);
      expect(shouldSend(event, session)).toBe(true);
    }
  });

  it('sends "open" when the session store throws', () => {
    expect(shouldSend('open', broken)).toBe(true);
  });
});

describe('usage opt-out', () => {
  const store = () => {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    };
  };

  it('blocks counting on the website and in the app', () => {
    expect(usageAllowed(web({ optedOut: true }))).toBe(false);
    expect(usageAllowed(app({ optedOut: true }))).toBe(false);
  });

  it('is stored, forgets the install id, and can be undone', () => {
    const s = store();
    const id = installId(s);
    expect(id).toBeTruthy();
    expect(isUsageOff(s)).toBe(false);
    setUsageOff(true, s);
    expect(isUsageOff(s)).toBe(true);
    expect(s.getItem('astra-install-id')).toBeNull();
    setUsageOff(false, s);
    expect(isUsageOff(s)).toBe(false);
  });

  it('reads as on when storage is blocked', () => {
    expect(isUsageOff(broken)).toBe(false);
    expect(() => setUsageOff(true, { ...broken, removeItem: broken.setItem })).not.toThrow();
  });
});

describe('hasPrivacyAnswer', () => {
  it('is false for an empty store', () => {
    expect(hasPrivacyAnswer(mem())).toBe(false);
  });

  it('is true once the consent key holds a non-empty string', () => {
    const s = mem();
    s.setItem('sfb.consent.v1', JSON.stringify({ research: false, version: 1, decidedAt: 1 }));
    expect(hasPrivacyAnswer(s)).toBe(true);
  });

  it('is false when the store throws', () => {
    expect(hasPrivacyAnswer(broken)).toBe(false);
  });
});

describe('logUsage (end to end, on the website)', () => {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
  const realLocation = Object.getOwnPropertyDescriptor(window, 'location');

  // jsdom's location is 'localhost', which the website rule always refuses: pretend to be the
  // public site so the device-level rules are what decides.
  const setHostname = (hostname: string) =>
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, hostname },
    });

  const fakeStorage = () => {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, String(v)),
      removeItem: (k: string) => void m.delete(k),
      clear: () => m.clear(),
    };
  };

  const answer = () =>
    window.localStorage.setItem('sfb.consent.v1', JSON.stringify({ research: false, version: 1, decidedAt: 1 }));

  beforeEach(() => {
    rpc.mockClear();
    Object.defineProperty(window, 'localStorage', { configurable: true, value: fakeStorage() });
    Object.defineProperty(window, 'sessionStorage', { configurable: true, value: fakeStorage() });
    setHostname('astra-spaceflight.vercel.app');
  });

  afterEach(() => {
    if (realLocation) Object.defineProperty(window, 'location', realLocation);
  });

  it('sends nothing and creates no install id before the privacy dialog is answered', async () => {
    logUsage('open');
    await tick();
    expect(rpc).not.toHaveBeenCalled();
    expect(window.localStorage.getItem('astra-install-id')).toBeNull();
  });

  it('with an answer stored, counts "open" once per session and then other events', async () => {
    answer();
    logUsage('open');
    await tick();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith(
      'log_usage',
      expect.objectContaining({ p_event: 'open', p_platform: 'web', p_install_id: expect.stringMatching(UUID) }),
    );
    const id = window.localStorage.getItem('astra-install-id');
    expect(id).toMatch(UUID);

    logUsage('open');
    await tick();
    expect(rpc).toHaveBeenCalledTimes(1);

    logUsage('flight');
    await tick();
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenLastCalledWith(
      'log_usage',
      expect.objectContaining({ p_event: 'flight', p_install_id: id }),
    );
  });

  it('with an answer stored but counting switched off, sends nothing and creates no install id', async () => {
    answer();
    setUsageOff(true);
    logUsage('open');
    logUsage('flight');
    await tick();
    expect(rpc).not.toHaveBeenCalled();
    expect(window.localStorage.getItem('astra-install-id')).toBeNull();
  });
});
