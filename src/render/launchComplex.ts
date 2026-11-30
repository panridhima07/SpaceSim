import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Launch complex for the mission view. Local frame (the mission pad group): +X east, +Y up, +Z south,
// metres, the vehicle axis on x = z = 0 and the top of the launch mount at y = 0. Everything is sized
// from the numeric inputs only and is deterministic (no Math.random).
//
// Layout (all draw calls: 10)
//   +Z side   umbilical tower (lattice, 1.15x vehicle height, swing arms, lightning mast, red light)
//   +X side   flame trench opening in the apron, with a deflector inside; tank farm further out
//   -X/-Z     crawlerway leading toward the assembly building (same bearing as the terrain's road)
//   ring      four lightning masts with catenary wires, water tower, propellant tanks outside the ring
// Nothing above y = 0 lies inside a cylinder of radius maxRadius + 1 around the vehicle axis.

export interface LaunchComplexParams {
  /** Total height of the launch vehicle, m. */
  vehicleHeight: number;
  /** Maximum radius of the launch vehicle including boosters, m. */
  maxRadius: number;
  /** Optional: radius of the core stage alone, m (defaults to maxRadius). Sizes the mount opening. */
  baseRadius?: number;
  /** Optional: vehicle has strap-on boosters (default: true when baseRadius is given and smaller than maxRadius). */
  strapOns?: boolean;
}

const COLORS = {
  concrete: 0xa3a39d,
  pedestal: 0x525760,
  tower: 0xc94a38,
  platform: 0x8a8f98,
  lightning: 0xd8dce3,
  trench: 0x2c3038,
  deflector: 0x3a3f48,
  asphalt: 0x3a3d42,
  tank: 0xdfe2e6,
  steel: 0x7d838c,
  wire: 0x9aa0a8,
  warning: 0xff2a1a,
} as const;

/** Pad-local height of the open ground around the apron (matches the terrain). */
const GROUND_Y = -2.1;
const APRON_TOP = -2;
/** Bearing of the crawlerway (same as the terrain's road to the assembly building). */
const ROAD_DIR = Math.atan2(420, -1100);

function makeMat(color: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.7,
    metalness: 0.1,
    flatShading: true,
  });
}

/** Collects coloured primitives and merges them into one vertex-coloured geometry. */
class Parts {
  private readonly parts: THREE.BufferGeometry[] = [];

  private push(g: THREE.BufferGeometry, color: number, x: number, y: number, z: number, rx: number, ry: number, rz: number): void {
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = c.r;
      arr[i * 3 + 1] = c.g;
      arr[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    if (rz) g.rotateZ(rz);
    g.translate(x, y, z);
    this.parts.push(g);
  }

  box(w: number, h: number, d: number, color: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): void {
    this.push(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz);
  }

  /** Box given by its min/max corners. */
  span(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: number): void {
    this.box(x1 - x0, y1 - y0, z1 - z0, color, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  }

  cyl(rTop: number, rBottom: number, h: number, seg: number, color: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): void {
    this.push(new THREE.CylinderGeometry(rTop, rBottom, h, seg), color, x, y, z, rx, ry, rz);
  }

  sphere(r: number, color: number, x: number, y: number, z: number): void {
    this.push(new THREE.SphereGeometry(r, 16, 10), color, x, y, z, 0, 0, 0);
  }

  build(): THREE.BufferGeometry {
    const merged = this.parts.length > 0 ? mergeGeometries(this.parts, false) : null;
    for (const g of this.parts) g.dispose();
    this.parts.length = 0;
    return merged ?? new THREE.BufferGeometry();
  }
}

/** Deterministic concrete texture; null when there is no DOM canvas (node tests, workers). */
function makeConcreteTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  let seed = 1234567;
  const rnd = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  ctx.fillStyle = '#b4b4ae';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3200; i++) {
    const v = 150 + Math.floor(rnd() * 60);
    ctx.fillStyle = `rgba(${v},${v},${v - 4},0.35)`;
    ctx.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  for (let i = 0; i < 6; i++) {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 14 + rnd() * 22);
    g.addColorStop(0, 'rgba(60,58,52,0.22)');
    g.addColorStop(1, 'rgba(60,58,52,0)');
    ctx.save();
    ctx.translate(rnd() * 256, rnd() * 256);
    ctx.fillStyle = g;
    ctx.fillRect(-40, -40, 80, 80);
    ctx.restore();
  }
  ctx.strokeStyle = 'rgba(70,70,66,0.7)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 254, 254);
  ctx.strokeStyle = 'rgba(70,70,66,0.3)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(128, 0);
  ctx.lineTo(128, 256);
  ctx.moveTo(0, 128);
  ctx.lineTo(256, 128);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1 / 20, 1 / 20);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Steel lattice tower in world coordinates: square plan of side w centred on (cx, cz), base at y = 0. */
