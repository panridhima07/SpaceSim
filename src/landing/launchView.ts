// The real LVM3 for the Moon page's journey scene.
//
// The journey scene is Earth-centred, in kilometres, Y north. This module draws the launcher at
// true size inside it (a group scaled by 0.001, so the mesh stays in metres), a flat ground patch
// and a launch tower at the pad, and a simple exhaust. It owns no camera and no DOM: the page calls
// `update` once per frame and uses `launchCameraDistanceKm` / `launchWarp` to pace the view.

import * as THREE from 'three';
import type { VehicleSpec } from '../mission/engine';
import { getMission } from '../mission/vehicles';
import { buildLauncherMesh, disposeLauncher, type LauncherMesh, type LauncherSpec } from '../render/launcherMesh';
import { updateLauncherStaging, type SeparationState } from '../render/launcherStaging';

export interface LaunchViewState {
  /** Rocket position in the journey scene, kilometres. */
  posKm: THREE.Vector3;
  /** Unit vector, scene frame, of travel relative to the ground (may be zero length on the pad). */
  velDir: THREE.Vector3;
  /** Height above the launch pad's ground level, metres. */
  altitudeM: number;
  /** Seconds since liftoff (negative on the pad). */
  tSinceLiftoff: number;
  /** Engines burning. */
  burning: boolean;
  /**
   * Optional: the Earth mesh's `rotation.y` (radians) this frame. The pad turns with the Earth, so the
   * ground patch is rotated about Y by the change since the pad was captured. Leave out for a fixed patch.
   */
  earthRotationRad?: number;
}

export interface LaunchView {
  /** Add this to the journey scene. Hidden when the rocket is too far away to see. */
  group: THREE.Group;
  /** The scaled rocket (metres inside, kilometres outside). */
  readonly rocket: THREE.Group;
  /** The ground patch, pad and tower (kilometres). */
  readonly ground: THREE.Group;
  /** The launcher mesh inside `rocket`. */
  readonly mesh: LauncherMesh;
  /** Current opacity of the ground patch, 0 to 1. */
  readonly groundOpacity: number;
  update(s: LaunchViewState): void;
  dispose(): void;
}

// ------------------------------------------------------------------------------------------------
// Pure helpers
// ------------------------------------------------------------------------------------------------

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Earth's rotation rate, rad/s. */
export const EARTH_OMEGA = 7.2921159e-5;

/**
 * Unit direction of travel relative to the rotating ground, scene frame. `rKm` is the position (km),
 * `vKmS` the inertial velocity (km/s), both in scene axes. Writes zero when the ground speed is under 1 m/s.
 */
export function groundRelativeDir(rKm: THREE.Vector3, vKmS: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  // omega is +Y (north): omega x r = (w rz, 0, -w rx).
  out.set(vKmS.x - EARTH_OMEGA * rKm.z, vKmS.y, vKmS.z + EARTH_OMEGA * rKm.x);
  const len = out.length();
  if (!(len > 1e-3)) return out.set(0, 0, 0);
  return out.multiplyScalar(1 / len);
}

const CAM_NEAR_KM = 0.35;
const CAM_FAR_KM = 3500;
const CAM_ALT0_M = 50;
const CAM_ALT1_M = 250_000;

/**
 * Camera distance from the rocket in km for the automatic launch camera: 0.35 km up to 50 m, then
 * geometric growth (eased at both ends so there is no kink) to 3500 km at 250 km altitude, constant after.
 */
export function launchCameraDistanceKm(altitudeM: number): number {
  if (!(altitudeM > CAM_ALT0_M)) return CAM_NEAR_KM;
  if (altitudeM >= CAM_ALT1_M) return CAM_FAR_KM;
  const u = Math.log(altitudeM / CAM_ALT0_M) / Math.log(CAM_ALT1_M / CAM_ALT0_M);
  const s = u * u * (3 - 2 * u);
  return CAM_NEAR_KM * Math.pow(CAM_FAR_KM / CAM_NEAR_KM, s);
}

const WARP_SLOW = 2;
const WARP_SLOW_UNTIL_S = 6;
const WARP_FULL_AT_S = 60;

