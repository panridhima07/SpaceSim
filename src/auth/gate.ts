// The login screen. requireAuth() resolves once someone is signed in; until then it covers
// the page with a sign-in / sign-up / confirm-email card. The app itself is loaded afterwards
// (see src/app/boot.ts and src/landing/boot.ts).

import '../app/motion.css';
import './auth.css';
import type { Session } from '@supabase/supabase-js';
import {
  currentSession,
  deleteAccount,
  listenForNativeCallback,
  offersAppleSignIn,
  signInWithApple,
  onSignedIn,
  parseAuthCallback,
  resendConfirmation,
  signInWithEmail,
  signInWithGoogle,
  signOut,
  signUpWithEmail,
  supabase,
} from './client';
import { createJourney } from './journey';
import { policyLink, policyUrl } from './links';
import { onBack } from '../app/native';
import { PRESETS, type MissionPreset } from './presets';

type View = 'signin' | 'signup' | 'verify';

const RESEND_WAIT_S = 60;

const GOOGLE_ICON =
  '<svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">' +
  '<path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.400 13.6 17.700 9.500 24 9.500z"/>' +
  '<path fill="#4285F4" d="M46.1 24.5c0-1.600-.1-3.100-.4-4.500H24v9h12.400c-.5 2.900-2.200 5.300-4.600 7l7.200 5.600c4.200-3.900 7.100-9.600 7.100-17.100z"/>' +
  '<path fill="#FBBC05" d="M10.500 28.700c-.5-1.500-.8-3.100-.8-4.700s.3-3.200.8-4.700l-7.900-6.100C1 16.500 0 20.100 0 24s1 7.500 2.600 10.800l7.900-6.100z"/>' +
  '<path fill="#34A853" d="M24 48c6.300 0 11.700-2.100 15.600-5.700l-7.200-5.600c-2.100 1.400-4.900 2.300-8.400 2.300-6.300 0-11.600-4.100-13.500-9.800l-7.900 6.100C6.500 42.600 14.600 48 24 48z"/>' +
  '</svg>';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}

function messageOf(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (/invalid login credentials/i.test(raw)) return 'Wrong email or password.';
  if (/expired|invalid.*link|code verifier/i.test(raw)) return 'That link has expired or was opened in another browser. Sign in, or send a new link.';
  if (/rate limit|security purposes/i.test(raw)) return 'Too many attempts. Wait a minute and try again.';
  if (/failed to fetch|network/i.test(raw)) return 'No connection. Check your internet and try again.';
  return raw;
}

/** The landing copy shown beside the sign-up card. */
function buildPitch(): HTMLElement {
  const pitch = el('section', 'auth-pitch');
  const title = el('h1', 'auth-title');
  title.append('ASTRA ', el('span', '', 'SPACEFLIGHT'));
  pitch.append(
    el('p', 'auth-kicker', 'Build it. Fly it. Find the flaw.'),
    title,
    el('p', 'auth-lede', 'Design a rocket, fly it, and find its flaws before you build it.'),
  );
  return pitch;
}

// ---------- Scroll journey shell ----------

const SESSION_PRESET_KEY = 'astra-preset';

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Static inline SVG (no dynamic text, so innerHTML is safe here). */
function svgIcon(inner: string, cls: string, viewBox = '0 0 32 32', size = 20): SVGSVGElement {
  const wrap = document.createElement('span');
  wrap.innerHTML =
    `<svg class="${cls}" viewBox="${viewBox}" width="${size}" height="${size}" aria-hidden="true" focusable="false">${inner}</svg>`;
  return wrap.firstElementChild as SVGSVGElement;
}

const BRAND_MARK =
  '<path d="M16 3l6 17-6-3.6L10 20z" fill="currentColor"/><path d="M9 24h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';