function addLatticeTower(p: Parts, cx: number, cz: number, w: number, h: number): void {
  const half = w / 2;
  const col = 0.5;
  const beam = 0.28;
  const brace = beam * 0.8;
  const bays = Math.max(2, Math.round(h / 4.5));
  const bay = h / bays;
  const platEvery = Math.max(1, Math.round(12 / bay));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box(col, h, col, COLORS.tower, cx + sx * half, h / 2, cz + sz * half);
  const diag = Math.hypot(w, bay);
  const ang = Math.atan2(bay, w);
  for (let i = 0; i <= bays; i++) {
    const y = Math.min(h - beam / 2, Math.max(beam / 2, i * bay));
    for (const sz of [-1, 1]) p.box(w, beam, beam, COLORS.tower, cx, y, cz + sz * half);
    for (const sx of [-1, 1]) p.box(beam, beam, w, COLORS.tower, cx + sx * half, y, cz);
    if (i < bays) {
      const yc = i * bay + bay / 2;
      for (const sz of [-1, 1]) {
        p.box(diag, brace, brace, COLORS.tower, cx, yc, cz + sz * half, 0, 0, ang);
        p.box(diag, brace, brace, COLORS.tower, cx, yc, cz + sz * half, 0, 0, -ang);
      }
      for (const sx of [-1, 1]) {
        p.box(brace, brace, diag, COLORS.tower, cx + sx * half, yc, cz, ang, 0, 0);
        p.box(brace, brace, diag, COLORS.tower, cx + sx * half, yc, cz, -ang, 0, 0);
      }
    }
    if (i > 0 && i % platEvery === 0) p.box(w + 1.6, 0.25, w + 1.6, COLORS.platform, cx, y, cz);
  }
}

