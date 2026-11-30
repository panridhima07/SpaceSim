// Flat, minimal visual effects: exhaust flame, smoke trail, trajectory line,
// parachute, sky dome and small helpers.
//
// Floating origin: every object takes float64 world positions (Earth-centred,
// metres) and is drawn at (worldPos - origin). Subtraction happens in float64
// before anything is stored in a Float32 buffer.

import * as THREE from 'three';
import type { Quat, Vec3 } from '../types';
import { FINISH_LOOK, type PartFinish } from './parts/types';

// ---------- Helpers ----------

/** Quaternion [x, y, z, w] to THREE.Quaternion. */
export function quatToThree(q: Quat): THREE.Quaternion {
  return new THREE.Quaternion(q[0], q[1], q[2], q[3]);
}

/** Float64 world position relative to origin, as a THREE.Vector3 (float64 numbers). */
export function vecRel(p: Vec3, origin: Vec3, out: THREE.Vector3 = new THREE.Vector3()): THREE.Vector3 {
  return out.set(p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]);
}

function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

// ---------- Exhaust ----------

const EXHAUST_OUTER = 0xff8a2b;
const EXHAUST_INNER = 0xffe9a8;

/** Cone with base at the origin (y = 0) and tip at y = -1, unit radius. */
function unitFlameGeometry(): THREE.ConeGeometry {
  const g = new THREE.ConeGeometry(1, 1, 16, 1, true);
  g.rotateX(Math.PI); // apex to -Y, base to +Y
  g.translate(0, -0.5, 0); // apex at -1, base at 0
  return g;
}

/** Thrust per unit of body cross-section (Pa) at which the effects have their reference size. */
const REF_THRUST_LOADING = 20_000;

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

/** How hard the motor is for the size of rocket: 1 is about 10 N on a 25 mm tube. */
function thrustLoading(thrustN: number, bodyRadius: number): number {
  return Math.max(0, thrustN) / (Math.PI * bodyRadius * bodyRadius * REF_THRUST_LOADING);
}

function fin(x: number | undefined, d: number): number {
  return typeof x === 'number' && Number.isFinite(x) ? x : d;
}

/** Cheap deterministic per-index value in [-1, 1] (no Math.random). */
function seeded(i: number, k: number): number {
  return Math.sin(i * 12.9898 + k * 78.233);
}

/**
 * 32x32 soft round gradient (alpha falls to zero at the rim) used by the flame glow and the
 * puffs. A DataTexture, so it needs no canvas and works where `document` is undefined.
 * Flagged `userData.owned` so `disposeGroup` frees it.
 */
function softDotTexture(): THREE.DataTexture {
  const n = 32;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const d = Math.hypot(((x + 0.5) / n) * 2 - 1, ((y + 0.5) / n) * 2 - 1);
      const a = Math.max(0, 1 - d);
      const i = (y * n + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(255 * a * a);
    }
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  tex.userData.owned = true;
  return tex;
}

// Scratch objects for instanced puffs (module level: no per-frame allocation).
const SCRATCH_M = new THREE.Matrix4();
const SCRATCH_P = new THREE.Vector3();
const SCRATCH_S = new THREE.Vector3();
const SCRATCH_Q = new THREE.Quaternion();
const WHITE = new THREE.Color(0xffffff);

const FLARE_TIME = 0.25; // s, bright ignition flare at the nozzle
const TRACK_N = 8; // tracking-smoke puffs in the nozzle wisp
const TRACK_CYCLE = 1.6; // s, life of one wisp puff
const TRACK_LIFE = 4; // s after burnout during which new wisp puffs are made (delay charge)
const EJECT_PUFF_TIME = 0.7; // s, ejection-charge puff

/**
 * Optional, explicit timing for the motor effects. Every value is seconds since the event
 * (so a pose depends only on the arguments: pausing and replay show the same frame).
 * When no cues are passed, ignition and burnout are inferred from the thrust going on and off
 * between calls (using `time`), and there is no ejection puff.
 */
export interface ExhaustCues {
  /** Seconds since ignition (drives the short bright flare). */
  sinceIgnition?: number;
  /** Seconds since burnout (drives the thinning delay-charge smoke from the nozzle). */
  sinceBurnout?: number;
  /** Seconds since the ejection charge fired (puff for 0.7 s; also stops the tracking smoke). */
  sinceEjection?: number;
  /** True once the ejection charge has fired (stops the tracking smoke). */
  ejected?: boolean;
  /** Body length in metres, to place the ejection puff forward of the body. Default 12 radii. */
  bodyLength?: number;
}