const GLYPHS: Record<string, string> = {
  // An arc that ends at a small circle: the Moon.
  'chandrayaan-3':
    '<path d="M3 24C8 8 18 5 24 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="26" cy="11" r="3" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  // A loop that goes up and comes back down.
  'starship-catch':
    '<path d="M10 28V12a6 6 0 1 1 12 0v16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M19 24l3 4 3-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  // A ring around a dot.
  starlink:
    '<circle cx="16" cy="16" r="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="16" cy="16" r="10" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  // A radar sweep: a circle with one line from the centre.
  'eos-09':
    '<circle cx="16" cy="16" r="11" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M16 16L24 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="16" cy="16" r="1.8" fill="currentColor"/>',
};

interface CaptionDef {
  a: number;
  b: number;
  kicker: string;
  heading: string;
  line: string;
}

const CAPTIONS: CaptionDef[] = [
  { a: -1, b: 0.05, kicker: 'Rocket builder · flight simulator', heading: 'ASTRA SPACEFLIGHT', line: 'Scroll to fall from the galaxy to the launch pad.' },
  { a: 0.07, b: 0.24, kicker: '01 · The Milky Way', heading: '100,000 light-years across', line: 'Somewhere in one of its spiral arms is a small yellow star.' },
  { a: 0.28, b: 0.44, kicker: '02 · The neighbourhood', heading: 'The nearest stars', line: 'Alpha Centauri is 4.4 light-years away. Sirius, the brightest star in our sky, is 8.6.' },
  { a: 0.5, b: 0.66, kicker: '03 · The solar system', heading: 'One star, eight planets', line: 'The third one out has oceans, and people who build rockets.' },
  { a: 0.7, b: 0.82, kicker: '04 · Earth', heading: 'Home', line: 'More than 10,000 working satellites circle it. Four flights wait below, three of them ready to fly.' },
];

const RAIL: Array<{ label: string; p: number }> = [
  { label: 'Milky Way', p: 0 },
  { label: 'Nearby stars', p: 0.15 },
  { label: 'Solar system', p: 0.36 },
  { label: 'Earth', p: 0.6 },
  { label: 'Sign in', p: 1 },
];
// Eased progress at which each rail dot becomes the current one (midpoints between targets).
const RAIL_EDGES = [0.075, 0.255, 0.48, 0.8];

function buildMissionCard(preset: MissionPreset): HTMLButtonElement {
  const btn = el('button', 'auth-mission');
  btn.type = 'button';
  btn.dataset.id = preset.id;
  const head = el('span', 'auth-mission-head');
  head.append(el('span', 'auth-mission-kicker', `${preset.agency} · ${preset.vehicle}`), svgIcon(GLYPHS[preset.id] ?? '', 'auth-mission-glyph', '0 0 32 32', 26));
  const foot = el('span', 'auth-mission-foot');
  foot.append(
    el('span', 'auth-mission-date', preset.date),
    el('span', `auth-pill auth-pill-${preset.status}`, preset.status === 'flyable' ? 'Flyable' : 'Brief'),
  );
  btn.append(head, el('span', 'auth-mission-name', preset.name), el('span', 'auth-mission-line', preset.line), foot);
  return btn;
}

function buildBrief(preset: MissionPreset): {
  brief: HTMLElement;
  back: HTMLButtonElement;
  go: HTMLButtonElement;
  flyNow: HTMLButtonElement | null;
} {
  const brief = el('div', 'auth-brief');
  brief.setAttribute('role', 'region');
  brief.setAttribute('aria-label', `${preset.name} mission brief`);
  const back = el('button', 'auth-link auth-back', '← All missions');
  back.type = 'button';

  const facts = el('dl', 'auth-facts');
  for (const f of preset.facts) facts.append(el('dt', '', f.label), el('dd', '', f.value));

  const steps = el('ol', 'auth-timeline');
  for (const s of preset.timeline) {
    const li = el('li');
    li.append(el('span', 'auth-t', s.t), el('span', '', s.label));
    steps.append(li);
  }

  let flyNow: HTMLButtonElement | null = null;
  if (preset.status === 'flyable') {
    flyNow = el('button', 'auth-btn auth-primary', `Fly ${preset.name} now`);
    flyNow.type = 'button';
  }

  const go = el(
    'button',
    preset.status === 'flyable' ? 'auth-link' : 'auth-btn auth-primary',
    preset.status === 'flyable' ? 'Or sign in to save your flights' : 'Sign in to build your own',
  );
  go.type = 'button';

  brief.append(
    back,
    el('p', 'auth-mission-kicker', `${preset.agency} · ${preset.vehicle}`),
    el('h3', 'auth-brief-name', preset.name),
    el('p', 'auth-brief-line', preset.line),
    facts,
    steps,
  );
  if (preset.timelineNote) brief.append(el('p', 'auth-hint', preset.timelineNote));
  brief.append(el('p', 'auth-brief-status', preset.statusText));
  if (flyNow) brief.append(flyNow);
  brief.append(go);
  return { brief, back, go, flyNow };
}