/** Playback speed during the launch: 2x for 6 s, easing up to `fullWarp` by 60 s after liftoff. */
export function launchWarp(tSinceLiftoff: number, fullWarp: number): number {
  if (!(tSinceLiftoff >= 0)) return 1;
  if (tSinceLiftoff >= WARP_FULL_AT_S) return fullWarp;
  const w = WARP_SLOW + (fullWarp - WARP_SLOW) * smoothstep(WARP_SLOW_UNTIL_S, WARP_FULL_AT_S, tSinceLiftoff);
  return fullWarp < WARP_SLOW ? Math.min(w, fullWarp) : w;
}

/** Seconds after liftoff at which LVM3 sheds its strap-ons, fairing and core stage. */
export interface LaunchStagingTimes { strapOnS: number; fairingS: number; coreS: number }

let stagingCache: LaunchStagingTimes | null = null;
/**
 * The published LVM3-M4 event times in the mission definition (`getMission('lvm3-m4').reference`, which
 * the physics flight is matched to); nominal values if an entry is missing.
 */
export function launchStagingTimes(): LaunchStagingTimes {
  if (stagingCache) return stagingCache;
  const ref = getMission('lvm3-m4')?.reference ?? [];
  const at = (label: string, fallback: number): number => {
    const t = ref.find((r) => r.label === label)?.t;
    return typeof t === 'number' && Number.isFinite(t) ? t : fallback;
  };
  stagingCache = { strapOnS: at('S200 separation', 127), fairingS: at('Fairing separation', 195), coreS: at('L110 separation', 305) };
  return stagingCache;
}

/** Copy of the mapping in app/missionView.ts `vehicleToLauncherSpec` (without the Falcon 9 extras). */
function toLauncherSpec(v: VehicleSpec): LauncherSpec {
  return {
    name: v.name,
    stages: v.stages.map((st) => ({
      name: st.name,
      length: st.length,
      radius: st.radius,
      engineCount: st.engineCount,
      ...(st.parallel ? { parallel: { ...st.parallel } } : {}),
    })),
    payload: { ...v.payload },
    ...(v.fairing ? { fairing: { ...v.fairing } } : {}),
  };
}

const finite3 = (v: THREE.Vector3): boolean => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);

// ------------------------------------------------------------------------------------------------
// Procedural textures (canvas; all return null where there is no DOM, e.g. in unit tests)
// ------------------------------------------------------------------------------------------------