/**
 * Motor flame and its smoke. Base at the group origin (the nozzle), tip toward -Y.
 *  - Flame: a soft orange outer cone and a bright pale core cone, plus an additive glow sprite.
 *    Length and width follow the thrust in newtons relative to the body radius (the motor's
 *    peak is not used, so a weak motor never looks like a strong one); so a thrust curve's
 *    initial spike shows. Hidden at zero thrust (a clean cut at burnout).
 *  - Ignition flare: the glow swells and brightens for 0.25 s after ignition.
 *  - Tracking smoke: after burnout a thin wisp of 8 puffs trails from the nozzle, thinning
 *    over about 5.6 s, until the ejection charge fires.
 *  - Ejection puff: a white-grey expanding puff forward of the body for 0.7 s.
 * Children: [outer, inner, glow, tracking smoke, ejection puff]. The group is visible while any
 * of them is. At most 4 draw calls (outer, inner, glow, smoke) plus the puff.
 */
export function buildExhaust(): {
  group: THREE.Group;
  update(thrustN: number, maxThrustN: number, bodyRadius: number, time: number, cues?: ExhaustCues): void;
} {
  const group = new THREE.Group();
  group.name = 'exhaust';
  const geometry = unitFlameGeometry();
  const tex = softDotTexture();

  const outer = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      color: EXHAUST_OUTER, transparent: true, opacity: 0.6,
      depthWrite: false, side: THREE.DoubleSide,
    }),
  );
  const inner = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      color: EXHAUST_INNER, transparent: true, opacity: 0.95,
      depthWrite: false, side: THREE.DoubleSide,
    }),
  );
  outer.name = 'exhaust-outer';
  inner.name = 'exhaust-inner';

  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex, color: 0xffa040, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  glow.name = 'exhaust-glow';

  const puffGeometry = new THREE.IcosahedronGeometry(1, 0);
  const track = new THREE.InstancedMesh(
    puffGeometry,
    new THREE.MeshBasicMaterial({ color: 0xcfd3d8, transparent: true, opacity: 0.5, depthWrite: false }),
    TRACK_N,
  );
  track.name = 'exhaust-tracking-smoke';
  track.frustumCulled = false;
  track.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < TRACK_N; i++) track.setMatrixAt(i, SCRATCH_M.makeScale(0, 0, 0));

  const puff = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, color: 0xe9ebee, transparent: true, depthWrite: false }),
  );
  puff.name = 'ejection-puff';

  group.add(outer, inner, glow, track, puff);
  outer.visible = inner.visible = glow.visible = track.visible = puff.visible = false;
  outer.scale.set(0, 0, 0);
  inner.scale.set(0, 0, 0);
  group.visible = false;

  // Fallback ignition/burnout tracking, used only when no cues are passed.
  let wasOn = false;
  let igT: number | null = null;
  let boT: number | null = null;

  return {
    group,
    update(thrustN, _maxThrustN, bodyRadius, time, cues) {
      const t = fin(time, 0);
      const r = bodyRadius > 0 && Number.isFinite(bodyRadius) ? bodyRadius : 0;
      const on = thrustN > 0 && Number.isFinite(thrustN) && r > 0;

      let sIg: number;
      let sBo: number;
      let sEj = NaN;
      let ejected = false;
      if (cues) {
        sIg = fin(cues.sinceIgnition, Infinity);
        sBo = fin(cues.sinceBurnout, NaN);
        sEj = fin(cues.sinceEjection, NaN);
        ejected = cues.ejected === true || sEj >= 0;
      } else {
        if (on && !wasOn) igT = t;
        if (!on && wasOn) boT = t;
        wasOn = on;
        sIg = igT === null ? Infinity : t - igT;
        sBo = boT === null ? NaN : t - boT;
      }

      // Flame.
      outer.visible = inner.visible = glow.visible = on;
      if (on) {
        const load = thrustLoading(thrustN, r);
        const flicker = 1 + 0.06 * Math.sin(t * 41) + 0.04 * Math.sin(t * 23.7 + 1.3);
        const length = r * clamp(9 * load ** 0.4, 2.5, 30) * flicker;
        const radius = r * clamp(0.9 * load ** 0.2, 0.5, 1.6) * (1 + 0.04 * Math.sin(t * 31));
        outer.scale.set(radius, length, radius);
        inner.scale.set(radius * 0.5, length * 0.6, radius * 0.5);
        // Harder motors burn whiter in the core.
        const b = clamp01(load / 2);
        (inner.material as THREE.MeshBasicMaterial).color
          .setHex(EXHAUST_INNER).lerp(WHITE, 0.6 * b);
        (outer.material as THREE.MeshBasicMaterial).opacity = 0.5 + 0.2 * b;
        const flare = sIg >= 0 && sIg < FLARE_TIME ? (1 - sIg / FLARE_TIME) ** 2 : 0;
        const g = r * (5 + 14 * flare) * flicker;
        glow.scale.set(g, g, 1);
        glow.position.y = -0.4 * r;
        (glow.material as THREE.SpriteMaterial).opacity = 0.35 + 0.65 * flare;
      } else {
        outer.scale.set(0, 0, 0);
        inner.scale.set(0, 0, 0);
      }

      // Tracking smoke: a wisp from the nozzle, thinning, until ejection.
      let smokeShown = false;
      if (!on && !ejected && r > 0 && sBo >= 0 && sBo < TRACK_LIFE + TRACK_CYCLE) {
        for (let i = 0; i < TRACK_N; i++) {
          const off = (i * TRACK_CYCLE) / TRACK_N;
          const k = Math.floor((sBo - off) / TRACK_CYCLE);
          let sc = 0;
          if (k >= 0) {
            const emit = off + k * TRACK_CYCLE; // when this puff was made, s after burnout
            const age = sBo - emit;
            const u = age / TRACK_CYCLE;
            const thin = Math.sqrt(Math.max(0, 1 - emit / TRACK_LIFE));
            sc = r * (0.5 + 1.1 * u) * (1 - u * u) * thin;
            SCRATCH_P.set(
              seeded(i, 1) * r * 1.2 * u,
              -r * (0.4 + 18 * u),
              seeded(i, 2) * r * 1.2 * u,
            );
          } else {
            SCRATCH_P.set(0, 0, 0);
          }
          if (sc > 0) smokeShown = true;
          SCRATCH_S.set(sc, sc, sc);
          track.setMatrixAt(i, SCRATCH_M.compose(SCRATCH_P, SCRATCH_Q, SCRATCH_S));
        }
        track.instanceMatrix.needsUpdate = true;
      }
      track.visible = smokeShown;

      // Ejection puff, forward of the body.
      const puffShown = r > 0 && sEj >= 0 && sEj < EJECT_PUFF_TIME;
      puff.visible = puffShown;
      if (puffShown) {
        const u = sEj / EJECT_PUFF_TIME;
        const e = 1 - (1 - u) * (1 - u);
        const size = r * (2.5 + 9 * e);
        puff.scale.set(size, size, 1);
        const bl = cues ? fin(cues.bodyLength, 0) : 0;
        puff.position.y = bl > 0 ? bl : 12 * r;
        (puff.material as THREE.SpriteMaterial).opacity = 0.8 * (1 - u) ** 1.5;
      }

      group.visible = on || smokeShown || puffShown;
    },
  };
}