/**
 * The shared landing page: 3D journey behind, captions, rail, missions and the given card.
 * The caller fills `card`. Starts at the top unless startAtEnd is set.
 */
function mountShell(
  card: HTMLElement,
  startAtEnd: boolean,
  onBypass?: (presetId?: string) => void,
): { root: HTMLElement; dispose: () => void } {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const narrow = window.matchMedia('(max-width: 899px)');
  const root = el('div', 'auth-root');
  const journey = createJourney(PRESETS.map((p) => p.site));
  const track = el('div', 'auth-track');
  track.setAttribute('aria-hidden', 'true');

  // --- HUD ---
  const hud = el('div', 'auth-hud');
  const brand = el('div', 'auth-brand');
  brand.setAttribute('aria-hidden', 'true');
  brand.append(svgIcon(BRAND_MARK, 'auth-brand-mark'), el('span', '', 'ASTRA'));

  const progressToTop = (p: number) => {
    root.scrollTo({ top: p * track.offsetHeight, behavior: reduced ? 'auto' : 'smooth' });
  };

  const skip = el('button', 'auth-skip', 'Skip to sign in');
  skip.type = 'button';
  skip.addEventListener('click', () => {
    progressToTop(1);
    window.setTimeout(() => card.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true }), reduced ? 0 : 700);
  });

  const rail = el('nav', 'auth-rail');
  rail.setAttribute('aria-label', 'Page sections');
  const dots = RAIL.map((r) => {
    const b = el('button', 'auth-dot');
    b.type = 'button';
    b.setAttribute('aria-label', r.label);
    b.title = r.label;
    b.addEventListener('click', () => progressToTop(r.p));
    rail.append(b);
    return b;
  });

  const caps = CAPTIONS.map((c, i) => {
    const node = el('div', i === 0 ? 'auth-cap auth-cap-hero' : 'auth-cap');
    node.setAttribute('aria-hidden', 'true');
    const heading = el('div', i === 0 ? 'auth-title auth-cap-title' : 'auth-cap-heading');
    if (i === 0) heading.append('ASTRA ', el('span', '', 'SPACEFLIGHT'));
    else heading.textContent = c.heading;
    node.append(el('p', 'auth-kicker auth-cap-kicker', c.kicker), heading, el('p', 'auth-cap-line', c.line));
    return node;
  });

  const hint = el('div', 'auth-scrollhint');
  hint.setAttribute('aria-hidden', 'true');
  hint.append(el('span', '', 'Scroll'), el('span', 'auth-scrollhint-line'));

  hud.append(brand, skip, rail, ...caps, hint);

  // --- Final page ---
  const page = el('main', 'auth-page');

  const missions = el('section', 'auth-missions');
  missions.setAttribute('aria-label', 'Example flights');
  const slot = el('div', 'auth-mission-slot');
  const list = el('div', 'auth-mission-list');
  let selectedId: string | null = null;
  let opener: HTMLButtonElement | null = null;

  const closeBrief = () => {
    selectedId = null;
    slot.replaceChildren(list);
    journey.focusSite(null);
    opener?.focus();
    opener = null;
  };

  const openBrief = (preset: MissionPreset, from: HTMLButtonElement) => {
    selectedId = preset.id;
    opener = from;
    const { brief, back, go, flyNow } = buildBrief(preset);
    back.addEventListener('click', closeBrief);
    brief.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeBrief();
      }
    });
    if (flyNow) {
      flyNow.addEventListener('click', () => {
        try {
          window.sessionStorage.setItem(SESSION_PRESET_KEY, preset.id);
        } catch {
          // Ignore storage restrictions.
        }
        onBypass?.(preset.id);
      });
    }
    go.addEventListener('click', () => {
      try {
        window.sessionStorage.setItem(SESSION_PRESET_KEY, preset.id);
      } catch {
        // Storage can be blocked; the choice just is not remembered.
      }
      const first = card.querySelector<HTMLInputElement>('input');
      if (narrow.matches) card.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
      first?.focus({ preventScroll: narrow.matches });
    });
    slot.replaceChildren(brief);
    journey.focusSite(preset.id);
    back.focus();
  };

  for (const preset of PRESETS) {
    const btn = buildMissionCard(preset);
    const hover = () => journey.focusSite(preset.id);
    const leave = () => journey.focusSite(selectedId);
    btn.addEventListener('mouseenter', hover);
    btn.addEventListener('focus', hover);
    btn.addEventListener('mouseleave', leave);
    btn.addEventListener('blur', leave);
    btn.addEventListener('click', () => openBrief(preset, btn));
    list.append(btn);
  }
  slot.append(list);
  missions.append(el('p', 'auth-kicker auth-missions-kicker', 'Four real flights · open without an account'), slot);

  page.append(buildPitch(), missions, card);
  root.append(journey.el, hud, track, page);

  // --- Progress ---
  const progressOf = () => clamp01(root.scrollTop / Math.max(1, track.offsetHeight));
  const onScroll = () => journey.setProgress(progressOf());
  root.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);

  let railIndex = -1;
  const update = (p: number) => {
    caps.forEach((node, i) => {
      const { a, b } = CAPTIONS[i]!;
      const o = smoothstep(a, a + 0.03, p) * (1 - smoothstep(b - 0.03, b, p));
      node.style.opacity = o.toFixed(3);
      node.style.transform = `translateY(${((1 - smoothstep(a, a + 0.03, p)) * 10).toFixed(1)}px)`;
    });
    let idx = RAIL_EDGES.findIndex((edge) => p < edge);
    if (idx < 0) idx = RAIL.length - 1;
    if (idx !== railIndex) {
      railIndex = idx;
      dots.forEach((d, i) => {
        d.classList.toggle('is-on', i === idx);
        if (i === idx) d.setAttribute('aria-current', 'true');
        else d.removeAttribute('aria-current');
      });
    }
    skip.classList.toggle('is-off', p > 0.9);
    hint.classList.toggle('is-on', p < 0.03);
  };
  journey.onFrame = update;

  document.body.append(root);
  if (startAtEnd) {
    root.scrollTop = root.scrollHeight;
    journey.jumpTo(1);
    update(1);
  } else {
    journey.jumpTo(0);
    update(0);
  }

  return {
    root,
    dispose: () => {
      journey.onFrame = null;
      root.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      journey.dispose();
    },
  };
}

