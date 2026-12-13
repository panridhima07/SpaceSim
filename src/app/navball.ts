// The attitude ball for hand-flying: a round window onto the sky and ground as the nose sees
// them. The horizon tilts with roll and slides with pitch; a fixed marker in the middle is the
// nose; a ring round the edge turns with the compass heading; prograde (a disc) and retrograde
// (a crossed diamond) show where the velocity points. Drawn on a 2D canvas, redrawn only when
// something moves by more than a fifth of a degree.

import { wrap180, wrap360, type NavballAttitude, type NavballMarker } from './navballMath';

export type { NavballAttitude, NavballMarker } from './navballMath';

export interface Navball {
  el: HTMLElement;
  update(a: NavballAttitude): void;
  dispose(): void;
}

const SIZE = 132;
const SIZE_PHONE = 96;
const PHONE_WIDTH = 480;
/** Degrees of pitch from the middle to the rim. */
const PITCH_SPAN = 70;
const REDRAW_DEG = 0.2;
const LABEL_EVERY_MS = 1000;

const SKY = '#1b3550', SKY_LOW = '#2c5373';
const GROUND = '#4d3623', GROUND_LOW = '#2e2016';
const ACCENT = '#f5a65b';
const RETRO = '#7fd3e6';
const INK = 'rgba(255, 255, 255, 0.82)';
const MONO = "ui-monospace, Menlo, Consolas, monospace";

const pad3 = (n: number): string => String(Math.round(wrap360(n)) % 360).padStart(3, '0');

export function readoutText(a: NavballAttitude): string {
  return `Pitch ${Math.round(a.pitchDeg)}°  Hdg ${pad3(a.headingDeg)}°`;
}

const moved = (a: number, b: number): boolean => Math.abs(a - b) > REDRAW_DEG;
const movedAngle = (a: number, b: number): boolean => Math.abs(wrap180(a - b)) > REDRAW_DEG;
function markerMoved(a: NavballMarker | null, b: NavballMarker | null): boolean {
  if (!a || !b) return a !== b;
  return moved(a.pitchDeg, b.pitchDeg) || movedAngle(a.headingDeg, b.headingDeg);
}
function differs(a: NavballAttitude, b: NavballAttitude): boolean {
  return moved(a.pitchDeg, b.pitchDeg) || movedAngle(a.headingDeg, b.headingDeg) || movedAngle(a.rollDeg, b.rollDeg)
    || markerMoved(a.prograde, b.prograde) || markerMoved(a.retrograde, b.retrograde);
}