export function buildLaunchComplex(params: LaunchComplexParams): THREE.Group {
  const { vehicleHeight: H, maxRadius } = params;
  const baseRadius = params.baseRadius ?? maxRadius;
  const strapOns = params.strapOns ?? (params.baseRadius !== undefined && maxRadius > params.baseRadius + 0.25);
  const group = new THREE.Group();
  group.name = 'launch-complex';

  const sc = Math.min(1.7, Math.max(0.8, H / 45));
  const clearR = maxRadius + 1; // nothing above the mount enters this cylinder

  // Mount opening (half-width, square) and the flame trench slot around it.
  let open = Math.max(2.6, baseRadius * 0.8 + 0.4);
  if (strapOns) open = Math.max(open, maxRadius * 0.75 + 0.4);
  const slot = open + 1;
  const mountHalf = Math.max(7, Math.max(maxRadius, open) + 3);

  // Umbilical tower on the +Z side.
  const towerW = Math.max(6, 0.12 * H);
  const towerGap = 4;
  const towerFace = clearR + towerGap; // inner face z
  const towerCz = towerFace + towerW / 2;
  const towerH = 1.15 * H;
  const mastH = Math.max(6, 0.1 * H);

  // Apron half-size contains the mount, the slot and the tower footprint.
  const apronHalf = Math.max(32, towerFace + towerW + 6, mountHalf + 8);

  const mainMat = new THREE.MeshStandardMaterial({
    roughness: 0.72,
    metalness: 0.12,
    flatShading: true,
    vertexColors: true,
  });

  // --- Apron top (textured), a polygon with the flame-trench notch cut out toward +X. ---
  const shape = new THREE.Shape();
  const h = apronHalf;
  const pts: Array<[number, number]> = [
    [-h, -h],
    [h, -h],
    [h, -slot],
    [-slot, -slot],
    [-slot, slot],
    [h, slot],
    [h, h],
    [-h, h],
  ];
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();
  const apronGeo = new THREE.ShapeGeometry(shape);
  apronGeo.rotateX(-Math.PI / 2);
  apronGeo.translate(0, APRON_TOP, 0);
  const apronMat = makeMat(0xb9b9b3);
  const tex = makeConcreteTexture();
  if (tex) apronMat.map = tex;
  const apron = new THREE.Mesh(apronGeo, apronMat);
  apron.name = 'pad-apron';
  group.add(apron);

  // --- Static ground-level structure (everything at y <= 0). ---
  const g = new Parts();
  const slabTop = APRON_TOP - 0.05;
  const slabBottom = -8;
  g.span(-h, -slot, slabBottom, slabTop, -h, h, COLORS.concrete);
  g.span(-slot, h, slabBottom, slabTop, slot, h, COLORS.concrete);
  g.span(-slot, h, slabBottom, slabTop, -h, -slot, COLORS.concrete);
  g.span(-slot, h, slabBottom - 1, slabBottom, -slot, slot, COLORS.trench);
  // Deflector plate sloping down toward +X under the mount opening.
  const defLen = slot * 2.4;
  const defDrop = 3.2;
  g.box(defLen, 0.7, slot * 1.9, COLORS.deflector, slot * 0.35, -6.2, 0, 0, 0, -Math.atan2(defDrop, defLen));
  // Launch mount: a table with a square opening above the trench.
  const mt = 0;
  const mb = -2;
  g.span(-mountHalf, mountHalf, mb, mt, open, mountHalf, COLORS.pedestal);
  g.span(-mountHalf, mountHalf, mb, mt, -mountHalf, -open, COLORS.pedestal);
  g.span(-mountHalf, -open, mb, mt, -open, open, COLORS.pedestal);
  g.span(open, mountHalf, mb, mt, -open, open, COLORS.pedestal);
  // Crawlerway toward the assembly building.
  const roadStart = h / Math.max(Math.abs(Math.cos(ROAD_DIR)), Math.abs(Math.sin(ROAD_DIR))) - 2;
  const roadLen = 150;
  const rd = roadStart + roadLen / 2;
  g.box(roadLen, 0.2, 16, COLORS.asphalt, rd * Math.cos(ROAD_DIR), -2.0, -rd * Math.sin(ROAD_DIR), 0, ROAD_DIR, 0);
  const ground = new THREE.Mesh(g.build(), mainMat);
  ground.name = 'pad-ground';
  group.add(ground);

  // --- Umbilical tower, swing arms, lightning mast. ---
  const t = new Parts();
  addLatticeTower(t, 0, towerCz, towerW, towerH);
  const armFracs = H > 60 ? [0.3, 0.5, 0.7, 0.88] : [0.38, 0.62, 0.86];
  const armLen = towerFace - clearR;
  for (const f of armFracs) {
    const y = H * f;
    t.box(1.8, 1.4, armLen, COLORS.tower, 0, y, clearR + armLen / 2);
    t.box(0.3, 0.3, armLen * 0.9, COLORS.tower, 0, y - 1.1, clearR + armLen / 2, Math.atan2(1, armLen), 0, 0);
  }
  t.cyl(0.12, 0.2, mastH, 6, COLORS.lightning, 0, towerH + mastH / 2, towerCz);
  const tower = new THREE.Mesh(t.build(), mainMat);
  tower.name = 'umbilical-tower';
  group.add(tower);

  // --- Four lightning masts with catenary wires. ---
  const a = Math.max(45, 1.1 * H);
  const lightH = 1.1 * H + 8;
  const m = new Parts();
  m.cyl(0.15, 0.5, lightH, 8, COLORS.lightning, 0, lightH / 2, 0);
  const mastGeo = m.build();
  const masts: Array<[number, number]> = [
    [a, a],
    [a, -a],
    [-a, -a],
    [-a, a],
  ];
  const lightPts: Array<[number, number, number]> = [[0, towerH + mastH + 0.3, towerCz]];
  masts.forEach(([mx, mz], i) => {
    const mast = new THREE.Mesh(mastGeo, mainMat);
    mast.name = `lightning-tower-${i + 1}`;
    mast.position.set(mx, GROUND_Y, mz);
    group.add(mast);
    lightPts.push([mx, GROUND_Y + lightH + 0.3, mz]);
  });
  const wire: number[] = [];
  const segs = 12;
  const topY = GROUND_Y + lightH - 0.2;
  for (let i = 0; i < 4; i++) {
    const p0 = masts[i];
    const p1 = masts[(i + 1) % 4];
    const span = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const sag = span * 0.03;
    let prev: [number, number, number] | null = null;
    for (let k = 0; k <= segs; k++) {
      const u = k / segs;
      const cur: [number, number, number] = [
        p0[0] + (p1[0] - p0[0]) * u,
        topY - sag * (1 - (2 * u - 1) ** 2),
        p0[1] + (p1[1] - p0[1]) * u,
      ];
      if (prev) wire.push(...prev, ...cur);
      prev = cur;
    }
  }
  const wireGeo = new THREE.BufferGeometry();
  wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
  const wires = new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: COLORS.wire }));
  wires.name = 'lightning-wires';
  group.add(wires);

  // --- Furniture above ground: propellant tanks, water tower. ---
  const f = new Parts();
  const sphereR = 3.5 * sc;
  for (const [tx, tz] of [
    [1.9 * a, 0.55 * a],
    [1.9 * a, 0.55 * a + 4.4 * sc * 2],
  ] as const) {
    const baseH = 1.6 * sc;
    f.cyl(sphereR * 0.45, sphereR * 0.55, baseH, 10, COLORS.steel, tx, GROUND_Y + baseH / 2, tz);
    f.sphere(sphereR, COLORS.tank, tx, GROUND_Y + baseH + sphereR - 0.3, tz);
  }
  {
    const bx = 1.8 * a;
    const bz = -0.9 * a;
    const br = 2.2 * sc;
    f.cyl(br, br, 14 * sc, 14, COLORS.tank, bx, GROUND_Y + br + 1, bz, 0, 0, Math.PI / 2);
    for (const dx of [-4.5, 4.5]) f.box(1.2, 1, br * 1.6, COLORS.steel, bx + dx * sc, GROUND_Y + 0.5, bz);
  }
  {
    const wx = -0.5 * a;
    const wz = 1.9 * a;
    const legH = 0.4 * H;
    const tr = 0.08 * H;
    const th = 0.1 * H;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) f.box(0.5, legH, 0.5, COLORS.steel, wx + sx * tr * 0.8, GROUND_Y + legH / 2, wz + sz * tr * 0.8);
    f.cyl(tr, tr, th, 16, COLORS.tank, wx, GROUND_Y + legH + th / 2, wz);
    f.cyl(0.05, tr * 1.05, th * 0.35, 16, COLORS.steel, wx, GROUND_Y + legH + th + th * 0.175, wz);
  }
  const furniture = new THREE.Mesh(f.build(), mainMat);
  furniture.name = 'pad-furniture';
  group.add(furniture);

  // --- Aviation warning lights (small emissive spheres) on the tower and mast tops. ---
  const lp = new Parts();
  for (const [lx, ly, lz] of lightPts) lp.sphere(0.45, COLORS.warning, lx, ly, lz);
  const lightMat = new THREE.MeshStandardMaterial({
    color: COLORS.warning,
    emissive: COLORS.warning,
    emissiveIntensity: 1.6,
    roughness: 0.5,
    metalness: 0,
    vertexColors: true,
  });
  const lights = new THREE.Mesh(lp.build(), lightMat);
  lights.name = 'warning-lights';
  lights.castShadow = false;
  group.add(lights);

  return group;
}

/** Frees every geometry, material and texture the complex created. Safe to call more than once. */
export function disposeLaunchComplex(group: THREE.Group): void {
  const materials = new Set<THREE.Material>();
  const geometries = new Set<THREE.BufferGeometry>();
  group.traverse((obj) => {
    const o = obj as THREE.Mesh;
    if (!(o.isMesh || (obj as THREE.Line).isLine)) return;
    geometries.add(o.geometry);
    if (Array.isArray(o.material)) {
      for (const mat of o.material) materials.add(mat);
    } else if (o.material) {
      materials.add(o.material);
    }
  });
  for (const geo of geometries) geo.dispose();
  for (const mat of materials) {
    (mat as THREE.MeshStandardMaterial).map?.dispose();
    mat.dispose();
  }
}