function mountGate(
  initialError: string | undefined,
  onBypass?: (presetId?: string) => void,
): { root: HTMLElement; showError: (m: string) => void; dispose: () => void } {
  const card = el('div', 'auth-card');

  // First-time visitors land on sign-up; a returning visitor is one click from sign-in.
  let view: View = 'signup';
  let email = '';
  // Kept only in memory, so the confirm screen can sign in once the link has been opened.
  let pendingPassword = '';
  let busy = false;
  let resendTimer = 0;

  const status = el('p', 'auth-status');
  status.setAttribute('role', 'status');
  const setStatus = (text: string, kind: 'error' | 'info' = 'error') => {
    status.textContent = text;
    status.dataset.kind = kind;
    status.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  };

  const run = async (button: HTMLButtonElement, work: () => Promise<void>) => {
    if (busy) return;
    busy = true;
    button.disabled = true;
    setStatus('');
    try {
      await work();
    } catch (err) {
      setStatus(messageOf(err));
    } finally {
      busy = false;
      button.disabled = false;
    }
  };

  const field = (label: string, type: string, autocomplete: string, value = ''): HTMLInputElement => {
    const wrap = el('label', 'auth-field');
    const input = el('input');
    input.type = type;
    input.required = true;
    input.autocomplete = autocomplete as AutoFill;
    input.value = value;
    wrap.append(el('span', '', label), input);
    card.append(wrap);
    return input;
  };

  const startResendCountdown = (button: HTMLButtonElement) => {
    window.clearInterval(resendTimer);
    let left = RESEND_WAIT_S;
    const tick = () => {
      button.disabled = left > 0;
      button.textContent = left > 0 ? `Send a new link (${left}s)` : 'Send a new link';
      if (left-- <= 0) window.clearInterval(resendTimer);
    };
    tick();
    resendTimer = window.setInterval(tick, 1000);
  };

  const render = () => {
    window.clearInterval(resendTimer);
    card.replaceChildren();

    if (view === 'verify') {
      card.append(el('h2', '', 'Check your email'));
      const hint = el('p', 'auth-hint');
      hint.append('We sent a confirmation link to ', el('b', '', email), '. Open it on this device to finish signing up.');
      card.append(hint);
      // Opening the link in this browser signs in on its own. This button covers a link
      // opened somewhere else (another browser, a phone).
      const submit = el('button', 'auth-btn auth-primary', 'I have confirmed, continue');
      submit.type = 'button';
      submit.addEventListener('click', () => {
        void run(submit, async () => {
          if (!pendingPassword) {
            view = 'signin';
            render();
            return;
          }
          if ((await signInWithEmail(email, pendingPassword)) === 'unverified') {
            setStatus('Not confirmed yet. Open the link in the email first.');
          }
        });
      });
      const resend = el('button', 'auth-link');
      resend.type = 'button';
      resend.addEventListener('click', () => {
        void run(resend, async () => {
          await resendConfirmation(email);
          setStatus('New link sent.', 'info');
          startResendCountdown(resend);
        });
      });
      const back = el('button', 'auth-link', 'Use a different email');
      back.type = 'button';
      back.addEventListener('click', () => {
        view = 'signup';
        setStatus('');
        render();
      });
      card.append(submit, status, resend, back);
      startResendCountdown(resend);
      return;
    }

    const signup = view === 'signup';
    card.append(el('h2', '', signup ? 'Sign up to start building' : 'Sign in'));

    const google = el('button', 'auth-btn auth-google');
    google.type = 'button';
    google.innerHTML = GOOGLE_ICON;
    google.append(el('span', '', 'Continue with Google'));
    google.addEventListener('click', () => void run(google, signInWithGoogle));
    if (offersAppleSignIn()) {
      // App Store guideline 4.8: an equivalent option, shown first and at least as prominent.
      const apple = el('button', 'auth-btn auth-apple');
      apple.type = 'button';
      apple.append(el('span', '', '  Continue with Apple'));
      apple.addEventListener('click', () => void run(apple, signInWithApple));
      card.append(apple);
    }
    card.append(google, el('div', 'auth-or', 'or'));

    const form = el('form');
    card.append(form);
    const emailInput = field('Email', 'email', 'email', email);
    const password = field('Password', 'password', signup ? 'new-password' : 'current-password');
    if (signup) password.minLength = 8;
    const submit = el('button', 'auth-btn auth-primary', signup ? 'Sign up and build' : 'Sign in');
    submit.type = 'submit';
    form.append(emailInput.parentElement!, password.parentElement!);
    if (signup) form.append(el('p', 'auth-hint', 'At least 8 characters. We will email you a link to confirm the address.'));
    form.append(submit);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      email = emailInput.value.trim();
      pendingPassword = password.value;
      void run(submit, async () => {
        if (signup) {
          const result = await signUpWithEmail(email, password.value);
          if (result === 'exists') {
            view = 'signin';
            render();
            setStatus('That email already has an account. Sign in instead.', 'info');
          } else if (result === 'verify') {
            view = 'verify';
            render();
          }
        } else if ((await signInWithEmail(email, password.value)) === 'unverified') {
          await resendConfirmation(email).catch(() => {});
          view = 'verify';
          render();
          setStatus('Confirm your email first. We sent you a new link.', 'info');
        }
      });
    });

    const swap = el('button', 'auth-link', signup ? 'Already have an account? Sign in' : 'New here? Create an account');
    swap.type = 'button';
    swap.addEventListener('click', () => {
      email = emailInput.value.trim();
      view = signup ? 'signin' : 'signup';
      setStatus('');
      render();
    });
    const guest = el('button', 'auth-link', 'Continue as guest');
    guest.type = 'button';
    guest.addEventListener('click', () => onBypass?.());
    card.append(
      status,
      swap,
      guest,
      // src/cloud/usage.ts
      el('p', 'auth-hint auth-usage-note', 'We count app use anonymously (opens, flights, missions, imports). Turn it off in Data & privacy.'),
      legalRow(),
    );
  };

  render();
  if (initialError) setStatus(initialError);
  // Jump straight to the form when there is an error to read.
  const shell = mountShell(card, Boolean(initialError) || (view as View) === 'verify' || prefersReducedMotion(), onBypass);
  return { root: shell.root, showError: (m) => setStatus(messageOf(m)), dispose: shell.dispose };
}

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Sign-in is not configured in this build: explain, and let people in as a guest. */
function mountNotConfigured(onBypass: (presetId?: string) => void): { remove: () => void } {
  const card = el('div', 'auth-card');
  const guest = el('button', 'auth-btn auth-primary', 'Continue as guest');
  guest.type = 'button';
  guest.addEventListener('click', () => onBypass());
  card.append(
    el('h2', '', 'Accounts are unavailable here'),
    el(
      'p',
      'auth-hint',
      import.meta.env.DEV
        ? 'Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env (see .env.example), then restart.'
        : 'You can still build and fly rockets as a guest. Designs stay in this browser.',
    ),
    guest,
  );
  const shell = mountShell(card, prefersReducedMotion(), onBypass);
  return {
    remove: () => {
      shell.dispose();
      shell.root.remove();
    },
  };
}