// ---------- Landing dust ----------

const DUST_N = 16;

/**
 * Dust puff at touchdown: a ring of 8 (soft landing, 0.9 s) or 16 (crash, 1.6 s, larger and
 * darker) puffs rolling outward along the ground plane (local XZ, +Y up) from the group
 * origin. The pose depends only on the arguments. One instanced draw call.
 * Not called by the app yet: place the group at the touchdown point, +Y along the local vertical.
 */
export function buildLandingPuff(): {
  group: THREE.Group;
  update(sinceTouchdown: number, size?: number, crash?: boolean): void;
} {
  const group = new THREE.Group();
  group.name = 'landing-puff';
  const mesh = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshBasicMaterial({ color: 0xb9a587, transparent: true, opacity: 0.6, depthWrite: false }),
    DUST_N,
  );
  mesh.name = 'landing-dust';
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < DUST_N; i++) mesh.setMatrixAt(i, SCRATCH_M.makeScale(0, 0, 0));
  group.add(mesh);
  group.visible = false;
  const mat = mesh.material as THREE.MeshBasicMaterial;

  return {
    group,
    update(sinceTouchdown, size = 0.1, crash = false) {
      const s = fin(sinceTouchdown, NaN);
      const sz = size > 0 && Number.isFinite(size) ? size : 0;
      const life = crash ? 1.6 : 0.9;
      if (!(s >= 0) || s >= life || sz === 0) {
        group.visible = false;
        return;
      }
      group.visible = true;
      const u = s / life;
      const e = 1 - (1 - u) * (1 - u);
      const n = crash ? DUST_N : DUST_N / 2;
      const big = crash ? 2 : 1;
      mat.color.setHex(crash ? 0x6f6558 : 0xb9a587);
      mat.opacity = (crash ? 0.75 : 0.6) * (1 - u * u);
      for (let i = 0; i < DUST_N; i++) {
        if (i >= n) {
          SCRATCH_S.set(0, 0, 0);
          SCRATCH_P.set(0, 0, 0);
        } else {
          const a = i * GOLDEN_ANGLE;
          const f = 0.4 + 0.6 * ((i * 0.618034) % 1);
          const reach = sz * big * (crash ? 3.5 : 1.5) * f * e;
          SCRATCH_P.set(Math.cos(a) * reach, sz * big * 0.4 * e * (0.5 + f), Math.sin(a) * reach);
          const sc = sz * big * (0.5 + 0.5 * f) * (0.4 + 0.9 * e) * (1 - u * u);
          SCRATCH_S.set(sc, sc, sc);
        }
        mesh.setMatrixAt(i, SCRATCH_M.compose(SCRATCH_P, SCRATCH_Q, SCRATCH_S));
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// ---------- Smoke trail ----------

const PUFF_LIFE = 6; // seconds
const CLOUD_LIFE = 3.5; // s, ignition ground-cloud puffs
const CLOUD_DRAG = 2.5; // 1/s, how quickly the ground cloud stops spreading
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const PUFF_COLOR = 0xd8dce2;

interface Puff {
  x: number;
  y: number;
  z: number;
  /** Initial drift velocity, m/s; it dies away at CLOUD_DRAG. Zero for trail puffs. */
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  alive: boolean;
}

/**
 * Exhaust smoke for a motor giving `thrustN` on a body of radius `bodyRadius`:
 * `rate` is trail puffs per simulated second, `size` the trail puff radius in metres.
 */
export function smokeForThrust(thrustN: number, bodyRadius: number): { rate: number; size: number } {
  if (!(thrustN > 0) || !(bodyRadius > 0)) return { rate: 0, size: 0 };
  const load = thrustLoading(thrustN, bodyRadius);
  return {
    rate: clamp(40 * load ** 0.3, 15, 60),
    size: bodyRadius * clamp(3 * load ** 0.35, 1.5, 8),
  };
}

/**
 * Ring buffer of smoke puffs drawn as an InstancedMesh. Each puff grows x3 over
 * its life (6 s in the trail) and shrinks to zero scale at the end (instance opacity
 * is not available, so the fade is done through scale). Slots are recycled once
 * `maxPuffs` have been emitted.
 */
export function buildSmokeTrail(maxPuffs = 400): {
  object: THREE.Object3D;
  emit(worldPos: Vec3, size: number): void;
  /**
   * Ignition ground cloud: a one-off ring of dust and smoke rolling out from the pad base
   * (`padPos`, Earth-centred), sized by the thrust. update() and clear() cover it too.
   */
  burst(padPos: Vec3, thrustN: number, bodyRadius: number): void;
  update(dt: number, origin: Vec3): void;
  clear(): void;
} {
  const capacity = Math.max(1, Math.floor(maxPuffs));
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  const material = new THREE.MeshBasicMaterial({
    color: PUFF_COLOR, transparent: true, opacity: 0.75, depthWrite: false,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.name = 'smoke-trail';
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  const puffs: Puff[] = [];
  for (let i = 0; i < capacity; i++) {
    puffs.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: PUFF_LIFE, size: 0, alive: false });
  }
  let head = 0; // next slot to write
  let filled = 0; // number of slots ever used (<= capacity)

  /** Claim the next slot as a new, still puff. */
  function spawn(x: number, y: number, z: number, size: number): Puff {
    const pf = puffs[head];
    pf.x = x;
    pf.y = y;
    pf.z = z;
    pf.vx = pf.vy = pf.vz = 0;
    pf.age = 0;
    pf.life = PUFF_LIFE;
    pf.size = size;
    pf.alive = true;
    head = (head + 1) % capacity;
    filled = Math.min(filled + 1, capacity);
    mesh.count = filled;
    return pf;
  }

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);

  return {
    object: mesh,

    emit(worldPos, size) {
      spawn(worldPos[0], worldPos[1], worldPos[2], size);
    },

    burst(padPos, thrustN, bodyRadius) {
      if (!(thrustN > 0) || !(bodyRadius > 0)) return;
      const load = thrustLoading(thrustN, bodyRadius);
      const size = bodyRadius * clamp(4 * load ** 0.4, 2, 16);
      const n = Math.min(capacity, Math.round(clamp(28 * load ** 0.25, 16, 64)));
      // Local vertical and two ground directions. padPos is Earth-centred; +Y if it is zero.
      const up = new THREE.Vector3(...padPos);
      if (up.lengthSq() === 0) up.set(0, 1, 0);
      up.normalize();
      const east = new THREE.Vector3(1, 0, 0).addScaledVector(up, -up.x);
      if (east.lengthSq() < 1e-6) east.set(0, 0, 1).addScaledVector(up, -up.z);
      east.normalize();
      const north = new THREE.Vector3().crossVectors(east, up);
      const dir = new THREE.Vector3();
      for (let i = 0; i < n; i++) {
        // Golden-angle spiral: even coverage without random numbers.
        const a = i * GOLDEN_ANGLE;
        const f = 0.4 + 0.6 * ((i * 0.618034) % 1);
        dir.copy(east).multiplyScalar(Math.cos(a)).addScaledVector(north, Math.sin(a));
        const pf = spawn(
          padPos[0] + up.x * size * 0.5,
          padPos[1] + up.y * size * 0.5,
          padPos[2] + up.z * size * 0.5,
          size * (0.6 + 0.4 * f),
        );
        pf.life = CLOUD_LIFE * (0.7 + 0.3 * f);
        // Spread out to 4 puff sizes, lifting a little.
        dir.multiplyScalar(4 * size * f).addScaledVector(up, size * (1 - f) * 2);
        dir.multiplyScalar(CLOUD_DRAG);
        pf.vx = dir.x;
        pf.vy = dir.y;
        pf.vz = dir.z;
      }
    },

    update(dt, origin) {
      for (let i = 0; i < filled; i++) {
        const pf = puffs[i];
        if (pf.alive) {
          pf.age += dt;
          if (pf.age >= pf.life) pf.alive = false;
        }
        if (pf.alive) {
          const u = pf.age / pf.life;
          const grow = 1 + 2 * u;
          const fade = u < 0.7 ? 1 : Math.max(0, (1 - u) / 0.3);
          const sc = pf.size * grow * fade;
          const drift = (1 - Math.exp(-CLOUD_DRAG * pf.age)) / CLOUD_DRAG;
          p.set(
            pf.x - origin[0] + pf.vx * drift,
            pf.y - origin[1] + pf.vy * drift,
            pf.z - origin[2] + pf.vz * drift,
          );
          s.set(sc, sc, sc);
          m.compose(p, q, s);
          mesh.setMatrixAt(i, m);
        } else {
          mesh.setMatrixAt(i, zero);
        }
      }
      mesh.count = filled;
      mesh.instanceMatrix.needsUpdate = true;
    },

    clear() {
      for (const pf of puffs) pf.alive = false;
      head = 0;
      filled = 0;
      mesh.count = 0;
    },
  };
}

// ---------- Trajectory line ----------

/**
 * Thin line through stored float64 points. Vertices are rewritten relative to
 * the origin on every update(); only the first `n` vertices are drawn.
 */
export function buildTrajectoryLine(maxPoints = 5000): {
  line: THREE.Line;
  push(worldPos: Vec3): void;
  setAll(points: Vec3[]): void;
  setFromLog(log: ReadonlyArray<{ t: number; pos: Vec3 }>, maxT?: number): void;
  update(origin: Vec3): void;
  clear(): void;
} {
  const capacity = Math.max(2, Math.floor(maxPoints));
  const positions = new Float32Array(capacity * 3);
  const attr = new THREE.BufferAttribute(positions, 3);
  attr.setUsage(THREE.DynamicDrawUsage);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', attr);
  geometry.setDrawRange(0, 0);

  const material = new THREE.LineBasicMaterial({ color: 0xf5a65b });
  const line = new THREE.Line(geometry, material);
  line.name = 'trajectory';
  line.frustumCulled = false;

  // Absolute (float64) positions, packed xyz. Reused across calls.
  const abs = new Float64Array(capacity * 3);
  let count = 0;
  let dirty = true; // abs changed since last update()
  let lastOrigin: Vec3 | null = null;
  // setFromLog memo: skip work when the same log yields the same selection.
  let memoLog: ReadonlyArray<{ t: number; pos: Vec3 }> | null = null;
  let memoEnd = -2;
  let memoLen = -1;

  function invalidateMemo(): void {
    memoLog = null;
    memoEnd = -2;
    memoLen = -1;
  }

  // Same selection as before: all items if they fit, otherwise capacity points
  // evenly spaced by index (first and last kept).
  function decimateInto<T>(
    items: ReadonlyArray<T>,
    endIdx: number,
    pick: (item: T) => Vec3,
  ): void {
    const n = endIdx + 1;
    if (n <= 0) {
      count = 0;
      return;
    }
    if (n <= capacity) {
      for (let i = 0; i < n; i++) {
        const p = pick(items[i]);
        abs[i * 3] = p[0];
        abs[i * 3 + 1] = p[1];
        abs[i * 3 + 2] = p[2];
      }
      count = n;
      return;
    }
    for (let i = 0; i < capacity; i++) {
      const idx = Math.round((i * (n - 1)) / (capacity - 1));
      const p = pick(items[idx]);
      abs[i * 3] = p[0];
      abs[i * 3 + 1] = p[1];
      abs[i * 3 + 2] = p[2];
    }
    count = capacity;
  }

  return {
    line,

    push(worldPos) {
      invalidateMemo();
      if (count >= capacity) {
        abs.copyWithin(0, 3, capacity * 3);
        count = capacity - 1;
      }
      abs[count * 3] = worldPos[0];
      abs[count * 3 + 1] = worldPos[1];
      abs[count * 3 + 2] = worldPos[2];
      count++;
      dirty = true;
    },

    setAll(all) {
      invalidateMemo();
      decimateInto(all, all.length - 1, (p) => p);
      dirty = true;
    },

    setFromLog(log, maxT) {
      if (log.length === 0) {
        if (count !== 0) dirty = true;
        count = 0;
        invalidateMemo();
        return;
      }
      let endIdx = log.length - 1;
      if (maxT !== undefined && maxT < log[endIdx].t) {
        if (maxT < log[0].t) {
          if (count !== 0) dirty = true;
          count = 0;
          invalidateMemo();
          return;
        }
        let lo = 0;
        let hi = endIdx;
        while (lo < hi) {
          const mid = (lo + hi + 1) >> 1;
          if (log[mid].t <= maxT) lo = mid;
          else hi = mid - 1;
        }
        endIdx = lo;
      }
      if (log === memoLog && endIdx === memoEnd && log.length === memoLen) return;
      memoLog = log;
      memoEnd = endIdx;
      memoLen = log.length;
      decimateInto(log, endIdx, (s) => s.pos);
      dirty = true;
    },

    update(origin) {
      if (
        !dirty &&
        lastOrigin !== null &&
        lastOrigin[0] === origin[0] &&
        lastOrigin[1] === origin[1] &&
        lastOrigin[2] === origin[2]
      ) {
        return;
      }
      const ox = origin[0];
      const oy = origin[1];
      const oz = origin[2];
      for (let i = 0; i < count; i++) {
        positions[i * 3] = abs[i * 3] - ox;
        positions[i * 3 + 1] = abs[i * 3 + 1] - oy;
        positions[i * 3 + 2] = abs[i * 3 + 2] - oz;
      }
      attr.needsUpdate = true;
      geometry.setDrawRange(0, count);
      lastOrigin = [ox, oy, oz];
      dirty = false;
    },

    clear() {
      invalidateMemo();
      count = 0;
      dirty = true;
      geometry.setDrawRange(0, 0);
    },
  };
}

// ---------- Parachute ----------

const GORE_COUNT = 12;
const CANOPY_SEGMENTS = 24; // two per gore, so gore edges fall on segment edges
const CANOPY_RINGS = 8;
const INFLATION_TIME = 0.4; // s, bundle to full canopy
const STREAMER_SEGMENTS = 16;
const STREAMER_RATIO = 25; // length / width of the ribbon

export interface ParachuteOptions {
  /** Draw a fluttering ribbon instead of a canopy. `diameter` is then the equal-area circle. */
  streamer?: boolean;
}

/** Handle stored in `group.userData.rig`. */
export interface ParachuteRig {
  streamer: boolean;
  /** Canopy diameter in metres (or the streamer's equal-area diameter). */
  diameter: number;
  /** Seconds from deployment to full size. */
  inflationTime: number;
  /**
   * Pure pose from seconds since deployment and a clock `time` (s) for sway and flutter.
   * Calling this switches the group to explicit mode (see below).
   */
  update(sinceDeploy: number, time?: number): void;
  /** Same, from an inflation fraction 0..1. */
  setInflation(fraction: number, time?: number): void;
}

/**
 * Recovery device drawn at the attachment point (the group origin), trailing along +Y.
 *
 * Canopy (default): hemispherical dome with 12 alternating-colour gores, its rim 1.2 *
 * diameter above the origin, 12 shroud lines converging on the origin. Starts as a thin,
 * tall bundle (rim 0.25 of full width) and opens to the full `diameter` over 0.4 s.
 * Streamer (`opts.streamer`): a ribbon of equal area (1:25), one draw call, with a travelling
 * sine flutter that grows toward the free end.
 *
 * Driving it: with no calls to `group.userData.rig.update(...)`, the group infers the opening
 * from its own uniform scale (the app scales it 0.2 to 1 on deployment) and uses the wall
 * clock for sway and flutter. Call `rig.update(sinceDeploy, simTime)` instead for a pure pose
 * that pauses and replays exactly; then leave the group's scale at 1.
 */
export function buildParachute(diameter: number, color = 0xff5a4d, opts: ParachuteOptions = {}): THREE.Group {
  const group = new THREE.Group();
  group.name = 'parachute';
  const d = Number.isFinite(diameter) && diameter > 0 ? diameter : 0;
  const r = d / 2;
  const rimY = 1.2 * d;
  const streamer = opts.streamer === true;

  let pose: (fraction: number, time: number) => void;

  if (streamer) {
    const area = Math.PI * r * r;
    const w = Math.sqrt(area / STREAMER_RATIO);
    const len = w * STREAMER_RATIO;
    const rows = STREAMER_SEGMENTS + 1;
    const positions = new Float32Array(rows * 2 * 3);
    const index: number[] = [];
    for (let j = 0; j < STREAMER_SEGMENTS; j++) {
      const a = j * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    for (let j = 0; j < rows; j++) {
      const y = (j / STREAMER_SEGMENTS) * len;
      positions[j * 6 + 0] = -w / 2;
      positions[j * 6 + 1] = y;
      positions[j * 6 + 3] = w / 2;
      positions[j * 6 + 4] = y;
    }
    const attr = new THREE.BufferAttribute(positions, 3);
    attr.setUsage(THREE.DynamicDrawUsage);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', attr);
    geo.setIndex(index);
    const ribbon = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }),
    );
    ribbon.name = 'streamer-ribbon';
    ribbon.frustumCulled = false;
    group.add(ribbon);
    pose = (f, time) => {
      const s = f * f * (3 - 2 * f);
      ribbon.scale.y = 0.2 + 0.8 * s;
      for (let j = 0; j < rows; j++) {
        const u = j / STREAMER_SEGMENTS;
        const z = 0.8 * w * u * Math.sin(2 * Math.PI * (1.6 * u - 0.9 * time));
        positions[j * 6 + 2] = z;
        positions[j * 6 + 5] = z;
      }
      attr.needsUpdate = true;
    };
  } else {
    const pivot = new THREE.Group();
    pivot.name = 'parachute-pivot';
    group.add(pivot);

    // Canopy: upper hemisphere, non-indexed so each triangle can carry a gore colour.
    const geo = new THREE.SphereGeometry(r, CANOPY_SEGMENTS, CANOPY_RINGS, 0, Math.PI * 2, 0, Math.PI / 2)
      .toNonIndexed();
    const pos = geo.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);
    const c1 = new THREE.Color(color);
    const c2 = new THREE.Color(0xf4f1ea);
    for (let t = 0; t < pos.count; t += 3) {
      const cx = (pos.getX(t) + pos.getX(t + 1) + pos.getX(t + 2)) / 3;
      const cz = (pos.getZ(t) + pos.getZ(t + 1) + pos.getZ(t + 2)) / 3;
      const theta = Math.atan2(cz, cx);
      const gore = Math.floor(((theta + Math.PI) / (2 * Math.PI)) * GORE_COUNT) % 2;
      const c = gore === 0 ? c1 : c2;
      for (let k = 0; k < 3; k++) {
        colors[(t + k) * 3] = c.r;
        colors[(t + k) * 3 + 1] = c.g;
        colors[(t + k) * 3 + 2] = c.b;
      }
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const canopy = new THREE.Mesh(
      geo,
      new THREE.MeshLambertMaterial({
        vertexColors: true,
        flatShading: true,
        side: THREE.DoubleSide,
      }),
    );
    canopy.name = 'parachute-canopy';
    canopy.position.y = rimY;
    pivot.add(canopy);

    // Shrouds: from rim points down to the origin.
    const shroud = new Float32Array(GORE_COUNT * 2 * 3);
    for (let k = 0; k < GORE_COUNT; k++) {
      const a = (2 * Math.PI * k) / GORE_COUNT;
      const o = k * 6;
      shroud[o] = r * Math.cos(a);
      shroud[o + 1] = rimY;
      shroud[o + 2] = r * Math.sin(a);
      // origin end is (0, 0, 0): already zero
    }
    const shroudGeo = new THREE.BufferGeometry();
    shroudGeo.setAttribute('position', new THREE.BufferAttribute(shroud, 3));
    const shrouds = new THREE.LineSegments(
      shroudGeo,
      new THREE.LineBasicMaterial({ color: 0xe6e6e6 }),
    );
    shrouds.name = 'parachute-shrouds';
    pivot.add(shrouds);

    pose = (f, time) => {
      const s = f * f * (3 - 2 * f);
      const rs = 0.25 + 0.75 * s; // radial scale: a thin bundle opening to full width
      canopy.scale.set(rs, 1, rs);
      shrouds.scale.set(rs, 1, rs);
      // Gentle sway about the attachment point, up to about 4 degrees, slow, fades in with the canopy.
      pivot.rotation.set(
        0.07 * s * Math.sin((2 * Math.PI * time) / 3.7),
        0,
        0.07 * s * Math.sin((2 * Math.PI * time) / 3.1),
      );
    };
  }

  let explicit = false;
  const clock = (): number => (typeof performance !== 'undefined' ? performance.now() / 1000 : 0);
  const apply = (f: number, time: number): void => pose(clamp01(fin(f, 0)), fin(time, 0));
  const rig: ParachuteRig = {
    streamer,
    diameter: d,
    inflationTime: INFLATION_TIME,
    update(sinceDeploy, time = 0) {
      explicit = true;
      apply(fin(sinceDeploy, 0) / INFLATION_TIME, time);
    },
    setInflation(fraction, time = 0) {
      explicit = true;
      apply(fraction, time);
    },
  };
  group.userData.rig = rig;
  apply(1, 0); // built fully open

  // Implicit mode: read the opening from the uniform scale the app applies (0.2 -> 1).
  const superUpdate = THREE.Group.prototype.updateMatrixWorld;
  group.updateMatrixWorld = function (force?: boolean): void {
    if (!explicit) apply((this.scale.x - 0.2) / 0.8, clock());
    superUpdate.call(this, force);
  };

  return group;
}