export function createNavball(): Navball {
  const el = document.createElement('div');
  el.className = 'sfb-navball';
  const canvas = document.createElement('canvas');
  canvas.className = 'sfb-navball-canvas';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Attitude ball');
  const readout = document.createElement('div');
  readout.className = 'sfb-navball-readout';
  readout.setAttribute('aria-hidden', 'true');
  readout.textContent = 'Pitch --°  Hdg ---°';
  el.append(canvas, readout);

  let ctx: CanvasRenderingContext2D | null = null;
  try {
    // jsdom has no canvas and complains when asked for one; nothing to draw there.
    ctx = typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent) ? null : canvas.getContext('2d');
  } catch {
    ctx = null;
  }

  let shown: NavballAttitude | null = null;
  let drawnSize = 0;
  let drawnDpr = 0;
  let lastLabelAt = -Infinity;
  let lastLabel = '';
  let disposed = false;

  const sizeNow = (): number => (typeof window !== 'undefined' && window.innerWidth <= PHONE_WIDTH ? SIZE_PHONE : SIZE);

  /** Where a direction sits on the ball, in pixels from the nose marker, in the horizon's own (rolled) frame. */
  const place = (m: NavballMarker, a: NavballAttitude, k: number): { x: number; y: number } => {
    const dh = wrap180(m.headingDeg - a.headingDeg);
    const x = dh * k * Math.cos((m.pitchDeg * Math.PI) / 180);
    const y = -(m.pitchDeg - a.pitchDeg) * k;
    return { x, y };
  };

  function draw(a: NavballAttitude, size: number, dpr: number): void {
    if (!ctx) return;
    const c = ctx;
    const R = size / 2 - 2;
    const k = R / PITCH_SPAN;
    const roll = (a.rollDeg * Math.PI) / 180;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, size, size);
    c.save();
    c.translate(size / 2, size / 2);

    // Window.
    c.beginPath();
    c.arc(0, 0, R, 0, Math.PI * 2);
    c.clip();

    // Sky and ground, split by the horizon: slides down as the nose rises, tilts against roll.
    c.save();
    c.rotate(-roll);
    const hy = a.pitchDeg * k;
    const sky = c.createLinearGradient(0, hy - R * 2, 0, hy);
    sky.addColorStop(0, SKY);
    sky.addColorStop(1, SKY_LOW);
    c.fillStyle = sky;
    c.fillRect(-R * 3, hy - R * 3, R * 6, R * 3);
    const ground = c.createLinearGradient(0, hy, 0, hy + R * 2);
    ground.addColorStop(0, GROUND);
    ground.addColorStop(1, GROUND_LOW);
    c.fillStyle = ground;
    c.fillRect(-R * 3, hy, R * 6, R * 3);
    c.strokeStyle = INK;
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(-R * 3, hy);
    c.lineTo(R * 3, hy);
    c.stroke();

    // Pitch ladder every 30 degrees.
    c.lineWidth = 1;
    c.fillStyle = INK;
    c.font = `600 ${Math.max(8, Math.round(size / 15))}px ${MONO}`;
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    for (const p of [-60, -30, 30, 60]) {
      const y = hy - p * k;
      const half = R * 0.28;
      c.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      c.beginPath();
      c.moveTo(-half, y);
      c.lineTo(half, y);
      c.stroke();
      c.fillText(String(Math.abs(p)), half + 3, y);
    }

    // Velocity markers ride with the horizon frame.
    const drawMarker = (m: NavballMarker | null, kind: 'pro' | 'retro'): void => {
      if (!m) return;
      const pos = place(m, a, k);
      const d = Math.hypot(pos.x, pos.y);
      const edge = R - 7;
      const rim = d > edge;
      const x = rim ? (pos.x / d) * edge : pos.x;
      const y = rim ? (pos.y / d) * edge : pos.y;
      c.save();
      c.translate(x, y);
      c.rotate(roll); // undo the horizon frame's tilt: markers keep their shape upright
      c.globalAlpha = rim ? 0.55 : 1;
      c.lineWidth = 2;
      if (kind === 'pro') {
        c.strokeStyle = ACCENT;
        c.fillStyle = ACCENT;
        c.beginPath();
        c.arc(0, 0, 5.5, 0, Math.PI * 2);
        c.stroke();
        c.beginPath();
        c.arc(0, 0, 1.8, 0, Math.PI * 2);
        c.fill();
        c.beginPath();
        c.moveTo(0, -5.5); c.lineTo(0, -9);
        c.moveTo(-5.5, 0); c.lineTo(-9, 0);
        c.moveTo(5.5, 0); c.lineTo(9, 0);
        c.stroke();
      } else {
        c.strokeStyle = RETRO;
        c.beginPath();
        c.moveTo(0, -7); c.lineTo(7, 0); c.lineTo(0, 7); c.lineTo(-7, 0); c.closePath();
        c.stroke();
        c.beginPath();
        c.moveTo(-3.2, -3.2); c.lineTo(3.2, 3.2);
        c.moveTo(3.2, -3.2); c.lineTo(-3.2, 3.2);
        c.stroke();
      }
      c.restore();
    };
    drawMarker(a.retrograde, 'retro');
    drawMarker(a.prograde, 'pro');
    c.restore();

    // Compass ring, turning with the heading (the top is where the nose points).
    const ringR = R - 8;
    c.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    c.lineWidth = 1;
    c.beginPath();
    c.arc(0, 0, ringR - 6, 0, Math.PI * 2);
    c.stroke();
    c.font = `700 ${Math.max(9, Math.round(size / 13))}px ${MONO}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const letters: [string, number][] = [['N', 0], ['E', 90], ['S', 180], ['W', 270]];
    for (const [letter, bearing] of letters) {
      const ang = ((bearing - a.headingDeg) * Math.PI) / 180;
      const x = Math.sin(ang) * ringR, y = -Math.cos(ang) * ringR;
      c.fillStyle = letter === 'N' ? ACCENT : INK;
      c.fillText(letter, x, y);
    }
    // Eight minor ticks between the letters, every 45 degrees.
    for (let b = 45; b < 360; b += 90) {
      const ang = ((b - a.headingDeg) * Math.PI) / 180;
      c.strokeStyle = 'rgba(255, 255, 255, 0.4)';
      c.beginPath();
      c.moveTo(Math.sin(ang) * (ringR - 3), -Math.cos(ang) * (ringR - 3));
      c.lineTo(Math.sin(ang) * (ringR + 3), -Math.cos(ang) * (ringR + 3));
      c.stroke();
    }
    c.restore();

    // Fixed nose marker, in the middle, drawn last and not clipped.
    c.save();
    c.translate(size / 2, size / 2);
    c.lineWidth = 2.5;
    c.strokeStyle = '#ffffff';
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(-14, 4); c.lineTo(-5, 4); c.lineTo(0, -3); c.lineTo(5, 4); c.lineTo(14, 4);
    c.stroke();
    c.restore();

    // Outer rim.
    c.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(size / 2, size / 2, R, 0, Math.PI * 2);
    c.stroke();
  }

  function resize(size: number, dpr: number): void {
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    canvas.style.width = `${size}px`;
    canvas.style.height = `${size}px`;
    readout.style.width = `${size}px`;
    drawnSize = size;
    drawnDpr = dpr;
  }

  return {
    el,
    update(a: NavballAttitude): void {
      if (disposed) return;
      if (![a.pitchDeg, a.headingDeg, a.rollDeg].every(Number.isFinite)) return;
      const size = sizeNow();
      const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
      const resized = size !== drawnSize || dpr !== drawnDpr;
      if (resized) resize(size, dpr);
      if (!resized && shown && !differs(a, shown)) return;
      shown = {
        pitchDeg: a.pitchDeg, headingDeg: a.headingDeg, rollDeg: a.rollDeg,
        prograde: a.prograde ? { ...a.prograde } : null,
        retrograde: a.retrograde ? { ...a.retrograde } : null,
      };
      draw(shown, size, dpr);

      const text = readoutText(shown);
      if (text !== readout.textContent) readout.textContent = text;
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (text !== lastLabel && now - lastLabelAt >= LABEL_EVERY_MS) {
        lastLabel = text;
        lastLabelAt = now;
        canvas.setAttribute('aria-label', `Attitude ball. ${text}`);
      }
    },
    dispose(): void {
      disposed = true;
      el.remove();
      shown = null;
      ctx = null;
    },
  };
}