// "Continue as guest" is remembered on this device (localStorage) so moving between pages,
// reloading or reopening the app does not show the sign-in wall again. Sign out clears it.
const GUEST_KEY = 'astra-guest';
const guestSession = (): Session => ({ user: { email: 'Guest' } }) as unknown as Session;

function rememberGuest(): void {
  try {
    window.localStorage.setItem(GUEST_KEY, '1');
  } catch {
    // Private windows can refuse storage; the guest choice then lasts for this page only.
  }
}

function isRememberedGuest(): boolean {
  try {
    return window.localStorage.getItem(GUEST_KEY) === '1' || window.sessionStorage.getItem(GUEST_KEY) === '1';
  } catch {
    return false;
  }
}

function forgetGuest(): void {
  try {
    window.localStorage.removeItem(GUEST_KEY);
    window.sessionStorage.removeItem(GUEST_KEY);
  } catch {
    // Nothing stored.
  }
}

/** Privacy · Terms · Support links, for the sign-in card and the account menu. */
function legalRow(): HTMLElement {
  const row = el('p', 'auth-legal');
  row.append(policyLink('privacy', 'Privacy'), ' · ', policyLink('terms', 'Terms'), ' · ', policyLink('support', 'Support'));
  return row;
}

function isGuestSession(session: Session): boolean {
  return !session.user?.id;
}

