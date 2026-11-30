// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { CONSENT_KEY, needsConsent, readLocalConsent, showConsentDialog, writeLocalConsent } from './consent';
import { CONSENT_VERSION, type ConsentState } from './types';

// The usage counter that the dialog's switch controls (src/cloud/usage.ts): the Supabase rpc is a
// spy, and the native modules are stubbed so the counter runs as the plain website.
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn(async () => ({ data: null, error: null })) }));
vi.mock('../auth/client', () => ({ supabase: { rpc } }));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => false, getPlatform: () => 'web' },
}));
vi.mock('../app/apkUpdater', () => ({ nativeInfo: async () => null }));

const sw = () => document.querySelector<HTMLInputElement>('.sfb-consent input[role="switch"]')!;
const btn = (label: string) =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('.sfb-consent button')).find((b) => b.textContent === label)!;

function memoryStore() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
}

let store = memoryStore();

beforeEach(() => {
  document.body.innerHTML = '';
  store = memoryStore();
});

describe('stored consent', () => {
  it('round-trips', () => {
    const c: ConsentState = { research: true, version: CONSENT_VERSION, decidedAt: 123 };
    writeLocalConsent(c, store);
    expect(readLocalConsent(store)).toEqual(c);
    expect(needsConsent(readLocalConsent(store))).toBe(false);
  });

  it('treats an outdated version as not asked', () => {
    const old: ConsentState = { research: true, version: CONSENT_VERSION - 1, decidedAt: 1 };
    store.setItem(CONSENT_KEY, JSON.stringify(old));
    expect(readLocalConsent(store)).toBeNull();
    expect(needsConsent(old)).toBe(true);
    expect(needsConsent(null)).toBe(true);
  });

  it('does not throw on corrupt JSON or wrong shapes', () => {
    store.setItem(CONSENT_KEY, '{not json');
    expect(readLocalConsent(store)).toBeNull();
    store.setItem(CONSENT_KEY, '{"research":"yes"}');
    expect(readLocalConsent(store)).toBeNull();
    store.setItem(CONSENT_KEY, 'null');
    expect(readLocalConsent(store)).toBeNull();
  });
});

