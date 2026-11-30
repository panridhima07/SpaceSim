// Rocket outline for the builder: a compact tree (stage -> part -> attached part) that shows
// where everything is, what each part weighs and what to check. Follows the WAI-ARIA tree
// pattern. Self-contained: no global listeners, never takes focus from outside the tree.

import './builderOutline.css';
import type { Design } from '../builder/design';
import { iconSvg } from '../builder/friendly';
import type { PartCategory } from '../builder/parts';
import { buildOutline, type OutlineRow, type OutlineStage } from '../builder/outline';

export interface OutlineCallbacks {
  onSelect(partId: string): void;
  onMove?(partId: string, dir: -1 | 1): void;
  onDelete?(partId: string): void;
}

export interface BuilderOutline {
  el: HTMLElement;
  update(design: Design, selectedId: string | null): void;
  dispose(): void;
}

const KIND_ICON: Record<OutlineRow['kind'], PartCategory> = {
  nosecone: 'nose',
  bodytube: 'tube',
  transition: 'transition',
  finset: 'fins',
  innertube: 'motor',
  parachute: 'recovery',
  mass: 'payload',
  ring: 'rings',
};

interface Item {
  id: string;
  isStage: boolean;
  parentId: string | null;
  li: HTMLElement;
  row: HTMLElement;
  caret: HTMLElement;
  nameEl: HTMLElement;
  metaEl: HTMLElement;
  warnEl: HTMLElement | null;
  issueEl: HTMLElement | null;
  /** Holds the child items; present only when there are some. */
  group: HTMLElement | null;
  /** What was last drawn, so an unchanged row is left alone. */
  sig: string;
  /** Name used for type-ahead. */
  label: string;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function fmtLength(m: number): string {
  if (!Number.isFinite(m)) return '';
  if (m >= 1) return `${m.toFixed(2)} m`;
  const cm = m * 100;
  return `${cm < 10 ? cm.toFixed(1) : Math.round(cm)} cm`;
}

export function fmtMass(g: number): string {
  if (!Number.isFinite(g)) return '';
  return g >= 1000 ? `${(g / 1000).toFixed(2)} kg` : `${Math.round(g)} g`;
}

function fmtWidth(mm: number): string {
  return `${Math.round(mm * 10) / 10} mm`;
}

// Keyed by stage index so deleting or moving a stage's first part keeps its collapsed state.
const stageKey = (s: OutlineStage): string => `stage:${s.index}`;

/** Make `parent`'s children exactly `wanted`, in order, moving as few nodes as possible. */
function syncChildren(parent: HTMLElement, wanted: HTMLElement[]): void {
  wanted.forEach((node, i) => {
    if (parent.children[i] !== node) parent.insertBefore(node, parent.children[i] ?? null);
  });
  while (parent.children.length > wanted.length) parent.lastElementChild?.remove();
}

export function createBuilderOutline(cb: OutlineCallbacks): BuilderOutline {
  const root = el('div', 'sfb-b-outline');
  const head = el('div', 'sfb-b-outline-head');
  const summary = el('span', 'sfb-b-outline-summary');
  const checkBtn = el('button', 'sfb-b-outline-check');
  checkBtn.type = 'button';
  head.append(summary, checkBtn);
  const tree = el('div', 'sfb-b-outline-tree');
  tree.setAttribute('role', 'tree');
  tree.setAttribute('aria-label', 'Rocket outline');
  root.append(head, tree);

  const items = new Map<string, Item>();
  const collapsed = new Set<string>();
  let order: Item[] = []; // every item, in document order
  let lastDesign: Design | null = null;
  let selectedId: string | null = null;
  let markedId: string | null = null;
  let tabbableId: string | null = null;
  let firstIssueId: string | null = null;
  let disposed = false;

  // ---------- helpers ----------

  const isCollapsed = (id: string): boolean => collapsed.has(id);

  const isExpandable = (it: Item): boolean => it.isStage || it.group !== null;

  /** Items you can currently see (not inside a collapsed section). */
  function visibleItems(): Item[] {
    return order.filter((it) => {
      let p = it.parentId;
      while (p !== null) {
        if (isCollapsed(p)) return false;
        p = items.get(p)?.parentId ?? null;
      }
      return true;
    });
  }

  function applyExpanded(it: Item): void {
    if (!isExpandable(it)) {
      it.li.removeAttribute('aria-expanded');
      it.caret.textContent = '';
      return;
    }
    const open = !isCollapsed(it.id);
    it.li.setAttribute('aria-expanded', String(open));
    it.caret.textContent = open ? '▾' : '▸';
    if (it.group) it.group.hidden = !open;
    it.li.classList.toggle('is-collapsed', !open);
  }

  function setTabbable(id: string | null): void {
    if (tabbableId !== null && tabbableId !== id) items.get(tabbableId)?.li.setAttribute('tabindex', '-1');
    tabbableId = id;
    if (id !== null) items.get(id)?.li.setAttribute('tabindex', '0');
  }

  function focusItem(it: Item): void {
    setTabbable(it.id);
    it.li.focus();
    if (typeof it.row.scrollIntoView === 'function') it.row.scrollIntoView({ block: 'nearest' });
  }

  function setCollapsed(it: Item, shut: boolean): void {
    if (!isExpandable(it)) return;
    if (shut) collapsed.add(it.id);
    else collapsed.delete(it.id);
    applyExpanded(it);
    // Focus on a row that just vanished moves up to the item that was collapsed.
    const active = document.activeElement;
    if (shut && active && it.li.contains(active) && active !== it.li) focusItem(it);
    if (shut && tabbableId !== null && tabbableId !== it.id && !visibleItems().some((v) => v.id === tabbableId)) {
      setTabbable(it.id);
    }
  }

  function scrollParentOf(node: HTMLElement): HTMLElement | null {
    for (let p = node.parentElement; p; p = p.parentElement) {
      const oy = getComputedStyle(p).overflowY;
      if (oy === 'auto' || oy === 'scroll') return p;
    }
    return null;
  }

  function scrollIntoViewIfNeeded(it: Item): void {
    if (typeof it.row.scrollIntoView !== 'function') return;
    const box = it.row.getBoundingClientRect();
    const parent = scrollParentOf(it.row);
    const area = parent
      ? parent.getBoundingClientRect()
      : { top: 0, bottom: window.innerHeight };
    if (box.top >= area.top && box.bottom <= area.bottom) return;
    it.row.scrollIntoView({ block: 'nearest' });
  }

  function markSelected(): void {
    if (markedId !== null && markedId !== selectedId) {
      const old = items.get(markedId);
      if (old) {
        old.li.setAttribute('aria-selected', 'false');
        old.li.classList.remove('is-selected');
      }
    }
    markedId = null;
    if (selectedId === null) return;
    const it = items.get(selectedId);
    if (!it) return;
    it.li.setAttribute('aria-selected', 'true');
    it.li.classList.add('is-selected');
    markedId = it.id;
  }

  // ---------- building and updating items ----------

  function createItem(id: string, isStage: boolean, parentId: string | null): Item {
    const li = el('div', isStage ? 'sfb-b-outline-item sfb-b-outline-stage' : 'sfb-b-outline-item');
    li.setAttribute('role', 'treeitem');
    li.setAttribute('aria-selected', 'false');
    li.setAttribute('tabindex', '-1');
    li.dataset.outlineId = id;
    const row = el('div', 'sfb-b-outline-row');
    const caret = el('span', 'sfb-b-outline-caret');
    caret.setAttribute('aria-hidden', 'true');
    caret.dataset.outlineCaret = '1';
    row.append(caret);
    const nameEl = el('span', 'sfb-b-outline-name');
    const metaEl = el('span', 'sfb-b-outline-meta');
    let warnEl: HTMLElement | null = null;
    let issueEl: HTMLElement | null = null;
    if (!isStage) {
      const icon = el('span', 'sfb-b-outline-icon');
      icon.setAttribute('aria-hidden', 'true');
      row.append(icon);
      warnEl = el('span', 'sfb-b-outline-warn', '⚠');
      warnEl.setAttribute('aria-hidden', 'true');
      warnEl.hidden = true;
      issueEl = el('span', 'sfb-b-outline-issue');
      issueEl.hidden = true;
      row.append(nameEl, metaEl, warnEl, issueEl);
    } else {
      row.append(nameEl, metaEl);
    }
    li.append(row);
    const it: Item = {
      id,
      isStage,
      parentId,
      li,
      row,
      caret,
      nameEl,
      metaEl,
      warnEl,
      issueEl,
      group: null,
      sig: '',
      label: '',
    };
    items.set(id, it);
    return it;
  }

  function ensureGroup(it: Item, wanted: boolean): void {
    if (wanted && !it.group) {
      const g = el('div', 'sfb-b-outline-group');
      g.setAttribute('role', 'group');
      it.group = g;
      it.li.append(g);
    } else if (!wanted && it.group) {
      it.group.remove();
      it.group = null;
    }
    applyExpanded(it);
  }

  function drawStage(it: Item, st: OutlineStage): void {
    const sig = JSON.stringify([st.label, st.lengthM, st.massG]);
    it.label = st.label;
    if (it.sig === sig) return;
    it.sig = sig;
    it.nameEl.textContent = st.label;
    it.metaEl.textContent = `${fmtLength(st.lengthM)} · ${fmtMass(st.massG)}`;
    it.li.setAttribute('aria-label', `${st.label}, ${fmtLength(st.lengthM)} long, ${fmtMass(st.massG)}`);
    it.li.setAttribute('aria-level', '1');
  }

  function drawPart(it: Item, r: OutlineRow): void {
    const sig = JSON.stringify(r);
    it.label = r.name;
    it.li.setAttribute('aria-level', String(r.depth + 2));
    it.li.classList.toggle('is-child', r.depth === 1);
    it.li.classList.toggle('has-issues', r.issues.length > 0);
    if (it.sig === sig) return;
    it.sig = sig;
    const icon = it.row.querySelector<HTMLElement>('.sfb-b-outline-icon');
    if (icon && icon.dataset.kind !== r.kind) {
      icon.dataset.kind = r.kind;
      // iconSvg returns fixed markup with no dynamic text.
      icon.innerHTML = iconSvg(KIND_ICON[r.kind], 16);
    }
    it.nameEl.textContent = r.name;
    const bits: string[] = [];
    if (r.widthMm !== null) bits.push(fmtWidth(r.widthMm));
    bits.push(fmtLength(r.lengthM));
    it.metaEl.textContent = bits.join(' · ');
    const text = r.issues.join(' ');
    if (it.warnEl) {
      it.warnEl.hidden = r.issues.length === 0;
      it.warnEl.title = text;
    }
    if (it.issueEl) {
      it.issueEl.hidden = r.issues.length === 0;
      it.issueEl.textContent = text;
    }
    it.li.setAttribute(
      'aria-label',
      `${r.name}, ${bits.join(', ')}${r.issues.length ? `. Check: ${text}` : ''}`,
    );
  }

  function reconcile(stages: OutlineStage[]): void {
    const seen = new Set<string>();
    const nextOrder: Item[] = [];
    const stageEls: HTMLElement[] = [];

    for (const st of stages) {
      const sid = stageKey(st);
      seen.add(sid);
      const sItem = items.get(sid) ?? createItem(sid, true, null);
      drawStage(sItem, st);
      ensureGroup(sItem, true);
      nextOrder.push(sItem);
      stageEls.push(sItem.li);

      const topLevel: HTMLElement[] = [];
      const kids = new Map<string, HTMLElement[]>();
      const parents: Item[] = [];
      for (const r of st.rows) {
        seen.add(r.id);
        const parentKey = r.parentId ?? sid;
        let it = items.get(r.id);
        if (!it) it = createItem(r.id, false, parentKey);
        it.parentId = parentKey;
        drawPart(it, r);
        nextOrder.push(it);
        const bucket = r.depth === 0 ? topLevel : (kids.get(r.parentId as string) ?? []);
        bucket.push(it.li);
        if (r.depth === 1) kids.set(r.parentId as string, bucket);
        if (r.depth === 0) parents.push(it);
      }
      for (const p of parents) {
        const mine = kids.get(p.id) ?? [];
        ensureGroup(p, mine.length > 0);
        if (p.group) syncChildren(p.group, mine);
      }
      syncChildren(sItem.group as HTMLElement, topLevel);
    }

    syncChildren(tree, stageEls);
    for (const [id, it] of items) {
      if (!seen.has(id)) {
        it.li.remove();
        items.delete(id);
      }
    }
    order = nextOrder;
    for (const id of [...collapsed]) if (!items.has(id)) collapsed.delete(id);
  }

  function updateHeader(stages: OutlineStage[]): void {
    const rows = stages.flatMap((s) => s.rows);
    const length = stages.reduce((sum, s) => sum + s.lengthM, 0);
    const mass = stages.reduce((sum, s) => sum + s.massG, 0);
    summary.textContent = `${fmtLength(length)} · ${fmtMass(mass)} · ${rows.length} ${rows.length === 1 ? 'part' : 'parts'}`;
    const issueCount = rows.reduce((sum, r) => sum + r.issues.length, 0);
    const first = rows.find((r) => r.issues.length > 0);
    firstIssueId = first ? first.id : null;
    checkBtn.disabled = issueCount === 0;
    checkBtn.classList.toggle('is-clear', issueCount === 0);
    checkBtn.textContent =
      issueCount === 0 ? 'Nothing to check' : `${issueCount} ${issueCount === 1 ? 'thing' : 'things'} to check`;
  }

  /** Open every section above `it`. */
  function revealItem(it: Item): void {
    let p = it.parentId;
    while (p !== null) {
      const parent = items.get(p);
      if (!parent) break;
      if (isCollapsed(p)) {
        collapsed.delete(p);
        applyExpanded(parent);
      }
      p = parent.parentId;
    }
  }

  function update(design: Design, sel: string | null): void {
    if (disposed) return;
    const selectionChanged = sel !== selectedId;
    const active = document.activeElement;
    const hadFocus = !!active && tree.contains(active);
    const focusedBefore = hadFocus ? (active as HTMLElement).closest<HTMLElement>('[role="treeitem"]') : null;
    const focusedId = focusedBefore?.dataset.outlineId ?? null;
    const visibleBefore = hadFocus ? visibleItems() : [];

    if (design !== lastDesign) {
      lastDesign = design;
      const stages = buildOutline(design);
      reconcile(stages);
      updateHeader(stages);
    }
    selectedId = sel;
    if (selectionChanged || markedId === null) {
      const target = sel !== null ? items.get(sel) : undefined;
      if (selectionChanged && target) revealItem(target);
      markSelected();
      if (selectionChanged && target) scrollIntoViewIfNeeded(target);
    } else {
      markSelected();
    }

    // Keep one tab stop: the one the user left it on, else the selection, else the first row.
    if (tabbableId !== null && !items.has(tabbableId)) tabbableId = null;
    if (tabbableId === null || (selectionChanged && sel !== null && items.has(sel) && !hadFocus)) {
      const pick = (sel !== null ? items.get(sel) : undefined) ?? order[0] ?? null;
      for (const it of items.values()) it.li.setAttribute('tabindex', '-1');
      tabbableId = null;
      if (pick) setTabbable(pick.id);
    } else {
      setTabbable(tabbableId);
    }

    // The row that had focus was removed: move to its neighbour, but only if focus was ours.
    if (hadFocus && focusedId !== null && !items.has(focusedId)) {
      const at = visibleBefore.findIndex((v) => v.id === focusedId);
      const vis = visibleItems();
      const next =
        vis.find((v) => visibleBefore.slice(at + 1).some((b) => b.id === v.id)) ??
        [...vis].reverse().find((v) => visibleBefore.slice(0, Math.max(at, 0)).some((b) => b.id === v.id)) ??
        vis[0];
      if (next) focusItem(next);
    } else if (hadFocus && focusedId !== null && !tree.contains(document.activeElement)) {
      // Reordering moved the focused node in the DOM, which blurs it: put focus back.
      items.get(focusedId)?.li.focus({ preventScroll: true });
    }
  }

  // ---------- events ----------

  const itemOf = (target: EventTarget | null): Item | null => {
    if (!(target instanceof Element)) return null;
    const li = target.closest<HTMLElement>('[role="treeitem"]');
    const id = li?.dataset.outlineId;
    return id ? (items.get(id) ?? null) : null;
  };

  function activate(it: Item): void {
    if (it.isStage) setCollapsed(it, !isCollapsed(it.id));
    else cb.onSelect(it.id);
  }

  const onTreeClick = (e: MouseEvent): void => {
    const target = e.target as Element | null;
    const it = itemOf(target);
    if (!it) return;
    // Only clicks on the item's own row count, not on a nested item's.
    const rowEl = target?.closest('.sfb-b-outline-row');
    if (rowEl !== it.row) return;
    setTabbable(it.id);
    if (target?.closest('[data-outline-caret]') && isExpandable(it)) {
      setCollapsed(it, !isCollapsed(it.id));
      return;
    }
    activate(it);
  };

  const onFocusIn = (e: FocusEvent): void => {
    const it = itemOf(e.target);
    if (it && e.target === it.li) setTabbable(it.id);
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey) return;
    const it = itemOf(e.target);
    if (!it || e.target !== it.li) return;
    const vis = visibleItems();
    const at = vis.indexOf(it);
    // Keys the tree handles must not also reach window-level shortcuts.
    const consume = (): void => {
      e.preventDefault();
      e.stopPropagation();
    };
    const go = (target: Item | undefined): void => {
      consume();
      if (target) focusItem(target);
    };

    if (e.altKey) {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        consume();
        if (!it.isStage && cb.onMove) cb.onMove(it.id, e.key === 'ArrowUp' ? -1 : 1);
      }
      return;
    }

