// Better-looking Earth, stars and Sun glare for the Moon page's journey view.
// Units: kilometres, Earth-centred, Y = north (the journey scene's frame). Self-contained: no DOM
// access, so everything can be built (but not rendered) under vitest.
import * as THREE from 'three';

/** Surface mesh resolution. Worst-case face-centre sagitta at RE = 6378 km is about 0.29 km. */
export const EARTH_SEGMENTS_W = 448;
export const EARTH_SEGMENTS_H = 224;

export interface EarthBody {
  group: THREE.Group;
  /** The surface mesh, radius = radiusKm. */
  surface: THREE.Mesh;
  update(o: { sunDir: THREE.Vector3; rotationY: number; timeS: number }): void;
  dispose(): void;
}

// ---------------------------------------------------------------------------------------------
// Earth
// ---------------------------------------------------------------------------------------------

export const EARTH_VERTEX_SHADER = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
varying vec3 vObj;
varying vec3 vN;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vObj = position;
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
  #include <logdepthbuf_vertex>
}
`;

export const EARTH_FRAGMENT_SHADER = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform sampler2D uMap;
uniform float uHasMap;
uniform vec3 uSunDir;
uniform float uTime;
uniform float uCloudRot;
uniform float uCloudCover;
varying vec2 vUv;
varying vec3 vObj;
varying vec3 vN;
varying vec3 vWorld;

float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float vnoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(hash13(i), hash13(i + vec3(1.0, 0.0, 0.0)), f.x),
                mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), f.x), f.y);
  float b = mix(mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), f.x),
                mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + vec3(1.0, 1.0, 1.0)), f.x), f.y);
  return mix(a, b, f.z);
}
float fbm(vec3 x) {
  float a = 0.5;
  float s = 0.0;
  float n = 0.0;
  for (int i = 0; i < 4; i++) {
    s += a * vnoise(x);
    n += a;
    x = x * 2.03 + vec3(17.1, 3.7, 9.2);
    a *= 0.5;
  }
  return s / n;
}

void main() {
  #include <logdepthbuf_fragment>
  vec3 N = normalize(vN);
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(cameraPosition - vWorld);
  vec3 p = normalize(vObj);
  float ndl = dot(N, L);

  // Surface colour and a sea mask (1 = water).
  vec3 base;
  float sea;
  if (uHasMap > 0.5) {
    base = texture2D(uMap, vUv).rgb;
    sea = smoothstep(0.015, 0.07, base.b - base.r);
  } else {
    float cont = fbm(p * 2.2 + vec3(5.0, 1.0, 3.0));
    float land = smoothstep(0.50, 0.54, cont);
    float ice = smoothstep(0.86, 0.93, abs(p.y));
    vec3 ocean = vec3(0.010, 0.050, 0.190);
    vec3 ground = mix(vec3(0.050, 0.110, 0.030), vec3(0.230, 0.170, 0.080), smoothstep(0.45, 0.75, fbm(p * 7.0)));
    base = mix(mix(ocean, ground, land), vec3(0.80), ice);
    sea = (1.0 - land) * (1.0 - ice);
  }

  // Clouds: 3D noise on the sphere, drifting a little faster than the ground.
  float cs = sin(uCloudRot);
  float cc = cos(uCloudRot);
  vec3 q = vec3(cc * p.x + cs * p.z, p.y, -cs * p.x + cc * p.z);
  vec3 cp = q * vec3(3.0, 4.5, 3.0) + vec3(uTime * 0.0006, 0.0, 0.0);
  float dens = fbm(cp);
  float lo = 0.47 + (0.35 - uCloudCover) * 0.32;
  float cloud = smoothstep(lo, lo + 0.12, dens);

  // Daylight with a soft terminator and a touch of warm twilight.
  float diff = smoothstep(-0.10, 0.50, ndl) * mix(0.55, 1.0, clamp(ndl, 0.0, 1.0));
  vec3 sunCol = vec3(1.0, 0.98, 0.94);
  float t7 = ndl * 7.0; // squared by hand: pow() must not be given a negative base
  float twilight = exp(-t7 * t7);
  vec3 col = base * sunCol * diff * 0.95;
  col += base * vec3(0.9, 0.35, 0.10) * twilight * 0.22 * smoothstep(-0.25, 0.0, ndl);

  // Night side: blue-black, with city lights on land only.
  float night = 1.0 - smoothstep(-0.12, 0.08, ndl);
  float land01 = 1.0 - sea;
  float aa = 1.0 - smoothstep(0.5, 1.5, length(fwidth(p * 260.0))); // derivatives stay outside the branch
  float lights = 0.0;
  if (night > 0.001) {
    vec3 cell = floor(p * 260.0);
    float spark = step(0.9, hash13(cell)) * (0.5 + 0.5 * hash13(cell + 7.7));
    float cluster = smoothstep(0.45, 0.75, fbm(p * 7.0 + vec3(11.0, 2.0, 5.0)));
    float polar = 1.0 - smoothstep(0.80, 0.90, abs(p.y));
    // Too far away to resolve single lights: show their average glow instead of nothing.
    lights = mix(0.06, spark, aa) * cluster * land01 * polar * night * (1.0 - cloud * 0.85);
  }
  col += vec3(0.0015, 0.003, 0.0085) * night * 0.8;
  col += vec3(1.0, 0.72, 0.38) * lights * 0.85;

  // Sun glint on water only, hidden under cloud.
  vec3 H = normalize(L + V);
  float nh = max(dot(N, H), 0.0);
  float glint = (pow(nh, 220.0) * 1.6 + pow(nh, 28.0) * 0.07) * sea * (1.0 - cloud) * smoothstep(0.0, 0.2, ndl);
  col += vec3(1.0, 0.95, 0.85) * glint;

  // Cloud layer (no shadows cast on the ground).
  vec3 cloudCol = (sunCol * diff * 0.98 + vec3(0.9, 0.4, 0.15) * twilight * 0.10 * smoothstep(-0.25, 0.0, ndl) + vec3(0.004, 0.006, 0.012)) * mix(0.78, 1.0, smoothstep(0.55, 0.8, dens));
  col = mix(col, cloudCol, cloud * 0.94);

  // Thin blue rim toward the limb, lit side only.
  float fres = pow(clamp(1.0 - dot(N, V), 0.0, 1.0), 4.0);
  col += vec3(0.22, 0.45, 1.0) * fres * smoothstep(-0.10, 0.45, ndl) * 0.85;

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

type EarthUniforms = {
  uMap: THREE.IUniform<THREE.Texture | null>;
  uHasMap: THREE.IUniform<number>;
  uSunDir: THREE.IUniform<THREE.Vector3>;
  uTime: THREE.IUniform<number>;
  uCloudRot: THREE.IUniform<number>;
  uCloudCover: THREE.IUniform<number>;
};

/** A better-looking Earth for the journey view. `map` is the day texture the page already loads (may arrive later via setMap). */
export function createEarth(radiusKm: number): EarthBody & { setMap(t: THREE.Texture | null): void } {
  const geometry = new THREE.SphereGeometry(radiusKm, EARTH_SEGMENTS_W, EARTH_SEGMENTS_H);
  const uniforms: EarthUniforms = {
    uMap: { value: null },
    uHasMap: { value: 0 },
    uSunDir: { value: new THREE.Vector3(1, 0, 0) },
    uTime: { value: 0 },
    uCloudRot: { value: 0 },
    uCloudCover: { value: 0.30 },
  };
  const material = new THREE.ShaderMaterial({ uniforms: uniforms as unknown as { [k: string]: THREE.IUniform }, vertexShader: EARTH_VERTEX_SHADER, fragmentShader: EARTH_FRAGMENT_SHADER });
  const surface = new THREE.Mesh(geometry, material);
  surface.name = 'earth-surface';
  const group = new THREE.Group();
  group.name = 'earth';
  group.add(surface);
  let disposed = false;
  return {
    group,
    surface,
    setMap(t) {
      uniforms.uMap.value = t;
      uniforms.uHasMap.value = t ? 1 : 0;
    },
    update(o) {
      uniforms.uSunDir.value.copy(o.sunDir).normalize();
      surface.rotation.y = o.rotationY;
      uniforms.uCloudRot.value = o.rotationY * 0.03 + o.timeS * 0.0004;
      uniforms.uTime.value = o.timeS;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      group.remove(surface);
      geometry.dispose();
      material.dispose(); // the page-owned map is not ours to free
      uniforms.uMap.value = null;
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Stars
// ---------------------------------------------------------------------------------------------

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Galactic frame in the scene's axes (scene = (x, z, -y) of the equatorial frame, Y = north).
function eqToScene(ra: number, dec: number): THREE.Vector3 {
  const x = Math.cos(dec) * Math.cos(ra), y = Math.cos(dec) * Math.sin(ra), z = Math.sin(dec);
  return new THREE.Vector3(x, z, -y);
}
const D2R = Math.PI / 180;

export function createStarfield(radiusKm: number, count = 6000): THREE.Points {
  const rnd = mulberry32(0x5eed1234);
  const pole = eqToScene(192.859 * D2R, 27.128 * D2R);
  const centre = eqToScene(266.405 * D2R, -28.936 * D2R);
  centre.addScaledVector(pole, -centre.dot(pole)).normalize();
  const third = new THREE.Vector3().crossVectors(pole, centre);
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const dir = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    let band = false;
    if (rnd() < 0.42) {
      // Milky Way: thin in galactic latitude, thicker toward the galactic centre.
      for (let tries = 0; tries < 20; tries++) {
        const l = rnd() * Math.PI * 2;
        const w = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.cos(l), 2);
        if (rnd() < w) {
          const g = Math.sqrt(-2 * Math.log(Math.max(1e-9, rnd()))) * Math.cos(Math.PI * 2 * rnd());
          const b = Math.max(-0.7, Math.min(0.7, g * (0.11 + 0.07 * (0.5 + 0.5 * Math.cos(l)))));
          const cb = Math.cos(b);
          dir.set(0, 0, 0).addScaledVector(centre, cb * Math.cos(l)).addScaledVector(third, cb * Math.sin(l)).addScaledVector(pole, Math.sin(b));
          band = true;
          break;
        }
      }
    }
    if (!band) {
      const z = 2 * rnd() - 1, a = 2 * Math.PI * rnd(), s = Math.sqrt(1 - z * z);
      dir.set(s * Math.cos(a), z, s * Math.sin(a));
    }
    dir.normalize().multiplyScalar(radiusKm);
    pos[i * 3] = dir.x; pos[i * 3 + 1] = dir.y; pos[i * 3 + 2] = dir.z;
    // Many faint, few bright (roughly a power law in flux).
    const u = rnd();
    const lum = 0.07 + 0.93 * Math.pow(u, 5.5) * (band ? 0.8 : 1);
    // Colour temperature: warm orange, white, blue-white.
    const t = rnd();
    let r = 1, g = 1, b = 1;
    if (t < 0.3) { const k = t / 0.3; r = 1; g = 0.74 + 0.26 * k; b = 0.58 + 0.42 * k; }
    else if (t > 0.7) { const k = (t - 0.7) / 0.3; r = 1 - 0.28 * k; g = 1 - 0.16 * k; b = 1; }
    col[i * 3] = r * lum; col[i * 3 + 1] = g * lum; col[i * 3 + 2] = b * lum;
    size[i] = 0.9 + 1.9 * Math.pow(u, 12);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const mat = new THREE.PointsMaterial({ size: 1.5, sizeAttenuation: false, vertexColors: true, depthWrite: false, transparent: true, fog: false });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', 'attribute float aSize;\n#include <common>')
      .replace('gl_PointSize = size;', 'gl_PointSize = size * aSize;');
  };
  mat.customProgramCacheKey = () => 'astra-starfield';
  const stars = new THREE.Points(geo, mat);
  stars.name = 'starfield';
  stars.frustumCulled = false;
  return stars;
}

// ---------------------------------------------------------------------------------------------
// Sun glare
// ---------------------------------------------------------------------------------------------

function glareTexture(): THREE.DataTexture {
  const n = 128;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const r = Math.hypot((x + 0.5) / n - 0.5, (y + 0.5) / n - 0.5) * 2; // 0 centre .. 1 edge
      const edge = Math.pow(Math.max(0, 1 - r), 2);
      const i = Math.min(1, (0.55 * Math.exp(-r * 9) + 0.9 / (1 + Math.pow(r * 28, 2))) * edge);
      const o = (y * n + x) * 4;
      data[o] = 255; data[o + 1] = Math.round(244 + 11 * (1 - i)); data[o + 2] = Math.round(220 + 35 * (1 - i)); data[o + 3] = Math.round(255 * i);
    }
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export function createSunGlare(): { sprite: THREE.Object3D; update(sunDir: THREE.Vector3, cameraPos: THREE.Vector3, distanceKm: number, occluderRadiusKm?: number): void; dispose(): void } {
  const tex = glareTexture();
  const mat = new THREE.SpriteMaterial({ map: tex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: true, toneMapped: false, fog: false });
  const sprite = new THREE.Sprite(mat);
  sprite.name = 'sun-glare';
  sprite.renderOrder = 10;
  sprite.frustumCulled = false;
  let disposed = false;
  return {
    sprite,
    update(sunDir, cameraPos, distanceKm, occluderRadiusKm = 0) {
      // Ray from the camera toward the Sun against a sphere at the origin.
      const dx = sunDir.x, dy = sunDir.y, dz = sunDir.z;
      const inv = 1 / (Math.hypot(dx, dy, dz) || 1);
      const ux = dx * inv, uy = dy * inv, uz = dz * inv;
      let opacity = 1;
      if (occluderRadiusKm > 0) {
        const c2 = cameraPos.x * cameraPos.x + cameraPos.y * cameraPos.y + cameraPos.z * cameraPos.z;
        const tca = -(cameraPos.x * ux + cameraPos.y * uy + cameraPos.z * uz);
        // Inside the sphere (on the launch pad) the depth buffer hides the glare where it should.
        if (c2 >= occluderRadiusKm * occluderRadiusKm && tca > 0) {
          const perp = Math.sqrt(Math.max(0, c2 - tca * tca));
          opacity = Math.min(1, Math.max(0, (perp - occluderRadiusKm) / (0.03 * occluderRadiusKm)));
        }
      }
      sprite.visible = opacity > 0.01;
      mat.opacity = opacity;
      sprite.position.set(cameraPos.x + ux * distanceKm, cameraPos.y + uy * distanceKm, cameraPos.z + uz * distanceKm);
      sprite.scale.setScalar(distanceKm * 0.35);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      mat.dispose();
      tex.dispose();
    },
  };
}
