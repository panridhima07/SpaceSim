// The flight coach strip: one line of advice while hand-flying a mission (coach.ts decides the words).
// It can be closed to a small "Coach" pill and brought back; the choice is remembered.

import type { CoachAdvice } from '../mission/coach';

export const COACH_KEY = 'astra.missionCoach';

export interface PilotCoach {
  /** Holds the strip and the pill that replaces it when closed. */
  el: HTMLElement;
  /** Show this advice; null clears the text. Cheap to call every frame. */
  update(advice: CoachAdvice | null): void;
  isOpen(): boolean;
  setOpen(open: boolean): void;
  dispose(): void;
}

function readOpen(): boolean {
  try {
    return globalThis.localStorage?.getItem(COACH_KEY) !== 'off';
  } catch {
    return true;
  }
}

function writeOpen(open: boolean): void {
  try {
    if (open) globalThis.localStorage?.removeItem(COACH_KEY);
    else globalThis.localStorage?.setItem(COACH_KEY, 'off');
  } catch {
    /* ignore */
  }
}

export function createPilotCoach(): PilotCoach {
  const host = document.createElement('div');
  host.className = 'msn-coach-host';

  const strip = document.createElement('div');
  strip.className = 'msn-coach';
  strip.setAttribute('role', 'status');
  strip.setAttribute('aria-live', 'polite');
  strip.dataset.tone = 'info';
  strip.classList.add('is-empty');

  const label = document.createElement('span');
  label.className = 'msn-coach-label';
  label.textContent = 'Coach';
  const text = document.createElement('span');
  text.className = 'msn-coach-text';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'msn-coach-close';
  close.setAttribute('aria-label', 'Hide coach');
  close.textContent = '×';
  strip.append(label, text, close);

  const pill = document.createElement('button');
  pill.type = 'button';
  pill.className = 'msn-coach-open';
  pill.textContent = 'Coach';
  pill.title = 'Show the flight coach';

  host.append(strip, pill);

  let open = readOpen();
  let shownId: string | null = null;
  let shownText = '';

  const render = (): void => {
    strip.hidden = !open;
    pill.hidden = open;
  };

  const setOpen = (next: boolean): void => {
    if (next === open) return;
    open = next;
    writeOpen(open);
    render();
  };

  const onClose = (): void => {
    close.blur();
    setOpen(false);
  };
  const onOpen = (): void => {
    pill.blur();
    setOpen(true);
  };
  close.addEventListener('click', onClose);
  pill.addEventListener('click', onOpen);
  render();

  return {
    el: host,
    update(advice: CoachAdvice | null): void {
      if (!advice) {
        if (shownId !== null || shownText !== '') {
          shownId = null;
          shownText = '';
          text.textContent = '';
          strip.classList.add('is-empty');
        }
        return;
      }
      if (advice.tone !== strip.dataset.tone) strip.dataset.tone = advice.tone;
      if (advice.id === shownId && advice.text === shownText) return;
      shownId = advice.id;
      shownText = advice.text;
      text.textContent = advice.text;
      strip.classList.remove('is-empty');
    },
    isOpen: () => open,
    setOpen,
    dispose(): void {
      close.removeEventListener('click', onClose);
      pill.removeEventListener('click', onOpen);
      host.remove();
    },
  };
}
