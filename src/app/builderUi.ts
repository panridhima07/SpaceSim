// DOM UI for Build Mode: parts palette (search, category rail, "fits" filter, drag onto
// the rocket), snap banner, rocket stack, live part inspector (sliders + number boxes),
// floating view bar (zoom, centre, see inside, mirror), undo/redo, and Launch.
// Works in both desktop layout and .sfb-mobile phone layout (44px+ touch targets).

import {
  aftRadiusOf,
  createEmptyDesign,
  findPart,
  foreRadiusOf,
  innerRadiusOf,
  mapFlawsToParts,
  type Design,
  type PartPatch,
} from '../builder/design';
import {
  MATERIALS,
  PART_CATEGORIES,
  type AnchorMode,
  type PartCategory,
  type PartPreset,
} from '../builder/parts';
import {
  CATEGORY_HELP,
  FRIENDLY_CATEGORY,
  friendlyName,
  friendlyPart,
  iconSvg,
  type FriendlyPart,
} from '../builder/friendly';
import {
  countByCategory,
  filterPresets,
  fitsDesign,
  loadRecentIds,
  pushRecentId,
  recentPresets,
  saveRecentIds,
} from '../builder/paletteNav';
import { matchPreset } from '../builder/presetMatch';
import { standardShapePatch } from '../builder/standardize';
import type { SnapPoint } from '../builder/snap';
import { partThumbSvg } from '../builder/partThumb';
import type { SavedDesign } from '../builder/storage';
import { CHALLENGES } from '../builder/challenges';
import { IMPORT_ACCEPT } from '../io/importer';
import { isCoarsePointer, onBack } from './native';
import { createBuilderGuide, setBuilderGuideHidden } from './builderGuide';
import { createBuilderOutline } from './builderOutline';
import { buildOutline } from '../builder/outline';
import { ROCKET_TEMPLATES, type RocketTemplate } from '../builder/templates';
import { EXPORT_FORMATS, type ExportFormat } from '../io/exporter';
import type {
  BodyTube,
  Component,
  FinSet,
  Flaw,
  InnerTube,
  MassComponent,
  Motor,
  NoseCone,
  NoseShape,
  Parachute,
  Ring,
  Transition,
} from '../types';

export interface BuilderStats {
  length: number;
  mass: number;
  stabilityCal: number;
  twr: number | null;
  motorLabel: string | null;
  flaws: Flaw[];
}

export interface TransitionPrompt {
  preset: PartPreset;
  snap: SnapPoint;
}

export interface BuilderUICallbacks {
  onStartPlace(preset: PartPreset): void;
  onCancelPlace(): void;
  onChooseSnap(snap: SnapPoint, addTransition?: boolean): void;
  onDragStartPreset(preset: PartPreset): void;
  onDragEndPreset(): void;
  /** Pointer drag of a palette card: called on every move with client coordinates. */
  onDragMovePreset?(clientX: number, clientY: number, overStage: boolean): void;
  /** Card released. `overStage` is false when it was dropped back on a panel. */
  onDropPreset?(clientX: number, clientY: number, overStage: boolean): void;
  onToggleMirror?(on: boolean): void;
  onZoom?(factor: number): void;
  onSelectPart(partId: string | null): void;
  onUpdatePart(partId: string, patch: PartPatch, commit: boolean): void;
  onMovePart(partId: string, delta: number): void;
  onDuplicatePart(partId: string): void;
  onDeletePart(partId: string): void;
  onUndo(): void;
  onRedo(): void;
  onRename(name: string): void;
  onClear(): void;
  onToggleCutaway(on: boolean): void;
  onFrameCamera(): void;
  onGoToPad(): void;
  /** Android Back with nothing open in the builder: go to the previous screen. True when handled. Default: go to the pad. */
  onBack?(): boolean;
  onMission?(): void;
  onSaveDesign(): void;
  onLoadSavedDesign(design: Design): void;
  /** A starter rocket picked from the "Start from a rocket" dialog. Replaces the current rocket (undoable). */
  onLoadTemplate?(design: Design): void;
  onDeleteSavedDesign(id: string): void;
  onExport(format: ExportFormat): void;
  onCopyShareLink(): void;
  onImportFile(file: File): void;
}

export interface BuilderRenderState {
  design: Design;
  selectedId: string | null;
  stats: BuilderStats;
  canUndo: boolean;
  canRedo: boolean;
  motors: Motor[];
  savedDesigns: SavedDesign[];
  completedChallenges: Set<string>;
  /** True when `preset` can be added to the current rocket without an adapter. */
  fits?(preset: PartPreset): boolean;
  /** Pass true when design changed externally (undo/redo/load) so inspector inputs refresh. */
  forceInspectorRefresh?: boolean;
}

export interface BuilderUI {
  readonly root: HTMLElement;
  setVisible(visible: boolean): void;
  render(state: BuilderRenderState): void;
  setPlacing(preset: PartPreset | null, snaps: SnapPoint[]): void;
  setTransitionPrompt(prompt: TransitionPrompt | null): void;
  setCutaway(on: boolean): void;
  setMirror(on: boolean): void;
  /** Show a small label that follows the pointer while a part is dragged; null hides it. */
  setDragGhost(text: string | null, clientX?: number, clientY?: number): void;
}

// A short window on a laptop (browser zoomed, or 125-150 % display scaling) is still a
// laptop: only treat a short viewport as a phone when the pointer is a finger.
const MOBILE_QUERY = '(max-width: 760px), (max-height: 500px) and (pointer: coarse)';
const NOSE_SHAPES: readonly NoseShape[] = ['ogive', 'conical', 'ellipsoid', 'parabolic', 'power', 'haack'];
const TUTORIAL_KEY = 'sfb.builder.tutorial.v2';
const STACK_VIEW_KEY = 'sfb.builder.stackView';
const TEMPLATE_LEVELS: readonly { level: RocketTemplate['level']; heading: string }[] = [
  { level: 'first', heading: 'Your first rocket' },
  { level: 'next', heading: 'Next steps' },
  { level: 'advanced', heading: 'Advanced' },
];
const DRAG_START_PX = 6;
const PART_SWATCHES: readonly { label: string; hex: number }[] = [
  { label: 'White', hex: 0xf2f1ec },
  { label: 'Rocket Red', hex: 0xe2552f },
  { label: 'Astra Blue', hex: 0x4da3ff },
  { label: 'Slate', hex: 0x2b3440 },
  { label: 'Gold', hex: 0xd9a426 },
  { label: 'Orange', hex: 0xf07a2a },
  { label: 'Emerald', hex: 0x2eb872 },
  { label: 'Carbon', hex: 0x181c22 },
];

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function stabilityWord(cal: number): string {
  if (cal < 1) return 'Unstable';
  if (cal <= 1.5) return 'Wobbly';
  if (cal > 3) return 'Too stiff';
  return 'Stable';
}

function stabilityClass(cal: number): string {
  if (!Number.isFinite(cal)) return '';
  if (cal < 1) return 'sfb-stab-critical';
  if ((cal >= 1 && cal <= 1.5) || cal > 3) return 'sfb-stab-warning';
  return 'sfb-stab-good';
}

function motorKey(m: Motor): string {
  return `${m.manufacturer} ${m.designation}`.trim();
}

function nearestMaterialDensity(density: number): string {
  let best = MATERIALS[0];
  let bestDiff = Infinity;
  for (const m of MATERIALS) {
    const d = Math.abs(m.density - density);
    if (d < bestDiff) {
      bestDiff = d;
      best = m;
    }
  }
  return bestDiff <= 25 ? String(best.density) : 'custom';
}

