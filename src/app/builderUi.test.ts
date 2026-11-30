// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createBuilderUI, type BuilderUICallbacks } from './builderUi';
import { addExternalPart, addInternalPart, createEmptyDesign } from '../builder/design';
import { findPreset } from '../builder/parts';
import { EXPORT_FORMATS } from '../io/exporter';
import { ALL_MOTORS } from '../ork/motors';
import { ROCKET_TEMPLATES } from '../builder/templates';
import type { BodyTube, FinSet, NoseCone } from '../types';
import { buildOutline } from '../builder/outline';

vi.mock('../builder/outline', async (importOriginal) => {
  const real = await importOriginal<typeof import('../builder/outline')>();
  return { ...real, buildOutline: vi.fn(real.buildOutline) };
});

function makeCallbacks(): BuilderUICallbacks {
  return {
    onStartPlace: vi.fn(),
    onCancelPlace: vi.fn(),
    onChooseSnap: vi.fn(),
    onDragStartPreset: vi.fn(),
    onDragEndPreset: vi.fn(),
    onSelectPart: vi.fn(),
    onUpdatePart: vi.fn(),
    onMovePart: vi.fn(),
    onDuplicatePart: vi.fn(),
    onDeletePart: vi.fn(),
    onUndo: vi.fn(),
    onRedo: vi.fn(),
    onRename: vi.fn(),
    onClear: vi.fn(),
    onToggleCutaway: vi.fn(),
    onFrameCamera: vi.fn(),
    onGoToPad: vi.fn(),
    onSaveDesign: vi.fn(),
    onLoadSavedDesign: vi.fn(),
    onDeleteSavedDesign: vi.fn(),
    onExport: vi.fn(),
    onCopyShareLink: vi.fn(),
    onImportFile: vi.fn(),
  };
}

