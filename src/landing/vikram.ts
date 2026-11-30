/**
 * Chandrayaan-3 Vikram lander and Pragyan rover for the Moon page, built from primitives (metres).
 * Body +Y is the thrust axis. The origin is the centre of mass: the footpad undersides are `cgh`
 * below it, on a circle of radius `foot` (the contact model's feet lie on the body X and Z axes).
 * Cheap on purpose: shared geometry and materials, under 45 meshes and 6,000 triangles, three small
 * procedural textures (gold foil crinkle, solar cell grid, wheel lugs) that vanish without a DOM.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface LanderModel { group: THREE.Group; plumes: THREE.Mesh[]; rover: THREE.Group; ramp: THREE.Mesh }

/** Hinge of the rover ramp in the body frame (on the +X face, near the underside). */
export const RAMP_HINGE = { x: 1.0, y: -0.36 };
/** Width of the ramp (body Z). Pragyan is 0.75 m wide. */
export const RAMP_WIDTH = 1.0;
/** Pad radius; the footpad underside is `cgh` below the centre of mass. */
export const PAD_RADIUS = 0.24;

/** Engine flicker as a pure function of time (s) and engine index: 0.9 to 1.1. */
export function plumeFlicker(t: number, i: number): number {
  return 1 + 0.06 * Math.sin(t * 47 + i * 2.1) + 0.04 * Math.sin(t * 83.3 + i * 5.7);
}

type Ctx = { fillStyle: string; fillRect(x: number, y: number, w: number, h: number): void; beginPath(): void; moveTo(x: number, y: number): void; lineTo(x: number, y: number): void; closePath(): void; fill(): void };

/** A small repeating canvas texture, or null when there is no document (tests, workers). */
function canvasTexture(w: number, h: number, draw: (c: Ctx) => void, repeat: [number, number]): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d') as Ctx | null;
  if (!c) return null;
  draw(c);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 4;
  return t;
}

/** Deterministic pseudo-random numbers so the foil looks the same on every build. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function foilBump(): THREE.CanvasTexture | null {
  return canvasTexture(128, 128, (c) => {
    const r = rng(7);
    c.fillStyle = '#808080';
    c.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 320; i++) { // small crinkled facets
      const x = r() * 128, y = r() * 128, s = 6 + r() * 14, g = Math.floor(70 + r() * 120);
      c.fillStyle = `rgb(${g},${g},${g})`;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + (r() - 0.3) * s, y + (r() - 0.5) * s);
      c.lineTo(x + (r() - 0.5) * s, y + (r() - 0.2) * s);
      c.closePath();
      c.fill();
    }
  }, [2, 2]);
}

function cellGrid(): THREE.CanvasTexture | null {
  return canvasTexture(128, 64, (c) => {
    c.fillStyle = '#172552';
    c.fillRect(0, 0, 128, 64);
    c.fillStyle = '#5f78b8'; // busbars between the cells
    for (let x = 0; x < 128; x += 16) c.fillRect(x, 0, 1.5, 64);
    for (let y = 0; y < 64; y += 16) c.fillRect(0, y, 128, 1.5);
    c.fillStyle = '#26397a';
    for (let x = 8; x < 128; x += 16) c.fillRect(x, 0, 0.8, 64);
  }, [1, 1]);
}

function lugs(): THREE.CanvasTexture | null {
  return canvasTexture(64, 16, (c) => {
    c.fillStyle = '#3a3d44';
    c.fillRect(0, 0, 64, 16);
    c.fillStyle = '#12141a'; // deep chevron lugs around the rim
    for (let x = 0; x < 64; x += 8) c.fillRect(x, 0, 4, 16);
  }, [1, 1]);
}

/** Make `mat.dispose()` free these textures too (disposeGroup only frees textures flagged as its own). */
function ownTextures(mat: THREE.Material, ...tex: (THREE.Texture | null)[]): void {
  const base = mat.dispose.bind(mat);
  mat.dispose = () => { for (const t of tex) t?.dispose(); base(); };
}

