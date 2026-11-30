// Breakup fireball for Mission mode. Cheap, and deterministic: every element is a pure
// function of t (seconds since the breakup). Per-element constants are drawn once at creation
// from a fixed hash, so scrubbing and replay give the same frame every time.
//
// Elements: a flash core, an orange fireball body (additive sprites), dark smoke (normal-blended
// sprites) and debris (one Points object). The sprites share one procedural radial texture.

import * as THREE from 'three';

/** Seconds after which every element has faded; the group is hidden from here on. */
const END_TIME = 8;
const CORE_GROW = 0.25;
const CORE_END = 1.2;
const BODY_LIFE = 2.5;
const SMOKE_BIRTH = 0.4;
const SMOKE_FADE_START = 6.5;
const DEBRIS_FADE_START = 2.5;
const DEBRIS_FADE_END = 4;
const DEBRIS_DRAG = 0.9; // 1/s, slight deceleration

const WHITE_YELLOW = new THREE.Color(0xfff4c2);
const YELLOW = new THREE.Color(0xffd45a);
const ORANGE = new THREE.Color(0xff7b29);
const DARK_RED = new THREE.Color(0x7a1a08);
const SMOKE_GREY = new THREE.Color(0x3a3a3e);

export interface Fireball {
  group: THREE.Group;
  /** t = seconds since the breakup; negative hides it. */
  update(t: number): void;
  dispose(): void;
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function smooth(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

/** Fast start, slow end, for u in [0, 1]. */
function easeOut(u: number): number {
  const v = 1 - u;
  return 1 - v * v;
}

/** Deterministic pseudo-random number in [0, 1) from a number. Used only at creation. */
function hash(n: number): number {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** 64x64 white radial gradient. Null without a DOM (tests, workers): sprites then draw without a map. */
function makeGlowTexture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.3, 'rgba(255,255,255,0.7)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

/** Unit vector spread over the sphere (upper half only when `upOnly`), from seed `s`. */
function unitDirection(s: number, upOnly: boolean, out: THREE.Vector3): THREE.Vector3 {
  const cosPhi = upOnly ? hash(s) : 2 * hash(s) - 1;
  const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
  const theta = 2 * Math.PI * hash(s + 1);
  return out.set(sinPhi * Math.cos(theta), cosPhi, sinPhi * Math.sin(theta));
}

interface BodyPuff {
  sprite: THREE.Sprite;
  material: THREE.SpriteMaterial;
  dir: THREE.Vector3;
  reach: number;
  size: number;
  life: number;
}

interface SmokePuff {
  sprite: THREE.Sprite;
  material: THREE.SpriteMaterial;
  dir: THREE.Vector3;
  reach: number;
  size: number;
  birth: number;
}

// Seed ranges: counts use one block, then each puff gets 8 consecutive seeds.
const SEED_COUNT = 100000;
const SEED_SMOKE = 1000;
const SEED_DEBRIS = 2000;

/**
 * Breakup fireball of base size `radius` (metres). Core flash reaches about 1 radius, the body
 * about 3 radii, smoke about 4 radii; debris flies past the body.
 */
export function createFireball(radius: number): Fireball {
  const r = radius;
  const group = new THREE.Group();
  group.name = 'breakup-fireball';
  group.visible = false;

  const map = makeGlowTexture();

  // Core flash.
  const coreMat = new THREE.SpriteMaterial({
    map, color: WHITE_YELLOW.clone(), transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const core = new THREE.Sprite(coreMat);
  group.add(core);

  // Fireball body: 10 to 14 additive sprites.
  const nBody = 10 + Math.floor(hash(SEED_COUNT) * 5);
  const bodies: BodyPuff[] = [];
  for (let i = 0; i < nBody; i++) {
    const s = i * 8;
    const material = new THREE.SpriteMaterial({
      map, color: YELLOW.clone(), transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const sprite = new THREE.Sprite(material);
    group.add(sprite);
    bodies.push({
      sprite,
      material,
      dir: unitDirection(s, false, new THREE.Vector3()),
      reach: r * (1.0 + 1.4 * hash(s + 2)),
      size: r * (1.0 + 0.8 * hash(s + 3)),
      life: BODY_LIFE * (0.85 + 0.3 * hash(s + 4)),
    });
  }

  // Smoke: 6 to 8 normal-blended dark grey sprites.
  const nSmoke = 6 + Math.floor(hash(SEED_COUNT + 1) * 3);
  const smokes: SmokePuff[] = [];
  for (let i = 0; i < nSmoke; i++) {
    const s = SEED_SMOKE + i * 8;
    const material = new THREE.SpriteMaterial({
      map, color: SMOKE_GREY.clone(), transparent: true, depthWrite: false,
    });
    const sprite = new THREE.Sprite(material);
    group.add(sprite);
    smokes.push({
      sprite,
      material,
      dir: unitDirection(s, true, new THREE.Vector3()),
      reach: r * (1.2 + 1.2 * hash(s + 2)),
      size: r * (0.6 + 0.4 * hash(s + 3)),
      birth: SMOKE_BIRTH + 0.4 * hash(s + 5),
    });
  }

  // Debris: 12 to 20 bright points in one Points object.
  const nDebris = 12 + Math.floor(hash(SEED_COUNT + 2) * 9);
  const debrisDir = new Float32Array(nDebris * 3);
  const debrisSpeed = new Float32Array(nDebris);
  const scratch = new THREE.Vector3();
  for (let i = 0; i < nDebris; i++) {
    const s = SEED_DEBRIS + i * 8;
    unitDirection(s, false, scratch).toArray(debrisDir, i * 3);
    debrisSpeed[i] = r * (2.8 + 2.2 * hash(s + 2));
  }
  const debrisPos = new Float32Array(nDebris * 3);
  const debrisAttr = new THREE.BufferAttribute(debrisPos, 3);
  debrisAttr.setUsage(THREE.DynamicDrawUsage);
  const debrisGeo = new THREE.BufferGeometry();
  debrisGeo.setAttribute('position', debrisAttr);
  const debrisMat = new THREE.PointsMaterial({
    color: 0xfff1b0, size: 3, sizeAttenuation: false, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const debris = new THREE.Points(debrisGeo, debrisMat);
  debris.frustumCulled = false;
  group.add(debris);

  return {
    group,

    update(t: number): void {
      group.visible = t >= 0 && t < END_TIME;
      if (!group.visible) return;

      // Core: flashes white-yellow, grows to about 1 radius by 0.25 s, fades to orange and out by 1.2 s.
      const grow = easeOut(clamp01(t / CORE_GROW));
      const after = clamp01((t - CORE_GROW) / (CORE_END - CORE_GROW));
      core.scale.setScalar(r * (0.3 + 0.7 * grow + 0.2 * after));
      coreMat.color.lerpColors(WHITE_YELLOW, ORANGE, smooth(0.1, 0.6, t));
      coreMat.opacity = 1 - smooth(CORE_GROW, CORE_END, t);

      // Body: flies out, grows, fades yellow -> orange -> dark red over its life.
      for (const p of bodies) {
        const u = clamp01(t / p.life);
        const e = easeOut(u);
        p.sprite.position.copy(p.dir).multiplyScalar(p.reach * e);
        p.sprite.scale.setScalar(p.size * (0.4 + 0.6 * e));
        p.material.opacity = 0.9 * smooth(0, 0.1, t) * (1 - smooth(0.4, 1, u));
        if (u < 0.5) p.material.color.lerpColors(YELLOW, ORANGE, u * 2);
        else p.material.color.lerpColors(ORANGE, DARK_RED, (u - 0.5) * 2);
      }

      // Smoke: appears after about 0.4 s, drifts slowly, grows to about 4 radii, gone by 8 s.
      for (const p of smokes) {
        const a = t - p.birth;
        p.sprite.position.copy(p.dir).multiplyScalar(p.reach * easeOut(clamp01(a / 4)));
        p.sprite.scale.setScalar(p.size * (1 + 3 * clamp01(a / 7)));
        p.material.opacity = 0.5 * smooth(0, 0.8, a) * (1 - smooth(SMOKE_FADE_START, END_TIME, t));
      }

      // Debris: outruns the body, slows slightly, fades by about 4 s.
      const decay = (1 - Math.exp(-DEBRIS_DRAG * t)) / DEBRIS_DRAG;
      for (let i = 0; i < nDebris; i++) {
        const k = decay * debrisSpeed[i];
        debrisPos[i * 3] = debrisDir[i * 3] * k;
        debrisPos[i * 3 + 1] = debrisDir[i * 3 + 1] * k;
        debrisPos[i * 3 + 2] = debrisDir[i * 3 + 2] * k;
      }
      debrisAttr.needsUpdate = true;
      debrisMat.opacity = 1 - smooth(DEBRIS_FADE_START, DEBRIS_FADE_END, t);
    },

    dispose(): void {
      coreMat.dispose();
      for (const p of bodies) p.material.dispose();
      for (const p of smokes) p.material.dispose();
      debrisGeo.dispose();
      debrisMat.dispose();
      map?.dispose();
    },
  };
}