describe('createBuilderUI', () => {
  let container: HTMLElement;
  let cb: BuilderUICallbacks;

  beforeEach(() => {
    document.body.innerHTML = '';
    container = document.createElement('div');
    document.body.append(container);
    cb = makeCallbacks();
  });

  it('renders parts palette, filters categories, and starts placement on click', () => {
    const bui = createBuilderUI(container, cb);
    bui.setVisible(true);

    const cards = container.querySelectorAll<HTMLButtonElement>('.sfb-b-part-card');
    expect(cards.length).toBeGreaterThan(20);

    cards[0].click();
    expect(cb.onStartPlace).toHaveBeenCalledTimes(1);
  });

  it('renders stack, inspector controls, fin symmetry buttons, and colour swatches', () => {
    const bui = createBuilderUI(container, cb);
    bui.setVisible(true);

    let d = createEmptyDesign('Inspector Test');
    d = addExternalPart(d, findPreset('nose-ogive-bt50')!.create() as NoseCone).design;
    const t = addExternalPart(d, findPreset('tube-bt50-240')!.create() as BodyTube);
    d = t.design;
    const f = addInternalPart(d, t.id, findPreset('fins-trap-3-bt50')!.create() as FinSet)!;
    d = f.design;

    bui.render({
      design: d,
      selectedId: f.id,
      stats: {
        length: 0.33,
        mass: 0.06,
        stabilityCal: 1.8,
        twr: 12,
        motorLabel: 'Estes C6',
        flaws: [],
      },
      canUndo: true,
      canRedo: false,
      motors: ALL_MOTORS,
      savedDesigns: [],
      completedChallenges: new Set(['c-class-300']),
      forceInspectorRefresh: true,
    });

    expect(container.querySelector('.sfb-b-inspector')!.classList.contains('sfb-hidden')).toBe(false);
    // Click 4x symmetry button
    const symBtns = Array.from(container.querySelectorAll<HTMLButtonElement>('.sfb-b-sym-btns button'));
    const fourBtn = symBtns.find((b) => b.textContent === '4×')!;
    fourBtn.click();
    expect(cb.onUpdatePart).toHaveBeenCalledWith(f.id, { part: { count: 4 } }, true);

    // Click a colour swatch
    const swatches = container.querySelectorAll<HTMLButtonElement>('.sfb-b-swatch');
    expect(swatches.length).toBeGreaterThanOrEqual(6);
    swatches[2].click();
    expect(cb.onUpdatePart).toHaveBeenCalledTimes(2);
  });

  it('recomputes palette fits only when a stack part radius changes, not its length', () => {
    const bui = createBuilderUI(container, cb);
    bui.setVisible(true);

    let d = createEmptyDesign('Fits Cache');
    d = addExternalPart(d, findPreset('nose-ogive-bt50')!.create() as NoseCone).design;
    d = addExternalPart(d, findPreset('tube-bt50-240')!.create() as BodyTube).design;
    const fits = vi.fn(() => true);
    const stateFor = (design: typeof d) => ({
      design,
      selectedId: null,
      stats: { length: 0.33, mass: 0.06, stabilityCal: 1.8, twr: 12, motorLabel: 'Estes C6', flaws: [] },
      canUndo: false,
      canRedo: false,
      motors: ALL_MOTORS,
      savedDesigns: [],
      completedChallenges: new Set<string>(),
      fits,
    });

    bui.render(stateFor(d));
    const first = fits.mock.calls.length;
    expect(first).toBeGreaterThan(0);

    // Length-only change: no recompute.
    const longer = {
      ...d,
      stack: d.stack.map((n, i) => (i === 1 ? { ...n, part: { ...n.part, length: n.part.length + 0.1 } } : n)),
    };
    bui.render(stateFor(longer));
    expect(fits).toHaveBeenCalledTimes(first);

    // Radius change: recompute.
    const wider = {
      ...d,
      stack: d.stack.map((n, i) =>
        i === 1 ? { ...n, part: { ...n.part, outerRadius: (n.part as BodyTube).outerRadius + 0.01 } } : n,
      ),
    };
    bui.render(stateFor(wider));
    expect(fits.mock.calls.length).toBeGreaterThan(first);
  });

  it('triggers Undo/Redo on Ctrl+Z and Ctrl+Y when visible', () => {
    const bui = createBuilderUI(container, cb);
    bui.setVisible(true);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true }));
    expect(cb.onUndo).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true }));
    expect(cb.onRedo).toHaveBeenCalledTimes(1);
  });

  const emptyState = (design = createEmptyDesign('Named')) => ({
    design,
    selectedId: null as string | null,
    stats: { length: 0, mass: 0, stabilityCal: 0, twr: null, motorLabel: null, flaws: [] },
    canUndo: false,
    canRedo: false,
    motors: ALL_MOTORS,
    savedDesigns: [{ id: 'one', name: 'Saved one', savedAt: 0, design }],
    completedChallenges: new Set<string>(),
  });
  const button = (text: string): HTMLButtonElement =>
    Array.from(container.querySelectorAll('button')).find((b) => b.textContent === text) as HTMLButtonElement;
  const press = (key: string, init: KeyboardEventInit = {}): void => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, ...init }));
  };

  it('treats its modals as dialogs: focus, Escape, and no shortcuts behind them', () => {
    const bui = createBuilderUI(container, cb);
    bui.setVisible(true);
    bui.render({ ...emptyState(), selectedId: 'some-part' });

    for (const opener of [button('Save / Open'), button('Challenges')]) {
      opener.focus();
      opener.click();
      const dialog = container.querySelector<HTMLElement>(
        '.sfb-b-modal-backdrop:not(.sfb-hidden) [role="dialog"]',
      ) as HTMLElement;
      expect(dialog.getAttribute('aria-modal')).toBe('true');
      expect(document.getElementById(dialog.getAttribute('aria-labelledby')!)).not.toBeNull();
      expect(dialog.contains(document.activeElement)).toBe(true);

      press('Backspace');
      press('Delete');
      press('z', { ctrlKey: true });
      press('m');
      expect(cb.onDeletePart).not.toHaveBeenCalled();
      expect(cb.onUndo).not.toHaveBeenCalled();

      press('Escape');
      expect(container.querySelector('.sfb-b-modal-backdrop:not(.sfb-hidden)')).toBeNull();
      expect(document.activeElement).toBe(opener);
      expect(cb.onSelectPart).not.toHaveBeenCalled();
    }

    press('Backspace');
    expect(cb.onDeletePart).toHaveBeenCalledWith('some-part');
  });

  it('ignores single-key shortcuts and Delete that start inside the outline tree', () => {
    const bui = createBuilderUI(container, cb);
    bui.setVisible(true);
    bui.render({ ...emptyState(), selectedId: 'some-part' });

    const tree = document.createElement('div');
    tree.setAttribute('role', 'tree');
    const row = document.createElement('button');
    tree.append(row);
    container.append(tree);
    row.focus();
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true }));
    expect(cb.onDeletePart).not.toHaveBeenCalled();

    // Outside the tree the same key still deletes.
    press('Delete');
    expect(cb.onDeletePart).toHaveBeenCalledWith('some-part');
  });

  it('keeps starter parts visible with "Fits my rocket" forced on for an empty rocket', () => {
    const bui = createBuilderUI(container, cb);
    bui.setVisible(true);
    bui.render({ ...emptyState(), fits: () => false });
    button('Fits my rocket').click();
    expect(button('Fits my rocket').getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-preset-id="nose-ogive-bt50"]')).not.toBeNull();
  });

  it('still renders when the outline badge computation throws', () => {
    const bui = createBuilderUI(container, cb);
    bui.setVisible(true);
    let d = createEmptyDesign('Throws');
    d = addExternalPart(d, findPreset('nose-ogive-bt50')!.create() as NoseCone).design;
    vi.mocked(buildOutline).mockImplementation(() => {
      throw new Error('boom');
    });
    try {
      expect(() => bui.render({ ...emptyState(d), selectedId: null })).not.toThrow();
    } finally {
      vi.mocked(buildOutline).mockRestore();
    }
  });

  it('asks before deleting a saved rocket', () => {
    const bui = createBuilderUI(container, cb);
    bui.setVisible(true);
    bui.render(emptyState());
    button('Save / Open').click();

    button('Delete').click();
    expect(cb.onDeleteSavedDesign).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button('No'));
    // A redraw keeps the question and its focus.
    bui.render(emptyState());
    expect(document.activeElement).toBe(button('No'));
    button('No').click();
    expect(button('Yes')).toBeUndefined();
    expect(cb.onDeleteSavedDesign).not.toHaveBeenCalled();

    button('Delete').click();
    button('Yes').click();
    expect(cb.onDeleteSavedDesign).toHaveBeenCalledWith('one');

    // Closing the modal drops an unanswered question.
    button('Delete').click();
    press('Escape');
    expect(button('Yes')).toBeUndefined();
  });

  it('reports the cutaway and mirror state and offers a phone rename box', () => {
    const bui = createBuilderUI(container, cb);
    bui.setVisible(true);
    bui.render(emptyState());

    expect(button('Mirror').getAttribute('aria-pressed')).toBe('false');
    button('Mirror').click();
    expect(button('Mirror').getAttribute('aria-pressed')).toBe('true');
    bui.setMirror(false);
    expect(button('Mirror').getAttribute('aria-pressed')).toBe('false');

    button('Inside').click();
    expect(button('See inside').getAttribute('aria-pressed')).toBe('true');
    bui.setCutaway(false);
    expect(button('Inside').getAttribute('aria-pressed')).toBe('false');

    const name = container.querySelector<HTMLInputElement>('.sfb-b-mobile-name') as HTMLInputElement;
    expect(name.value).toBe('Named');
    name.value = '  Falcon  ';
    name.dispatchEvent(new Event('change'));
    expect(cb.onRename).toHaveBeenCalledWith('Falcon');
  });

  it('renders one export button per EXPORT_FORMATS entry and calls onExport / onCopyShareLink', () => {
    const bui = createBuilderUI(container, cb);
    bui.setVisible(true);

    const exportTopBtn = Array.from(
      container.querySelectorAll<HTMLButtonElement>('.sfb-b-top-actions button'),
    ).find((b) => b.textContent === 'Export');
    expect(exportTopBtn).toBeDefined();
    exportTopBtn!.click();

    const exportBtns = Array.from(container.querySelectorAll<HTMLButtonElement>('.sfb-b-export-btn'));
    expect(exportBtns.length).toBe(EXPORT_FORMATS.length);

    for (let i = 0; i < EXPORT_FORMATS.length; i++) {
      const fmt = EXPORT_FORMATS[i];
      const btn = exportBtns[i];
      expect(btn.textContent).toContain(fmt.label);
      expect(btn.textContent).toContain(fmt.description);
      btn.click();
      expect(cb.onExport).toHaveBeenCalledWith(fmt.id);
    }

    const shareBtn = container.querySelector<HTMLButtonElement>('.sfb-b-share-btn');
    expect(shareBtn).not.toBeNull();
    shareBtn!.click();
    expect(cb.onCopyShareLink).toHaveBeenCalledTimes(1);
  });

  describe('guide, outline and templates', () => {
    const stateFor = (design: ReturnType<typeof createEmptyDesign>) => ({
      design,
      selectedId: null,
      stats: { length: 0.33, mass: 0.06, stabilityCal: 1.8, twr: 12, motorLabel: 'Estes C6', flaws: [] },
      canUndo: false,
      canRedo: false,
      motors: ALL_MOTORS,
      savedDesigns: [],
      completedChallenges: new Set<string>(),
    });
    const twoParts = () => {
      let d = createEmptyDesign('Two');
      d = addExternalPart(d, findPreset('nose-ogive-bt50')!.create() as NoseCone).design;
      d = addExternalPart(d, findPreset('tube-bt50-240')!.create() as BodyTube).design;
      return d;
    };
    const dialog = () => container.querySelector<HTMLElement>('.sfb-b-tmpl')!;
    const backdropOf = () => dialog().parentElement!;
    const openFromToolbar = () =>
      Array.from(container.querySelectorAll<HTMLButtonElement>('.sfb-b-top-actions button'))
        .find((b) => b.textContent === 'Start from a rocket')!
        .click();

    beforeEach(() => {
      window.sessionStorage.clear();
    });

    it('shows the guide for an empty rocket and its button switches the palette category', () => {
      const bui = createBuilderUI(container, cb);
      bui.setVisible(true);
      bui.render(stateFor(createEmptyDesign('Empty')));

      const guide = container.querySelector<HTMLElement>('.sfb-guide')!;
      expect(guide).not.toBeNull();
      expect(guide.hidden).toBe(false);
      expect(guide.textContent).toContain('Add a nose cone');
      // The old three-step hints give way while the guide shows.
      expect(container.querySelector('.sfb-b-tutorial')!.classList.contains('is-yielded')).toBe(true);

      guide.querySelector<HTMLButtonElement>('.sfb-guide-btn')!.click();
      const active = container.querySelector('.sfb-b-cat[aria-selected="true"], .sfb-b-cat.is-active');
      expect(active?.textContent).toMatch(/nose/i);
    });

    it('lets the Guide button bring a dismissed guide back', () => {
      const bui = createBuilderUI(container, cb);
      bui.setVisible(true);
      bui.render(stateFor(createEmptyDesign('Empty')));
      const guide = container.querySelector<HTMLElement>('.sfb-guide')!;
      guide.querySelector<HTMLButtonElement>('.sfb-guide-close')!.click();
      expect(guide.hidden).toBe(true);
      expect(container.querySelector('.sfb-b-tutorial')!.classList.contains('is-yielded')).toBe(false);

      const btn = Array.from(container.querySelectorAll<HTMLButtonElement>('.sfb-b-top-actions button')).find(
        (b) => b.textContent === 'Guide',
      )!;
      expect(btn.getAttribute('aria-pressed')).toBe('false');
      btn.click();
      expect(guide.hidden).toBe(false);
      expect(btn.getAttribute('aria-pressed')).toBe('true');
    });

    it('swaps the list for the outline tree and selects from a row', () => {
      const bui = createBuilderUI(container, cb);
      bui.setVisible(true);
      const d = twoParts();
      bui.render(stateFor(d));

      const list = container.querySelector<HTMLElement>('.sfb-b-stack')!;
      const outlineBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('.sfb-b-viewswitch button')).find(
        (b) => b.textContent?.startsWith('Outline'),
      )!;
      expect(list.classList.contains('sfb-hidden')).toBe(false);
      outlineBtn.click();
      expect(list.classList.contains('sfb-hidden')).toBe(true);

      const tree = container.querySelector<HTMLElement>('[role="tree"]')!;
      expect(tree.closest('.sfb-hidden')).toBeNull();
      const rows = tree.querySelectorAll<HTMLElement>('[role="treeitem"]');
      expect(rows.length).toBeGreaterThanOrEqual(d.stack.length);

      tree.querySelector<HTMLElement>(`[data-outline-id="${d.stack[1].id}"] > .sfb-b-outline-row`)!.click();
      expect(cb.onSelectPart).toHaveBeenCalledWith(d.stack[1].id);

      // The choice is remembered for the session.
      expect(window.sessionStorage.getItem('sfb.builder.stackView')).toBe('outline');
    });

    it('lists every template by level and loads one straight onto an empty rocket', () => {
      const onLoadTemplate = vi.fn();
      const bui = createBuilderUI(container, { ...cb, onLoadTemplate });
      bui.setVisible(true);
      bui.render(stateFor(createEmptyDesign('Empty')));
      openFromToolbar();

      expect(dialog().getAttribute('role')).toBe('dialog');
      const items = dialog().querySelectorAll<HTMLButtonElement>('.sfb-b-tmpl-item');
      expect(items.length).toBe(ROCKET_TEMPLATES.length);
      expect(dialog().textContent).toContain('Your first rocket');

      items[0].click();
      expect(onLoadTemplate).toHaveBeenCalledTimes(1);
      expect(onLoadTemplate.mock.calls[0][0].stack.length).toBeGreaterThan(0);
      expect(backdropOf().classList.contains('sfb-hidden')).toBe(true);
    });

    it('asks before replacing a rocket that has parts', () => {
      const onLoadTemplate = vi.fn();
      const bui = createBuilderUI(container, { ...cb, onLoadTemplate });
      bui.setVisible(true);
      bui.render(stateFor(twoParts()));
      openFromToolbar();

      dialog().querySelector<HTMLButtonElement>('.sfb-b-tmpl-item')!.click();
      expect(onLoadTemplate).not.toHaveBeenCalled();
      expect(dialog().textContent).toContain('Replace the rocket you are building?');

      dialog().querySelector<HTMLButtonElement>('[data-action="confirm"]')!.click();
      expect(onLoadTemplate).toHaveBeenCalledTimes(1);
    });

    it('closes the template dialog on Escape', () => {
      const bui = createBuilderUI(container, cb);
      bui.setVisible(true);
      bui.render(stateFor(createEmptyDesign('Empty')));
      openFromToolbar();
      expect(backdropOf().classList.contains('sfb-hidden')).toBe(false);
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(backdropOf().classList.contains('sfb-hidden')).toBe(true);
    });
  });
});
