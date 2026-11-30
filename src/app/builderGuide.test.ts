// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addExternalPart, addInternalPart, createEmptyDesign, type Design, type ExternalComponent, type InternalComponent } from '../builder/design';
import { findPreset } from '../builder/parts';
import { createBuilderGuide, GUIDE_HIDDEN_KEY, setBuilderGuideHidden } from './builderGuide';

function noseOnly(): Design {
  return addExternalPart(createEmptyDesign(), findPreset('nose-ogive-bt50')!.create() as ExternalComponent).design;
}

/** Fully equipped rocket whose only problem is a missing parachute removed again: use ballast to break stability. */
function unstableRocket(): { design: Design; finsId: string } {
  let d = noseOnly();
  const tube = addExternalPart(d, findPreset('tube-bt50-240')!.create() as ExternalComponent);
  d = tube.design;
  const add = (id: string, anchor?: 'top' | 'bottom' | 'middle', offset?: number) => {
    const p = findPreset(id)!;
    const r = addInternalPart(d, tube.id, p.create() as InternalComponent, anchor ?? p.defaultAnchor, offset ?? p.defaultOffset)!;
    d = r.design;
    return r.id;
  };
  const finsId = add('fins-trap-3-bt50');
  add('mount-18mm-c6');
  add('chute-30cm');
  const r = addInternalPart(
    d,
    tube.id,
    { id: '', name: 'Ballast', kind: 'mass', x: 0, length: 0.02, density: 0, mass: 0.5 },
    'bottom',
    0,
  )!;
  return { design: r.design, finsId };
}

describe('createBuilderGuide', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    setBuilderGuideHidden(false);
  });

  it('renders the step title and a button that opens the right category', () => {
    const onShowCategory = vi.fn();
    const onSelectPart = vi.fn();
    const g = createBuilderGuide({ onShowCategory, onSelectPart });
    document.body.append(g.el);
    g.update(createEmptyDesign());

    expect(g.el.querySelector('.sfb-guide-title')!.textContent).toBe('Add a nose cone');
    const btn = g.el.querySelector<HTMLButtonElement>('.sfb-guide-btn')!;
    expect(btn.hidden).toBe(false);
    expect(btn.textContent).toBe('Show nose cones');
    btn.click();
    expect(onShowCategory).toHaveBeenCalledWith('nose');
    expect(onSelectPart).not.toHaveBeenCalled();

    g.update(noseOnly());
    expect(g.el.querySelector('.sfb-guide-title')!.textContent).toBe('Add a body tube');
    btn.click();
    expect(onShowCategory).toHaveBeenLastCalledWith('tube');
    g.dispose();
  });

  it('shows "Show me the part" and selects the part for a fix', () => {
    const onShowCategory = vi.fn();
    const onSelectPart = vi.fn();
    const g = createBuilderGuide({ onShowCategory, onSelectPart });
    const { design, finsId } = unstableRocket();
    g.update(design);
    const btn = g.el.querySelector<HTMLButtonElement>('.sfb-guide-btn')!;
    expect(btn.textContent).toBe('Show me the part');
    btn.click();
    expect(onSelectPart).toHaveBeenCalledWith(finsId);
    expect(onShowCategory).not.toHaveBeenCalled();
  });

  it('gives dots an accessible name and marks done, current and todo', () => {
    const g = createBuilderGuide({ onShowCategory: vi.fn(), onSelectPart: vi.fn() });
    g.update(noseOnly());
    const dots = [...g.el.querySelectorAll('.sfb-guide-dot')];
    expect(dots).toHaveLength(6);
    expect(dots[0].getAttribute('aria-label')).toBe('Nose cone: done');
    expect(dots[0].classList.contains('is-done')).toBe(true);
    expect(dots[1].classList.contains('is-current')).toBe(true);
    expect(dots[1].getAttribute('aria-label')).toBe('Body tube: next');
    expect(dots[2].classList.contains('is-todo')).toBe(true);
    expect(g.el.querySelector('[aria-live="polite"]')).not.toBeNull();
  });

  it('hides the button when the rocket is ready', () => {
    const g = createBuilderGuide({ onShowCategory: vi.fn(), onSelectPart: vi.fn() });
    let d = noseOnly();
    const tube = addExternalPart(d, findPreset('tube-bt50-240')!.create() as ExternalComponent);
    d = tube.design;
    for (const id of ['fins-trap-3-bt50', 'mount-18mm-c6', 'chute-30cm']) {
      const p = findPreset(id)!;
      d = addInternalPart(d, tube.id, p.create() as InternalComponent, p.defaultAnchor, p.defaultOffset)!.design;
    }
    g.update(d);
    expect(g.el.querySelector('.sfb-guide-title')!.textContent).toBe('Ready to fly. Press Launch.');
    expect(g.el.querySelector<HTMLButtonElement>('.sfb-guide-btn')!.hidden).toBe(true);
  });

  it('does not replace the text nodes when update gets the same design twice', () => {
    const g = createBuilderGuide({ onShowCategory: vi.fn(), onSelectPart: vi.fn() });
    const d = noseOnly();
    g.update(d);
    const title = g.el.querySelector('.sfb-guide-title')!;
    const why = g.el.querySelector('.sfb-guide-why')!;
    const titleNode = title.firstChild;
    const whyNode = why.firstChild;
    expect(titleNode).not.toBeNull();
    g.update(d);
    g.update(noseOnly());
    expect(title.firstChild).toBe(titleNode);
    expect(why.firstChild).toBe(whyNode);
  });

  it('dismiss hides the strip, stores the flag and survives update', () => {
    const g = createBuilderGuide({ onShowCategory: vi.fn(), onSelectPart: vi.fn() });
    g.update(createEmptyDesign());
    expect(g.el.hidden).toBe(false);
    g.el.querySelector<HTMLButtonElement>('.sfb-guide-close')!.click();
    expect(g.el.hidden).toBe(true);
    expect(window.sessionStorage.getItem(GUIDE_HIDDEN_KEY)).toBe('1');
    g.update(noseOnly());
    expect(g.el.hidden).toBe(true);

    // A fresh strip in the same session starts hidden; bringing it back works.
    const again = createBuilderGuide({ onShowCategory: vi.fn(), onSelectPart: vi.fn() });
    again.update(createEmptyDesign());
    expect(again.el.hidden).toBe(true);
    setBuilderGuideHidden(false);
    again.update(createEmptyDesign());
    expect(again.el.hidden).toBe(false);
  });

  it('still works when sessionStorage throws', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const g = createBuilderGuide({ onShowCategory: vi.fn(), onSelectPart: vi.fn() });
    expect(() => g.update(createEmptyDesign())).not.toThrow();
    g.el.querySelector<HTMLButtonElement>('.sfb-guide-close')!.click();
    expect(g.el.hidden).toBe(true);
    spy.mockRestore();
    set.mockRestore();
  });
});