/** Small seeded PRNG (mulberry32): the same picture and the same smoke every run. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTexture(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  try {
    const cv = document.createElement('canvas');
    cv.width = size; cv.height = size;
    const g = cv.getContext('2d');
    if (!g) return null;
    draw(g, size);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  } catch {
    return null;
  }
}

const PAD_PLANE_KM = 0.4;     // texture square: 400 m
const PAD_APRON_FRAC = 0.6;   // bright concrete: the central 240 m (120 m each way from the rocket)

/** Launch pad, seen from above: concrete apron, circular mount, flame trench, roads, stains. Alpha 0 off the concrete. */
function drawPad(g: CanvasRenderingContext2D, S: number): void {
  const rng = seeded(0x9ad01);
  const c = S / 2, a0 = (S * (1 - PAD_APRON_FRAC)) / 2, a1 = S - a0;
  g.clearRect(0, 0, S, S);
  // Roads leaving the apron (east, and north), with a faded centre line.
  g.lineCap = 'butt';
  g.strokeStyle = '#3f4144'; g.lineWidth = 13;
  g.beginPath(); g.moveTo(a1 - 6, c + 62); g.lineTo(S, c + 62); g.stroke();
  g.beginPath(); g.moveTo(c - 70, a0 + 6); g.lineTo(c - 70, 0); g.stroke();
  g.strokeStyle = 'rgba(190,185,150,0.55)'; g.lineWidth = 1; g.setLineDash([9, 9]);
  g.beginPath(); g.moveTo(a1, c + 62); g.lineTo(S, c + 62); g.stroke();
  g.beginPath(); g.moveTo(c - 70, a0); g.lineTo(c - 70, 0); g.stroke();
  g.setLineDash([]);
  // Apron: slabs of slightly different concrete.
  g.fillStyle = '#aeaca3';
  g.fillRect(a0, a0, a1 - a0, a1 - a0);
  const n = 8, cell = (a1 - a0) / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const v = (rng() - 0.5) * 0.1;
    g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
    g.fillRect(a0 + i * cell, a0 + j * cell, cell, cell);
  }
  g.strokeStyle = 'rgba(70,68,62,0.55)'; g.lineWidth = 1.2;
  for (let i = 0; i <= n; i++) {
    g.beginPath(); g.moveTo(a0 + i * cell, a0); g.lineTo(a0 + i * cell, a1); g.stroke();
    g.beginPath(); g.moveTo(a0, a0 + i * cell); g.lineTo(a1, a0 + i * cell); g.stroke();
  }
  g.strokeStyle = 'rgba(50,48,44,0.8)'; g.lineWidth = 2.5;
  g.strokeRect(a0, a0, a1 - a0, a1 - a0);
  // Stains and soot, kept on the concrete.
  g.save();
  g.beginPath(); g.rect(a0, a0, a1 - a0, a1 - a0); g.clip();
  for (let i = 0; i < 46; i++) {
    const x = a0 + rng() * (a1 - a0), y = a0 + rng() * (a1 - a0), r = 8 + rng() * 34;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(48,40,32,${0.08 + rng() * 0.14})`); gr.addColorStop(1, 'rgba(48,40,32,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  const soot = g.createRadialGradient(c, a1 - 20, 0, c, a1 - 20, 90);
  soot.addColorStop(0, 'rgba(18,16,14,0.55)'); soot.addColorStop(1, 'rgba(18,16,14,0)');
  g.fillStyle = soot; g.fillRect(c - 90, a1 - 110, 180, 200);
  g.restore();
  // Flame trench: a dark strip running south from the mount, edged with a lighter lip.
  g.fillStyle = '#26272a'; g.fillRect(c - 10, c, 20, a1 - c + 12);
  g.strokeStyle = '#74726a'; g.lineWidth = 2; g.strokeRect(c - 10, c, 20, a1 - c + 12);
  // Launch mount: a dark disc with a ring and hold-down blocks.
  g.fillStyle = '#4a4c50'; g.beginPath(); g.arc(c, c, 38, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#74767a'; g.lineWidth = 3; g.beginPath(); g.arc(c, c, 38, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#34363a'; g.beginPath(); g.arc(c, c, 21, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#8a8c90';
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2 + Math.PI / 4;
    g.fillRect(c + Math.cos(a) * 29 - 3, c + Math.sin(a) * 29 - 3, 6, 6);
  }
  // Tower footing (the tower stands 19 m east of the rocket axis, 1.28 px per metre).
  g.fillStyle = '#6a6c70'; g.fillRect(c + 19 * 1.28 - 13, c - 13, 26, 26);
  g.fillStyle = '#4c4e52'; g.fillRect(c + 19 * 1.28 - 7, c - 7, 14, 14);
}

/** Coastal scrub, abstract: mottled greens and browns, a sandy coast band and sea to the east, alpha falling to 0 at the rim. */
function drawGround(g: CanvasRenderingContext2D, S: number): void {
  const rng = seeded(0x51c0a57);
  g.fillStyle = '#5d6d42'; g.fillRect(0, 0, S, S);
  const palette = ['#4f6338', '#6b7a48', '#7d8450', '#5a4f35', '#7c6a45', '#425638', '#8a8b5a', '#6e5d3c'];
  const blob = (n: number, r0: number, r1: number, a0: number, a1: number): void => {
    for (let i = 0; i < n; i++) {
      g.globalAlpha = a0 + rng() * (a1 - a0);
      g.fillStyle = palette[Math.floor(rng() * palette.length)];
      g.beginPath(); g.arc(rng() * S, rng() * S, r0 + rng() * (r1 - r0), 0, Math.PI * 2); g.fill();
    }
  };
  blob(70, 24, 70, 0.1, 0.2);
  blob(1500, 3, 14, 0.18, 0.4);
  g.globalAlpha = 1;
  const coastX = (y: number): number => S * 0.62 + Math.sin(y * 0.021) * 15 + Math.sin(y * 0.057 + 1.3) * 6;
  // Sea (east), shallow to deep.
  g.beginPath(); g.moveTo(coastX(0), 0);
  for (let y = 0; y <= S; y += 4) g.lineTo(coastX(y), y);
  g.lineTo(S, S); g.lineTo(S, 0); g.closePath();
  const sea = g.createLinearGradient(S * 0.58, 0, S, 0);
  sea.addColorStop(0, '#5b9aa0'); sea.addColorStop(0.35, '#2f6783'); sea.addColorStop(1, '#1b4363');
  g.fillStyle = sea; g.fill();
  // Dry scrub to sand to surf, drawn along the coast line.
  const strokeCoast = (dx: number, w: number, style: string): void => {
    g.beginPath(); g.moveTo(coastX(0) + dx, 0);
    for (let y = 0; y <= S; y += 4) g.lineTo(coastX(y) + dx, y);
    g.lineWidth = w; g.strokeStyle = style; g.lineJoin = 'round'; g.stroke();
  };
  strokeCoast(-16, 40, 'rgba(176,160,112,0.35)');
  strokeCoast(-9, 18, 'rgba(208,193,142,0.95)');
  strokeCoast(2, 2.5, 'rgba(235,240,232,0.7)');
  // Dark scrub speckle on land.
  for (let i = 0; i < 1200; i++) {
    const x = rng() * S, y = rng() * S;
    if (x > coastX(y) - 28) continue;
    g.fillStyle = `rgba(28,40,24,${0.15 + rng() * 0.25})`;
    g.fillRect(x, y, 1 + rng() * 2, 1 + rng() * 2);
  }
  // Soft rim: opaque out to 80% of the radius, clear at the edge.
  g.globalCompositeOperation = 'destination-in';
  const rim = g.createRadialGradient(S / 2, S / 2, S * 0.5 * 0.8, S / 2, S / 2, S / 2);
  rim.addColorStop(0, 'rgba(0,0,0,1)'); rim.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rim; g.fillRect(0, 0, S, S);
  g.globalCompositeOperation = 'source-over';
}

/** Soft, lumpy puff for the pad smoke sprites. */
function drawPuff(g: CanvasRenderingContext2D, S: number): void {
  const rng = seeded(0xb0ff);
  g.clearRect(0, 0, S, S);
  for (let i = 0; i < 7; i++) {
    const x = S / 2 + (rng() - 0.5) * S * 0.3, y = S / 2 + (rng() - 0.5) * S * 0.3, r = S * (0.22 + rng() * 0.14);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
  }
  g.globalCompositeOperation = 'destination-in';
  const m = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(0.55, 'rgba(0,0,0,0.9)'); m.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = m; g.fillRect(0, 0, S, S);
  g.globalCompositeOperation = 'source-over';
}

/** Planar UVs for a ground-plane geometry centred on the origin, spanning `-r..r` in x and z. +x is east (right in the picture). */
function planarUv(geo: THREE.BufferGeometry, r: number): void {
  const pos = geo.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[2 * i] = pos.getX(i) / (2 * r) + 0.5;
    uv[2 * i + 1] = 0.5 - pos.getZ(i) / (2 * r);
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** A diffuse, rough material that follows the sun but keeps ~12% of its colour as a night floor. */
function groundMaterial(color: number, map: THREE.Texture | null, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, ...extra });
  if (map) {
    mat.map = map;
    mat.emissiveMap = map;
    mat.emissive.setRGB(0.12, 0.12, 0.12);
  } else {
    mat.color.setHex(color);
    mat.emissive.setHex(color).multiplyScalar(0.12);
  }
  return mat;
}

const SMOKE_PUFFS = 14;
const SMOKE_FULL_S = 6;
const SMOKE_GONE_S = 25;
const SMOKE_GONE_ALT_M = 1500;

interface Puff { ang: number; reach: number; rise: number; delay: number; size: number; grow: number; spin: number; rot0: number; peak: number }

// ------------------------------------------------------------------------------------------------
// View
// ------------------------------------------------------------------------------------------------

const M_TO_KM = 0.001;
const HIDE_ALT_M = 400_000;
const HIDE_AFTER_CORE_S = 60;
const GROUND_RADIUS_KM = 40;
const GROUND_FULL_M = 3000;
const GROUND_GONE_M = 40_000;
const Y_AXIS = new THREE.Vector3(0, 1, 0);

export function createLaunchView(): LaunchView {
  const def = getMission('lvm3-m4');
  if (!def) throw new Error('lvm3-m4 mission definition missing');
  const spec = toLauncherSpec(def.vehicle());
  const times = launchStagingTimes();

  // Separation time (seconds after liftoff) of each stage: strap-ons, then the first core stage; the
  // upper stage goes on to orbit.
  const firstCore = spec.stages.findIndex((s) => !s.parallel);
  const stageSepS = spec.stages.map((s, i) => (s.parallel ? times.strapOnS : i === firstCore ? times.coreS : null));

  const group = new THREE.Group();
  group.name = 'launch-view';
  group.visible = false;

  // ---- rocket (metres inside, scaled to km) ----
  const mesh = buildLauncherMesh(spec);
  const rocket = new THREE.Group();
  rocket.name = 'launch-rocket';
  rocket.scale.setScalar(M_TO_KM);
  rocket.add(mesh.group);

  // Exhaust: two additive cones sharing one geometry, wide and bright at the nozzles, fading to nothing
  // at the tip. The outer one is a wide orange glow, the core a narrower white-yellow flame.
  const plumeGeo = new THREE.ConeGeometry(1, 1, 20, 6, true);
  plumeGeo.rotateX(Math.PI); // apex down (-Y)
  plumeGeo.translate(0, -0.5, 0); // base at y = 0, apex at y = -1
  {
    const pos = plumeGeo.getAttribute('position');
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const k = Math.min(1, Math.max(0, -pos.getY(i))); // 0 at the base, 1 at the tip
      const f = Math.pow(1 - k, 1.4);
      col[3 * i] = f;
      col[3 * i + 1] = f * (0.55 + 0.4 * (1 - k));
      col[3 * i + 2] = f * (0.2 + 0.6 * (1 - k) * (1 - k));
    }
    plumeGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  const plumeBase = { vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false } as const;
  const plumeOuterMat = new THREE.MeshBasicMaterial({ ...plumeBase, color: 0xff9a50, opacity: 0.7 });
  const plumeCoreMat = new THREE.MeshBasicMaterial({ ...plumeBase, color: 0xfff4d8, opacity: 1 });
  const plumeOuter = new THREE.Mesh(plumeGeo, plumeOuterMat);
  const plumeCore = new THREE.Mesh(plumeGeo, plumeCoreMat);
  plumeOuter.name = 'launch-plume-outer'; plumeCore.name = 'launch-plume-core';
  for (const p of [plumeOuter, plumeCore]) { p.frustumCulled = false; p.visible = false; rocket.add(p); }
  // Draw the rocket after the ground (nested groups reset the group order, so set every object).
  rocket.traverse((o) => { o.renderOrder = 3; });
  rocket.visible = false;

  // ---- ground (kilometres, local +Y is up) ----
  const ground = new THREE.Group();
  ground.name = 'launch-ground';
  ground.renderOrder = 1;
  // Textures are made once (null without a DOM: the flat colours below are used instead).
  const groundTex = canvasTexture(512, drawGround);
  const padTex = canvasTexture(512, drawPad);
  const puffTex = canvasTexture(64, drawPuff);

  // The ground texture spans the whole 40 km disc. The inner 32 km is opaque; the outer ring carries the
  // texture's alpha falloff so the rim melts into the globe instead of ending in a hard edge.
  const innerKm = GROUND_RADIUS_KM * 0.8;
  const discGeo = new THREE.CircleGeometry(innerKm, 72);
  discGeo.rotateX(-Math.PI / 2);
  planarUv(discGeo, GROUND_RADIUS_KM);
  const ringGeo = new THREE.RingGeometry(innerKm, GROUND_RADIUS_KM, 72, 1);
  ringGeo.rotateX(-Math.PI / 2);
  planarUv(ringGeo, GROUND_RADIUS_KM);
  const padGeo = new THREE.PlaneGeometry(PAD_PLANE_KM, PAD_PLANE_KM);
  padGeo.rotateX(-Math.PI / 2);
  const discMat = groundMaterial(0x66704a, groundTex);
  const ringMat = groundMaterial(0x66704a, groundTex, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const padMat = groundMaterial(0x3a3c3a, padTex, padTex ? { alphaTest: 0.5 } : {});
  const disc = new THREE.Mesh(discGeo, discMat);
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  const pad = new THREE.Mesh(padGeo, padMat);
  pad.position.y = 0.002;
  if (!padTex) pad.scale.setScalar(PAD_APRON_FRAC); // flat fallback: just the apron
  disc.renderOrder = 0; ringMesh.renderOrder = 0; pad.renderOrder = 1;
  for (const m of [disc, ringMesh, pad]) m.frustumCulled = false;

  // Umbilical tower: a steel lattice, 60 m overall (54 m of frame and a 6 m lightning mast), 19 m east of
  // the rocket axis. One unit box geometry and one material; every member is that box, scaled.
  const towerGeo = new THREE.BoxGeometry(1, 1, 1);
  const towerMat = new THREE.MeshStandardMaterial({ color: 0x77808a, roughness: 0.95, metalness: 0, emissive: 0x77808a, emissiveIntensity: 0.12 });
  const tower = new THREE.Group();
  tower.name = 'launch-tower';
  tower.position.set(0.019, 0.002, 0);
  // three.js sorts by the nearest Group's renderOrder before a mesh's own. Left at 0, this nested group
  // would draw before the ground (group order 1), and the ground, which ignores depth, would paint over it.
  tower.renderOrder = 2;
  const addMember = (x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, rz = 0): void => {
    const m = new THREE.Mesh(towerGeo, towerMat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.rotation.set(rx, 0, rz);
    m.frustumCulled = false;
    m.renderOrder = 2;
    tower.add(m);
  };
  {
    // Members are drawn heavier than real steelwork so the tower still reads from 350 m away.
    const C = 0.0045, H = 0.054, panels = 3, ph = H / panels, post = 0.0026, beam = 0.0014, diag = 0.0011;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) addMember(sx * C, H / 2, sz * C, post, H, post); // 4 posts
    for (let p = 1; p <= panels; p++) {
      const y = p * ph;
      for (const s of [-1, 1]) {
        addMember(0, y, s * C, 2 * C, beam, beam); // rings
        addMember(s * C, y, 0, beam, beam, 2 * C);
      }
    }
    const len = Math.hypot(2 * C, ph), ang = Math.atan2(2 * C, ph);
    for (let p = 0; p < panels; p++) {
      const y = (p + 0.5) * ph, d = p % 2 ? 1 : -1; // alternate the lean panel to panel
      for (const s of [-1, 1]) {
        addMember(0, y, s * C, diag, len, diag, 0, d * ang * -1); // faces normal to z lean about z
        addMember(s * C, y, 0, diag, len, diag, d * ang, 0);      // faces normal to x lean about x
      }
    }
    // Two swing arms reaching toward the rocket (rocket axis is at tower x = -0.019).
    for (const y of [0.034, 0.047]) addMember(-0.00885, y, 0, 0.0094, 0.0016, 0.0016);
    addMember(0, H + 0.003, 0, 0.0003, 0.006, 0.0003); // lightning mast
  }

  // Pad smoke / steam: soft sprites that billow out and up around the pad as a pure function of time.
  const smoke = new THREE.Group();
  smoke.name = 'launch-smoke';
  smoke.visible = false;
  const puffRng = seeded(0x5a0c3);
  const puffs: Puff[] = [];
  const puffSprites: THREE.Sprite[] = [];
  const puffMats: THREE.SpriteMaterial[] = [];
  for (let i = 0; i < SMOKE_PUFFS; i++) {
    const r = puffRng;
    puffs.push({
      ang: (i / SMOKE_PUFFS) * Math.PI * 2 + (r() - 0.5) * 0.5, reach: 0.1 + 0.3 * r(), rise: 0.02 + 0.1 * r(),
      delay: r() * 1.2, size: 0.04 + 0.04 * r(), grow: 0.05 + 0.09 * r(), spin: (r() - 0.5) * 0.15,
      rot0: r() * Math.PI * 2, peak: 0.5 + 0.3 * r(),
    });
    const shade = 0.72 + 0.2 * r();
    const mat = new THREE.SpriteMaterial({
      ...(puffTex ? { map: puffTex } : {}), color: new THREE.Color(shade, shade * 0.99, shade * 0.97),
      transparent: true, depthWrite: false, opacity: 0, fog: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.frustumCulled = false; sprite.renderOrder = 4; sprite.visible = false;
    puffMats.push(mat); puffSprites.push(sprite); smoke.add(sprite);
  }

  ground.add(disc, ringMesh, pad, tower, smoke);
  ground.visible = false;
  group.add(ground, rocket);

  // The Earth in the scene is a coarse sphere whose vertices can stand above the pad: while the patch
  // is opaque it ignores the depth buffer (and writes its own), so the globe never hides it. The rim
  // ring is always blended (its alpha is the falloff) and so always depth-tested.
  const groundMats: { mat: THREE.Material; always: boolean; blended: boolean }[] = [
    { mat: discMat, always: true, blended: false }, { mat: ringMat, always: false, blended: true },
    { mat: padMat, always: true, blended: false }, { mat: towerMat, always: false, blended: false },
  ];
  let opacity = 1;
  const setGroundOpacity = (op: number): void => {
    opacity = op;
    const solid = op >= 0.999;
    for (const { mat, always, blended } of groundMats) {
      mat.opacity = solid ? 1 : op;
      // Whether a material is opaque is compiled into its shader (it forces alpha to 1), so the change
      // from solid to fading needs a recompile, not only a render-list move.
      const blend = blended || !solid;
      if (mat.transparent !== blend) { mat.transparent = blend; mat.needsUpdate = true; }
      mat.depthWrite = solid && !blended;
      mat.depthFunc = solid && always ? THREE.AlwaysDepth : THREE.LessEqualDepth;
    }
  };

  // Smoke pose and opacity from time since liftoff and height alone: nothing carries over between frames.
  const updateSmoke = (t: number, alt: number): void => {
    const strength = t >= 0 ? (1 - smoothstep(SMOKE_FULL_S, SMOKE_GONE_S, t)) * (1 - smoothstep(SMOKE_GONE_ALT_M * 0.6, SMOKE_GONE_ALT_M, alt)) : 0;
    const on = strength > 0.002;
    smoke.visible = on;
    if (!on) return;
    for (let i = 0; i < SMOKE_PUFFS; i++) {
      const p = puffs[i], sprite = puffSprites[i], mat = puffMats[i];
      const tau = t - p.delay;
      if (!(tau > 0)) { sprite.visible = false; continue; }
      sprite.visible = true;
      const out = 1 - Math.exp(-tau / 3.2);
      const dist = 0.03 + p.reach * out;
      const sz = p.size + p.grow * (1 - Math.exp(-tau / 4));
      sprite.position.set(Math.cos(p.ang) * dist, 0.4 * sz + p.rise * (1 - Math.exp(-tau / 5)), Math.sin(p.ang) * dist);
      sprite.scale.set(sz, sz, 1);
      mat.opacity = p.peak * strength * smoothstep(0, 0.6, tau) * (1 - 0.35 * out);
      mat.rotation = p.rot0 + p.spin * tau;
    }
  };

  // Pad capture.
  let padSet = false, padFromLiftoff = false, padRot0 = 0;
  const padPos = new THREE.Vector3();
  const padQuat = new THREE.Quaternion();
  const padUp = new THREE.Vector3();

  const sep: SeparationState = { stages: spec.stages.map(() => null), fairing: null };
  const up = new THREE.Vector3(), axis = new THREE.Vector3(), vel = new THREE.Vector3();
  const rotQ = new THREE.Quaternion();
  let disposed = false;

  function update(s: LaunchViewState): void {
    if (disposed) return;
    if (!finite3(s.posKm) || !finite3(s.velDir) || !Number.isFinite(s.altitudeM) || !Number.isFinite(s.tSinceLiftoff)) return;
    const len = s.posKm.length();
    if (!(len > 1e-9)) return;
    const earthRot = Number.isFinite(s.earthRotationRad) ? (s.earthRotationRad as number) : 0;
    const alt = Math.max(0, s.altitudeM);
    const t = s.tSinceLiftoff;

    // Capture the pad: the first call, or the first call at or before liftoff if the first one was later.
    if (!padSet || (!padFromLiftoff && t <= 0)) {
      padSet = true;
      padFromLiftoff = t <= 0;
      padPos.copy(s.posKm);
      padRot0 = earthRot;
      padUp.copy(padPos).multiplyScalar(1 / len);
      padQuat.setFromUnitVectors(Y_AXIS, padUp);
    }

    // Attitude: local vertical on the pad, turning into the ground-relative velocity as it climbs.
    up.copy(s.posKm).multiplyScalar(1 / len);
    axis.copy(up);
    const vLen = s.velDir.length();
    if (vLen > 1e-6) {
      vel.copy(s.velDir).multiplyScalar(1 / vLen);
      const w = smoothstep(200, 60_000, alt);
      axis.lerpVectors(up, vel, w);
      if (axis.lengthSq() < 1e-12) axis.copy(up); else axis.normalize();
    }
    rocket.position.copy(s.posKm);
    rocket.quaternion.setFromUnitVectors(Y_AXIS, axis);

    // Staging, from the times since each separation.
    for (let i = 0; i < sep.stages.length; i++) {
      const ts = stageSepS[i];
      sep.stages[i] = ts !== null && t >= ts ? t - ts : null;
    }
    sep.fairing = t >= times.fairingS ? t - times.fairingS : null;
    updateLauncherStaging(mesh, spec, sep);

    // Exhaust.
    const rocketVisible = alt <= HIDE_ALT_M && t <= times.coreS + HIDE_AFTER_CORE_S;
    rocket.visible = rocketVisible;
    const plumeOn = rocketVisible && s.burning && t < times.coreS;
    plumeOuter.visible = plumeOn;
    plumeCore.visible = plumeOn;
    if (plumeOn) {
      const r = 4.4 + 5.5 * smoothstep(0, 120_000, alt);
      const len = 55 + 90 * smoothstep(0, 100_000, alt);
      plumeOuter.scale.set(r, len, r);
      plumeCore.scale.set(r * 0.42, len * 0.8, r * 0.42);
    }
    updateSmoke(t, alt);

    // Ground: fixed to the pad (turning with the Earth), fading out as the globe takes over.
    const op = 1 - smoothstep(GROUND_FULL_M, GROUND_GONE_M, alt);
    setGroundOpacity(op);
    ground.visible = op > 0.001;
    rotQ.setFromAxisAngle(Y_AXIS, earthRot - padRot0);
    ground.position.copy(padPos).applyQuaternion(rotQ);
    ground.quaternion.copy(rotQ).multiply(padQuat);

    group.visible = rocket.visible || ground.visible;
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    disposeLauncher(mesh);
    plumeGeo.dispose(); plumeOuterMat.dispose(); plumeCoreMat.dispose();
    discGeo.dispose(); ringGeo.dispose(); padGeo.dispose(); towerGeo.dispose();
    discMat.dispose(); ringMat.dispose(); padMat.dispose(); towerMat.dispose();
    for (const m of puffMats) m.dispose();
    groundTex?.dispose(); padTex?.dispose(); puffTex?.dispose();
    group.removeFromParent();
  }

  return {
    group, rocket, ground, mesh,
    get groundOpacity() { return opacity; },
    update, dispose,
  };
}