// ---------- Sky ----------

const SKY_HORIZON = new THREE.Color('#bfe3ff');
const SKY_ZENITH = new THREE.Color('#3d8fe0');
const SKY_DUSK = new THREE.Color('#ffa86b');

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAG = /* glsl */ `
uniform vec3 uHorizon;
uniform vec3 uZenith;
uniform vec3 uUp;
uniform float uOpacity;
varying vec3 vDir;
void main() {
  float h = dot(normalize(vDir), normalize(uUp));
  float t = smoothstep(0.0, 0.6, max(h, 0.0));
  vec3 col = mix(uHorizon, uZenith, t);
  gl_FragColor = vec4(col, uOpacity);
  #include <colorspace_fragment>
}
`;

/**
 * Large inverted sphere with a flat vertical gradient along `up`. Fades out
 * between 15 km and 70 km altitude. Warms near the horizon at sunrise/sunset and
 * darkens at night (never fully black). Keep `mesh` centred on the camera.
 */
export function buildSky(): {
  mesh: THREE.Mesh;
  update(altitude: number, sunDir: THREE.Vector3, up: THREE.Vector3): void;
} {
  const geometry = new THREE.SphereGeometry(5e5, 32, 16);
  const material = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    uniforms: {
      uHorizon: { value: SKY_HORIZON.clone() },
      uZenith: { value: SKY_ZENITH.clone() },
      uUp: { value: new THREE.Vector3(0, 1, 0) },
      uOpacity: { value: 1 },
    },
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'sky';
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;

  const tmpUp = new THREE.Vector3();
  const tmpSun = new THREE.Vector3();
  const horizon = new THREE.Color();
  const zenith = new THREE.Color();

  return {
    mesh,
    update(altitude, sunDir, up) {
      tmpUp.copy(up);
      if (tmpUp.lengthSq() > 0) tmpUp.normalize();
      tmpSun.copy(sunDir);
      if (tmpSun.lengthSq() > 0) tmpSun.normalize();
      const sd = tmpSun.dot(tmpUp); // sun elevation sine

      const day = smoothstep(-0.15, 0.15, sd);
      const warmth = (1 - smoothstep(0, 0.25, Math.abs(sd))) * 0.65;
      const lum = 0.05 + 0.95 * day; // near-black at night, never zero

      horizon.copy(SKY_HORIZON).lerp(SKY_DUSK, warmth).multiplyScalar(lum);
      zenith.copy(SKY_ZENITH).lerp(SKY_DUSK, warmth * 0.25).multiplyScalar(lum);

      const u = material.uniforms;
      (u.uHorizon.value as THREE.Color).copy(horizon);
      (u.uZenith.value as THREE.Color).copy(zenith);
      (u.uUp.value as THREE.Vector3).copy(tmpUp);
      u.uOpacity.value = 1 - smoothstep(15_000, 70_000, altitude);
    },
  };
}