/**
 * Asks for the word DELETE before deleting the account (src/auth/client.ts deleteAccount). On
 * success the page reloads to the sign-in screen; on failure the reason is shown in the dialog.
 */
export function showDeleteAccountDialog(address: string, returnFocus?: HTMLElement): void {
  const root = el('div', 'auth-delete');
  const card = el('div', 'auth-delete-card');
  card.setAttribute('role', 'alertdialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', 'auth-delete-title');
  const title = el('h2', '', 'Delete your account?');
  title.id = 'auth-delete-title';
  const body = el(
    'p',
    'auth-hint',
    `This permanently deletes ${address}, your saved rockets, uploaded files, import fixes and flight results. It cannot be undone. Rockets saved on this device stay on this device.`,
  );
  const label = el('label', 'auth-field');
  label.append(el('span', '', 'Type DELETE to confirm'));
  const input = el('input');
  input.autocomplete = 'off';
  input.setAttribute('autocapitalize', 'characters');
  label.append(input);
  const status = el('p', 'auth-status');
  status.setAttribute('role', 'status');
  const actions = el('div', 'auth-delete-actions');
  const cancel = el('button', 'auth-btn', 'Cancel');
  cancel.type = 'button';
  const confirm = el('button', 'auth-btn auth-danger', 'Delete account');
  confirm.type = 'button';
  confirm.disabled = true;
  actions.append(cancel, confirm);
  card.append(title, body, label, status, actions);
  root.append(card);

  let unregisterBack = () => {};
  const close = () => {
    root.remove();
    window.removeEventListener('keydown', onKey, true);
    unregisterBack();
    returnFocus?.focus();
  };
  // Capture on window, before the app's own key handlers (Space launches a flight), and keep
  // every key inside the dialog while it is open.
  const onKey = (e: KeyboardEvent) => {
    e.stopImmediatePropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      if (!confirm.dataset.busy) close();
      return;
    }
    if (e.key !== 'Tab') return;
    const items = [input, cancel, confirm].filter((b) => !b.disabled);
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) { e.preventDefault(); return; } // everything is disabled mid-deletion: Tab stays put
    const active = document.activeElement;
    if (e.shiftKey && (active === first || !card.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !card.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  };
  input.addEventListener('input', () => {
    if (confirm.dataset.busy) return; // a deletion is under way: typing must not re-arm the button
    confirm.disabled = input.value.trim().toUpperCase() !== 'DELETE';
  });
  cancel.addEventListener('click', close);
  confirm.addEventListener('click', async () => {
    if (confirm.dataset.busy) return;
    confirm.dataset.busy = '1';
    confirm.disabled = true;
    cancel.disabled = true;
    input.disabled = true;
    status.textContent = 'Deleting…';
    try {
      const outcome = await deleteAccount();
      status.textContent =
        outcome === 'already-deleted' ? 'This account was already deleted. Signing out.' : 'Your account has been deleted.';
      window.setTimeout(() => window.location.reload(), 1200);
    } catch (err) {
      delete confirm.dataset.busy;
      cancel.disabled = false;
      input.disabled = false;
      input.focus(); // focus fell to the page when the field was disabled
      confirm.disabled = input.value.trim().toUpperCase() !== 'DELETE';
      status.textContent = err instanceof Error ? err.message : 'Could not delete your account. Try again.';
      const help = policyLink('support', 'Get help on the support page');
      help.href = policyUrl('support', undefined, 'delete-account');
      status.append(' ', help);
    }
  });
  window.addEventListener('keydown', onKey, true);
  // Android Back closes the dialog like Escape (src/app/native.ts).
  unregisterBack = onBack(() => {
    if (!root.isConnected) return false;
    if (!confirm.dataset.busy) close();
    return true;
  });
  document.body.append(root);
  input.focus();
}

