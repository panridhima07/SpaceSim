// Small 2D pictures of catalogue parts for the palette cards. Each part is drawn from its
// real dimensions: a side view with the nose end up, or an end-on view for rings. Pure
// TypeScript, no DOM. Every path coordinate is clamped to the 48-unit box. Round bodies are
// shaded with plain overlapping paths (base fill, white highlight strip, black shadow
// strip): no defs, gradients, clips or ids, so many thumbs can share one page.
//
// Sizes: inside a family the drawn size follows the real size on a log scale between the
// smallest and largest catalogue part (so a long tube is longer and a wide one wider, and
// nothing collapses into a sliver); nose cones keep their true profile aspect. The svg root
// carries `data-len`, the drawn axial length in view units, for parts that have one.
// Material hint: the fill colour follows the part's density where it matches a catalogue
// material; shape, never colour alone, tells the families and variants apart.

import { noseConeProfile, transitionProfile } from '../render/parts/profile';
import type {
  BodyTube,
  Component,
  FinSet,
  InnerTube,
  MassComponent,
  MotorRef,
  NoseCone,
  Parachute,
  Ring,
  Transition,
} from '../types';
import type { PartPreset } from './parts';

const VIEW = 48;
const MARGIN = 4;
const MID = VIEW / 2;
/** Cubic Bezier handle length for a quarter ellipse. */
const KAPPA = 0.5523;
const FILL_OPACITY = '0.22';
/** Smallest text drawn, in view units. */
const MIN_FONT = 7;

const ACCENT = {
  nose: '#e2552f',
  decoupler: '#d9a426',
  tube: '#9aa3ad',
  transition: '#8a9099',
  fins: '#4da3ff',
  motor: '#d9803a',
  nozzle: '#e6dfcf',
  pod: '#c3c9d1',
  chute: '#f0622a',
  mass: '#9aa3ad',
  metal: '#7c8591',
  pcb: '#3fae5a',
  part: '#f5c542',
  ring: '#c9c5b8',
  wood: '#cfa972',
} as const;

/** Material hints by density: [centre kg/m^3, half width, colour]. */
const MATERIAL_COLORS: Array<[number, number, string]> = [
  [160, 70, '#ecd9a8'], // balsa
  [630, 25, '#a8763e'], // plywood
  [680, 25, '#c9a26b'], // cardboard
  [1050, 100, '#f2f2f2'], // plastic
  [1850, 160, '#6f9c8c'], // fibreglass
  [2700, 250, '#9aa3ad'], // aluminium
];

const WHITE = '#fff';
const BLACK = '#000';
const JOINT = ' stroke-width="0.8" stroke-opacity="0.7"';

