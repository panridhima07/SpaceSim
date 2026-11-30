// One-line "what to do next" strip for the builder. Pure DOM; the caller feeds it the design.

import './builderGuide.css';
import type { Design } from '../builder/design';
import { buildProgress, nextStep, type NextStep } from '../builder/nextStep';
import type { PartCategory } from '../builder/parts';

export const GUIDE_HIDDEN_KEY = 'sfb.builder.guide.hidden';

const CATEGORY_BUTTON: Record<PartCategory, string> = {
  nose: 'Show nose cones',
  tube: 'Show body tubes',
  transition: 'Show adapters',
  fins: 'Show fins',
  motor: 'Show engines',
  recovery: 'Show parachutes',
  payload: 'Show weights',
  rings: 'Show rings',
};

let memoryHidden = false;

function readHidden(): boolean {
  try {
    return window.sessionStorage.getItem(GUIDE_HIDDEN_KEY) === '1';
  } catch {
    return memoryHidden;
  }
}

/** Hide or bring back the strip for the session. Call the guide's `update` afterwards. */
export function setBuilderGuideHidden(hidden: boolean): void {
  memoryHidden = hidden;
  try {
    if (hidden) window.sessionStorage.setItem(GUIDE_HIDDEN_KEY, '1');
    else window.sessionStorage.removeItem(GUIDE_HIDDEN_KEY);
  } catch {
    /* storage blocked: the in-memory flag still holds for this page */
  }
}

function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

export function createBuilderGuide(cb: {
  onShowCategory(c: PartCategory): void;
  onSelectPart(id: string): void;
}): { el: HTMLElement; update(design: Design): void; dispose(): void } {
  const el = document.createElement('div');
  el.className = 'sfb-guide';
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', 'Build guide');

  const dots = document.createElement('ol');
  dots.className = 'sfb-guide-dots';

  const text = document.createElement('div');
  text.className = 'sfb-guide-text';
  text.setAttribute('aria-live', 'polite');
  text.setAttribute('aria-atomic', 'true');
  const title = document.createElement('strong');
  title.className = 'sfb-guide-title';
  const why = document.createElement('span');
  why.className = 'sfb-guide-why';
  text.append(title, why);

  const action = document.createElement('button');
  action.type = 'button';
  action.className = 'sfb-btn sfb-guide-btn';
  action.hidden = true;

  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'sfb-btn sfb-btn-ghost sfb-guide-close';
  close.setAttribute('aria-label', 'Hide the build guide');
  close.title = 'Hide the build guide';
  close.textContent = '×';

  el.append(dots, text, action, close);

  let current: NextStep | null = null;
  let disposed = false;

  const onAction = (): void => {
    if (!current) return;
    if (current.partId) cb.onSelectPart(current.partId);
    else if (current.category) cb.onShowCategory(current.category);
  };
  const onClose = (): void => {
    setBuilderGuideHidden(true);
    el.hidden = true;
  };
  action.addEventListener('click', onAction);
  close.addEventListener('click', onClose);

  function renderDots(design: Design, step: NextStep): void {
    const progress = buildProgress(design);
    const currentIdx = progress.findIndex((p) => !p.done);
    if (dots.children.length !== progress.length) {
      dots.replaceChildren(...progress.map(() => document.createElement('li')));
    }
    progress.forEach((p, i) => {
      const li = dots.children[i] as HTMLElement;
      const state = p.done ? 'done' : i === currentIdx ? 'current' : 'todo';
      const cls = `sfb-guide-dot is-${state}`;
      if (li.className !== cls) li.className = cls;
      const label = `${p.label}: ${state === 'done' ? 'done' : state === 'current' ? 'next' : 'to do'}`;
      if (li.getAttribute('aria-label') !== label) {
        li.setAttribute('aria-label', label);
        li.title = label;
      }
      if (state === 'current') li.setAttribute('aria-current', 'step');
      else li.removeAttribute('aria-current');
    });
    void step;
  }

  function update(design: Design): void {
    if (disposed) return;
    const step = nextStep(design);
    current = step;
    renderDots(design, step);
    setText(title, step.title);
    setText(why, step.why);
    el.dataset.step = step.id;

    const label = step.partId ? 'Show me the part' : step.category ? CATEGORY_BUTTON[step.category] : '';
    action.hidden = label === '';
    setText(action, label);

    el.hidden = readHidden();
  }

  return {
    el,
    update,
    dispose(): void {
      disposed = true;
      action.removeEventListener('click', onAction);
      close.removeEventListener('click', onClose);
      el.remove();
    },
  };
}