/** Soft additive plume: an outer and an inner cone, base at the nozzle exit (y = 0), tip at y = -1, fading to the tip. */
function plumeGeometry(): THREE.BufferGeometry {
  const cone = (r: number, rgb: [number, number, number]): THREE.BufferGeometry => {
    const g = new THREE.ConeGeometry(r, 1, 16, 1, true);
    g.rotateX(Math.PI); // apex down
    g.translate(0, -0.5, 0);
    const pos = g.getAttribute('position'), col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const f = Math.pow(Math.max(0, 1 + pos.getY(i)), 1.3);
      col[i * 3] = rgb[0] * f; col[i * 3 + 1] = rgb[1] * f; col[i * 3 + 2] = rgb[2] * f;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  };
  const merged = mergeGeometries([cone(0.28, [0.3, 0.45, 0.85]), cone(0.13, [0.85, 0.92, 1.0])]);
  return merged ?? cone(0.28, [0.5, 0.6, 0.9]);
}

const Y = new THREE.Vector3(0, 1, 0);

export function buildVikram(cgh: number, foot: number): LanderModel {
  // Body frame as the sim expects: feet on the X and Z axes. The box is built with its legs at the
  // corners and then turned 45 degrees so the drawn feet are the ones that touch the ground.
  const outer = new THREE.Group(), group = new THREE.Group();
  group.rotation.y = Math.PI / 4;
  outer.add(group);

  const bump = foilBump(), grid = cellGrid(), lug = lugs();
  const gold = new THREE.MeshStandardMaterial({ color: 0xd8a640, roughness: 0.42, metalness: 0.5, bumpMap: bump, bumpScale: 1.2 });
  const grey = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.6, metalness: 0.3 });
  const white = new THREE.MeshStandardMaterial({ color: 0xdfe3e8, roughness: 0.5, metalness: 0.2, side: THREE.DoubleSide });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.7, side: THREE.DoubleSide });
  const cell = new THREE.MeshStandardMaterial({ color: 0xffffff, map: grid, roughness: 0.35, metalness: 0.55 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: lug, roughness: 0.8, metalness: 0.2 });
  const plumeMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  ownTextures(gold, bump);
  ownTextures(cell, grid);
  ownTextures(wheelMat, lug);

  const mk = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, name: string, x = 0, y = 0, z = 0): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };

  // Body: 2.0 x 1.2 x 2.0 m box in gold foil (bottom at -0.375, as the ramp hinge expects).
  mk(group, new THREE.BoxGeometry(2.0, 1.2, 2.0), gold, 'body', 0, 0.225, 0);
  // Solar panels on three side faces (the fourth, +X, carries the ramp).
  const panelGeo = new THREE.BoxGeometry(1.8, 1.0, 0.03);
  for (const [x, z, ry] of [[0, 1.015, 0], [0, -1.015, Math.PI], [-1.015, 0, -Math.PI / 2]] as const) {
    const p = mk(group, panelGeo, cell, 'solar', x, 0.225, z);
    p.rotation.y = ry;
  }

  // Top deck (deck plane at y = 0.825): dish, horn, ChaSTE housing, retroreflector, instrument box, mast.
  const dishGeo = new THREE.LatheGeometry([[0, 0], [0.035, 0], [0.035, 0.14], [0.1, 0.16], [0.2, 0.2], [0.3, 0.27]].map(([x, y]) => new THREE.Vector2(x, y)), 16);
  mk(group, dishGeo, white, 'dish', -0.4, 0.825, -0.4);
  mk(group, new THREE.CylinderGeometry(0.14, 0.05, 0.22, 12, 1, true), white, 'horn', -0.45, 0.935, 0.5);
  mk(group, new THREE.BoxGeometry(0.34, 0.14, 0.28), grey, 'chaste', 0.35, 0.895, -0.45);
  mk(group, new THREE.BoxGeometry(0.12, 0.05, 0.12), dark, 'retroreflector', -0.55, 0.85, 0.05);
  mk(group, new THREE.BoxGeometry(0.26, 0.12, 0.2), grey, 'instrument', 0.15, 0.885, 0.4);
  mk(group, new THREE.CylinderGeometry(0.02, 0.025, 0.5, 6), grey, 'mast', 0.6, 1.075, 0.6);

  // Four 800 N engines at the corners of the underside: bell plus a soft additive plume (hidden until firing).
  const bellGeo = new THREE.LatheGeometry([[0.2, -0.17], [0.16, -0.1], [0.115, -0.02], [0.085, 0.07], [0.07, 0.17]].map(([x, y]) => new THREE.Vector2(x, y)), 14);
  const plumeGeo = plumeGeometry();
  const plumes: THREE.Mesh[] = [];
  for (const [x, z] of [[0.5, 0.5], [-0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]]) {
    mk(group, bellGeo, dark, 'bell', x, -0.54, z);
    const plume = mk(group, plumeGeo, plumeMat, 'plume', x, -0.71, z);
    plume.visible = false;
    plumes.push(plume);
  }

  // Four legs: a main strut from the body side to the footpad, a brace from the underside, a round pad.
  // The pad underside is exactly `cgh` below the centre of mass, at radius `foot`, as the contact model has it.
  const padTop = -cgh + 0.09;
  const strutFrom = (r: number, y: number, c: number, s: number) => new THREE.Vector3(c * r, y, s * r);
  const c0 = Math.cos(Math.PI / 4), s0 = Math.sin(Math.PI / 4);
  const hip = strutFrom(1.3, 0.1, c0, s0), padPt = strutFrom(foot, padTop, c0, s0);
  const mid = hip.clone().lerp(padPt, 0.62), root = strutFrom(1.0, -0.3, c0, s0);
  const strutGeo = new THREE.CylinderGeometry(0.045, 0.045, hip.distanceTo(padPt), 8);
  const braceGeo = new THREE.CylinderGeometry(0.03, 0.03, root.distanceTo(mid), 6);
  const padGeo = new THREE.CylinderGeometry(0.15, PAD_RADIUS, 0.09, 16);
  const q = new THREE.Quaternion();
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2 + Math.PI / 4, c = Math.cos(a), s = Math.sin(a);
    const h = strutFrom(1.3, 0.1, c, s), p = strutFrom(foot, padTop, c, s), m = h.clone().lerp(p, 0.62), rt = strutFrom(1.0, -0.3, c, s);
    const strut = mk(group, strutGeo, grey, 'strut');
    strut.position.copy(h).add(p).multiplyScalar(0.5);
    strut.quaternion.copy(q.setFromUnitVectors(Y, p.clone().sub(h).normalize()));
    const brace = mk(group, braceGeo, grey, 'brace');
    brace.position.copy(rt).add(m).multiplyScalar(0.5);
    brace.quaternion.copy(q.setFromUnitVectors(Y, m.clone().sub(rt).normalize()));
    mk(group, padGeo, grey, 'pad', c * foot, -cgh + 0.045, s * foot);
  }

  // The ramp: a side panel hinged near the underside of the +X face. Stowed it stands against the face
  // (rotation.z = PI / 2); main.ts folds it down about Z to -atan((cgh - 0.36) / 1.7).
  const rampGeo = new THREE.BoxGeometry(1.9, 0.04, RAMP_WIDTH);
  rampGeo.translate(0.95, -0.02, 0); // hinge at the origin, deck surface at y = 0, length along +X
  const ramp = mk(group, rampGeo, grey, 'ramp', RAMP_HINGE.x, RAMP_HINGE.y, 0);
  ramp.rotation.z = Math.PI / 2;

  // Pragyan: 6-wheel rocker-bogie rover, 0.9 x 0.75 x 0.85 m, facing +X. Its origin is on the ground
  // under the wheels; hidden inside the body until the ramp is down.
  const rover = new THREE.Group();
  mk(rover, new THREE.BoxGeometry(0.6, 0.2, 0.42), gold, 'chassis', 0, 0.34, 0);
  const wheelGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.09, 16);
  wheelGeo.rotateX(Math.PI / 2); // axle along Z
  for (const wx of [-0.33, 0, 0.33]) for (const wz of [-0.33, 0.33]) mk(rover, wheelGeo, wheelMat, 'wheel', wx, 0.12, wz);
  const rockerGeo = new THREE.BoxGeometry(0.72, 0.03, 0.03);
  for (const wz of [-0.3, 0.3]) mk(rover, rockerGeo, grey, 'rocker', 0, 0.22, wz);
  // Solar deck stood up on a rear hinge, antenna mast and two navigation cameras at the front.
  const deckGeo = new THREE.BoxGeometry(0.6, 0.02, 0.5);
  deckGeo.translate(0.3, 0.01, 0);
  const deck = mk(rover, deckGeo, cell, 'roverPanel', -0.3, 0.44, 0);
  deck.rotation.z = 0.62;
  mk(rover, new THREE.CylinderGeometry(0.01, 0.015, 0.4, 6), grey, 'antenna', 0.24, 0.64, 0.12);
  const camGeo = new THREE.BoxGeometry(0.04, 0.05, 0.05);
  for (const wz of [-0.1, 0.1]) mk(rover, camGeo, dark, 'navcam', 0.32, 0.4, wz);
  rover.visible = false;
  group.add(rover);

  return { group: outer, plumes, rover, ramp };
}
