// Settings & About dialog. Opened by the 'astra-open-settings' event (account menu).
import './settings.css';
import { APP_VERSION, BUILD_ID } from './buildInfo';
import { policyLink } from '../auth/links';
import { onBack } from './native';

export const QUALITY_KEY = 'astra-quality';
type Quality = 'auto' | 'high' | 'low';

function readQuality(): Quality {
  try {
    const v = localStorage.getItem(QUALITY_KEY);
    return v === 'high' || v === 'low' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

function writeQuality(q: Quality): void {
  try {
    if (q === 'auto') localStorage.removeItem(QUALITY_KEY);
    else localStorage.setItem(QUALITY_KEY, q);
  } catch {
    // Storage unavailable: the choice just does not persist.
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled])';

export function openSettings(): void {
  if (document.querySelector('.sfb-settings')) return;
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const root = el('div', 'sfb-settings');
  const card = el('div', 'sfb-settings-card');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', 'sfb-settings-title');
  card.tabIndex = -1;
  const title = el('h2', 'sfb-settings-title', 'Settings');
  title.id = 'sfb-settings-title';
  card.append(title);

  // Graphics
  const gfx = el('section', 'sfb-settings-sec');
  gfx.append(el('h3', 'sfb-settings-h', 'Graphics'));
  const current = readQuality();
  const choices: [Quality, string][] = [
    ['auto', 'Auto'],
    ['high', 'High'],
    ['low', 'Low'],
  ];
  for (const [value, label] of choices) {
    const row = el('label', 'sfb-settings-opt');
    const input = el('input');
    input.type = 'radio';
    input.name = 'astra-quality';
    input.value = value;
    input.checked = value === current;
    input.addEventListener('change', () => {
      if (input.checked) writeQuality(value);
    });
    row.append(input, el('span', '', label));
    gfx.append(row);
  }
  gfx.append(el('p', '', 'Applies next time a flight or mission opens.'));
  card.append(gfx);

  // About
  const about = el('section', 'sfb-settings-sec');
  about.append(el('h3', 'sfb-settings-h', 'About'));
  about.append(el('p', 'sfb-settings-name', 'ASTRA Spaceflight'));
  about.append(el('p', '', `Version ${APP_VERSION}${BUILD_ID ? ` (build ${BUILD_ID})` : ''}`));
  about.append(el('p', '', 'Build a rocket, fly it in 3D, and find out why it failed.'));
  card.append(about);

  // Links
  const links = el('nav', 'sfb-settings-links');
  links.setAttribute('aria-label', 'Policies and support');
  links.append(
    policyLink('privacy', 'Privacy policy'),
    policyLink('terms', 'Terms'),
    policyLink('support', 'Support'),
    policyLink('licenses', 'Licences'),
  );
  card.append(links);

  const close = (): void => {
    unregisterBack();
    root.remove();
    document.removeEventListener('keydown', onKey, true);
    if (opener && opener.isConnected) opener.focus();
  };

  const data = el('button', 'sfb-settings-btn', 'Data & privacy…');
  data.type = 'button';
  data.addEventListener('click', () => {
    close();
    window.dispatchEvent(new Event('astra-open-consent'));
  });
  const closeBtn = el('button', 'sfb-settings-btn sfb-settings-close', 'Close');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', close);
  card.append(data, closeBtn);

  function onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.key !== 'Tab') return;
    const items = Array.from(card.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === card)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  }
  document.addEventListener('keydown', onKey, true);
  root.addEventListener('mousedown', (e) => {
    if (e.target === root) close();
  });

  root.append(card);
  document.body.append(root);
  const unregisterBack = onBack(() => {
    close();
    return true;
  });
  card.focus();
}

export function registerSettings(): void {
  window.addEventListener('astra-open-settings', openSettings);
}