/** A small account button, bottom-left, with the signed-in email and a sign-out action. */
function mountAccountChip(session: Session): void {
  const chip = el('div', 'auth-chip');
  const toggle = el('button', 'auth-chip-toggle');
  toggle.type = 'button';
  const address = session.user.email ?? 'Account';
  toggle.textContent = address.charAt(0).toUpperCase();
  toggle.title = address;
  toggle.setAttribute('aria-label', `Account: ${address}`);
  toggle.setAttribute('aria-expanded', 'false');
  const menu = el('div', 'auth-chip-menu');
  menu.hidden = true;
  const out = el('button', 'auth-btn', 'Sign out');
  out.type = 'button';
  out.addEventListener('click', async () => {
    out.disabled = true;
    forgetGuest();
    await signOut().catch(() => {});
    window.location.reload();
  });
  // Reopens the data-consent popup (src/cloud/session.ts listens for this).
  const privacy = el('button', 'auth-btn', 'Data & privacy');
  privacy.type = 'button';
  privacy.addEventListener('click', () => {
    menu.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    window.dispatchEvent(new Event('astra-open-consent'));
  });
  const settings = el('button', 'auth-btn', 'Settings & about');
  settings.type = 'button';
  settings.addEventListener('click', () => {
    menu.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    window.dispatchEvent(new Event('astra-open-settings'));
  });
  menu.append(el('span', 'auth-chip-email', address), settings, privacy);
  // Guests have no account to delete; their rockets live only on this device.
  if (!isGuestSession(session)) {
    const del = el('button', 'auth-btn auth-danger', 'Delete account');
    del.type = 'button';
    del.addEventListener('click', () => {
      menu.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
      showDeleteAccountDialog(address, toggle);
    });
    menu.append(del);
  }
  menu.append(out, legalRow());
  toggle.addEventListener('click', () => {
    menu.hidden = !menu.hidden;
    toggle.setAttribute('aria-expanded', String(!menu.hidden));
  });
  document.addEventListener('pointerdown', (e) => {
    if (!chip.contains(e.target as Node)) {
      menu.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
    }
  });
  // Android Back closes the open menu first (src/app/native.ts).
  onBack(() => {
    if (menu.hidden) return false;
    menu.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    return true;
  });
  chip.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !menu.hidden) {
      menu.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
      toggle.focus();
    }
  });
  chip.append(menu, toggle);
  document.body.append(chip);
}