describe('consent dialog', () => {
  it('renders as an accessible modal with the switch off', () => {
    void showConsentDialog();
    const dialog = document.querySelector('[role="dialog"]')!;
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const labelId = dialog.getAttribute('aria-labelledby')!;
    expect(document.getElementById(labelId)!.textContent).toBe('Your data, your choice');
    expect(sw().checked).toBe(false);
    expect(sw().disabled).toBe(false);
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('Save my choice with the switch on resolves research:true', async () => {
    const p = showConsentDialog();
    sw().click();
    const before = Date.now();
    btn('Save my choice').click();
    const c = await p;
    expect(c.research).toBe(true);
    expect(c.version).toBe(CONSENT_VERSION);
    expect(c.decidedAt).toBeGreaterThanOrEqual(before);
    expect(Date.now() - c.decidedAt).toBeLessThan(5000);
  });

  it('Save my choice with the switch off resolves research:false', async () => {
    const p = showConsentDialog();
    btn('Save my choice').click();
    expect((await p).research).toBe(false);
  });

  it('No thanks resolves research:false even if the switch is on', async () => {
    const p = showConsentDialog();
    sw().click();
    btn('No thanks').click();
    expect((await p).research).toBe(false);
  });

  it('Escape on a first-time dialog declines', async () => {
    const p = showConsentDialog({ signedIn: true });
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect((await p).research).toBe(false);
  });

  it('Escape on a reopened dialog keeps the earlier opt-in', async () => {
    const p = showConsentDialog({ signedIn: true, current: { research: true, version: CONSENT_VERSION, decidedAt: 1 } });
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    const kept = await p;
    expect(kept.research).toBe(true);
    // The earlier answer comes back with its own date, so it cannot outrank a later withdrawal elsewhere.
    expect(kept.decidedAt).toBe(1);
  });

  it('backdrop click does not dismiss', () => {
    void showConsentDialog();
    document.querySelector<HTMLElement>('.sfb-consent')!.click();
    expect(document.querySelector('.sfb-consent')).not.toBeNull();
  });

  it('removes itself and restores focus', async () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const p = showConsentDialog();
    expect(document.activeElement).not.toBe(opener);
    btn('No thanks').click();
    await p;
    expect(document.querySelector('.sfb-consent')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('traps Tab focus inside the dialog', () => {
    void showConsentDialog();
    const save = btn('Save my choice');
    save.focus();
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    save.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(sw());
  });

  it('signedIn:false disables the switch and shows the guest notes', async () => {
    const p = showConsentDialog({ signedIn: false, current: { research: true, version: CONSENT_VERSION, decidedAt: 1 } });
    expect(sw().disabled).toBe(true);
    expect(sw().checked).toBe(false);
    expect(document.body.textContent).toContain('Sign in to take part');
    expect(document.body.textContent).toContain('stays in this browser');
    btn('Save my choice').click();
    expect((await p).research).toBe(false);
  });

  it('hides the guest notes when signed in', () => {
    void showConsentDialog({ signedIn: true });
    expect(document.body.textContent).not.toContain('Sign in to take part');
  });

  it('current pre-sets the switch', () => {
    void showConsentDialog({ current: { research: true, version: CONSENT_VERSION, decidedAt: 1 } });
    expect(sw().checked).toBe(true);
  });
});

describe('usage switch in the consent dialog', () => {
  const usageSwitch = () => document.querySelector<HTMLInputElement>('input[id$="-usage"]')!;
  const press = (label: string) =>
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.textContent === label)!
      .click();
  const off = () => window.localStorage.getItem('astra-usage-off');

  const fakeStorage = () => {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, String(v)),
      removeItem: (k: string) => void m.delete(k),
      clear: () => m.clear(),
    };
  };
  const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  beforeEach(() => {
    rpc.mockClear();
    // Node's own (file-less) localStorage can shadow jsdom's: give the window a working one.
    Object.defineProperty(window, 'localStorage', { configurable: true, value: fakeStorage() });
    Object.defineProperty(window, 'sessionStorage', { configurable: true, value: fakeStorage() });
    // jsdom's host is 'localhost', which usage counting never sends from: present the public site.
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, hostname: 'astra-spaceflight.vercel.app' },
    });
  });

  it('Save applies the switch as shown', async () => {
    const p = showConsentDialog();
    usageSwitch().checked = false;
    press('Save my choice');
    await p;
    expect(off()).toBe('1');
  });

  it('No thanks turns usage counting off too', async () => {
    const p = showConsentDialog();
    expect(usageSwitch().checked).toBe(true);
    press('No thanks');
    await p;
    expect(off()).toBe('1');
  });

  it('Escape on a first-time dialog turns usage counting off, like No thanks', async () => {
    const p = showConsentDialog();
    expect(usageSwitch().checked).toBe(true);
    document
      .querySelector('.sfb-consent')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await p;
    expect(off()).toBe('1');
  });

  it('Escape on a reopened dialog leaves the stored usage choice alone', async () => {
    const p = showConsentDialog({ signedIn: true, current: { research: false, version: CONSENT_VERSION, decidedAt: 1 } });
    usageSwitch().checked = false;
    document
      .querySelector('.sfb-consent')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await p;
    expect(off()).toBeNull();
  });

  it('Save with the usage switch on counts the app open, once the answer is stored', async () => {
    const p = showConsentDialog();
    press('Save my choice');
    const c = await p;
    expect(off()).toBeNull();
    // The caller stores the answer after the promise resolves; the deferred count runs after that.
    writeLocalConsent(c, window.localStorage);
    await tick();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('log_usage', expect.objectContaining({ p_event: 'open', p_platform: 'web' }));
  });

  it('No thanks sends no count and creates no install id, even with the answer stored', async () => {
    const p = showConsentDialog();
    press('No thanks');
    writeLocalConsent(await p, window.localStorage);
    await tick();
    expect(off()).toBe('1');
    expect(window.localStorage.getItem('astra-install-id')).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('Escape on a first-time dialog sends no count and creates no install id', async () => {
    const p = showConsentDialog();
    document
      .querySelector('.sfb-consent')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    writeLocalConsent(await p, window.localStorage);
    await tick();
    expect(off()).toBe('1');
    expect(window.localStorage.getItem('astra-install-id')).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });
});
