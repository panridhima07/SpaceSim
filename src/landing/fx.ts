// Visual effects for the Moon page. Factories only: they take THREE objects and numbers and know
// nothing about the page. Units are whatever the caller's scene uses.
import * as THREE from 'three';

/**
 * Thin blue rim for a planet's atmosphere. The shell is 1.8 % larger than the body and drawn from
 * the inside, so it glows at the limb and fades to nothing toward the centre of the disc.
 */
export function createAtmosphere(radius: number): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float facing = clamp(1.0 - abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);
        float alpha = pow(facing, 3.0) * 0.9;
        gl_FragColor = vec4(vec3(0.35, 0.6, 1.0), alpha);
      }
    `,
    side: THREE.BackSide,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(radius * 1.018, 64, 32), material);
}

// ------------------------------------------------------------------------------------------------
// Landing dust

const DUST_COUNT = 260;
/** Cycles per clock unit; one life cycle takes about 4 s at full strength. */
const DUST_RATE = 0.25;
const DUST_MAX_OPACITY = 0.55;
const DUST_OPACITY_RATE = 3; // eased toward target at this rate (1/s)

/** Deterministic pseudo-random value in [0, 1) from an index and a salt. */
function hash(i: number, salt: number): number {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** Soft round sprite, or null when there is no DOM (tests, workers). */
function makeDustSprite(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.5)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(canvas);
}

/**
 * Dust blown outward along the ground by the descent engine close to the surface. Metres, centred
 * on the origin, ground plane at local y = 0 (+Y is up). The caller positions the object on the
 * ground under the lander.
 */
export function createLandingDust(): {
  points: THREE.Points;
  update(altitude: number, throttle: number, dt: number): void;
  dispose(): void;
} {
  const azimuth = new Float32Array(DUST_COUNT);
  const speed = new Float32Array(DUST_COUNT);
  const phase = new Float32Array(DUST_COUNT);
  for (let i = 0; i < DUST_COUNT; i++) {
    azimuth[i] = hash(i, 1) * Math.PI * 2;
    speed[i] = 0.6 + 0.8 * hash(i, 2);
    phase[i] = hash(i, 3);
  }

  const positions = new Float32Array(DUST_COUNT * 3);
  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', posAttr);

  const map = makeDustSprite();
  const material = new THREE.PointsMaterial({
    color: 0xb9b3a8,
    size: 0.9,
    sizeAttenuation: true,
    transparent: true,
    depthWrite: false,
    map,
    opacity: 0,
  });

  const points = new THREE.Points(geometry, material);
  points.visible = false;
  // Positions change every frame, so the bounding sphere computed once at creation is stale.
  points.frustumCulled = false;

  let clock = 0;
  let opacity = 0;

  function update(altitude: number, throttle: number, dt: number): void {
    const alt = Number.isFinite(altitude) ? altitude : Infinity; // unknown height: no dust
    const thr = Number.isFinite(throttle) ? Math.min(1, Math.max(0, throttle)) : 0;
    const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
    const s = thr * Math.min(1, Math.max(0, (30 - alt) / 25));

    clock += step * (0.35 + 0.65 * s);

    for (let i = 0; i < DUST_COUNT; i++) {
      const life = (clock * DUST_RATE + phase[i]) % 1; // fract, phase is in [0, 1)
      const radius = (1.5 + life * (6 + 22 * s)) * speed[i];
      const height = 0.15 + 1.6 * life * (1 - life) * 4 * 0.35;
      const a = azimuth[i];
      positions[i * 3] = Math.cos(a) * radius;
      positions[i * 3 + 1] = height;
      positions[i * 3 + 2] = Math.sin(a) * radius;
    }
    posAttr.needsUpdate = true;

    const target = DUST_MAX_OPACITY * s;
    opacity += (target - opacity) * (1 - Math.exp(-step * DUST_OPACITY_RATE));
    material.opacity = opacity;
    points.visible = opacity > 0.01;
  }

  function dispose(): void {
    geometry.dispose();
    material.dispose();
    map?.dispose();
  }

  return { points, update, dispose };
}
