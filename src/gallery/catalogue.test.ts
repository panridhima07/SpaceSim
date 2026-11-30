// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PART_PRESETS, PART_CATEGORIES } from '../builder/parts';
import { FRIENDLY_CATEGORY } from '../builder/friendly';
import { mountCatalogue, parseHash, serializeHash, type CatalogueHandle } from './catalogue';

// jsdom may lack <dialog>.showModal/close; the page code falls back, and this keeps them honest.
const proto = window.HTMLDialogElement?.prototype as unknown as Record<string, unknown> | undefined;
if (proto && typeof proto.showModal !== 'function') {
  proto.showModal = function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
  proto.close = function (this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
}

let root: HTMLElement;
let handle: CatalogueHandle | undefined;

function setHash(h: string): void {
  history.replaceState(null, '', `${location.pathname}${h}`);
}
async function mount(hash = ''): Promise<void> {
  setHash(hash);
  handle = mountCatalogue(root);
  await handle.flush();
}
const cardIds = (): string[] => [...root.querySelectorAll<HTMLElement>('.cat-card')].map((b) => b.dataset.id ?? '');
const count = (): string => root.querySelector('.cat-count')!.textContent ?? '';
const search = (): HTMLInputElement => root.querySelector('input[type="search"]')!;
const selects = (): HTMLSelectElement[] => [...root.querySelectorAll('select')];
function type(value: string): void {
  const i = search();
  i.value = value;
  i.dispatchEvent(new Event('input', { bubbles: true }));
}
function choose(sel: HTMLSelectElement, value: string): void {
  sel.value = value;
  sel.dispatchEvent(new Event('change', { bubbles: true }));
}

beforeEach(() => {
  root = document.createElement('section');
  document.body.append(root);
});
afterEach(() => {
  handle?.dispose();
  handle = undefined;
  root.remove();
  setHash('');
});

describe('parts catalogue', () => {
  it('shows a card for every preset and a matching count', async () => {
    await mount();
    expect(cardIds()).toEqual(PART_PRESETS.map((p) => p.presetId));
    expect(count()).toBe(`${PART_PRESETS.length} parts shown`);
  });

  it('filters by search text', async () => {
    await mount();
    type('zzzz-no-such-part');
    await handle!.flush();
    expect(cardIds()).toHaveLength(0);
    expect(count()).toBe('0 parts shown');
    const first = PART_PRESETS[0];
    type(first.presetId);
    await handle!.flush();
    expect(cardIds()).toContain(first.presetId);
    expect(count()).toBe(`${cardIds().length} ${cardIds().length === 1 ? 'part' : 'parts'} shown`);
    expect(cardIds().length).toBeLessThan(PART_PRESETS.length);
  });

  it('filters by category and sets aria-pressed', async () => {
    await mount();
    const cat = PART_CATEGORIES.find((c) => PART_PRESETS.some((p) => p.category === c))!;
    const btn = root.querySelector<HTMLButtonElement>(`button[data-cat="${cat}"]`)!;
    expect(btn.textContent).toContain(FRIENDLY_CATEGORY[cat]);
    btn.click();
    await handle!.flush();
    const expected = PART_PRESETS.filter((p) => p.category === cat).map((p) => p.presetId);
    expect(cardIds()).toEqual(expected);
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    expect(root.querySelector('button[data-cat="all"]')!.getAttribute('aria-pressed')).toBe('false');
    expect(btn.querySelector('.n')!.textContent).toBe(String(expected.length));
  });

  it('filters by width and sorts by name, length, width', async () => {
    await mount();
    const [widthSel, sortSel] = selects();
    const widths = [...new Set(PART_PRESETS.map((p) => p.diameterMm).filter((w): w is number => w !== undefined))];
    const w = widths[0];
    choose(widthSel, String(w));
    await handle!.flush();
    expect(cardIds()).toEqual(PART_PRESETS.filter((p) => p.diameterMm === w).map((p) => p.presetId));

    choose(widthSel, '');
    choose(sortSel, 'width');
    await handle!.flush();
    const byId = new Map(PART_PRESETS.map((p) => [p.presetId, p]));
    const ws = cardIds().map((id) => byId.get(id)!.diameterMm);
    const known = ws.filter((x): x is number => x !== undefined);
    expect(known).toEqual([...known].sort((a, b) => a - b));
    expect(ws.slice(known.length).every((x) => x === undefined)).toBe(true);

    choose(sortSel, 'length');
    await handle!.flush();
    const lens = cardIds().map((id) => byId.get(id)!.create().length);
    expect(lens).toEqual([...lens].sort((a, b) => a - b));

    choose(sortSel, 'name');
    await handle!.flush();
    const names = [...root.querySelectorAll('.cat-card .name')].map((n) => n.textContent ?? '');
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });

  it('shows mass on at least some cards', async () => {
    await mount();
    expect([...root.querySelectorAll('.cat-card .meta')].some((m) => /mass [\d.]+ g/.test(m.textContent ?? ''))).toBe(true);
  });

  it('opens a details panel with the id and returns focus on close', async () => {
    await mount();
    const target = PART_PRESETS[3];
    const card = root.querySelector<HTMLButtonElement>(`.cat-card[data-id="${target.presetId}"]`)!;
    card.focus();
    card.click();
    const dialog = root.querySelector('dialog')!;
    expect(dialog.hasAttribute('open')).toBe(true);
    expect(dialog.textContent).toContain(target.presetId);
    expect(dialog.textContent).toContain('length');
    expect(location.hash).toContain(`part=${target.presetId}`);
    (dialog.querySelectorAll('button')[1] as HTMLButtonElement).click();
    expect(dialog.hasAttribute('open')).toBe(false);
    expect(document.activeElement).toBe(card);
    expect(location.hash).not.toContain('part=');
  });

  it('opens the part named in a #part= hash', async () => {
    const target = PART_PRESETS[PART_PRESETS.length - 1];
    await mount(`#part=${target.presetId}`);
    const dialog = root.querySelector('dialog')!;
    expect(dialog.hasAttribute('open')).toBe(true);
    expect(dialog.textContent).toContain(target.presetId);
  });

  it('round-trips state through the hash', async () => {
    await mount();
    const cat = PART_CATEGORIES.find((c) => PART_PRESETS.some((p) => p.category === c))!;
    type('tube');
    root.querySelector<HTMLButtonElement>(`button[data-cat="${cat}"]`)!.click();
    choose(selects()[1], 'name');
    const hash = location.hash;
    expect(hash).toContain('q=tube');
    expect(hash).toContain(`cat=${cat}`);
    expect(hash).toContain('sort=name');
    const ids = cardIds();
    await handle!.flush();
    const before = cardIds();
    handle!.dispose();
    root.replaceChildren();
    await mount(hash);
    expect(search().value).toBe('tube');
    expect(selects()[1].value).toBe('name');
    expect(cardIds()).toEqual(before);
    void ids;
  });

  it('parses and serializes hashes, ignoring bad values', () => {
    expect(parseHash('#cat=nope&sort=zzz&w=abc').state).toEqual({ q: '', cat: 'all', w: '', sort: 'catalogue' });
    expect(serializeHash({ q: 'a b', cat: 'fins', w: '24.8', sort: 'mass' }, 'x')).toBe('q=a+b&cat=fins&w=24.8&sort=mass&part=x');
    expect(parseHash('#designs').part).toBe('');
  });

  it('builds cards in chunks, then finishes on flush', async () => {
    setHash('');
    handle = mountCatalogue(root);
    expect(root.querySelectorAll('.cat-card').length).toBe(0);
    await handle.flush();
    expect(root.querySelectorAll('.cat-card').length).toBe(PART_PRESETS.length);
  });

  it('dispose removes nodes and listeners', async () => {
    const before = root.childNodes.length;
    await mount();
    const input = search();
    handle!.dispose();
    expect(root.childNodes.length).toBe(before);
    setHash('');
    input.value = 'x';
    input.dispatchEvent(new Event('input'));
    expect(location.hash).toBe('');
    handle = undefined;
  });
});
