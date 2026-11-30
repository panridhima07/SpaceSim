// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerSettings } from './settings';

beforeEach(() => {
  document.body.innerHTML = '';
  const m = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  });
});

registerSettings();
const open = () => window.dispatchEvent(new Event('astra-open-settings'));
const radio = (v: string) => document.querySelector<HTMLInputElement>(`.sfb-settings input[value="${v}"]`)!;

describe('settings dialog', () => {
  it('opens on the event as a modal dialog, once', () => {
    open();
    open();
    expect(document.querySelectorAll('.sfb-settings').length).toBe(1);
    const d = document.querySelector('[role="dialog"]')!;
    expect(d.getAttribute('aria-modal')).toBe('true');
    expect(radio('auto').checked).toBe(true);
  });

  it('quality radios write and remove the key', () => {
    open();
    radio('low').click();
    expect(localStorage.getItem('astra-quality')).toBe('low');
    radio('high').click();
    expect(localStorage.getItem('astra-quality')).toBe('high');
    radio('auto').click();
    expect(localStorage.getItem('astra-quality')).toBeNull();
  });

  it('Escape closes it', () => {
    open();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('.sfb-settings')).toBeNull();
  });

  it('Data & privacy closes and asks for the consent dialog', () => {
    let fired = false;
    window.addEventListener('astra-open-consent', () => (fired = true), { once: true });
    open();
    const btn = [...document.querySelectorAll<HTMLButtonElement>('.sfb-settings button')].find((b) =>
      b.textContent?.startsWith('Data'),
    );
    btn!.click();
    expect(fired).toBe(true);
    expect(document.querySelector('.sfb-settings')).toBeNull();
  });
});
