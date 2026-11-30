// The data-collection consent popup, and the stored decision behind it.
// The stylesheet (./consent.css) is imported by whoever wires this in, not here.

import { CONSENT_VERSION, type ConsentState } from './types';
import { isUsageOff, logUsage, setUsageOff } from './usage';
import { policyLink } from '../auth/links';
import { onBack } from '../app/native';

export const CONSENT_KEY = 'sfb.consent.v1';

function defaultStore(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined; // Storage can be blocked entirely.
  }
}

/** The stored decision, or null when never asked or asked under an older CONSENT_VERSION. */
export function readLocalConsent(store: Pick<Storage, 'getItem'> | undefined = defaultStore()): ConsentState | null {
  try {
    const raw = store?.getItem(CONSENT_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<ConsentState> | null;
    if (
      !v ||
      typeof v !== 'object' ||
      typeof v.research !== 'boolean' ||
      typeof v.version !== 'number' ||
      typeof v.decidedAt !== 'number'
    ) {
      return null;
    }
    if (v.version !== CONSENT_VERSION) return null;
    return { research: v.research, version: v.version, decidedAt: v.decidedAt };
  } catch {
    return null;
  }
}

export function writeLocalConsent(c: ConsentState, store: Pick<Storage, 'setItem'> | undefined = defaultStore()): void {
  try {
    store?.setItem(CONSENT_KEY, JSON.stringify(c));
  } catch {
    // Storage full or blocked; the person is simply asked again next time.
  }
}

/** True when the person must be asked (no decision, or an outdated version). */
export function needsConsent(c: ConsentState | null): boolean {
  return !c || c.version !== CONSENT_VERSION;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}

function list(items: string[]): HTMLUListElement {
  const ul = el('ul', 'sfb-consent-list');
  for (const t of items) ul.append(el('li', '', t));
  return ul;
}

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';
let idCounter = 0;

/**
 * Shows the popup and resolves with the decision. `current` pre-sets the switch when the
 * popup is reopened from settings. Resolves with research:false if dismissed.
 */
export function showConsentDialog(
  opts: { current?: ConsentState | null; signedIn?: boolean; parent?: HTMLElement } = {},
): Promise<ConsentState> {
  const signedIn = opts.signedIn !== false;
  const parent = opts.parent ?? document.body;
  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const uid = `sfb-consent-${++idCounter}`;

  const root = el('div', 'sfb-consent');
  const card = el('div', 'sfb-consent-card');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', `${uid}-title`);
  card.setAttribute('aria-describedby', `${uid}-intro`);
  card.tabIndex = -1;

  const title = el('h2', 'sfb-consent-title', 'Your data, your choice');
  title.id = `${uid}-title`;
  const intro = el(
    'p',
    'sfb-consent-intro',
    'We now store some of your work on our servers. Here is what we keep, and one optional thing you can choose to share.',
  );
  intro.id = `${uid}-intro`;

  const always = el('section', 'sfb-consent-section');
  always.append(
    el('h3', 'sfb-consent-h', 'Always, to make the app work'),
    list([
      'Your sign-in.',
      'Rockets you save to your account.',
      'Fixes you make to an imported file, kept so the file opens your way next time.',
      'Simulations you ask our server to run are processed there and not kept unless you save them.',
    ]),
  );

  const optional = el('section', 'sfb-consent-section');
  const row = el('label', 'sfb-consent-switch');
  const input = el('input');
  input.type = 'checkbox';
  input.setAttribute('role', 'switch');
  input.id = `${uid}-research`;
  input.checked = signedIn && Boolean(opts.current?.research);
  input.disabled = !signedIn;
  const track = el('span', 'sfb-consent-track');
  track.setAttribute('aria-hidden', 'true');
  track.append(el('span', 'sfb-consent-thumb'));
  row.append(input, track, el('span', 'sfb-consent-switch-label', 'Help improve the importer'));

  const detail = el('div', 'sfb-consent-detail');
  detail.id = `${uid}-detail`;
  input.setAttribute('aria-describedby', detail.id);
  detail.append(
    el(
      'p',
      '',
      'The fixes you make to how we drew an imported rocket file (part sizes, materials, which parts it has) are used to train our rocket-building model.',
    ),
    el('p', '', 'Your name and email are never part of that data.'),
    el('p', '', 'You can turn this off at any time and it stops from then on.'),
  );
  optional.append(row, detail);
  if (!signedIn) {
    optional.append(el('p', 'sfb-consent-note', 'Sign in to take part'));
  }

  // Anonymous usage counts (src/cloud/usage.ts). Inside the Android app this switch is the only
  // way to opt out, since the WebView sends neither Do Not Track nor Global Privacy Control.
  const usage = el('section', 'sfb-consent-section');
  const usageRow = el('label', 'sfb-consent-switch');
  const usageInput = el('input');
  usageInput.type = 'checkbox';
  usageInput.setAttribute('role', 'switch');
  usageInput.id = `${uid}-usage`;
  usageInput.checked = !isUsageOff();
  const usageTrack = el('span', 'sfb-consent-track');
  usageTrack.setAttribute('aria-hidden', 'true');
  usageTrack.append(el('span', 'sfb-consent-thumb'));
  usageRow.append(usageInput, usageTrack, el('span', 'sfb-consent-switch-label', 'Count my app use anonymously'));
  const usageDetail = el(
    'p',
    'sfb-consent-detail',
    'A random ID on this device, the day, the platform and app version, whether you are signed in, and how many app opens, flights, missions and imports. No name, email or rocket data. Kept up to 400 days. No thanks turns this off too.',
  );
  usageDetail.id = `${uid}-usage-detail`;
  usageInput.setAttribute('aria-describedby', usageDetail.id);
  usage.append(usageRow, usageDetail);

  const policy = el('p', 'sfb-consent-foot');
  policy.append(policyLink('privacy', 'Privacy policy'));

  const guest = signedIn ? null : el('p', 'sfb-consent-guest', 'As a guest, your data stays in this browser.');

  const actions = el('div', 'sfb-consent-actions');
  const save = el('button', 'sfb-consent-btn sfb-consent-primary', 'Save my choice');
  save.type = 'button';
  const decline = el('button', 'sfb-consent-btn', 'No thanks');
  decline.type = 'button';
  actions.append(decline, save);

  const foot = el('p', 'sfb-consent-foot', 'You can change this later from your account menu.');

  card.append(title, intro, always, optional, usage);
  if (guest) card.append(guest);
  card.append(policy, actions, foot);
  root.append(card);

  return new Promise<ConsentState>((resolve) => {
    let done = false;
    let unregisterBack = () => {};
    const finish = (research: boolean, applyUsage = true, unchanged?: ConsentState) => {
      if (done) return;
      done = true;
      unregisterBack();
      if (applyUsage) setUsageOff(!usageInput.checked);
      root.removeEventListener('keydown', onKey, true);
      root.remove();
      if (previous && previous.isConnected) previous.focus();
      resolve(unchanged ? { ...unchanged } : { research: signedIn && research, version: CONSENT_VERSION, decidedAt: Date.now() });
      // Counting waits for this answer, so the app opening was not counted yet: count it now if
      // counting was left on. The caller stores the answer first; an 'open' is sent once a session.
      if (applyUsage && usageInput.checked) window.setTimeout(() => logUsage('open'), 0);
    };
    // Closing without choosing. An earlier answer to this same wording is handed back as it was,
    // with its own date: a fresh date would make this device's old answer look newer than a
    // withdrawal made since on another device, and overwrite it at the next sync.
    const closeUnchanged = () => {
      const cur = opts.current;
      const same = cur && cur.version === CONSENT_VERSION && cur.research === (signedIn && cur.research);
      if (!cur) {
        // Never answered: dismissing is "No thanks" for everything optional, usage counting included.
        usageInput.checked = false;
        finish(false);
        return;
      }
      finish(Boolean(cur.research), false, same ? cur : undefined);

    };

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        // Escape closes without changing anything: a reopened dialog keeps the earlier answer
        // (it must not quietly withdraw an opt-in); a first-time dialog counts as "No thanks".
        closeUnchanged();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = Array.from(card.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) {
        e.preventDefault();
        card.focus();
        return;
      }
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === card)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      } else if (!card.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };

    save.addEventListener('click', () => finish(input.checked));
    // "No thanks" declines everything optional: research sharing and usage counts.
    decline.addEventListener('click', () => {
      usageInput.checked = false;
      finish(false);
    });
    root.addEventListener('keydown', onKey, true);
    // Android Back behaves like Escape: closes without changing the earlier answer.
    unregisterBack = onBack(() => {
      closeUnchanged();
      return true;
    });
    // Backdrop clicks are deliberately ignored: a consent choice must be made on purpose.

    parent.append(root);
    // First focus lands on the switch when it is usable, otherwise on the card itself.
    if (!input.disabled) input.focus();
    else card.focus();
  });
}