    switch (e.key) {
      case 'ArrowDown':
        return go(vis[at + 1]);
      case 'ArrowUp':
        return go(vis[at - 1]);
      case 'Home':
        return go(vis[0]);
      case 'End':
        return go(vis[vis.length - 1]);
      case 'ArrowRight':
        consume();
        if (isExpandable(it) && isCollapsed(it.id)) setCollapsed(it, false);
        else if (isExpandable(it)) go(vis[at + 1]?.parentId === it.id ? vis[at + 1] : undefined);
        return;
      case 'ArrowLeft':
        consume();
        if (isExpandable(it) && !isCollapsed(it.id)) setCollapsed(it, true);
        else if (it.parentId !== null) {
          const parent = items.get(it.parentId);
          if (parent) focusItem(parent);
        }
        return;
      case 'Enter':
      case ' ':
        consume();
        activate(it);
        return;
      case 'Delete':
      case 'Backspace':
        consume();
        if (!it.isStage && cb.onDelete) cb.onDelete(it.id);
        return;
      default:
        if (e.key.length === 1 && /\S/.test(e.key)) {
          consume();
          const ch = e.key.toLowerCase();
          const ring = [...vis.slice(at + 1), ...vis.slice(0, at + 1)];
          const hit = ring.find((v) => v.label.toLowerCase().startsWith(ch));
          if (hit) go(hit);
        }
    }
  };

  const onCheck = (): void => {
    if (firstIssueId === null) return;
    const it = items.get(firstIssueId);
    if (!it) return;
    revealItem(it);
    focusItem(it);
    cb.onSelect(it.id);
  };

  tree.addEventListener('click', onTreeClick);
  tree.addEventListener('keydown', onKeyDown);
  tree.addEventListener('focusin', onFocusIn);
  checkBtn.addEventListener('click', onCheck);

  return {
    el: root,
    update,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      tree.removeEventListener('click', onTreeClick);
      tree.removeEventListener('keydown', onKeyDown);
      tree.removeEventListener('focusin', onFocusIn);
      checkBtn.removeEventListener('click', onCheck);
      root.remove();
      tree.replaceChildren();
      items.clear();
      collapsed.clear();
      order = [];
      lastDesign = null;
    },
  };
}