type Pt = [number, number];
/** Half-width and height pairs, fore to aft, of a body of revolution seen from the side. */
type Prof = Array<[number, number]>;
/** A finished drawing, and its drawn axial length when it has one. */
interface Out {
  svg: string;
  len?: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/** A coordinate rounded to 2 decimals and kept inside the box. Non-finite values become 0. */
function num(v: number): string {
  if (!Number.isFinite(v)) return '0';
  return String(Math.round(clamp(v, 0, VIEW) * 100) / 100);
}

/** A strictly positive dimension, or the fallback. */
function pos(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : fallback;
}

/** A non-negative dimension, or 0. */
function nonneg(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0;
}

/** Log-scale map of v from [lo, hi] onto [a, b], clamped. */
function lmap(v: number, lo: number, hi: number, a: number, b: number): number {
  const t = clamp(Math.log(Math.max(v, 1e-9) / lo) / Math.log(hi / lo), 0, 1);
  return a + (b - a) * t;
}

/** Drawn width of a round part of outer diameter D metres (13.8 mm .. 105 mm -> 8 .. 26). */
function wmap(D: number): number {
  return lmap(D, 0.0138, 0.105, 8, 26);
}

/** Colour for a density that matches a catalogue material, else undefined. */
function materialColor(density: unknown): string | undefined {
  if (typeof density !== 'number' || !Number.isFinite(density) || density <= 0) return undefined;
  for (const [centre, half, col] of MATERIAL_COLORS) if (Math.abs(density - centre) <= half) return col;
  return undefined;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function pathD(pts: Pt[], closed = true): string {
  const body = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${num(x)} ${num(y)}`).join('');
  return closed ? `${body}Z` : body;
}

function rectD(x0: number, y0: number, x1: number, y1: number): string {
  return pathD([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
}

/** A full circle built from two arcs, so it can sit in one path with a hole. */
function circlePath(cx: number, cy: number, r: number): string {
  const R = num(r);
  return (
    `M${num(cx - r)} ${num(cy)}A${R} ${R} 0 1 0 ${num(cx + r)} ${num(cy)}` +
    `A${R} ${R} 0 1 0 ${num(cx - r)} ${num(cy)}Z`
  );
}

function fillShape(d: string, accent: string, opacity = FILL_OPACITY): string {
  return `<path d="${d}" fill="${accent}" fill-opacity="${opacity}"/>`;
}

function strokeOnly(d: string, extra = ''): string {
  return `<path d="${d}" fill="none"${extra}/>`;
}

/** A flat shading or highlight layer: no outline, drawn over a base fill. */
function overlay(d: string, color: string, opacity: string): string {
  return `<path d="${d}" fill="${color}" fill-opacity="${opacity}" stroke="none"/>`;
}

/** Small bold text in the lower right corner, for counts. Never smaller than MIN_FONT. */
function badge(text: string): string {
  return (
    `<text x="45" y="45.5" font-family="sans-serif" font-size="${MIN_FONT}" font-weight="700" ` +
    `text-anchor="end" fill="currentColor" stroke="none">${text}</text>`
  );
}

/** The part of a round body between two fractions (-1 = left edge, 1 = right edge) of its half-width. */
function band(prof: Prof, k0: number, k1: number, cx = MID): string {
  const a = prof.map(([h, y]): Pt => [cx + k0 * h, y]);
  const b = prof.map(([h, y]): Pt => [cx + k1 * h, y]).reverse();
  return pathD([...a, ...b]);
}

/** A round body shaded to read as a cylinder: base fill, left highlight strip, right shadow strip. */
function cylinder(prof: Prof, accent: string, base = '0.5', cx = MID): string {
  return (
    fillShape(band(prof, -1, 1, cx), accent, base) +
    overlay(band(prof, -0.7, -0.35, cx), WHITE, '0.3') +
    overlay(band(prof, 0.6, 1, cx), BLACK, '0.25')
  );
}

/** Half-width of a profile at height y. */
function hwAt(prof: Prof, y: number): number {
  for (let i = 1; i < prof.length; i++) {
    const [h0, y0] = prof[i - 1];
    const [h1, y1] = prof[i];
    if (y <= y1 || i === prof.length - 1) {
      const t = y1 > y0 ? clamp((y - y0) / (y1 - y0), 0, 1) : 1;
      return h0 + (h1 - h0) * t;
    }
  }
  return prof.length ? prof[0][0] : 0;
}

/** Thin joint lines across a round body at the given heights. */
function joints(prof: Prof, ys: number[]): string {
  const d = ys
    .map((y) => {
      const h = hwAt(prof, y);
      return `M${num(MID - h)} ${num(y)}H${num(MID + h)}`;
    })
    .join('');
  return strokeOnly(d, JOINT);
}

/** Dark elliptical open ends of a tube whose axis is vertical. */
function tubeEnds(cx: number, hw: number, yTop: number, yBottom: number): string {
  const ry = 1.2;
  const cap = (y: number): string =>
    `M${num(cx - hw)} ${num(y)}A${num(hw)} ${ry} 0 0 1 ${num(cx + hw)} ${num(y)}` +
    `A${num(hw)} ${ry} 0 0 1 ${num(cx - hw)} ${num(y)}Z`;
  return overlay(cap(yTop) + cap(yBottom), BLACK, '0.55');
}

/** Straight-sided profile of a part of drawn width w between two heights. */
function straight(w: number, top: number, bottom: number): Prof {
  return [[w / 2, top], [w / 2, bottom]];
}

// ---------------------------------------------------------------- nose cones

function noseSvg(c: NoseCone): Out {
  const L = pos(c.length, 0.1);
  const R = pos(c.baseRadius, 0.01);
  // Longer cones are drawn taller; the width follows the true aspect (kept readable).
  const h = lmap(L, 0.04, 0.26, 20, 40);
  const w = clamp((h * 2 * R) / L, 8, 28);
  const top = (VIEW - h) / 2;
  const sx = w / 2 / R;
  const prof: Prof = noseConeProfile({ ...c, length: L, baseRadius: R }, 10).map(
    ([s, r]): [number, number] => [nonneg(r) * sx, top + clamp(s / L, 0, 1) * h],
  );
  const g = clamp(h * 0.14, 1.5, 4);
  const joint = h > 10 ? joints(prof, [c.flipped ? top + g : top + h - g]) : '';
  return { svg: cylinder(prof, materialColor(c.density) ?? ACCENT.nose) + joint, len: h };
}

// ---------------------------------------------------------------- tubes

function tubeSvg(c: BodyTube): Out {
  const L = pos(c.length, 0.1);
  const w = wmap(2 * pos(c.outerRadius, 0.01));
  const hw = w / 2;
  const color = materialColor(c.density);
  if (!c.isDecoupler) {
    const h = lmap(L, 0.1, 0.5, 12, 40);
    const top = (VIEW - h) / 2;
    const prof = straight(w, top, top + h);
    const j = clamp(h * 0.1, 1.8, 3);
    return {
      svg: cylinder(prof, color ?? ACCENT.tube) + (h > 10 ? joints(prof, [top + j, top + h - j]) : ''),
      len: h,
    };
  }
  // A short collar, a little wider than a tube, cut by a dashed seam with bolts and two
  // arrows showing the stages leaving each other.
  const h = lmap(L, 0.02, 0.05, 9, 14);
  const top = (VIEW - h) / 2;
  const mid = MID;
  const wide = hw + 1.5;
  const off = Math.min(3, h * 0.25);
  const seam = strokeOnly(
    `M${num(MID - wide)} ${num(mid)}H${num(MID + wide)}`,
    ' stroke-width="1" stroke-dasharray="2 1.5"',
  );
  const bolts =
    `<path d="${circlePath(MID - hw * 0.5, mid - off, 0.9)}${circlePath(MID + hw * 0.5, mid + off, 0.9)}" ` +
    `fill="currentColor" stroke="none"/>`;
  const ax = MID + wide + 4;
  const arrows = fillShape(
    pathD([[ax, mid - 3], [ax - 2.2, mid - 0.8], [ax + 2.2, mid - 0.8]]) +
      pathD([[ax, mid + 3], [ax - 2.2, mid + 0.8], [ax + 2.2, mid + 0.8]]),
    'currentColor',
    '0.8',
  );
  return {
    svg:
      cylinder(straight(2 * wide, top, top + h), color ?? ACCENT.decoupler, '0.55') + seam + bolts + arrows,
    len: h,
  };
}

function couplerSvg(c: Ring): Out {
  const L = pos(c.length, 0.03);
  const w = wmap(2 * pos(c.outerRadius, 0.01));
  const hw = w / 2;
  const h = lmap(L, 0.02, 0.12, 16, 30);
  const top = (VIEW - h) / 2;
  const bottom = top + h;
  const ghostHw = hw + 2.5;
  // The two airframe tubes it joins, dashed, with the sleeve spanning the seam.
  const ghost = strokeOnly(
    rectD(MID - ghostHw, top - 6, MID + ghostHw, MID - 0.8) + rectD(MID - ghostHw, MID + 0.8, MID + ghostHw, bottom + 6),
    ' stroke-width="0.8" stroke-dasharray="2 1.5"',
  );
  return {
    svg:
      ghost +
      cylinder(straight(w, top, bottom), materialColor(c.density) ?? ACCENT.ring, '0.6') +
      strokeOnly(`M${num(MID - hw)} ${MID}H${num(MID + hw)}`, JOINT),
    len: h,
  };
}

function transitionSvg(c: Transition): Out {
  const L = pos(c.length, 0.03);
  let rf = nonneg(c.foreRadius);
  let ra = nonneg(c.aftRadius);
  if (rf + ra <= 0) {
    rf = 0.01;
    ra = 0.01;
  }
  const wf = rf > 0 ? wmap(2 * rf) : 4;
  const wa = ra > 0 ? wmap(2 * ra) : 4;
  const h = lmap(L, 0.03, 0.07, 14, 28);
  const stub = 5;
  const top = (VIEW - h) / 2;
  const bottom = top + h;
  let prof: Prof = [[wf / 2, top], [wa / 2, bottom]];
  if (c.shape && c.shape !== 'conical' && Math.abs(rf - ra) > 1e-9) {
    const dr = ra - rf;
    prof = transitionProfile({ ...c, length: L, foreRadius: rf, aftRadius: ra }, 8).map(
      ([s, r]): [number, number] => [wf / 2 + ((r - rf) / dr) * (wa / 2 - wf / 2), top + clamp(s / L, 0, 1) * h],
    );
  }
  // Faint stubs of the tubes it joins show which way it opens: boat tail narrows aft.
  const stubs = fillShape(
    rectD(MID - wf / 2, top - stub, MID + wf / 2, top) + rectD(MID - wa / 2, bottom, MID + wa / 2, bottom + stub),
    'currentColor',
    '0.14',
  );
  const j = clamp(h * 0.1, 1.8, 3);
  return {
    svg: stubs + cylinder(prof, materialColor(c.density) ?? ACCENT.transition) + (h > 10 ? joints(prof, [top + j, bottom - j]) : ''),
    len: h,
  };
}

// ---------------------------------------------------------------- fins

function finsSvg(c: FinSet): Out {
  // One fin planform beside a strip of body tube, scaled so a big fin set is bigger than a
  // small one but a small one still fills enough of the card to be read.
  const root = pos(c.rootChord, pos(c.length, 0.05));
  const span = pos(c.span, 0.03);
  const tip = nonneg(c.tipChord);
  const sweep = nonneg(c.sweepLength);
  let pts: Pt[] | null = null;
  if (c.finShape === 'freeform' && Array.isArray(c.points)) {
    const ok = c.points.filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
    if (ok.length >= 3) pts = ok.map((p): Pt => [Math.max(0, p[0]), Math.max(0, p[1])]);
  }
  let E = Math.max(root, sweep + tip);
  let S = span;
  if (pts) {
    E = Math.max(1e-6, ...pts.map((p) => p[0]));
    S = Math.max(1e-6, ...pts.map((p) => p[1]));
  }
  const k = 250 * Math.pow(0.14 / Math.max(E, 1.4 * S), 0.4);
  const ky = Math.min(32 / E, Math.max(k, 8 / E));
  const kx = Math.min(24 / S, Math.max(k, 6 / S));
  const STRIP = 6;
  const spanW = S * kx;
  const fh = E * ky;
  const x0 = MID - (STRIP + spanW) / 2;
  const xr = x0 + STRIP;
  const top = MARGIN + (32 - fh) / 2;
  const rootBottom = top + root * ky;

  let fin: string;
  if (pts) {
    fin = pathD(pts.map(([a, r]): Pt => [xr + r * kx, top + a * ky]));
  } else if (c.finShape === 'elliptical') {
    const hh = (rootBottom - top) / 2;
    const mid = top + hh;
    const xt = xr + spanW;
    const a = spanW * KAPPA;
    fin =
      `M${num(xr)} ${num(top)}` +
      `C${num(xr + a)} ${num(top)} ${num(xt)} ${num(mid - hh * KAPPA)} ${num(xt)} ${num(mid)}` +
      `C${num(xt)} ${num(mid + hh * KAPPA)} ${num(xr + a)} ${num(rootBottom)} ${num(xr)} ${num(rootBottom)}Z`;
  } else {
    fin = pathD([
      [xr, top],
      [xr + spanW, top + sweep * ky],
      [xr + spanW, top + (sweep + tip) * ky],
      [xr, rootBottom],
    ]);
  }
  const strip = rectD(x0, MARGIN, xr, VIEW - MARGIN);
  const count = Math.round(nonneg(c.count));
  return {
    svg:
      fillShape(strip, ACCENT.tube, '0.25') +
      fillShape(fin, materialColor(c.density) ?? ACCENT.fins, '0.6') +
      strokeOnly(`M${num(xr)} ${num(top)}V${num(top + fh)}`, ' stroke-width="1.2"') +
      (count >= 1 ? badge(`x${count}`) : ''),
    len: fh,
  };
}

// ---------------------------------------------------------------- motors, mounts, boosters

function motorSvg(m: MotorRef, c: InnerTube): Out {
  const Lm = pos(m.length, pos(c.length, 0.07));
  const D = pos(m.diameter, 2 * pos(c.outerRadius, 0.01));
  const n = Array.isArray(c.cluster) && c.cluster.length >= 2 ? c.cluster.length : 1;
  const shown = Math.min(n, 3);
  const h = Math.min(lmap(Lm, 0.06, 0.45, 20, 38), n > 1 ? 32 : 38);
  const w0 = wmap(D) * 0.75;
  const w = shown > 1 ? clamp(w0 * 0.7, 7.5, 10) : Math.max(7, w0);
  const gap = 2;
  const total = shown * w + (shown - 1) * gap;
  const top = n > 1 ? MARGIN : (VIEW - h) / 2;
  const bottom = top + h;
  const nozzleH = Math.min(4, h * 0.15);
  const caseBottom = bottom - nozzleH;
  // The mount tube behind the motor(s).
  let out = fillShape(
    rectD(MID - total / 2 - 2, top, MID + total / 2 + 2, caseBottom - 0.5),
    materialColor(c.density) ?? ACCENT.tube,
    '0.3',
  );
  // Only a single capital letter from the designation is ever printed (the motor class).
  const first = String(m.designation ?? '').charAt(0);
  const letter = /^[A-Z]$/.test(first) ? first : '';
  for (let i = 0; i < shown; i++) {
    const cx = MID - total / 2 + w / 2 + i * (w + gap);
    const hw = w / 2;
    out += cylinder(straight(w, top + 1, caseBottom), ACCENT.motor, '0.55', cx);
    const t = w * 0.12;
    const yt = bottom - nozzleH * 0.6;
    out +=
      fillShape(
        pathD([[cx - w * 0.4, caseBottom], [cx + w * 0.4, caseBottom], [cx + w * 0.2, bottom], [cx - w * 0.2, bottom]]),
        ACCENT.nozzle,
        '0.6',
      ) + overlay(rectD(cx - t, yt, cx + t, bottom), BLACK, '0.55');
    // The letter goes on the middle (or first) motor.
    if (letter && i === Math.floor((shown - 1) / 2)) {
      const cy = (top + 1 + caseBottom) / 2;
      const hb = Math.min(4.8, (caseBottom - top - 1) / 2);
      out +=
        overlay(rectD(cx - hw, cy - hb, cx + hw, cy + hb), BLACK, '0.4') +
        `<text x="${num(cx)}" y="${num(cy + 2.5)}" font-family="sans-serif" font-size="${MIN_FONT}" ` +
        `font-weight="700" text-anchor="middle" fill="currentColor" stroke="none">${letter}</text>`;
    }
  }
  if (n > 1) out += badge(`x${n}`);
  return { svg: out, len: h };
}

function podsSvg(c: InnerTube): Out {
  const outer = pos(c.outerRadius, 0.0094);
  const off = pos(c.radialOffset, 2 * outer);
  const count = Math.max(2, Math.round(pos(c.radialCount, 2)));
  const h = Math.min(lmap(pos(c.length, 0.1), 0.08, 0.3, 22, 36), 34);
  const top = MARGIN;
  const pr = Math.max(2, wmap(2 * outer) * 0.35);
  const dx = pr * clamp(off / outer, 1.2, 3);
  const tipH = Math.min(h * 0.25, pr * 2);
  const bot = top + h - Math.min(2.5, h * 0.1);
  const yt = top + tipH;
  const bottom = top + h;
  let body = '';
  let tips = '';
  let hl = '';
  let sh = '';
  let stubs = '';
  for (const pc of [MID - dx, MID + dx]) {
    body += pathD([[pc - pr, yt], [pc, top], [pc + pr, yt], [pc + pr, bot], [pc - pr, bot]]);
    tips += pathD([[pc - pr, yt], [pc, top], [pc + pr, yt]]);
    hl += rectD(pc - 0.7 * pr, yt, pc - 0.35 * pr, bot);
    sh += rectD(pc + 0.6 * pr, yt, pc + pr, bot);
    stubs += pathD([[pc - 0.55 * pr, bot], [pc + 0.55 * pr, bot], [pc + 0.4 * pr, bottom], [pc - 0.4 * pr, bottom]]);
  }
  // The core airframe between the boosters, faint and dashed.
  const core = strokeOnly(rectD(MID - dx * 0.45, top, MID + dx * 0.45, bottom), ' stroke-width="0.8" stroke-dasharray="2 1.5"');
  return {
    svg:
      core +
      fillShape(body, ACCENT.pod, '0.5') +
      overlay(tips, ACCENT.nose, '0.85') +
      overlay(hl, WHITE, '0.3') +
      overlay(sh, BLACK, '0.25') +
      fillShape(stubs, ACCENT.nozzle, '0.7') +
      badge(`x${count}`),
    len: h,
  };
}

/** An inner tube with no motor: a thin-walled sleeve with its dark open ends showing. */
function sleeveSvg(c: InnerTube): Out {
  const w = wmap(2 * pos(c.outerRadius, 0.01));
  const h = lmap(pos(c.length, 0.1), 0.05, 0.45, 12, 40);
  const top = (VIEW - h) / 2;
  return {
    svg:
      cylinder(straight(w, top, top + h), materialColor(c.density) ?? ACCENT.tube) + tubeEnds(MID, w / 2, top, top + h),
    len: h,
  };
}

// ---------------------------------------------------------------- recovery

/** Shroud lines from the canopy rim to the payload dot. */
function shrouds(xs: number[], base: number, apex: number): string {
  return (
    strokeOnly(xs.map((x) => `M${num(x)} ${num(base)}L${num(MID)} ${num(apex)}`).join(''), ' stroke-width="0.7"') +
    `<path d="${circlePath(MID, apex, 1.2)}" fill="currentColor" stroke="none"/>`
  );
}

function streamerSvg(c: Parachute, name: string): Out {
  // "3 x 75 cm" gives width and length; otherwise estimate from the equivalent diameter.
  const m = /(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)/i.exec(name);
  const d = pos(c.diameter, 0.17);
  const wcm = m ? Number(m[1]) : (d * 280) / 12;
  const lcm = m ? Number(m[2]) : d * 280;
  const hl = lmap(lcm, 30, 100, 22, 38);
  const hw0 = lmap(wcm, 2.5, 10, 1.6, 4);
  const top = (VIEW - hl) / 2;
  const n = 12;
  const left: Pt[] = [];
  const right: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const x = MID + 3.5 * Math.sin(u * Math.PI * 3);
    const hw = hw0 * (1 + 0.6 * u); // the ribbon flares toward its tail
    left.push([x - hw, top + hl * u]);
    right.push([x + hw, top + hl * u]);
  }
  // Folds of two segments each, alternately lit and shaded.
  let light = '';
  let dark = '';
  for (let i = 0; i < n; i += 2) {
    const fold = pathD([left[i], left[i + 1], left[i + 2], right[i + 2], right[i + 1], right[i]]);
    if (i % 4 === 0) light += fold;
    else dark += fold;
  }
  return {
    svg:
      fillShape(pathD([...left, ...[...right].reverse()]), ACCENT.chute, '0.5') +
      overlay(light, WHITE, '0.3') +
      overlay(dark, BLACK, '0.25'),
    len: hl,
  };
}

function drogueSvg(d: number): Out {
  // A drogue is a small, pointed, ribbed cone: nothing like a round dome.
  const hw = lmap(d, 0.18, 1.8, 5, 10);
  const top = 6;
  const base = top + hw * 2.6;
  const cone = pathD([[MID - hw, base], [MID, top], [MID + hw, base]]);
  const ribs = strokeOnly(
    [0.4, 0.7]
      .map((t) => {
        const y = top + (base - top) * t;
        const h = hw * t;
        return `M${num(MID - h)} ${num(y)}H${num(MID + h)}`;
      })
      .join(''),
    ' stroke-width="0.9"',
  );
  return {
    svg:
      fillShape(cone, ACCENT.chute, '0.5') +
      overlay(pathD([[MID - hw * 0.6, base - 1], [MID, top], [MID - hw * 0.2, base - 1]]), WHITE, '0.25') +
      ribs +
      shrouds([MID - hw, MID, MID + hw], base, 43),
    len: base - top,
  };
}

function chuteSvg(c: Parachute, label: string): Out {
  const nm = `${label} ${String(c.name ?? '')}`;
  if (/streamer/i.test(nm)) return streamerSvg(c, nm);
  const d = pos(c.diameter, 0.3);
  if (/drogue/i.test(nm)) return drogueSvg(d);
  // 0.18 m is the smallest canopy in the catalogue, 1.8 m the largest.
  const cw = lmap(d, 0.18, 1.8, 14, 38);
  const hw = cw / 2;
  const top = 6;
  const domeH = cw * 0.55;
  const base = top + domeH;
  const apex = 43;
  const canopy =
    `M${num(MID - hw)} ${num(base)}` +
    `C${num(MID - hw)} ${num(top + domeH * 0.25)} ${num(MID - hw * 0.45)} ${num(top)} ${num(MID)} ${num(top)}` +
    `C${num(MID + hw * 0.45)} ${num(top)} ${num(MID + hw)} ${num(top + domeH * 0.25)} ${num(MID + hw)} ${num(base)}Z`;
  // Four gores between five meridians, alternately lit and shaded.
  const ks = [-1, -0.5, 0, 0.5, 1];
  const ctl = (k: number): string => `${num(MID + hw * k * 0.85)} ${num(top + domeH * 0.1)}`;
  let light = '';
  let dark = '';
  for (let i = 0; i < 4; i++) {
    const gore =
      `M${num(MID + hw * ks[i])} ${num(base)}Q${ctl(ks[i])} ${num(MID)} ${num(top)}` +
      `Q${ctl(ks[i + 1])} ${num(MID + hw * ks[i + 1])} ${num(base)}Z`;
    if (i % 2 === 0) light += gore;
    else dark += gore;
  }
  // A main chute that opens low (by altitude) gets a vent hole at the crown.
  const vent = c.deployEvent === 'altitude' ? strokeOnly(circlePath(MID, top + 2.2, 1.2), ' stroke-width="0.9"') : '';
  return {
    svg:
      fillShape(canopy, ACCENT.chute, '0.5') +
      overlay(light, WHITE, '0.25') +
      overlay(dark, BLACK, '0.2') +
      vent +
      shrouds(ks.map((k) => MID + hw * k), base, apex),
    len: apex - top,
  };
}

// ---------------------------------------------------------------- mass items

function cameraIcon(): string {
  const body = pathD([[8, 15], [40, 15], [40, 35], [8, 35]]) + pathD([[17, 11], [27, 11], [27, 15], [17, 15]]);
  return (
    fillShape(body, ACCENT.mass, '0.45') +
    fillShape(circlePath(MID, 25, 7), ACCENT.mass, '0.7') +
    overlay(circlePath(MID, 25, 4.2), '#0a1020', '0.9') +
    overlay(circlePath(MID - 1.6, 23.4, 1.1), WHITE, '0.8') +
    overlay(rectD(31, 12.5, 36, 15), ACCENT.nose, '0.9')
  );
}

function boardIcon(): string {
  const board = fillShape(rectD(14, 14, 34, 34), ACCENT.pcb, '0.6');
  const chip = overlay(rectD(20, 20, 28, 28), BLACK, '0.75');
  const part = overlay(rectD(16, 16, 19, 19), ACCENT.part, '0.95');
  const pins = [19, 24, 29]
    .map((p) => `M${p} 14V10M${p} 34V38M14 ${p}H10M34 ${p}H38`)
    .join('');
  return board + chip + part + strokeOnly(pins, ' stroke-width="1"');
}

function altimeterIcon(): string {
  // A small narrow board with a screw terminal block at the bottom and a buzzer disc.
  return (
    fillShape(rectD(16, 8, 32, 40), ACCENT.pcb, '0.6') +
    overlay(rectD(18, 31, 30, 38), BLACK, '0.7') +
    overlay(circlePath(21, 34.5, 1.4) + circlePath(27, 34.5, 1.4), WHITE, '0.8') +
    overlay(circlePath(24, 18, 5), ACCENT.part, '0.9') +
    strokeOnly(circlePath(24, 18, 2), ' stroke-width="0.9"')
  );
}

function gpsIcon(): string {
  const arcs = strokeOnly('M15 14A13 13 0 0 1 33 14M19 18A7 7 0 0 1 29 18', ' stroke-width="1.2"');
  return (
    arcs +
    fillShape(rectD(11, 22, 37, 41), ACCENT.pcb, '0.6') +
    overlay(rectD(16, 25, 32, 38), ACCENT.part, '0.85') +
    strokeOnly(rectD(16, 25, 32, 38), ' stroke-width="0.8"')
  );
}

function battery9vIcon(): string {
  return (
    fillShape(rectD(14, 14, 34, 42), ACCENT.mass, '0.55') +
    overlay(rectD(14, 14, 34, 20), ACCENT.part, '0.8') +
    fillShape(circlePath(19, 10.5, 2.6) + circlePath(29, 10.5, 2.6), ACCENT.metal, '0.8') +
    strokeOnly('M17 29H21M19 27V31M27 29H31', ' stroke-width="1.2"')
  );
}

function batteryLipoIcon(): string {
  return (
    fillShape(rectD(8, 16, 36, 36), ACCENT.mass, '0.55') +
    overlay(rectD(8, 16, 14, 36), ACCENT.part, '0.7') +
    strokeOnly('M36 22H42M36 30H42', ' stroke-width="1.4"') +
    fillShape(rectD(40, 19, 44, 33), ACCENT.metal, '0.8') +
    strokeOnly('M21 26H27M24 23V29', ' stroke-width="1.2"')
  );
}

function eggIcon(): string {
  return (
    fillShape(
      'M24 7C33 7 38 20 38 28C38 36 32 41 24 41C16 41 10 36 10 28C10 20 15 7 24 7Z',
      '#f2ead7',
      '0.7',
    ) + strokeOnly('M16 26C16 20 19 14 22 12', ' stroke-width="1.2" stroke-opacity="0.6"')
  );
}

function bayIcon(): string {
  // A payload bay: a short section of airframe with a hatch window and two screws.
  const prof = straight(26, 8, 40);
  return (
    cylinder(prof, ACCENT.tube, '0.5') +
    overlay(rectD(17, 16, 31, 32), BLACK, '0.5') +
    strokeOnly(rectD(17, 16, 31, 32), ' stroke-width="1"') +
    `<path d="${circlePath(19.5, 12, 0.9)}${circlePath(28.5, 12, 0.9)}${circlePath(19.5, 36, 0.9)}${circlePath(28.5, 36, 0.9)}" fill="currentColor" stroke="none"/>`
  );
}

function weightIcon(): string {
  // Balance weight: a darker metal trapezoid with a handle loop.
  return (
    cylinder([[6, 20], [12, 40]], ACCENT.metal, '0.8') +
    strokeOnly(`M${num(MID - 4)} 20V15C${num(MID - 4)} 10 ${num(MID + 4)} 10 ${num(MID + 4)} 15V20`)
  );
}

function massSvg(c: MassComponent, label: string): Out {
  const nm = `${label} ${String(c.name ?? '')}`;
  let icon: string;
  if (/egg/i.test(nm)) icon = eggIcon();
  else if (/camera/i.test(nm)) icon = cameraIcon();
  else if (/gps/i.test(nm)) icon = gpsIcon();
  else if (/lipo/i.test(nm)) icon = batteryLipoIcon();
  else if (/batter|9 ?v\b/i.test(nm)) icon = battery9vIcon();
  else if (/altimeter/i.test(nm)) icon = altimeterIcon();
  else if (/computer|avionics/i.test(nm)) icon = boardIcon();
  else if (/payload bay|\bbay\b/i.test(nm)) icon = bayIcon();
  else icon = weightIcon();
  // Heavier items are drawn a little larger.
  const s = lmap(pos(c.mass, 0.03), 0.01, 0.15, 0.74, 1);
  const t = Math.round(MID * (1 - s) * 100) / 100;
  const sc = Math.round(s * 100) / 100;
  return { svg: `<g transform="matrix(${sc} 0 0 ${sc} ${t} ${t})">${icon}</g>` };
}

// ---------------------------------------------------------------- rings and external hardware

/** A launch lug: a short tube standing off the body wall on a web, open ends showing. */
function lugSvg(c: Ring): Out {
  const hw = clamp(pos(2 * c.outerRadius, 0.004) * 750, 3, 6);
  const h = lmap(pos(c.length, 0.03), 0.02, 0.06, 16, 32);
  const top = (VIEW - h) / 2;
  const wall = 16;
  const cx = wall + 4 + hw;
  const web = fillShape(rectD(wall, top, wall + 4.5, top + h), ACCENT.tube, '0.4');
  return {
    svg:
      fillShape(rectD(wall - 6, MARGIN, wall, VIEW - MARGIN), ACCENT.tube, '0.25') +
      web +
      cylinder(straight(2 * hw, top, top + h), materialColor(c.density) ?? ACCENT.ring, '0.5', cx) +
      tubeEnds(cx, hw, top, top + h) +
      strokeOnly(`M${wall} ${MARGIN}V${VIEW - MARGIN}`, ' stroke-width="1.2"') +
      (nonneg(c.instanceCount) > 1 ? badge(`x${Math.round(nonneg(c.instanceCount))}`) : ''),
    len: h,
  };
}

/** A rail button seen from the side: flange on the wall, neck, round head. */
function railButtonSvg(c: Ring): Out {
  const s = lmap(pos(c.outerRadius, 0.005), 0.004, 0.0075, 0.8, 1.25);
  const hh = 7 * s;
  const neck = 2.3 * s;
  const wall = 14;
  const c0 = MID;
  const head = pathD([
    [wall + 14, c0 - hh * 0.85], [wall + 15.5, c0 - hh], [wall + 22, c0 - hh], [wall + 24, c0 - hh * 0.85],
    [wall + 24, c0 + hh * 0.85], [wall + 22, c0 + hh], [wall + 15.5, c0 + hh], [wall + 14, c0 + hh * 0.85],
  ]);
  const color = materialColor(c.density) ?? ACCENT.ring;
  return {
    svg:
      fillShape(rectD(wall - 7, MARGIN, wall, VIEW - MARGIN), ACCENT.tube, '0.25') +
      fillShape(rectD(wall, c0 - hh * 0.8, wall + 4, c0 + hh * 0.8), color, '0.6') +
      fillShape(rectD(wall + 4, c0 - neck, wall + 14, c0 + neck), color, '0.6') +
      fillShape(head, color, '0.7') +
      overlay(rectD(wall + 16, c0 - hh, wall + 18.5, c0 + hh), WHITE, '0.35') +
      strokeOnly(`M${wall} ${MARGIN}V${VIEW - MARGIN}`, ' stroke-width="1.2"') +
      (nonneg(c.instanceCount) > 1 ? badge(`x${Math.round(nonneg(c.instanceCount))}`) : ''),
  };
}

/** An end-on disc: a solid bulkhead, or a ring with a hole of the true proportion. */
function discSvg(c: Ring, kind: 'ring' | 'block'): Out {
  const Ro = pos(c.outerRadius, 0.01);
  const Ri = clamp(nonneg(c.innerRadius), 0, Ro);
  const color = materialColor(c.density) ?? ACCENT.wood;
  const R = kind === 'block' ? lmap(Ro, 0.008, 0.05, 9, 15) : lmap(Ro, 0.008, 0.05, 11, 20);
  // An engine block is shown with a heavy wall, whatever its true thin lip.
  const ratio = kind === 'block' ? Math.min(Ri / Ro, 0.74) : Ri / Ro;
  const r = ratio * R;
  const rimR = R - Math.min(2.2, Math.max(0, R - r) / 3);
  const rim = strokeOnly(circlePath(MID, MID, rimR), ' stroke="#000" stroke-opacity="0.45" stroke-width="1"');
  if (r < 0.5) {
    // Solid bulkhead with a small eyebolt ring in the centre.
    return {
      svg: fillShape(circlePath(MID, MID, R), color, '0.6') + rim + strokeOnly(circlePath(MID, MID, 2.6), ' stroke-width="1.2"'),
    };
  }
  const annulus =
    `<path d="${circlePath(MID, MID, R)}${circlePath(MID, MID, r)}" fill="${color}" ` +
    `fill-opacity="0.6" fill-rule="evenodd"/>`;
  if (kind === 'block') {
    // Dashed circle where the motor casing stops against it.
    return {
      svg: annulus + rim + strokeOnly(circlePath(MID, MID, r * 0.6), ' stroke-width="1" stroke-dasharray="2 1.5"'),
    };
  }
  return { svg: annulus + rim };
}

function ringSvg(c: Ring): Out {
  if (c.external) return c.ringType === 'railbutton' ? railButtonSvg(c) : lugSvg(c);
  if (c.ringType === 'tubecoupler') return couplerSvg(c);
  if (c.ringType === 'engineblock') return discSvg(c, 'block');
  return discSvg(c, 'ring');
}

// ---------------------------------------------------------------- entry

function draw(c: Component, label: string): Out {
  switch (c.kind) {
    case 'nosecone':
      return noseSvg(c);
    case 'bodytube':
      return tubeSvg(c);
    case 'transition':
      return transitionSvg(c);
    case 'finset':
      return finsSvg(c);
    case 'innertube':
      if (c.motor) return motorSvg(c.motor, c);
      if ((c.radialCount ?? 0) >= 2) return podsSvg(c);
      return sleeveSvg(c);
    case 'parachute':
      return chuteSvg(c, label);
    case 'mass':
      return massSvg(c, label);
    case 'ring':
      return ringSvg(c);
    default:
      return { svg: strokeOnly('M8 8H40V40H8Z', ' stroke-dasharray="2 2"') };
  }
}

/**
 * A complete `<svg viewBox="0 0 48 48" ...>` string picturing this catalogue part.
 * Side view with the nose end up (rings are drawn end-on). Stroke is currentColor. The
 * root has role="img" and the preset label as its accessible name, and `data-len` (drawn
 * axial length in view units) when the part has a length.
 */
export function partThumbSvg(preset: PartPreset, size = 40): string {
  const px = Number.isFinite(size) && size > 0 ? round1(size) : 40;
  const label = String(preset.label ?? '');
  let out: Out;
  try {
    out = draw(preset.create(), label);
  } catch {
    out = { svg: strokeOnly('M8 8H40V40H8Z', ' stroke-dasharray="2 2"') };
  }
  const len = out.len !== undefined && Number.isFinite(out.len) ? ` data-len="${Math.round(out.len * 100) / 100}"` : '';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="${px}" height="${px}" ` +
    `fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" ` +
    `stroke-linecap="round" role="img" aria-label="${esc(label)}"${len}>${out.svg}</svg>`
  );
}