/**
 * Resolves with the session once someone is signed in. Never resolves if sign-in is not set up.
 * When the landing page had to be shown, freshKey is set in sessionStorage so the page can
 * tell a new sign-in from a returning visit.
 */
export async function requireAuth(freshKey?: string): Promise<Session> {
  if (!supabase) {
    let session = isRememberedGuest() ? guestSession() : null;
    if (!session) {
      session = await new Promise<Session>((resolve) => {
        const shell = mountNotConfigured(() => {
          rememberGuest();
          shell.remove();
          resolve(guestSession());
        });
        window.dispatchEvent(new Event('astra-first-screen'));
      });
    }
    mountAccountChip(session);
    return session;
  }
  // An error or PKCE code handed back by Google or an email link.
  const { code, error: returnError } = parseAuthCallback(window.location.href);
  if (returnError) window.history.replaceState(null, '', window.location.pathname);

  let session = await currentSession().catch(() => null);
  // A real sign-in replaces an earlier guest choice.
  if (session) forgetGuest();
  if (!session && !code && !returnError && isRememberedGuest()) session = guestSession();
  let exchangeFailed = false;
  if (!session && code) {
    const exchanged = await supabase.auth.exchangeCodeForSession(code).catch(() => null);
    if (exchanged?.data?.session) {
      session = exchanged.data.session;
      forgetGuest();
    } else {
      exchangeFailed = true;
    }
  }
  if (code) window.history.replaceState(null, '', window.location.pathname);
  // A link that was already used, has expired, or was opened in another browser: say so
  // instead of silently showing the sign-in form again.
  const gateError =
    returnError || (exchangeFailed ? 'That sign-in link has expired or was already used. Sign in again.' : returnError);

  if (!session) {
    // Kept in sessionStorage so it survives the round trip to Google and back.
    if (freshKey) {
      try {
        window.sessionStorage.setItem(freshKey, '1');
      } catch {
        // Private windows can refuse storage; the app then opens on its title screen.
      }
    }
    let resolveGate: ((s: Session) => void) | null = null;
    const gate = mountGate(gateError, () => {
      rememberGuest();
      resolveGate?.(guestSession());
    });
    void listenForNativeCallback(gate.showError);
    // The first screen is up. The Android app takes this as proof that a web update works
    // (src/app/liveUpdate.ts).
    window.dispatchEvent(new Event('astra-first-screen'));
    session = await new Promise<Session>((resolve) => {
      const stop = onSignedIn((s) => {
        stop();
        resolve(s);
      });
      resolveGate = (guestSession) => {
        stop();
        resolve(guestSession);
      };
    });
    gate.dispose();
    gate.root.remove();
  }
  mountAccountChip(session);
  return session;
}