export function createBuilderUI(container: HTMLElement, cb: BuilderUICallbacks): BuilderUI {
  const root = h('div', 'sfb-root sfb-builder sfb-hidden');
  /** Finger-first device (coarse pointer or the phone layout): say "tap", not "click"/"drag". */
  const touchUi = (): boolean => isCoarsePointer() || root.classList.contains('sfb-mobile');

  // Small toast for phones, where title tooltips never show.
  const toastBox = h('div', 'sfb-toasts');
  function toast(msg: string): void {
    const t = h('div', 'sfb-toast sfb-toast-wrap', msg);
    toastBox.append(t);
    while (toastBox.children.length > 2) toastBox.firstElementChild?.remove();
    window.setTimeout(() => t.classList.add('is-leaving'), 2850);
    window.setTimeout(() => t.remove(), 3000);
  }

  // ===== Top bar: name, live engineering stats, undo/redo, Go to pad =====
  const topBar = h('header', 'sfb-panel sfb-b-top');

  const nameInput = h('input', 'sfb-input sfb-b-name');
  nameInput.type = 'text';
  nameInput.value = 'New Rocket';
  nameInput.setAttribute('aria-label', 'Rocket name');
  nameInput.addEventListener('change', () => cb.onRename(nameInput.value.trim() || 'New Rocket'));
  // Phones hide the top bar's name box; this one sits in the Edit drawer.
  const mNameInput = h('input', 'sfb-input sfb-b-mobile-only sfb-b-mobile-name');
  mNameInput.type = 'text';
  mNameInput.value = nameInput.value;
  mNameInput.setAttribute('aria-label', 'Rocket name');
  mNameInput.addEventListener('change', () => cb.onRename(mNameInput.value.trim() || 'New Rocket'));

  const statsEl = h('div', 'sfb-b-stats');
  const makeStat = (label: string): { el: HTMLElement; val: HTMLElement } => {
    const wrap = h('button', 'sfb-b-stat');
    wrap.type = 'button';
    const val = h('span', 'sfb-b-stat-v', '—');
    wrap.append(h('span', 'sfb-b-stat-k', label), val);
    // Touch screens have no hover, so a tap shows the explanation the tooltip would.
    wrap.addEventListener('click', () => {
      if (isCoarsePointer() && wrap.title) toast(wrap.title);
    });
    statsEl.append(wrap);
    return { el: wrap, val };
  };
  const sLen = makeStat('Height');
  sLen.el.title = 'How tall the rocket is, nose tip to tail';
  const sMass = makeStat('Weight');
  sMass.el.title = 'Total weight on the pad, engine included';
  const sStab = makeStat('Flies straight?');
  sStab.el.title =
    'Stable rockets fly straight. Wobbly or unstable? Add bigger fins at the bottom or weight in the nose.';
  const sTwr = makeStat('Engine power');
  sTwr.el.title = 'How many times its own weight the engine can lift. Under 5× is too weak to leave the pad safely.';

  const topActions = h('div', 'sfb-b-top-actions');

  const undoBtn = h('button', 'sfb-btn sfb-b-mini-btn', 'Undo');
  undoBtn.type = 'button';
  undoBtn.title = 'Undo (Ctrl+Z)';
  undoBtn.addEventListener('click', () => cb.onUndo());

  const redoBtn = h('button', 'sfb-btn sfb-b-mini-btn', 'Redo');
  redoBtn.type = 'button';
  redoBtn.title = 'Redo (Ctrl+Y)';
  redoBtn.addEventListener('click', () => cb.onRedo());

  /** A two-state button: its look and what a screen reader is told. */
  const setPressed = (btn: HTMLButtonElement, on: boolean): void => {
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-pressed', String(on));
  };

  let cutawayOn = false;
  const cutawayBtn = h('button', 'sfb-btn', 'See inside');
  cutawayBtn.type = 'button';
  cutawayBtn.title = 'Cut the rocket open to see and pick the parts inside';
  setPressed(cutawayBtn, false);
  cutawayBtn.addEventListener('click', () => {
    showCutaway(!cutawayOn);
    cb.onToggleCutaway(cutawayOn);
  });

  const fitBtn = h('button', 'sfb-btn', 'Center');
  fitBtn.type = 'button';
  fitBtn.title = 'Bring the whole rocket back into view';
  fitBtn.addEventListener('click', () => cb.onFrameCamera());

  const filesBtn = h('button', 'sfb-btn', 'Save / Open');
  filesBtn.type = 'button';
  filesBtn.addEventListener('click', () => toggleFilesModal());

  const exportBtn = h('button', 'sfb-btn', 'Export');
  exportBtn.type = 'button';
  exportBtn.title = 'Export rocket (.ork, .json, 3D) or copy share link';
  exportBtn.addEventListener('click', () => openFilesModal(true));

  const chalBtn = h('button', 'sfb-btn', 'Challenges');
  chalBtn.type = 'button';
  chalBtn.addEventListener('click', () => toggleModal(chalModal));

  const msnBtn = h('button', 'sfb-btn', 'Moon mission');
  msnBtn.type = 'button';
  msnBtn.title = 'Fly the Chandrayaan-3 / LVM3-M4 mission';
  msnBtn.addEventListener('click', () => cb.onMission?.());

  const padBtn = h('button', 'sfb-btn sfb-btn-primary sfb-b-pad-btn', 'Launch it ▸');
  padBtn.type = 'button';
  padBtn.title = 'Take this rocket to the launch pad';
  padBtn.addEventListener('click', () => cb.onGoToPad());

  const startBtn = h('button', 'sfb-btn', 'Start from a rocket');
  startBtn.type = 'button';
  startBtn.title = 'Begin with a ready-made rocket that flies';
  startBtn.addEventListener('click', () => openTemplateDialog());

  const guideBtn = h('button', 'sfb-btn', 'Guide');
  guideBtn.type = 'button';
  guideBtn.title = 'Show or hide the "what to do next" strip';
  setPressed(guideBtn, true);

  topActions.append(undoBtn, redoBtn, startBtn, guideBtn, filesBtn, exportBtn, chalBtn, msnBtn, padBtn);

  // ===== Floating view bar (bottom centre): everything a trackpad cannot do easily =====
  const viewBar = h('div', 'sfb-panel sfb-b-viewbar');
  const zoomOutBtn = h('button', 'sfb-btn sfb-b-view-icon', '−');
  zoomOutBtn.type = 'button';
  zoomOutBtn.title = 'Zoom out (−)';
  zoomOutBtn.setAttribute('aria-label', 'Zoom out');
  zoomOutBtn.addEventListener('click', () => cb.onZoom?.(1.25));
  const zoomInBtn = h('button', 'sfb-btn sfb-b-view-icon', '+');
  zoomInBtn.type = 'button';
  zoomInBtn.title = 'Zoom in (+)';
  zoomInBtn.setAttribute('aria-label', 'Zoom in');
  zoomInBtn.addEventListener('click', () => cb.onZoom?.(0.8));

  let mirrorOn = false;
  const mirrorBtn = h('button', 'sfb-btn', 'Mirror');
  mirrorBtn.type = 'button';
  mirrorBtn.title =
    'Mirror (M): side parts like fins go on as a matching left-and-right pair. Also mirrors the selected fins.';
  setPressed(mirrorBtn, false);
  mirrorBtn.addEventListener('click', () => {
    showMirror(!mirrorOn);
    cb.onToggleMirror?.(mirrorOn);
  });

  const viewHint = h('span', 'sfb-b-view-hint', 'Drag a part to move it · drag empty space to turn');
  viewBar.append(zoomOutBtn, zoomInBtn, fitBtn, cutawayBtn, mirrorBtn, viewHint);

  // Label that follows the pointer while a part is being dragged.
  const dragGhost = h('div', 'sfb-b-drag-ghost sfb-hidden');
  topBar.append(nameInput, statsEl, topActions);

  // ===== Left panel: Parts Palette =====
  // Search on top, category rail down the side, part cards on the right. Cards can be
  // clicked (adds at the obvious spot, or shows where it can go) or dragged onto the rocket.
  const palettePanel = h('aside', 'sfb-panel sfb-b-palette');

  const friendlyCache = new Map<string, FriendlyPart>();
  const friendlyOf = (preset: PartPreset): FriendlyPart => {
    let f = friendlyCache.get(preset.presetId);
    if (!f) {
      f = friendlyPart(preset);
      friendlyCache.set(preset.presetId, f);
    }
    return f;
  };

  const searchWrap = h('div', 'sfb-b-search');
  const searchInput = h('input', 'sfb-input sfb-b-search-input');
  searchInput.type = 'search';
  searchInput.placeholder = 'Search parts…';
  searchInput.setAttribute('aria-label', 'Search parts');
  searchInput.autocomplete = 'off';
  searchInput.spellcheck = false;
  let searchQuery = '';
  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value.trim();
    renderPalette();
  });
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      searchInput.value = '';
      searchQuery = '';
      searchInput.blur();
      renderPalette();
    } else if (e.key === 'ArrowDown') {
      const first = partList.querySelector<HTMLElement>('button.sfb-b-part-card');
      if (first) {
        e.preventDefault();
        first.focus();
      }
    }
  });
  searchWrap.append(searchInput);

  let activeCat: PartCategory | 'all' = 'all';
  const catBar = h('div', 'sfb-b-cats');
  catBar.setAttribute('role', 'tablist');
  const catButtons = new Map<PartCategory | 'all', HTMLButtonElement>();
  const catCounts = new Map<PartCategory | 'all', HTMLElement>();
  const catLabels = new Map<PartCategory | 'all', string>();
  // A size chip only makes sense inside the category it was picked in.
  let widthFilter: number | null = null;

  function showCategory(key: PartCategory | 'all'): void {
    if (activeCat !== key) widthFilter = null;
    activeCat = key;
    partList.scrollTop = 0;
    renderPalette();
  }

  const addCatBtn = (key: PartCategory | 'all', label: string, help: string): void => {
    const btn = h('button', 'sfb-b-cat');
    btn.type = 'button';
    btn.title = help;
    btn.setAttribute('role', 'tab');
    const ico = h('span', 'sfb-b-cat-ico');
    ico.innerHTML = iconSvg(key, 18);
    const count = h('span', 'sfb-b-cat-count');
    count.setAttribute('aria-hidden', 'true');
    btn.append(ico, h('span', 'sfb-b-cat-label', label), count);
    btn.addEventListener('click', () => showCategory(key));
    catButtons.set(key, btn);
    catCounts.set(key, count);
    catLabels.set(key, label);
    catBar.append(btn);
  };
  addCatBtn('all', 'All', 'Every part');
  for (const c of PART_CATEGORIES) addCatBtn(c, FRIENDLY_CATEGORY[c], CATEGORY_HELP[c]);

  // "Fits my rocket": hide parts that are the wrong width for what is already built.
  // Until the user flips it, it is on once the rocket has a part and off for an empty one.
  let fitsOverride: boolean | null = null;
  let palDesign: Design = createEmptyDesign();
  let palSelectedId: string | null = null;
  const fitsOn = (): boolean => fitsOverride ?? palDesign.stack.length > 0;
  // presetId -> fits, valid for the current rocket and selection (cleared in render()).
  const fitCache = new Map<string, boolean>();
  // The host's own snap-based check. With nothing selected it is a second opinion that
  // must agree; with a part selected, joining to that part counts and fitsDesign decides.
  let hostFits: ((preset: PartPreset) => boolean) | null = null;
  const fitOf = (preset: PartPreset): boolean => {
    let v = fitCache.get(preset.presetId);
    if (v === undefined) {
      // An empty rocket can start with any end-to-end part, whatever the host's snap check says.
      const canStart = palDesign.stack.length === 0 && preset.placement === 'external';
      const hostOk = hostFits && palSelectedId === null && !canStart ? hostFits(preset) : true;
      v = hostOk && fitsDesign(preset, palDesign, palSelectedId);
      fitCache.set(preset.presetId, v);
    }
    return v;
  };
  const fitsBtn = h('button', 'sfb-b-fits');
  fitsBtn.type = 'button';
  fitsBtn.title = 'Only show parts that are the right width for your rocket';
  fitsBtn.append(h('span', 'sfb-b-fits-box'), h('span', '', 'Fits my rocket'));
  const setFitsOnly = (on: boolean): void => {
    fitsOverride = on;
    renderPalette();
  };
  fitsBtn.addEventListener('click', () => setFitsOnly(!fitsOn()));

  // Size chips (widths present in the open category), most recent parts, then the list.
  const sizeRow = h('div', 'sfb-b-sizes sfb-hidden');
  sizeRow.setAttribute('role', 'group');
  sizeRow.setAttribute('aria-label', 'Filter by width');
  const recentRow = h('div', 'sfb-b-recent sfb-hidden');
  recentRow.setAttribute('role', 'group');
  recentRow.setAttribute('aria-label', 'Recently used parts');
  let recentIds: string[] = loadRecentIds();
  const noteUsed = (preset: PartPreset): void => {
    recentIds = pushRecentId(recentIds, preset.presetId);
    saveRecentIds(recentIds);
  };
  // Groups the user folded away; remembered for the session, per category.
  const collapsedGroups = new Set<string>();
  // One element per part, reused between renders so typing in the search box only
  // re-attaches cards instead of rebuilding them.
  const cardCache = new Map<string, HTMLButtonElement>();

  const partList = h('div', 'sfb-b-part-list');
  const paletteNote = h('div', 'sfb-b-pal-note sfb-hidden');
  paletteNote.setAttribute('role', 'status');
  let activePlacingId: string | null = null;
  let suppressCardClick = false;

  /** Click / tap / Enter on a part: start placing it, or cancel if it is already being placed. */
  function activatePreset(preset: PartPreset): void {
    if (activePlacingId === preset.presetId) {
      cb.onCancelPlace();
    } else {
      setMobileDrawer('none');
      // Only parts that actually got placed (or are being placed) count as recently used;
      // a "Cannot place" refusal leaves neither a new design nor an active placement.
      const before = palDesign;
      cb.onStartPlace(preset);
      if (activePlacingId === preset.presetId || palDesign !== before) {
        noteUsed(preset);
        renderRecent();
      }
    }
  }

  function isOverStage(clientX: number, clientY: number): boolean {
    const el = typeof document.elementFromPoint === 'function' ? document.elementFromPoint(clientX, clientY) : null;
    return !(el && el.closest('.sfb-panel, .sfb-b-modal-backdrop, .auth-chip'));
  }

  /** Mouse / trackpad drag of a card onto the rocket. Touch keeps tap-to-place. */
  function armCardDrag(preset: PartPreset, down: PointerEvent): void {
    const startX = down.clientX;
    const startY = down.clientY;
    let dragging = false;
    const name = friendlyOf(preset).name;

    const onMove = (e: PointerEvent): void => {
      if (!dragging) {
        if (Math.hypot(e.clientX - startX, e.clientY - startY) < DRAG_START_PX) return;
        dragging = true;
        root.classList.add('is-dragging-part');
        cb.onDragStartPreset(preset);
      }
      const over = isOverStage(e.clientX, e.clientY);
      setDragGhost(over ? `Add ${name}` : name, e.clientX, e.clientY);
      cb.onDragMovePreset?.(e.clientX, e.clientY, over);
    };
    const finish = (): void => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey, true);
      root.classList.remove('is-dragging-part');
      setDragGhost(null);
    };
    const onUp = (e: PointerEvent): void => {
      finish();
      if (!dragging) return;
      // The browser still sends a click to the card after the drag; ignore that one.
      suppressCardClick = true;
      setTimeout(() => {
        suppressCardClick = false;
      }, 0);
      const over = isOverStage(e.clientX, e.clientY);
      if (over) {
        noteUsed(preset);
        renderRecent();
      }
      if (cb.onDropPreset) cb.onDropPreset(e.clientX, e.clientY, over);
      else cb.onDragEndPreset();
    };
    const onCancel = (): void => {
      finish();
      if (dragging) cb.onDragEndPreset();
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onCancel();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey, true);
  }

  function cardTitle(preset: PartPreset, fits: boolean): string {
    return `${preset.label} — ${preset.subtitle}\n${
      fits
        ? touchUi()
          ? 'Tap to add it.'
          : 'Click to add it, or drag it onto the rocket.'
        : 'Wrong width for this rocket: it will need an adapter.'
    }`;
  }

  /** One card per part, built once and reused; only its state classes change per render. */
  function cardFor(preset: PartPreset, fits: boolean): HTMLButtonElement {
    let card = cardCache.get(preset.presetId);
    if (!card) {
      const f = friendlyOf(preset);
      card = h('button', 'sfb-b-part-card');
      card.type = 'button';
      card.dataset.presetId = preset.presetId;
      const ico = h('span', 'sfb-b-part-ico');
      ico.innerHTML = partThumbSvg(preset, 26);
      const text = h('span', 'sfb-b-part-text');
      text.append(h('span', 'sfb-b-part-name', f.name), h('span', 'sfb-b-part-sub', f.detail));
      card.append(ico, text);
      if (f.size) {
        const badge = h('span', 'sfb-b-part-size', f.size);
        badge.title = preset.diameterMm ? `${preset.diameterMm} mm wide` : '';
        card.append(badge);
      }
      // Enter and Space on a focused card arrive here as a click.
      card.addEventListener('click', () => {
        if (suppressCardClick) return;
        activatePreset(preset);
      });
      card.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.pointerType === 'touch') return;
        armCardDrag(preset, e);
      });
      // The pointer drag above replaces the browser's own drag-and-drop.
      card.addEventListener('dragstart', (e) => e.preventDefault());
      cardCache.set(preset.presetId, card);
    }
    card.classList.toggle('is-placing', activePlacingId === preset.presetId);
    card.classList.toggle('is-misfit', !fits);
    card.title = cardTitle(preset, fits);
    return card;
  }

  /** "Recently used": a scrolling row of small buttons above the list; hidden when empty. */
  function renderRecent(): void {
    const list = searchQuery === '' ? recentPresets(recentIds) : [];
    recentRow.textContent = '';
    recentRow.classList.toggle('sfb-hidden', list.length === 0);
    if (list.length === 0) return;
    recentRow.append(h('span', 'sfb-b-recent-label', 'Recently used'));
    for (const p of list) {
      const f = friendlyOf(p);
      const chip = h('button', `sfb-b-recent-chip${fitOf(p) ? '' : ' is-misfit'}`);
      chip.type = 'button';
      chip.dataset.fkey = `recent:${p.presetId}`;
      chip.title = `${f.name} — ${f.detail}`;
      chip.append(h('span', 'sfb-b-recent-name', f.name));
      if (f.size) chip.append(h('span', 'sfb-b-recent-size', f.size));
      chip.addEventListener('click', () => activatePreset(p));
      recentRow.append(chip);
    }
  }

  function renderSizeChips(widths: { mm: number; label: string; count: number }[]): void {
    sizeRow.textContent = '';
    sizeRow.classList.toggle('sfb-hidden', widths.length < 2);
    if (widths.length < 2) return;
    const add = (mm: number | null, text: string, title: string): void => {
      const b = h('button', `sfb-b-size-chip${widthFilter === mm ? ' is-active' : ''}`, text);
      b.type = 'button';
      b.dataset.fkey = mm === null ? 'size:all' : `size:${mm}`;
      b.title = title;
      b.setAttribute('aria-pressed', String(widthFilter === mm));
      b.addEventListener('click', () => {
        widthFilter = mm;
        renderPalette();
      });
      sizeRow.append(b);
    };
    add(null, 'All', 'Every width');
    for (const w of widths) add(w.mm, `${w.mm} mm`, `${w.label}: ${w.count} ${w.count === 1 ? 'part' : 'parts'}`);
  }

  function renderPalette(): void {
    // Focus on a rebuilt control (size chip, recent chip, "Show them", "Clear filters")
    // is remembered by its data-fkey and restored at the end.
    const focusHosts = [sizeRow, recentRow, paletteNote, partList];
    const activeEl = document.activeElement;
    const fkeyBefore =
      activeEl instanceof HTMLElement && focusHosts.some((r) => r.contains(activeEl)) ? (activeEl.dataset.fkey ?? null) : null;
    const fitting = fitsOn();
    for (const [k, btn] of catButtons) {
      btn.classList.toggle('is-active', k === activeCat);
      btn.setAttribute('aria-selected', String(k === activeCat));
    }
    fitsBtn.classList.toggle('is-on', fitting);
    fitsBtn.setAttribute('aria-pressed', String(fitting));

    const result = filterPresets({
      category: activeCat,
      query: searchQuery,
      widthMm: widthFilter,
      fitsOnly: fitting,
      design: palDesign,
      selectedPartId: palSelectedId,
      friendlyOf,
      fits: fitOf,
    });
    // A chip left over from another category or search no longer exists: drop it.
    if (widthFilter !== null && !result.widths.some((w) => w.mm === widthFilter)) {
      widthFilter = null;
      renderPalette();
      return;
    }

    const counts = countByCategory({
      query: searchQuery,
      fitsOnly: fitting,
      design: palDesign,
      selectedPartId: palSelectedId,
      friendlyOf,
      fits: fitOf,
    });
    for (const [k, el] of catCounts) {
      const n = counts.get(k) ?? 0;
      el.textContent = String(n);
      catButtons.get(k)?.setAttribute('aria-label', `${catLabels.get(k) ?? ''}, ${n} ${n === 1 ? 'part' : 'parts'}`);
    }

    renderSizeChips(result.widths);
    renderRecent();

    // Keep keyboard focus on the same part or heading across the redraw.
    const active = document.activeElement;
    let focusKey: string | null = null;
    if (active instanceof HTMLElement && partList.contains(active)) {
      focusKey = active.dataset.presetId ? `p:${active.dataset.presetId}` : active.dataset.gkey ? `g:${active.dataset.gkey}` : null;
    }

    const keepScroll = partList.scrollTop;
    const frag = document.createDocumentFragment();
    const scope = searchQuery !== '' ? 'q' : activeCat;
    for (const g of result.groups) {
      const gkey = `${scope}:${g.key}`;
      // A search always shows its matches, whatever was folded away.
      const folded = searchQuery === '' && collapsedGroups.has(gkey);
      const head = h('button', 'sfb-b-part-group sfb-b-group-head');
      head.type = 'button';
      head.dataset.gkey = gkey;
      head.setAttribute('aria-expanded', String(!folded));
      head.title = folded ? 'Show these parts' : 'Hide these parts';
      head.append(
        h('span', 'sfb-b-group-caret', '▾'),
        h('span', 'sfb-b-group-label', g.label),
        h('span', 'sfb-b-group-count', String(g.presets.length)),
      );
      head.addEventListener('click', () => {
        if (searchQuery !== '') return;
        if (collapsedGroups.has(gkey)) collapsedGroups.delete(gkey);
        else collapsedGroups.add(gkey);
        renderPalette();
      });
      frag.append(head);
      if (folded) continue;
      for (const preset of g.presets) frag.append(cardFor(preset, fitOf(preset)));
    }

    if (result.shown === 0) {
      const empty = h('div', 'sfb-b-pal-empty');
      empty.append(h('p', 'sfb-hint', 'No parts match.'));
      const clear = h('button', 'sfb-btn sfb-b-mini-btn sfb-b-clear-filters', 'Clear filters');
      clear.type = 'button';
      clear.dataset.fkey = 'clear';
      clear.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        widthFilter = null;
        fitsOverride = false;
        renderPalette();
      });
      empty.append(clear);
      frag.append(empty);
    }
    partList.replaceChildren(frag);
    partList.scrollTop = keepScroll;

    if (focusKey) {
      const target = Array.from(partList.querySelectorAll<HTMLElement>('button')).find((el) =>
        focusKey === `p:${el.dataset.presetId}` || focusKey === `g:${el.dataset.gkey}`,
      );
      target?.focus({ preventScroll: true });
    }

    const hidden = result.hiddenByFit;
    paletteNote.textContent = '';
    paletteNote.classList.toggle('sfb-hidden', hidden === 0);
    if (hidden > 0) {
      const showAll = h('button', 'sfb-b-link', 'Show them');
      showAll.type = 'button';
      showAll.dataset.fkey = 'showall';
      showAll.addEventListener('click', () => setFitsOnly(false));
      paletteNote.append(
        h('span', '', `${hidden} more ${hidden === 1 ? 'part that does' : 'parts that do'} not fit. `),
        showAll,
      );
    }

    if (fkeyBefore !== null) {
      const again = focusHosts
        .flatMap((r) => Array.from(r.querySelectorAll<HTMLElement>('[data-fkey]')))
        .find((el) => el.dataset.fkey === fkeyBefore);
      (again ?? fitsBtn).focus({ preventScroll: true });
    }
  }

  // Arrow keys walk through the headings and cards; Enter on a card adds it (a button's
  // own click), Enter on a heading folds or unfolds it.
  partList.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
    const items = Array.from(partList.querySelectorAll<HTMLElement>('button.sfb-b-part-card, button.sfb-b-group-head'));
    if (items.length === 0) return;
    const at = items.indexOf(document.activeElement as HTMLElement);
    let next = at;
    if (e.key === 'ArrowDown') next = at < 0 ? 0 : Math.min(items.length - 1, at + 1);
    else if (e.key === 'ArrowUp') {
      if (at === 0) {
        e.preventDefault();
        searchInput.focus();
        return;
      }
      next = at < 0 ? items.length - 1 : at - 1;
    } else if (e.key === 'Home') next = 0;
    else next = items.length - 1;
    e.preventDefault();
    items[next].focus();
    items[next].scrollIntoView?.({ block: 'nearest' });
  });
  renderPalette();

  const palBody = h('div', 'sfb-b-pal-body');
  const palMain = h('div', 'sfb-b-pal-main');
  palMain.append(fitsBtn, sizeRow, recentRow, partList, paletteNote);
  palBody.append(catBar, palMain);
  palettePanel.append(searchWrap, palBody);

  // ===== Floating snap placement / transition banner =====
  const snapBanner = h('div', 'sfb-panel sfb-b-snap-banner sfb-hidden');

  // ===== Right panel: Rocket Stack + Part Inspector + Live Flaws =====
  const rightPanel = h('aside', 'sfb-panel sfb-b-right');

  const stackHead = h('div', 'sfb-b-stack-head');
  stackHead.append(h('h2', 'sfb-section-title', 'Your rocket'));
  const stackHeadBtns = h('div', 'sfb-b-insp-actions');
  const mFilesBtn = h('button', 'sfb-btn sfb-b-mini-btn sfb-b-mobile-only', 'Save/Open');
  mFilesBtn.type = 'button';
  mFilesBtn.addEventListener('click', () => toggleFilesModal());
  const mExportBtn = h('button', 'sfb-btn sfb-b-mini-btn sfb-b-mobile-only', 'Export');
  mExportBtn.type = 'button';
  mExportBtn.addEventListener('click', () => openFilesModal(true));
  // The top bar's Challenges button is hidden on phones; this one sits in the Edit drawer.
  const mChalBtn = h('button', 'sfb-btn sfb-b-mini-btn sfb-b-mobile-only', 'Challenges');
  mChalBtn.type = 'button';
  mChalBtn.addEventListener('click', () => toggleModal(chalModal));
  const clearBtn = h('button', 'sfb-btn sfb-b-mini-btn', 'Start over');
  clearBtn.type = 'button';
  clearBtn.title = 'Remove every part (Undo brings them back)';
  clearBtn.addEventListener('click', () => {
    fitsOverride = null; // an emptied rocket goes back to "show everything"
    cb.onClear();
  });
  const mStartBtn = h('button', 'sfb-btn sfb-b-mini-btn sfb-b-mobile-only', 'Start from a rocket');
  mStartBtn.type = 'button';
  mStartBtn.addEventListener('click', () => openTemplateDialog());
  const mGuideBtn = h('button', 'sfb-btn sfb-b-mini-btn sfb-b-mobile-only', 'Guide');
  mGuideBtn.type = 'button';
  setPressed(mGuideBtn, true);
  stackHeadBtns.append(mStartBtn, mGuideBtn, mFilesBtn, mExportBtn, mChalBtn, clearBtn);
  stackHead.append(stackHeadBtns);

  const stackList = h('ul', 'sfb-b-stack');
  const stackEmpty = h('p', 'sfb-hint', 'Nothing here yet. Click a nose cone on the left, or drag one onto the stage.');
  const stackHint = h('p', 'sfb-b-stack-hint', 'Top to bottom. Click a part to change it; drag ⋮⋮ to reorder.');
  const emptyStartBtn = h('button', 'sfb-btn sfb-b-empty-start', 'Start from a rocket');
  emptyStartBtn.type = 'button';
  emptyStartBtn.addEventListener('click', () => openTemplateDialog());

  // List / Outline: two views of the same rocket. The list drags to reorder; the outline shows
  // sizes, weights and things to check.
  type StackView = 'list' | 'outline';
  let stackView: StackView = 'list';
  try {
    if (window.sessionStorage.getItem(STACK_VIEW_KEY) === 'outline') stackView = 'outline';
  } catch {
    /* storage blocked: stay on the list */
  }
  const viewSwitch = h('div', 'sfb-b-viewswitch');
  viewSwitch.setAttribute('role', 'group');
  viewSwitch.setAttribute('aria-label', 'Rocket view');
  const listViewBtn = h('button', 'sfb-btn sfb-b-mini-btn', 'List');
  listViewBtn.type = 'button';
  const outlineViewBtn = h('button', 'sfb-btn sfb-b-mini-btn', 'Outline');
  outlineViewBtn.type = 'button';
  viewSwitch.append(listViewBtn, outlineViewBtn);
  const outline = createBuilderOutline({
    onSelect: (id) => cb.onSelectPart(id),
    onDelete: (id) => cb.onDeletePart(id),
    // The outline also lists parts attached inside others; only the stack itself reorders.
    onMove: (id, dir) => {
      if (stackDesign.stack.some((n) => n.id === id)) cb.onMovePart(id, dir);
    },
  });
  let stackDesign: Design = createEmptyDesign();
  let stackSelectedId: string | null = null;
  let issueDesign: Design | null = null;
  let issueCount = 0;
  const outlineVisible = (): boolean => stackView === 'outline' && stackDesign.stack.length > 0;
  function setStackView(next: StackView, persist = true): void {
    stackView = next;
    if (persist) {
      try {
        window.sessionStorage.setItem(STACK_VIEW_KEY, next);
      } catch {
        /* storage blocked: the choice lasts for this page only */
      }
    }
    setPressed(listViewBtn, next === 'list');
    setPressed(outlineViewBtn, next === 'outline');
    const empty = stackDesign.stack.length === 0;
    stackList.classList.toggle('sfb-hidden', empty || next === 'outline');
    stackHint.classList.toggle('sfb-hidden', empty || next === 'outline');
    outline.el.classList.toggle('sfb-hidden', !outlineVisible());
    if (outlineVisible()) outline.update(stackDesign, stackSelectedId);
  }
  listViewBtn.addEventListener('click', () => setStackView('list'));
  outlineViewBtn.addEventListener('click', () => setStackView('outline'));
  setStackView(stackView, false);

  const inspectorWrap = h('div', 'sfb-b-inspector sfb-hidden');

  const flawsWrap = h('div', 'sfb-b-flaws sfb-hidden');

  outline.el.classList.add('sfb-hidden');
  rightPanel.append(stackHead, mNameInput, viewSwitch, stackHint, stackEmpty, emptyStartBtn, stackList, outline.el, inspectorWrap, flawsWrap);

  // ===== Mobile bottom bar =====
  const mobileBar = h('div', 'sfb-panel sfb-b-mobile-bar');
  let mobileDrawer: 'none' | 'parts' | 'stack' = 'none';

  const mPartsBtn = h('button', 'sfb-btn', 'Parts');
  mPartsBtn.type = 'button';
  const mStackBtn = h('button', 'sfb-btn', 'Edit');
  mStackBtn.type = 'button';
  const mUndoBtn = h('button', 'sfb-btn', '↶');
  mUndoBtn.type = 'button';
  mUndoBtn.setAttribute('aria-label', 'Undo');
  const mRedoBtn = h('button', 'sfb-btn', '↷');
  mRedoBtn.type = 'button';
  mRedoBtn.setAttribute('aria-label', 'Redo');
  const mCutawayBtn = h('button', 'sfb-btn', 'Inside');
  mCutawayBtn.type = 'button';
  setPressed(mCutawayBtn, false);
  function showMirror(on: boolean): void {
    mirrorOn = on;
    setPressed(mirrorBtn, on);
    setPressed(mMirrorBtn, on);
  }
  function showCutaway(on: boolean): void {
    cutawayOn = on;
    setPressed(cutawayBtn, on);
    setPressed(mCutawayBtn, on);
  }
  const mPadBtn = h('button', 'sfb-btn sfb-btn-primary', 'Launch');
  mPadBtn.type = 'button';

  function setMobileDrawer(next: 'none' | 'parts' | 'stack'): void {
    mobileDrawer = mobileDrawer === next ? 'none' : next;
    palettePanel.classList.toggle('is-drawer-open', mobileDrawer === 'parts');
    rightPanel.classList.toggle('is-drawer-open', mobileDrawer === 'stack');
    mPartsBtn.classList.toggle('is-active', mobileDrawer === 'parts');
    mStackBtn.classList.toggle('is-active', mobileDrawer === 'stack');
  }

  mPartsBtn.addEventListener('click', () => setMobileDrawer('parts'));
  mStackBtn.addEventListener('click', () => setMobileDrawer('stack'));
  mUndoBtn.addEventListener('click', () => cb.onUndo());
  mRedoBtn.addEventListener('click', () => cb.onRedo());
  mCutawayBtn.addEventListener('click', () => {
    showCutaway(!cutawayOn);
    cb.onToggleCutaway(cutawayOn);
  });
  mPadBtn.addEventListener('click', () => cb.onGoToPad());

  // Mirror and Center live in the desktop view bar, which phones hide; they sit at the top of
  // the Parts drawer instead and share state with the desktop buttons.
  const mMirrorBtn = h('button', 'sfb-btn sfb-b-mini-btn', 'Mirror');
  mMirrorBtn.type = 'button';
  mMirrorBtn.title = mirrorBtn.title;
  setPressed(mMirrorBtn, false);
  mMirrorBtn.addEventListener('click', () => mirrorBtn.click());
  const mFitBtn = h('button', 'sfb-btn sfb-b-mini-btn', 'Center');
  mFitBtn.type = 'button';
  mFitBtn.title = fitBtn.title;
  mFitBtn.addEventListener('click', () => fitBtn.click());
  const palViewRow = h('div', 'sfb-b-mobile-only sfb-b-pal-view');
  palViewRow.append(mMirrorBtn, mFitBtn);
  palettePanel.prepend(palViewRow);

  mobileBar.append(mPartsBtn, mStackBtn, mUndoBtn, mRedoBtn, mCutawayBtn, mPadBtn);

  // ===== Save / Load / Export modal =====
  const filesModal = h('div', 'sfb-b-modal-backdrop sfb-hidden');
  const filesCard = h('section', 'sfb-panel sfb-b-modal');
  const filesHead = h('div', 'sfb-b-stack-head');
  filesHead.append(h('h2', 'sfb-section-title', 'Save / open a rocket'));
  const filesClose = h('button', 'sfb-btn sfb-b-mini-btn', 'Close');
  filesClose.type = 'button';
  filesClose.addEventListener('click', () => closeModal(filesModal));
  filesHead.append(filesClose);

  const importInput = h('input', 'sfb-hidden');
  importInput.type = 'file';
  importInput.accept = IMPORT_ACCEPT;
  importInput.addEventListener('change', () => {
    const file = importInput.files?.[0];
    importInput.value = '';
    if (file) {
      closeModal(filesModal);
      cb.onImportFile(file);
    }
  });

  const fileActions = h('div', 'sfb-b-file-actions');
  const saveBtn = h('button', 'sfb-btn sfb-btn-primary', 'Save this rocket');
  saveBtn.type = 'button';
  saveBtn.addEventListener('click', () => cb.onSaveDesign());

  const impBtn = h('button', 'sfb-btn', 'Import (.ork / .rkt / .json / .eng)…');
  impBtn.type = 'button';
  impBtn.title = 'Import OpenRocket (.ork), RockSim (.rkt), Astra (.json), or motor (.eng / .rse) file';
  impBtn.addEventListener('click', () => importInput.click());

  fileActions.append(saveBtn, impBtn, importInput);

  const exportSection = h('div', 'sfb-b-export-section');
  const exportHead = h('div', 'sfb-b-export-head');
  exportHead.append(h('h3', 'sfb-section-title', 'Export & Share'));
  const shareBtn = h('button', 'sfb-btn sfb-b-mini-btn sfb-b-share-btn', 'Copy share link');
  shareBtn.type = 'button';
  shareBtn.title = 'Copy a shareable link to this rocket';
  shareBtn.addEventListener('click', () => cb.onCopyShareLink());
  exportHead.append(shareBtn);

  const exportGrid = h('div', 'sfb-b-export-grid');
  for (const fmt of EXPORT_FORMATS) {
    const btn = h('button', 'sfb-btn sfb-b-export-btn');
    btn.type = 'button';
    btn.dataset.exportFormat = fmt.id;
    btn.title = fmt.description;
    btn.append(
      h('span', 'sfb-b-export-label', fmt.label),
      h('span', 'sfb-b-export-desc', fmt.description),
    );
    btn.addEventListener('click', () => cb.onExport(fmt.id));
    exportGrid.append(btn);
  }
  exportSection.append(exportHead, exportGrid);

  const savedGrid = h('div', 'sfb-b-saved-grid');
  const savedEmpty = h('p', 'sfb-hint', 'No saved rockets yet. Click "Save this rocket" to keep this one.');

  filesCard.append(filesHead, fileActions, exportSection, savedEmpty, savedGrid);
  filesModal.append(filesCard);
  filesModal.addEventListener('click', (e) => {
    if (e.target === filesModal) closeModal(filesModal);
  });

  function openFilesModal(scrollToExport = false): void {
    openModal(filesModal);
    if (scrollToExport) {
      exportSection.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    }
  }

  function toggleFilesModal(): void {
    toggleModal(filesModal);
  }

  let savedList: SavedDesign[] = [];
  /** The saved rocket whose card is asking "Delete?". Deleting also removes the cloud copy. */
  let pendingDeleteId: string | null = null;

  /** Show or drop the question on card `id`, and focus one of that card's buttons. */
  function askDelete(id: string, asking: boolean): void {
    pendingDeleteId = asking ? id : null;
    renderSavedDesigns(savedList);
    focusSavedButton(id, asking ? 'no' : 'delete');
  }

  function focusSavedButton(id: string, action: string): void {
    const card = Array.from(savedGrid.querySelectorAll<HTMLElement>('.sfb-b-saved-card'))
      .find((c) => c.dataset.designId === id);
    card?.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)?.focus();
  }

  function renderSavedDesigns(list: SavedDesign[]): void {
    savedList = list;
    // A redraw while a card button has focus must not drop the keyboard back to the page.
    const focused = document.activeElement;
    const held = focused instanceof HTMLElement && savedGrid.contains(focused) ? focused : null;
    const heldId = held?.closest<HTMLElement>('.sfb-b-saved-card')?.dataset.designId;
    const heldAction = held?.dataset.action;
    savedGrid.textContent = '';
    savedEmpty.classList.toggle('sfb-hidden', list.length > 0);
    for (const item of list) {
      const card = h('div', 'sfb-b-saved-card');
      card.dataset.designId = item.id;
      if (item.thumbnail) {
        const img = h('img', 'sfb-b-saved-thumb');
        img.src = item.thumbnail;
        img.alt = item.name;
        card.append(img);
      } else {
        card.append(h('div', 'sfb-b-saved-thumb sfb-b-saved-placeholder', 'Rocket'));
      }
      const meta = h('div', 'sfb-b-saved-meta');
      meta.append(
        h('span', 'sfb-b-part-name', item.name),
        h('span', 'sfb-b-part-sub', new Date(item.savedAt).toLocaleDateString()),
      );
      const row = h('div', 'sfb-b-saved-btns');
      const openBtn = h('button', 'sfb-btn sfb-b-mini-btn', 'Open');
      openBtn.type = 'button';
      openBtn.dataset.action = 'open';
      openBtn.addEventListener('click', () => {
        closeModal(filesModal);
        cb.onLoadSavedDesign(item.design);
      });
      const delBtn = h('button', 'sfb-btn sfb-b-mini-btn sfb-b-warn-btn', 'Delete');
      delBtn.type = 'button';
      delBtn.dataset.action = 'delete';
      delBtn.addEventListener('click', () => askDelete(item.id, true));
      if (pendingDeleteId === item.id) {
        const yesBtn = h('button', 'sfb-btn sfb-b-mini-btn sfb-b-warn-btn', 'Yes');
        yesBtn.type = 'button';
        yesBtn.dataset.action = 'yes';
        yesBtn.setAttribute('aria-label', `Yes, delete ${item.name}`);
        yesBtn.addEventListener('click', () => {
          pendingDeleteId = null;
          cb.onDeleteSavedDesign(item.id);
          // The app usually redraws the list; if it did not, drop the question here.
          if (yesBtn.isConnected) renderSavedDesigns(savedList);
          filesClose.focus();
        });
        const noBtn = h('button', 'sfb-btn sfb-b-mini-btn', 'No');
        noBtn.type = 'button';
        noBtn.dataset.action = 'no';
        noBtn.setAttribute('aria-label', `No, keep ${item.name}`);
        noBtn.addEventListener('click', () => askDelete(item.id, false));
        row.append(h('span', 'sfb-b-saved-ask', 'Delete?'), yesBtn, noBtn);
      } else {
        row.append(openBtn, delBtn);
      }
      card.append(meta, row);
      savedGrid.append(card);
    }
    if (heldId && heldAction) focusSavedButton(heldId, heldAction);
  }

  // ===== Challenges modal =====
  const chalModal = h('div', 'sfb-b-modal-backdrop sfb-hidden');
  const chalCard = h('section', 'sfb-panel sfb-b-modal');
  const chalHead = h('div', 'sfb-b-stack-head');
  chalHead.append(h('h2', 'sfb-section-title', 'Challenges'));
  const chalClose = h('button', 'sfb-btn sfb-b-mini-btn', 'Close');
  chalClose.type = 'button';
  chalClose.addEventListener('click', () => closeModal(chalModal));
  chalHead.append(chalClose);
  const chalList = h('ul', 'sfb-b-chal-list');
  chalCard.append(chalHead, chalList);
  chalModal.append(chalCard);
  chalModal.addEventListener('click', (e) => {
    if (e.target === chalModal) closeModal(chalModal);
  });

  // ===== "Start from a rocket" dialog =====
  const tmplModal = h('div', 'sfb-b-modal-backdrop sfb-hidden');
  const tmplCard = h('section', 'sfb-panel sfb-b-modal sfb-b-tmpl');
  const tmplHead = h('div', 'sfb-b-stack-head');
  tmplHead.append(h('h2', 'sfb-section-title', 'Start from a rocket'));
  const tmplClose = h('button', 'sfb-btn sfb-b-mini-btn', 'Close');
  tmplClose.type = 'button';
  tmplClose.addEventListener('click', () => closeModal(tmplModal));
  tmplHead.append(tmplClose);
  const tmplBody = h('div', 'sfb-b-tmpl-body');
  tmplCard.append(tmplHead, tmplBody);
  tmplModal.append(tmplCard);
  tmplModal.addEventListener('click', (e) => {
    if (e.target === tmplModal) closeModal(tmplModal);
  });
  /** A template waiting for "Replace the rocket you are building?" to be answered. */
  let pendingTemplate: RocketTemplate | null = null;

  function loadTemplate(t: RocketTemplate): void {
    const opener = modalReturnFocus;
    closeModal(tmplModal);
    cb.onLoadTemplate?.(t.build());
    // The control that opened the dialog may be gone now (e.g. the empty-rocket start
    // button): keep keyboard focus in the app by moving it to the part list.
    if (!opener || !opener.isConnected || opener.closest('.sfb-hidden')) {
      partList.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    }
  }

  function renderTemplateDialog(): void {
    tmplBody.textContent = '';
    if (pendingTemplate) {
      const t = pendingTemplate;
      tmplBody.append(
        h('p', 'sfb-b-tmpl-ask', 'Replace the rocket you are building? You can undo this.'),
        h('p', 'sfb-b-part-sub', `${t.name}: ${t.blurb}`),
      );
      const row = h('div', 'sfb-b-tmpl-confirm');
      const yes = h('button', 'sfb-btn sfb-btn-primary', 'Replace it');
      yes.type = 'button';
      yes.dataset.action = 'confirm';
      yes.addEventListener('click', () => {
        pendingTemplate = null;
        loadTemplate(t);
      });
      const no = h('button', 'sfb-btn', 'Keep my rocket');
      no.type = 'button';
      no.dataset.action = 'cancel';
      no.addEventListener('click', () => {
        pendingTemplate = null;
        renderTemplateDialog();
        tmplBody.querySelector<HTMLElement>('.sfb-b-tmpl-item')?.focus();
      });
      row.append(yes, no);
      tmplBody.append(row);
      yes.focus();
      return;
    }
    for (const { level, heading } of TEMPLATE_LEVELS) {
      const group = ROCKET_TEMPLATES.filter((t) => t.level === level);
      if (group.length === 0) continue;
      tmplBody.append(h('h3', 'sfb-b-tmpl-heading', heading));
      const list = h('div', 'sfb-b-tmpl-list');
      for (const t of group) {
        const btn = h('button', 'sfb-btn sfb-b-tmpl-item');
        btn.type = 'button';
        btn.dataset.templateId = t.id;
        btn.append(h('span', 'sfb-b-tmpl-name', t.name), h('span', 'sfb-b-tmpl-blurb', t.blurb));
        btn.addEventListener('click', () => {
          if (stackDesign.stack.length > 0) {
            pendingTemplate = t;
            renderTemplateDialog();
          } else {
            loadTemplate(t);
          }
        });
        list.append(btn);
      }
      tmplBody.append(list);
    }
  }

  function openTemplateDialog(): void {
    pendingTemplate = null;
    renderTemplateDialog();
    openModal(tmplModal);
    tmplBody.querySelector<HTMLElement>('.sfb-b-tmpl-item')?.focus();
  }

  // Keep Tab inside the dialog.
  function trapTab(backdrop: HTMLElement, card: HTMLElement): void {
    backdrop.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const items = Array.from(
        card.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href]'),
      ).filter((el) => !el.closest('.sfb-hidden'));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !card.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !card.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    });
  }
  trapTab(tmplModal, tmplCard);
  trapTab(filesModal, filesCard);
  trapTab(chalModal, chalCard);

  // ===== Modal state: dialog semantics, focus in and back out =====
  const dialogs = [
    { backdrop: filesModal, card: filesCard, head: filesHead, close: filesClose, titleId: 'sfb-b-files-title' },
    { backdrop: chalModal, card: chalCard, head: chalHead, close: chalClose, titleId: 'sfb-b-chal-title' },
    { backdrop: tmplModal, card: tmplCard, head: tmplHead, close: tmplClose, titleId: 'sfb-b-tmpl-title' },
  ];
  for (const d of dialogs) {
    d.card.setAttribute('role', 'dialog');
    d.card.setAttribute('aria-modal', 'true');
    const heading = d.head.querySelector('h2');
    if (heading) {
      heading.id = d.titleId;
      d.card.setAttribute('aria-labelledby', d.titleId);
    }
  }
  /** What had focus when the modal opened. */
  let modalReturnFocus: HTMLElement | null = null;

  function openedModal(): HTMLElement | null {
    return dialogs.find((d) => !d.backdrop.classList.contains('sfb-hidden'))?.backdrop ?? null;
  }

  function openModal(backdrop: HTMLElement): void {
    if (!backdrop.classList.contains('sfb-hidden')) return;
    modalReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    backdrop.classList.remove('sfb-hidden');
    dialogs.find((d) => d.backdrop === backdrop)?.close.focus();
  }

  function closeModal(backdrop: HTMLElement, restoreFocus = true): void {
    if (backdrop.classList.contains('sfb-hidden')) return;
    backdrop.classList.add('sfb-hidden');
    if (backdrop === tmplModal) pendingTemplate = null;
    if (backdrop === filesModal && pendingDeleteId !== null) {
      pendingDeleteId = null;
      renderSavedDesigns(savedList);
    }
    if (restoreFocus && modalReturnFocus?.isConnected) modalReturnFocus.focus();
    modalReturnFocus = null;
  }

  function toggleModal(backdrop: HTMLElement): void {
    if (backdrop.classList.contains('sfb-hidden')) openModal(backdrop);
    else closeModal(backdrop);
  }

  function renderChallenges(completed: Set<string>): void {
    chalList.textContent = '';
    for (const ch of CHALLENGES) {
      const done = completed.has(ch.id);
      const li = h('li', `sfb-b-chal-item${done ? ' is-done' : ''}`);
      li.append(
        h('div', 'sfb-b-chal-row', done ? `✓ ${ch.title}` : ch.title),
        h('p', 'sfb-b-part-sub', ch.description),
      );
      chalList.append(li);
    }
  }

  // ===== Short dismissible first-run tutorial =====
  const tutorial = h('div', 'sfb-panel sfb-b-tutorial sfb-hidden');
  const tutStep1 = h('p', 'sfb-hint');
  const tutStep2 = h('p', 'sfb-hint');
  const tutStep3 = h('p', 'sfb-hint');
  /** Words for the first-run steps and empty states: tap on touch screens, click/drag with a mouse. */
  function applyInputWording(): void {
    const touch = touchUi();
    tutStep1.textContent = touch
      ? root.classList.contains('sfb-mobile')
        ? '1. Tap Parts, then tap a part to add it. It snaps to the nearest glowing ring.'
        : '1. Tap a part on the left to add it. It snaps to the nearest glowing ring.'
      : '1. Drag a part from the left onto the rocket and let go — it snaps to the nearest glowing ring. Or just click a part.';
    tutStep2.textContent = touch
      ? '2. Tap any part of the rocket to resize or recolour it.'
      : '2. Click any part of the rocket to resize or recolour it. Drag it up or down to move it.';
    tutStep3.textContent = touch
      ? '3. Keep "Flies straight?" green, then tap Launch.'
      : '3. Keep "Flies straight?" green, then press Launch it.';
    stackEmpty.textContent = touch
      ? root.classList.contains('sfb-mobile')
        ? 'Nothing here yet. Tap Parts to add a nose cone.'
        : 'Nothing here yet. Tap a part on the left to add it.'
      : 'Nothing here yet. Click a nose cone on the left, or drag one onto the stage.';
    stackHint.textContent = touch
      ? 'Top to bottom. Tap a part to change it.'
      : 'Top to bottom. Click a part to change it; drag ⋮⋮ to reorder.';
    savedEmpty.textContent = touch
      ? 'No saved rockets yet. Tap "Save this rocket" to keep this one.'
      : 'No saved rockets yet. Click "Save this rocket" to keep this one.';
  }
  tutorial.append(h('h3', 'sfb-section-title', 'How to build'), tutStep1, tutStep2, tutStep3);
  const tutBtn = h('button', 'sfb-btn sfb-btn-primary sfb-b-mini-btn', 'Got it');
  tutBtn.type = 'button';
  tutBtn.addEventListener('click', () => {
    tutorial.classList.add('sfb-hidden');
    try {
      globalThis.localStorage?.setItem(TUTORIAL_KEY, '1');
    } catch {
      /* ignore */
    }
  });
  tutorial.append(tutBtn);

  // The guide strip says the same thing as these three steps, so they wait while it shows.
  function syncGuideAndTutorial(): void {
    const guideShown = !guide.el.hidden;
    tutorial.classList.toggle('is-yielded', guideShown);
    setPressed(guideBtn, guideShown);
    setPressed(mGuideBtn, guideShown);
  }
  const toggleGuide = (): void => {
    const wasHidden = guide.el.hidden;
    setBuilderGuideHidden(!wasHidden);
    guide.update(stackDesign);
    guide.el.hidden = !wasHidden;
    syncGuideAndTutorial();
  };
  guideBtn.addEventListener('click', toggleGuide);
  mGuideBtn.addEventListener('click', toggleGuide);

  function maybeShowTutorial(): void {
    applyInputWording();
    try {
      if (globalThis.localStorage?.getItem(TUTORIAL_KEY) === '1') return;
    } catch {
      return;
    }
    tutorial.classList.remove('sfb-hidden');
  }

  const dropOverlay = h('div', 'sfb-drop sfb-b-drop', 'Drop .ork / .rkt / .json / .eng to import');
  let fileDragDepth = 0;
  const isExternalFileDrag = (e: DragEvent): boolean =>
    !root.classList.contains('sfb-hidden') &&
    Array.from(e.dataTransfer?.types ?? []).includes('Files');
  window.addEventListener('dragenter', (e) => {
    if (!isExternalFileDrag(e)) return;
    e.preventDefault();
    fileDragDepth++;
    root.classList.add('is-dragging');
  });
  window.addEventListener('dragover', (e) => {
    if (!isExternalFileDrag(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  });
  window.addEventListener('dragleave', (e) => {
    if (fileDragDepth === 0) return;
    if (!Array.from(e.dataTransfer?.types ?? []).includes('Files')) return;
    fileDragDepth = Math.max(0, fileDragDepth - 1);
    if (fileDragDepth === 0) root.classList.remove('is-dragging');
  });
  window.addEventListener('drop', (e) => {
    if (!isExternalFileDrag(e)) return;
    e.preventDefault();
    fileDragDepth = 0;
    root.classList.remove('is-dragging');
    const file = e.dataTransfer?.files?.[0];
    if (file) cb.onImportFile(file);
  });

  // Android Back: a modal closes first, then an open Parts/Edit drawer, then go to the pad.
  // Registered in that order: go-to-pad first (lowest priority), then the drawer, then the
  // modal (newest, asked first).
  onBack(() => {
    if (root.classList.contains('sfb-hidden')) return false;
    if (!tutorial.classList.contains('sfb-hidden') && !tutorial.classList.contains('is-yielded')) {
      tutBtn.click();
      return true;
    }
    if (cb.onBack) return cb.onBack();
    cb.onGoToPad();
    return true;
  });
  onBack(() => {
    if (root.classList.contains('sfb-hidden') || !root.classList.contains('sfb-mobile') || mobileDrawer === 'none') return false;
    setMobileDrawer('none');
    return true;
  });
  onBack(() => {
    if (root.classList.contains('sfb-hidden')) return false;
    const modal = openedModal();
    if (!modal) return false;
    closeModal(modal);
    return true;
  });

  // ===== Build guide strip: what to do next =====
  const guide = createBuilderGuide({
    onShowCategory: (c) => {
      searchInput.value = '';
      searchQuery = '';
      showCategory(c);
      if (root.classList.contains('sfb-mobile') && mobileDrawer !== 'parts') setMobileDrawer('parts');
    },
    onSelectPart: (id) => cb.onSelectPart(id),
  });
  guide.update(stackDesign);
  // The strip's own close button runs first; this listener then catches up the buttons and hints.
  guide.el.addEventListener('click', () => syncGuideAndTutorial());
  syncGuideAndTutorial();

  root.append(toastBox, topBar, guide.el, snapBanner, palettePanel, rightPanel, viewBar, mobileBar, tutorial, dragGhost, filesModal, chalModal, tmplModal, dropOverlay);
  container.append(root);

  // Sync .sfb-mobile class with viewport width/height.
  const mql = typeof window.matchMedia === 'function' ? window.matchMedia(MOBILE_QUERY) : null;
  const syncMobile = (): void => {
    const mobile = mql?.matches ?? false;
    root.classList.toggle('sfb-mobile', mobile);
    if (!mobile) setMobileDrawer('none');
    applyInputWording();
    renderPalette();
  };
  if (mql) {
    if (typeof mql.addEventListener === 'function') mql.addEventListener('change', syncMobile);
    else mql.addListener(syncMobile);
    syncMobile();
  }

  // ===== Desktop keyboard shortcuts for Build Mode =====
  let lastSelectedId: string | null = null;
  window.addEventListener('keydown', (e) => {
    if (root.classList.contains('sfb-hidden')) return;
    // An open modal owns the keyboard: Escape closes it, nothing reaches the rocket behind it.
    const modal = openedModal();
    if (modal) {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeModal(modal);
      }
      return;
    }
    const target = e.target as HTMLElement | null;
    // The outline tree handles its own keys (Delete, type-ahead); do not double up.
    if (target?.closest?.('[role="tree"]')) return;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'SELECT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable)
    ) {
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) cb.onRedo();
      else cb.onUndo();
      return;
    }
    if (mod && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      cb.onRedo();
      return;
    }
    if (mod && e.key.toLowerCase() === 'd' && lastSelectedId) {
      e.preventDefault();
      cb.onDuplicatePart(lastSelectedId);
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && lastSelectedId) {
      e.preventDefault();
      cb.onDeletePart(lastSelectedId);
      return;
    }
    if (e.key === 'Escape') {
      if (activePlacingId) cb.onCancelPlace();
      else if (lastSelectedId) cb.onSelectPart(null);
      return;
    }
    if (mod || e.altKey) return;
    if (e.key === '/') {
      e.preventDefault();
      searchInput.focus();
    } else if (e.key === 'm' || e.key === 'M') {
      mirrorBtn.click();
    } else if (e.key === '+' || e.key === '=') {
      cb.onZoom?.(0.8);
    } else if (e.key === '-' || e.key === '_') {
      cb.onZoom?.(1.25);
    }
  });

  function setDragGhost(text: string | null, clientX?: number, clientY?: number): void {
    if (text === null) {
      dragGhost.classList.add('sfb-hidden');
      return;
    }
    dragGhost.textContent = text;
    dragGhost.classList.remove('sfb-hidden');
    if (clientX !== undefined && clientY !== undefined) {
      dragGhost.style.transform = `translate(${Math.round(clientX + 14)}px, ${Math.round(clientY + 16)}px)`;
    }
  }

  // ===== Inspector builders =====

  function sliderControl(opts: {
    label: string;
    unit: string;
    value: number;
    min: number;
    max: number;
    step: number;
    digits?: number;
    onChange(val: number, commit: boolean): void;
  }): HTMLElement {
    const wrap = h('div', 'sfb-b-ctrl');
    const head = h('div', 'sfb-b-ctrl-head');
    head.append(h('span', 'sfb-b-ctrl-label', `${opts.label} (${opts.unit})`));

    const num = h('input', 'sfb-input sfb-b-ctrl-num');
    num.type = 'number';
    num.inputMode = 'decimal';
    num.min = String(opts.min);
    num.step = String(opts.step);
    const digits = opts.digits ?? (opts.step < 1 ? 1 : 0);
    num.value = opts.value.toFixed(digits);
    num.setAttribute('aria-label', `${opts.label} (${opts.unit})`);

    const range = h('input', 'sfb-b-slider');
    range.type = 'range';
    range.setAttribute('aria-label', `${opts.label} (${opts.unit}) slider`);
    range.min = String(opts.min);
    range.max = String(Math.max(opts.max, opts.value));
    range.step = String(opts.step);
    range.value = String(opts.value);

    let committedDrag = false;
    range.addEventListener('pointerdown', () => {
      committedDrag = false;
    });
    range.addEventListener('input', () => {
      const v = parseFloat(range.value);
      if (!Number.isFinite(v)) return;
      num.value = v.toFixed(digits);
      // Push undo snapshot on first tick of drag, replace thereafter.
      opts.onChange(v, !committedDrag);
      committedDrag = true;
    });
    range.addEventListener('change', () => {
      committedDrag = false;
    });

    num.addEventListener('change', () => {
      const v = parseFloat(num.value);
      if (!Number.isFinite(v)) {
        num.value = parseFloat(range.value).toFixed(digits);
        return;
      }
      // Typing may pass the slider's end, but not by an absurd amount.
      const clamped = Math.min(Math.max(opts.min, v), Math.max(opts.max * 10, opts.value));
      if (clamped !== v) num.value = clamped.toFixed(digits);
      range.max = String(Math.max(parseFloat(range.max), clamped));
      range.value = String(clamped);
      opts.onChange(clamped, true);
    });

    head.append(num);
    wrap.append(head, range);
    return wrap;
  }

  function selectControl(opts: {
    label: string;
    value: string;
    options: { value: string; label: string }[];
    onChange(val: string): void;
  }): HTMLElement {
    const wrap = h('label', 'sfb-b-ctrl');
    wrap.append(h('span', 'sfb-b-ctrl-label', opts.label));
    const sel = h('select', 'sfb-select');
    for (const o of opts.options) {
      sel.append(new Option(o.label, o.value));
    }
    sel.value = opts.value;
    sel.addEventListener('change', () => opts.onChange(sel.value));
    wrap.append(sel);
    return wrap;
  }

  function materialControl(partId: string, density: number): HTMLElement {
    const current = nearestMaterialDensity(density);
    const options = MATERIALS.map((m) => ({
      value: String(m.density),
      label: `${m.name} (${m.density} kg/m³)`,
    }));
    if (current === 'custom') {
      options.unshift({ value: 'custom', label: `Custom (${Math.round(density)} kg/m³)` });
    }
    return selectControl({
      label: 'Made of',
      value: current,
      options,
      onChange: (v) => {
        const d = parseFloat(v);
        if (Number.isFinite(d)) cb.onUpdatePart(partId, { part: { density: d } }, true);
      },
    });
  }

  function colorControl(partId: string, current?: number): HTMLElement {
    const wrap = h('div', 'sfb-b-ctrl');
    wrap.append(h('span', 'sfb-b-ctrl-label', 'Colour'));
    const row = h('div', 'sfb-b-swatches');
    for (const sw of PART_SWATCHES) {
      const b = h('button', `sfb-b-swatch${current === sw.hex ? ' is-active' : ''}`);
      b.type = 'button';
      b.title = sw.label;
      b.setAttribute('aria-label', sw.label);
      b.style.background = `#${sw.hex.toString(16).padStart(6, '0')}`;
      b.addEventListener('click', () => {
        lastInspectorKey = '';
        cb.onUpdatePart(partId, { part: { color: sw.hex } }, true);
      });
      row.append(b);
    }
    wrap.append(row);
    return wrap;
  }

  function anchorControls(partId: string, anchor: AnchorMode, offset: number): HTMLElement[] {
    return [
      selectControl({
        label: 'Measure from',
        value: anchor,
        options: [
          { value: 'top', label: 'Top of tube' },
          { value: 'middle', label: 'Middle of tube' },
          { value: 'bottom', label: 'Bottom of tube' },
        ],
        onChange: (v) => cb.onUpdatePart(partId, { anchor: v as AnchorMode }, true),
      }),
      sliderControl({
        label: 'Slide up / down',
        unit: 'cm',
        value: offset * 100,
        min: -30,
        max: 30,
        step: 0.2,
        digits: 1,
        onChange: (cm, commit) => cb.onUpdatePart(partId, { offset: cm / 100 }, commit),
      }),
    ];
  }

  let lastInspectorKey = '';
  let lastPaletteSig = '';
  let lastScrolledSelection: string | null = null;

  function renderInspector(state: BuilderRenderState): void {
    const { design, selectedId, motors, forceInspectorRefresh } = state;
    const found = selectedId ? findPart(design, selectedId) : null;
    if (!found) {
      lastInspectorKey = '';
      inspectorWrap.classList.add('sfb-hidden');
      inspectorWrap.textContent = '';
      return;
    }

    const key = `${found.part.id}:${found.part.kind}:${design.stack.length}:${found.stackIndex}`;
    if (!forceInspectorRefresh && key === lastInspectorKey) {
      return;
    }
    lastInspectorKey = key;

    inspectorWrap.classList.remove('sfb-hidden');
    inspectorWrap.textContent = '';

    const part = found.part;
    const head = h('div', 'sfb-b-insp-head');
    head.append(h('h3', 'sfb-section-title', `Edit: ${friendlyName(part.name)}`));

    const acts = h('div', 'sfb-b-insp-actions');
    if (found.parentId === null) {
      const upBtn = h('button', 'sfb-btn sfb-b-mini-btn', '▲ Up');
      upBtn.type = 'button';
      upBtn.title = 'Move this part up the rocket';
      upBtn.disabled = found.stackIndex <= 0;
      upBtn.addEventListener('click', () => cb.onMovePart(part.id, -1));

      const dnBtn = h('button', 'sfb-btn sfb-b-mini-btn', '▼ Down');
      dnBtn.type = 'button';
      dnBtn.title = 'Move this part down the rocket';
      dnBtn.disabled = found.stackIndex >= design.stack.length - 1;
      dnBtn.addEventListener('click', () => cb.onMovePart(part.id, 1));
      acts.append(upBtn, dnBtn);
    } else {
      const curOffset = found.offset ?? 0;
      const foreBtn = h('button', 'sfb-btn sfb-b-mini-btn', '▲ Up');
      foreBtn.type = 'button';
      foreBtn.title = 'Slide 2 cm up the tube';
      foreBtn.addEventListener('click', () => {
        lastInspectorKey = '';
        cb.onUpdatePart(part.id, { offset: Math.max(-0.3, Number((curOffset - 0.02).toFixed(4))) }, true);
      });

      const aftBtn = h('button', 'sfb-btn sfb-b-mini-btn', '▼ Down');
      aftBtn.type = 'button';
      aftBtn.title = 'Slide 2 cm down the tube';
      aftBtn.addEventListener('click', () => {
        lastInspectorKey = '';
        cb.onUpdatePart(part.id, { offset: Math.min(0.3, Number((curOffset + 0.02).toFixed(4))) }, true);
      });
      acts.append(foreBtn, aftBtn);
    }

    const dupBtn = h('button', 'sfb-btn sfb-b-mini-btn', 'Copy');
    dupBtn.type = 'button';
    dupBtn.title = 'Make a copy (Ctrl+D)';
    dupBtn.addEventListener('click', () => cb.onDuplicatePart(part.id));

    const delBtn = h('button', 'sfb-btn sfb-b-mini-btn sfb-b-warn-btn', 'Delete');
    delBtn.type = 'button';
    delBtn.title = 'Remove this part (Del)';
    delBtn.addEventListener('click', () => cb.onDeletePart(part.id));

    acts.append(dupBtn, delBtn);
    head.append(acts);
    inspectorWrap.append(head);
    // The part the imported file names (quoted as written, hobby code included).
    if (part.catalog) {
      const named = h('p', 'sfb-hint sfb-b-insp-std', `From the file: ${[part.catalog.manufacturer, part.catalog.partNo].filter(Boolean).join(' ')}`);
      named.title = 'The part named in the imported file';
      inspectorWrap.append(named);
    }
    // An imported or resized part that is really a standard one: say which, in the catalogue's words.
    const std = matchPreset(part);
    if (std && part.name !== std.preset.label) {
      const fp = friendlyPart(std.preset);
      const what = fp.detail ? `${fp.name} (${fp.detail})` : fp.name;
      const note = h('p', 'sfb-hint sfb-b-insp-std', std.exact ? `Standard part: ${what}` : `Same width as: ${fp.name}`);
      note.title = 'Matched to the parts list by type and size';
      inspectorWrap.append(note);
    }
    const snap = standardShapePatch(part);
    if (snap) {
      const snapRow = h('div', 'sfb-b-insp-snap');
      const snapBtn = h('button', 'sfb-btn sfb-b-mini-btn', 'Make it the standard size');
      snapBtn.type = 'button';
      snapBtn.title = 'Only the outside widths change to match the standard part; wall, length and weight settings stay as they are';
      snapBtn.addEventListener('click', () => {
        lastInspectorKey = '';
        cb.onUpdatePart(part.id, { part: snap }, true);
      });
      snapRow.append(snapBtn);
      inspectorWrap.append(snapRow);
    }

    const fields = h('div', 'sfb-b-insp-fields');
    const patch = (p: Partial<Component>, commit: boolean): void =>
      cb.onUpdatePart(part.id, { part: p }, commit);

    switch (part.kind) {
      case 'nosecone': {
        const nc = part as NoseCone;
        fields.append(
          selectControl({
            label: 'Shape',
            value: nc.shape,
            options: NOSE_SHAPES.map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })),
            onChange: (v) => patch({ shape: v as NoseShape } as Partial<NoseCone>, true),
          }),
          sliderControl({
            label: 'Length',
            unit: 'cm',
            value: nc.length * 100,
            min: 2,
            max: 50,
            step: 0.5,
            digits: 1,
            onChange: (cm, commit) => patch({ length: cm / 100 }, commit),
          }),
          sliderControl({
            label: 'Width',
            unit: 'mm',
            value: nc.baseRadius * 2000,
            min: 10,
            max: 120,
            step: 0.5,
            digits: 1,
            onChange: (mm, commit) => patch({ baseRadius: mm / 2000 } as Partial<NoseCone>, commit),
          }),
          sliderControl({
            label: 'Wall thickness',
            unit: 'mm',
            value: nc.thickness * 1000,
            min: 0,
            max: 8,
            step: 0.1,
            digits: 1,
            onChange: (mm, commit) => patch({ thickness: mm / 1000 } as Partial<NoseCone>, commit),
          }),
          materialControl(part.id, nc.density),
        );
        break;
      }

      case 'bodytube': {
        const bt = part as BodyTube;
        fields.append(
          sliderControl({
            label: 'Length',
            unit: 'cm',
            value: bt.length * 100,
            min: 3,
            max: 120,
            step: 0.5,
            digits: 1,
            onChange: (cm, commit) => patch({ length: cm / 100 }, commit),
          }),
          sliderControl({
            label: 'Width',
            unit: 'mm',
            value: bt.outerRadius * 2000,
            min: 12,
            max: 120,
            step: 0.5,
            digits: 1,
            onChange: (mm, commit) => patch({ outerRadius: mm / 2000 } as Partial<BodyTube>, commit),
          }),
          sliderControl({
            label: 'Wall thickness',
            unit: 'mm',
            value: bt.thickness * 1000,
            min: 0.2,
            max: 6,
            step: 0.1,
            digits: 1,
            onChange: (mm, commit) => patch({ thickness: mm / 1000 } as Partial<BodyTube>, commit),
          }),
          materialControl(part.id, bt.density),
        );
        break;
      }

      case 'transition': {
        const tr = part as Transition;
        fields.append(
          sliderControl({
            label: 'Length',
            unit: 'cm',
            value: tr.length * 100,
            min: 1,
            max: 40,
            step: 0.5,
            digits: 1,
            onChange: (cm, commit) => patch({ length: cm / 100 }, commit),
          }),
          sliderControl({
            label: 'Top width',
            unit: 'mm',
            value: tr.foreRadius * 2000,
            min: 10,
            max: 120,
            step: 0.5,
            digits: 1,
            onChange: (mm, commit) => patch({ foreRadius: mm / 2000 } as Partial<Transition>, commit),
          }),
          sliderControl({
            label: 'Bottom width',
            unit: 'mm',
            value: tr.aftRadius * 2000,
            min: 10,
            max: 120,
            step: 0.5,
            digits: 1,
            onChange: (mm, commit) => patch({ aftRadius: mm / 2000 } as Partial<Transition>, commit),
          }),
          materialControl(part.id, tr.density),
        );
        const flipBtn = h('button', 'sfb-btn sfb-b-mini-btn', 'Flip upside down');
        flipBtn.type = 'button';
        flipBtn.title = 'Swap the wide end and the narrow end';
        flipBtn.addEventListener('click', () => {
          lastInspectorKey = '';
          patch({ foreRadius: tr.aftRadius, aftRadius: tr.foreRadius } as Partial<Transition>, true);
        });
        fields.append(flipBtn);
        break;
      }

      case 'finset': {
        const fn = part as FinSet;
        // Quick symmetry buttons for 3 / 4 / 6 fins + full count slider
        const symRow = h('div', 'sfb-b-sym-row');
        symRow.append(h('span', 'sfb-b-ctrl-label', 'How many fins'));
        const symBtns = h('div', 'sfb-b-sym-btns');
        for (const n of [2, 3, 4, 5, 6]) {
          const b = h('button', `sfb-btn sfb-b-mini-btn${fn.count === n ? ' is-active' : ''}`, `${n}×`);
          b.type = 'button';
          b.title = n === 2 ? 'Mirrored pair: one fin left, one fin right' : `${n} fins spaced evenly around the body`;
          b.addEventListener('click', () => {
            lastInspectorKey = '';
            patch({ count: n } as Partial<FinSet>, true);
          });
          symBtns.append(b);
        }
        symRow.append(symBtns);

        fields.append(
          symRow,
          selectControl({
            label: 'Fin shape',
            value: fn.finShape === 'elliptical' ? 'elliptical' : 'trapezoid',
            options: [
              { value: 'trapezoid', label: 'Trapezoid' },
              { value: 'elliptical', label: 'Elliptical' },
            ],
            onChange: (v) => {
              lastInspectorKey = '';
              patch({ finShape: v as FinSet['finShape'] } as Partial<FinSet>, true);
            },
          }),
          sliderControl({
            label: 'Length at the body',
            unit: 'mm',
            value: fn.rootChord * 1000,
            min: 10,
            max: 250,
            step: 1,
            digits: 0,
            onChange: (mm, commit) =>
              patch({ rootChord: mm / 1000, length: mm / 1000 } as Partial<FinSet>, commit),
          }),
          ...(fn.finShape !== 'elliptical'
            ? [
                sliderControl({
                  label: 'Length at the tip',
                  unit: 'mm',
                  value: fn.tipChord * 1000,
                  min: 0,
                  max: 200,
                  step: 1,
                  digits: 0,
                  onChange: (mm, commit) => patch({ tipChord: mm / 1000 } as Partial<FinSet>, commit),
                }),
                sliderControl({
                  label: 'Lean back',
                  unit: 'mm',
                  value: fn.sweepLength * 1000,
                  min: -40,
                  max: 200,
                  step: 1,
                  digits: 0,
                  onChange: (mm, commit) => patch({ sweepLength: mm / 1000 } as Partial<FinSet>, commit),
                }),
              ]
            : []),
          sliderControl({
            label: 'Sticks out',
            unit: 'mm',
            value: fn.span * 1000,
            min: 10,
            max: 180,
            step: 1,
            digits: 0,
            onChange: (mm, commit) => patch({ span: mm / 1000 } as Partial<FinSet>, commit),
          }),
          sliderControl({
            label: 'Thickness',
            unit: 'mm',
            value: fn.thickness * 1000,
            min: 0.5,
            max: 8,
            step: 0.2,
            digits: 1,
            onChange: (mm, commit) => patch({ thickness: mm / 1000 } as Partial<FinSet>, commit),
          }),
          materialControl(part.id, fn.density),
          ...anchorControls(part.id, found.anchor ?? 'bottom', found.offset ?? 0),
        );
        break;
      }

      case 'innertube': {
        const it = part as InnerTube;
        if (it.radialCount && it.radialCount >= 2) {
          const symRow = h('div', 'sfb-b-sym-row');
          symRow.append(h('span', 'sfb-b-ctrl-label', 'How many boosters'));
          const symBtns = h('div', 'sfb-b-sym-btns');
          for (const n of [2, 3, 4]) {
            const b = h('button', `sfb-btn sfb-b-mini-btn${it.radialCount === n ? ' is-active' : ''}`, `${n}×`);
            b.type = 'button';
            b.addEventListener('click', () => {
              lastInspectorKey = '';
              patch({ radialCount: n } as Partial<InnerTube>, true);
            });
            symBtns.append(b);
          }
          symRow.append(symBtns);
          fields.append(symRow);
        }
        const currentMotorKey = it.motor ? `${it.motor.manufacturer} ${it.motor.designation}`.trim() : '';
        const motorOptions = [
          { value: '', label: 'No engine (empty holder)' },
          ...motors.map((m) => ({
            value: motorKey(m),
            label: `${motorKey(m)} (${(m.diameter * 1000).toFixed(0)}mm · ${Math.round(m.totalImpulse)} N·s)`,
          })),
        ];
        fields.append(
          selectControl({
            label: 'Engine',
            value: motorOptions.some((o) => o.value === currentMotorKey) ? currentMotorKey : '',
            options: motorOptions,
            onChange: (val) => {
              lastInspectorKey = '';
              const picked = motors.find((m) => motorKey(m) === val);
              if (!picked) {
                patch({ motor: undefined, isMotorMount: true } as Partial<InnerTube>, true);
              } else {
                patch(
                  {
                    isMotorMount: true,
                    motor: {
                      manufacturer: picked.manufacturer,
                      designation: picked.designation,
                      diameter: picked.diameter,
                      length: picked.length,
                      delay: it.motor?.delay ?? 5,
                    },
                  } as Partial<InnerTube>,
                  true,
                );
              }
            },
          }),
          sliderControl({
            label: 'Wait before parachute pops',
            unit: 's',
            value: Number.isFinite(it.motor?.delay) ? (it.motor!.delay as number) : 5,
            min: 0,
            max: 15,
            step: 0.5,
            digits: 1,
            onChange: (s, commit) => {
              if (!it.motor) return;
              patch({ motor: { ...it.motor, delay: s } } as Partial<InnerTube>, commit);
            },
          }),
          sliderControl({
            label: 'Width',
            unit: 'mm',
            value: it.outerRadius * 2000,
            min: 10,
            max: 80,
            step: 0.5,
            digits: 1,
            onChange: (mm, commit) => patch({ outerRadius: mm / 2000 } as Partial<InnerTube>, commit),
          }),
          sliderControl({
            label: 'Holder length',
            unit: 'cm',
            value: it.length * 100,
            min: 3,
            max: 45,
            step: 0.5,
            digits: 1,
            onChange: (cm, commit) => patch({ length: cm / 100 }, commit),
          }),
          ...anchorControls(part.id, found.anchor ?? 'bottom', found.offset ?? 0),
        );
        break;
      }

      case 'parachute': {
        const ch = part as Parachute;
        fields.append(
          sliderControl({
            label: 'Parachute size',
            unit: 'cm',
            value: ch.diameter * 100,
            min: 10,
            max: 180,
            step: 2,
            digits: 0,
            onChange: (cm, commit) => patch({ diameter: cm / 100 } as Partial<Parachute>, commit),
          }),
          sliderControl({
            label: 'Braking strength',
            unit: '—',
            value: ch.cd,
            min: 0.4,
            max: 1.5,
            step: 0.05,
            digits: 2,
            onChange: (v, commit) => patch({ cd: v } as Partial<Parachute>, commit),
          }),
          selectControl({
            label: 'Opens when',
            value: ch.deployEvent,
            options: [
              { value: 'ejection', label: 'The engine pops it out' },
              { value: 'apogee', label: 'At the highest point' },
              { value: 'altitude', label: 'On the way down, at a set height' },
            ],
            onChange: (v) => {
              lastInspectorKey = '';
              patch({ deployEvent: v as Parachute['deployEvent'] } as Partial<Parachute>, true);
            },
          }),
          ...(ch.deployEvent === 'altitude'
            ? [
                sliderControl({
                  label: 'Open at height',
                  unit: 'm',
                  value: ch.deployAltitude || 150,
                  min: 30,
                  max: 600,
                  step: 10,
                  digits: 0,
                  onChange: (m, commit) => patch({ deployAltitude: m } as Partial<Parachute>, commit),
                }),
              ]
            : []),
          sliderControl({
            label: 'Mass',
            unit: 'g',
            value: ch.mass * 1000,
            min: 1,
            max: 200,
            step: 1,
            digits: 0,
            onChange: (g, commit) => patch({ mass: g / 1000 } as Partial<Parachute>, commit),
          }),
          ...anchorControls(part.id, found.anchor ?? 'top', found.offset ?? 0),
        );
        break;
      }

      case 'mass': {
        const mc = part as MassComponent;
        fields.append(
          sliderControl({
            label: 'Mass',
            unit: 'g',
            value: mc.mass * 1000,
            min: 1,
            max: 500,
            step: 1,
            digits: 0,
            onChange: (g, commit) => patch({ mass: g / 1000 } as Partial<MassComponent>, commit),
          }),
          sliderControl({
            label: 'Length',
            unit: 'cm',
            value: mc.length * 100,
            min: 0.5,
            max: 25,
            step: 0.5,
            digits: 1,
            onChange: (cm, commit) => patch({ length: cm / 100 }, commit),
          }),
          ...anchorControls(part.id, found.anchor ?? 'top', found.offset ?? 0),
        );
        break;
      }

      case 'ring': {
        const rg = part as Ring;
        fields.append(
          sliderControl({
            label: 'Width',
            unit: 'mm',
            value: rg.outerRadius * 2000,
            min: 4,
            max: 120,
            step: 0.5,
            digits: 1,
            onChange: (mm, commit) => patch({ outerRadius: mm / 2000 } as Partial<Ring>, commit),
          }),
          sliderControl({
            label: 'Hole width',
            unit: 'mm',
            value: rg.innerRadius * 2000,
            min: 0,
            max: 110,
            step: 0.5,
            digits: 1,
            onChange: (mm, commit) => patch({ innerRadius: mm / 2000 } as Partial<Ring>, commit),
          }),
          sliderControl({
            label: 'Thickness',
            unit: 'mm',
            value: rg.length * 1000,
            min: 1,
            max: 60,
            step: 0.5,
            digits: 1,
            onChange: (mm, commit) => patch({ length: mm / 1000 }, commit),
          }),
          materialControl(part.id, rg.density),
          ...anchorControls(part.id, found.anchor ?? 'bottom', found.offset ?? 0),
        );
        break;
      }
    }

    if (part.kind === 'nosecone' || part.kind === 'bodytube' || part.kind === 'transition' || part.kind === 'finset' || (part.kind === 'innertube' && (part as InnerTube).radialCount)) {
      fields.append(colorControl(part.id, part.color));
    }

    inspectorWrap.append(fields);
  }

  function renderFlaws(flaws: Flaw[]): void {
    flawsWrap.textContent = '';
    if (flaws.length === 0) {
      flawsWrap.classList.add('sfb-hidden');
      return;
    }
    flawsWrap.classList.remove('sfb-hidden');
    flawsWrap.append(h('h3', 'sfb-section-title', `Things to fix (${flaws.length})`));
    const ul = h('ul', 'sfb-flaws');
    for (const f of flaws) {
      const li = h('li', `sfb-flaw sev-${f.severity}`);
      li.append(
        h('span', 'sfb-pill', f.severity),
        h('p', 'sfb-flaw-title', f.title),
        h('p', 'sfb-flaw-detail', f.detail),
      );
      ul.append(li);
    }
    flawsWrap.append(ul);
  }

  function render(state: BuilderRenderState): void {
    const { design, selectedId, stats } = state;
    lastSelectedId = selectedId;
    stackDesign = design;
    stackSelectedId = selectedId;
    guide.update(design);
    syncGuideAndTutorial();

    if (document.activeElement !== mNameInput) mNameInput.value = design.name;
    if (document.activeElement !== nameInput) {
      nameInput.value = design.name;
    }

    undoBtn.disabled = !state.canUndo;
    redoBtn.disabled = !state.canRedo;
    mUndoBtn.disabled = !state.canUndo;
    mRedoBtn.disabled = !state.canRedo;

    sLen.val.textContent = stats.length > 0 ? `${(stats.length * 100).toFixed(1)} cm` : '—';
    sMass.val.textContent = stats.mass > 0 ? `${(stats.mass * 1000).toFixed(0)} g` : '—';
    if (stats.length > 0 && Number.isFinite(stats.stabilityCal)) {
      sStab.val.textContent = `${stabilityWord(stats.stabilityCal)} · ${stats.stabilityCal.toFixed(1)}`;
      sStab.val.className = `sfb-b-stat-v ${stabilityClass(stats.stabilityCal)}`;
    } else {
      sStab.val.textContent = '—';
      sStab.val.className = 'sfb-b-stat-v';
    }
    if (stats.twr !== null && Number.isFinite(stats.twr)) {
      sTwr.val.textContent = `${stats.twr < 5 ? 'Too weak' : 'Good'} · ${stats.twr.toFixed(stats.twr < 10 ? 1 : 0)}× weight`;
      sTwr.val.className = `sfb-b-stat-v ${stats.twr < 5 ? 'sfb-stab-critical' : 'sfb-stab-good'}`;
    } else {
      sTwr.val.textContent = stats.length > 0 ? 'No engine' : '—';
      sTwr.val.className = `sfb-b-stat-v${stats.length > 0 ? ' sfb-stab-warning' : ''}`;
    }

    // The "fits my rocket" filter depends on the rocket's widths; redraw the palette
    // only when those change, not on every slider tick.
    palDesign = design;
    palSelectedId = state.selectedId;
    hostFits = state.fits ?? null;
    // computeSnapPoints decides diameterMatch / snap existence only from each stack part's
    // kind and fore/aft/inner radii (plus stack order and node ids); lengths, masses,
    // colours, names and children never affect it.
    const sig = design.stack
      .map((n) => `${n.id}:${n.part.kind}:${foreRadiusOf(n.part)}:${aftRadiusOf(n.part)}:${innerRadiusOf(n.part)}`)
      .join('|')
      .concat(`#${state.selectedId ?? ''}`);
    if (sig !== lastPaletteSig) {
      lastPaletteSig = sig;
      fitCache.clear();
      renderPalette();
    }
    stackList.textContent = '';
    const empty = design.stack.length === 0;
    stackEmpty.classList.toggle('sfb-hidden', !empty);
    emptyStartBtn.classList.toggle('sfb-hidden', !empty);
    stackHint.classList.toggle('sfb-hidden', empty || stackView === 'outline');
    stackList.classList.toggle('sfb-hidden', empty || stackView === 'outline');
    outline.el.classList.toggle('sfb-hidden', !outlineVisible());
    if (outlineVisible()) outline.update(design, selectedId);
    // The issue count is only worth recomputing when the design object itself changed.
    if (design !== issueDesign) {
      issueDesign = design;
      try {
        issueCount = empty
          ? 0
          : buildOutline(design).reduce((n, st) => n + st.rows.reduce((m, r) => m + r.issues.length, 0), 0);
      } catch {
        issueCount = 0;
      }
      outlineViewBtn.textContent = issueCount > 0 ? `Outline · ${issueCount}` : 'Outline';
    }

    const flawsByPart = mapFlawsToParts(stats.flaws, design);
    const makeFlawTag = (partId: string): HTMLElement | null => {
      const list = flawsByPart.get(partId);
      if (!list || list.length === 0) return null;
      const worst = list.some((f) => f.severity === 'critical')
        ? 'critical'
        : list.some((f) => f.severity === 'warning')
          ? 'warning'
          : 'info';
      const tag = h('span', `sfb-b-part-flaw sev-${worst}`, String(list.length));
      tag.title = list.map((f) => `${f.title}: ${f.fix}`).join('\n');
      return tag;
    };

    let draggedStackPart: { id: string; index: number } | null = null;

    // A multi-stage rocket gets a heading where each stage begins.
    const startsStage = (n: (typeof design.stack)[number], i: number): boolean =>
      i === 0 || !!n.stage || (n.part.kind === 'bodytube' && !!n.part.isDecoupler);
    const stageTotal = design.stack.filter(startsStage).length;
    let stageNo = 0;

    for (let stackIdx = 0; stackIdx < design.stack.length; stackIdx++) {
      const node = design.stack[stackIdx];
      if (stageTotal > 1 && startsStage(node, stackIdx)) {
        stageNo++;
        const label = node.stage?.name || (stageNo === 1 ? 'Top stage' : `Booster ${stageNo - 1}`);
        const head = h('li', 'sfb-b-stage-head', `Stage ${stageNo} of ${stageTotal} · ${label}`);
        head.title = stageNo === 1 ? 'The part that flies highest.' : 'Drops away when its engine burns out.';
        stackList.append(head);
      }
      const li = h('li', 'sfb-b-stack-item');
      const row = h('div', `sfb-b-stack-row${node.id === selectedId ? ' is-selected' : ''}`);
      row.dataset.partId = node.id;
      row.dataset.stackIndex = String(stackIdx);

      if (design.stack.length > 1) {
        row.draggable = true;
        row.addEventListener('dragstart', (e) => {
          draggedStackPart = { id: node.id, index: stackIdx };
          row.classList.add('is-dragging');
          e.dataTransfer?.setData('text/plain', node.id);
          if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
        });
        row.addEventListener('dragend', () => {
          draggedStackPart = null;
          row.classList.remove('is-dragging');
          for (const el of stackList.querySelectorAll('.is-drag-over')) {
            el.classList.remove('is-drag-over');
          }
        });
        row.addEventListener('dragover', (e) => {
          if (!draggedStackPart || draggedStackPart.id === node.id) return;
          e.preventDefault();
          if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
          row.classList.add('is-drag-over');
        });
        row.addEventListener('dragleave', () => {
          row.classList.remove('is-drag-over');
        });
        row.addEventListener('drop', (e) => {
          e.preventDefault();
          row.classList.remove('is-drag-over');
          if (!draggedStackPart || draggedStackPart.id === node.id) return;
          const delta = stackIdx - draggedStackPart.index;
          const movedId = draggedStackPart.id;
          draggedStackPart = null;
          if (delta !== 0) {
            cb.onMovePart(movedId, delta);
          }
        });
      }

      const grip = h('span', 'sfb-b-drag-handle', '⋮⋮');
      grip.title = 'Drag to reorder block';
      grip.setAttribute('aria-hidden', 'true');

      const labelBtn = h('button', 'sfb-b-stack-label', friendlyName(node.part.name));
      labelBtn.title = node.part.name;
      labelBtn.type = 'button';
      labelBtn.addEventListener('click', () => cb.onSelectPart(node.id));

      const upBtn = h('button', 'sfb-b-move sfb-b-move-up', '▲');
      upBtn.type = 'button';
      upBtn.title = `Move ${node.part.name} forward`;
      upBtn.setAttribute('aria-label', `Move ${node.part.name} up`);
      upBtn.disabled = stackIdx === 0;
      upBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        cb.onMovePart(node.id, -1);
      });

      const dnBtn = h('button', 'sfb-b-move sfb-b-move-down', '▼');
      dnBtn.type = 'button';
      dnBtn.title = `Move ${node.part.name} aft`;
      dnBtn.setAttribute('aria-label', `Move ${node.part.name} down`);
      dnBtn.disabled = stackIdx === design.stack.length - 1;
      dnBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        cb.onMovePart(node.id, 1);
      });

      const delBtn = h('button', 'sfb-b-del', '×');
      delBtn.type = 'button';
      delBtn.title = `Remove ${node.part.name}`;
      delBtn.setAttribute('aria-label', `Remove ${node.part.name}`);
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        cb.onDeletePart(node.id);
      });

      const nodeTag = makeFlawTag(node.id);
      if (nodeTag) row.append(grip, labelBtn, nodeTag, upBtn, dnBtn, delBtn);
      else row.append(grip, labelBtn, upBtn, dnBtn, delBtn);
      li.append(row);

      if (node.children.length > 0) {
        const sub = h('ul', 'sfb-b-sublist');
        for (const ch of node.children) {
          const cli = h('li', `sfb-b-stack-row sfb-b-child-row${ch.id === selectedId ? ' is-selected' : ''}`);
          cli.dataset.partId = ch.id;
          const clabel = h('button', 'sfb-b-stack-label', friendlyName(ch.part.name));
          clabel.title = ch.part.name;
          clabel.type = 'button';
          clabel.addEventListener('click', () => cb.onSelectPart(ch.id));

          const cup = h('button', 'sfb-b-move sfb-b-move-up', '▲');
          cup.type = 'button';
          cup.title = `Nudge ${ch.part.name} 2 cm forward`;
          cup.setAttribute('aria-label', `Move ${ch.part.name} forward`);
          cup.addEventListener('click', (e) => {
            e.stopPropagation();
            lastInspectorKey = '';
            const nextOffset = Math.max(-0.3, Number(((ch.offset ?? 0) - 0.02).toFixed(4)));
            cb.onUpdatePart(ch.id, { offset: nextOffset }, true);
          });

          const cdn = h('button', 'sfb-b-move sfb-b-move-down', '▼');
          cdn.type = 'button';
          cdn.title = `Nudge ${ch.part.name} 2 cm aft`;
          cdn.setAttribute('aria-label', `Move ${ch.part.name} aft`);
          cdn.addEventListener('click', (e) => {
            e.stopPropagation();
            lastInspectorKey = '';
            const nextOffset = Math.min(0.3, Number(((ch.offset ?? 0) + 0.02).toFixed(4)));
            cb.onUpdatePart(ch.id, { offset: nextOffset }, true);
          });

          const cdel = h('button', 'sfb-b-del', '×');
          cdel.type = 'button';
          cdel.title = `Remove ${ch.part.name}`;
          cdel.setAttribute('aria-label', `Remove ${ch.part.name}`);
          cdel.addEventListener('click', (e) => {
            e.stopPropagation();
            cb.onDeletePart(ch.id);
          });

          const childTag = makeFlawTag(ch.id);
          if (childTag) cli.append(clabel, childTag, cup, cdn, cdel);
          else cli.append(clabel, cup, cdn, cdel);
          sub.append(cli);
        }
        li.append(sub);
      }
      stackList.append(li);
    }

    renderInspector(state);
    // On a short laptop screen the editor can sit below the fold: bring it up when the
    // selection changes (not on every redraw, which would fight the user's scrolling).
    if (selectedId !== lastScrolledSelection) {
      lastScrolledSelection = selectedId;
      const inOutline = outline.el.contains(document.activeElement);
      if (selectedId && !inOutline && typeof inspectorWrap.scrollIntoView === 'function') {
        inspectorWrap.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
    renderFlaws(stats.flaws);
    renderSavedDesigns(state.savedDesigns);
    renderChallenges(state.completedChallenges);
  }

  function setPlacing(preset: PartPreset | null, snaps: SnapPoint[]): void {
    activePlacingId = preset?.presetId ?? null;
    renderPalette();
    snapBanner.textContent = '';
    if (!preset) {
      snapBanner.classList.add('sfb-hidden');
      return;
    }
    snapBanner.classList.remove('sfb-hidden');
    const msg = h(
      'div',
      'sfb-b-snap-msg',
      snaps.length > 0
        ? `Click a glowing ring to put the ${friendlyOf(preset).name} there`
        : `The ${friendlyOf(preset).name} cannot go on this rocket`,
    );
    const actions = h('div', 'sfb-b-snap-actions');
    for (const s of snaps.slice(0, 4)) {
      const b = h(
        'button',
        `sfb-btn sfb-b-mini-btn${s.diameterMatch ? '' : ' sfb-b-warn-btn'}`,
        s.label,
      );
      b.type = 'button';
      b.addEventListener('click', () => cb.onChooseSnap(s));
      actions.append(b);
    }
    const cancel = h('button', 'sfb-btn sfb-b-mini-btn', 'Cancel');
    cancel.type = 'button';
    cancel.addEventListener('click', () => cb.onCancelPlace());
    actions.append(cancel);
    snapBanner.append(msg, actions);
  }

  function setTransitionPrompt(prompt: TransitionPrompt | null): void {
    if (!prompt) {
      snapBanner.classList.add('sfb-hidden');
      snapBanner.textContent = '';
      return;
    }
    snapBanner.classList.remove('sfb-hidden');
    snapBanner.textContent = '';
    const msg = h(
      'div',
      'sfb-b-snap-msg',
      `This part is a different width (${prompt.snap.warning ?? ''}). Add an adapter so it fits?`,
    );
    const actions = h('div', 'sfb-b-snap-actions');
    const withTr = h('button', 'sfb-btn sfb-btn-primary sfb-b-mini-btn', 'Add with adapter');
    withTr.type = 'button';
    withTr.addEventListener('click', () => cb.onChooseSnap(prompt.snap, true));

    const plain = h('button', 'sfb-btn sfb-b-mini-btn', 'Add anyway');
    plain.type = 'button';
    plain.addEventListener('click', () => cb.onChooseSnap(prompt.snap, false));

    const cancel = h('button', 'sfb-btn sfb-b-mini-btn', 'Cancel');
    cancel.type = 'button';
    cancel.addEventListener('click', () => cb.onCancelPlace());

    actions.append(withTr, plain, cancel);
    snapBanner.append(msg, actions);
  }

  return {
    root,
    setVisible(visible: boolean) {
      root.classList.toggle('sfb-hidden', !visible);
      if (visible) {
        applyInputWording();
        maybeShowTutorial();
      } else {
        fileDragDepth = 0;
        root.classList.remove('is-dragging');
        setMobileDrawer('none');
        for (const d of dialogs) closeModal(d.backdrop, false);
      }
    },
    render,
    setPlacing,
    setTransitionPrompt,
    setCutaway(on: boolean) {
      showCutaway(on);
    },
    setMirror(on: boolean) {
      showMirror(on);
    },
    setDragGhost,
  };
}