// ---------- Flat style ----------

/**
 * Replace MeshStandardMaterial with a cheap flat-pass material across a subtree, keeping
 * colour, emissive, transparency, side and polygon offset. A material that names a part
 * finish (`userData.finish`, set by `partMaterial`) other than matte becomes a
 * MeshPhongMaterial with that finish's highlight; everything else becomes a
 * MeshLambertMaterial. Shared materials stay shared.
 */
export function applyFlatStyle(root: THREE.Object3D): void {
  const cache = new Map<THREE.Material, THREE.Material>();

  const convert = (m: THREE.Material): THREE.Material => {
    if (!(m instanceof THREE.MeshStandardMaterial)) return m;
    const cached = cache.get(m);
    if (cached) return cached;
    const base = {
      color: m.color.clone(),
      emissive: m.emissive.clone(),
      emissiveIntensity: m.emissiveIntensity,
      transparent: m.transparent,
      opacity: m.opacity,
      side: m.side,
      depthWrite: m.depthWrite,
      flatShading: false,
      polygonOffset: m.polygonOffset,
      polygonOffsetFactor: m.polygonOffsetFactor,
      polygonOffsetUnits: m.polygonOffsetUnits,
    };
    const finish = m.userData.finish as PartFinish | undefined;
    const look = finish ? FINISH_LOOK[finish] : undefined;
    let flat: THREE.MeshLambertMaterial | THREE.MeshPhongMaterial;
    if (look && look.shininess > 0) {
      // Metal reflects its own colour; paint and plastic reflect the light's.
      const specular = new THREE.Color(look.specular, look.specular, look.specular);
      if (finish === 'metal') specular.lerp(m.color, 0.45);
      flat = new THREE.MeshPhongMaterial({ ...base, shininess: look.shininess, specular });
    } else {
      flat = new THREE.MeshLambertMaterial(base);
    }
    flat.name = m.name;
    if (finish) flat.userData.finish = finish;
    cache.set(m, flat);
    m.dispose();
    return flat;
  };

  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map(convert);
    } else {
      mesh.material = convert(mesh.material);
    }
  });
}
