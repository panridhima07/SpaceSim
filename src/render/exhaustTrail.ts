// Exhaust smoke for the mission view: a column of puffs along the flown path while the engines fire
// low in the atmosphere, plus the ground cloud that rolls out of the flame trench at liftoff.
//
// Stateless: everything is rebuilt from the flight record for the current mission time, so
// scrubbing backwards and forwards shows the same smoke. Puff positions are Earth-fixed (they drift
// slowly east with the wind) and stored relative to the first sample for float precision.
//
// Every puff is a pure function of (birth time, birth position, current time, per-puff hash): its
// size, drift and opacity follow its age, so the picture depends on the time only, never on how it
// was reached or at what frame rate. Altitude thins the smoke smoothly (pressure ratio): dense and
// slowly widening near the ground, faint, wide and short-lived by 30 to 40 km, gone by 80 km.
// The propellant (solid vs liquid, optional third argument of setRecord) sets density and lifetime.
// Each puff has an opacity in the per-instance attribute aAlpha. When there are more puffs than
// instances, old puffs are thinned out (deterministically) instead of cutting the tail or the head.
//
// Rendering: each puff is a camera-facing quad (billboard) shaded by a small procedural shader that
// gives a soft round falloff, a lumpy fbm density and a fake sun-side light. No textures are needed.

import * as THREE from 'three';
import type { FlightRecord } from '../mission/record';
import { pressureRatio } from './launcherPlume';

const TRAIL_LIFE_S = 75;
/** Longest any puff can live (solid, sea level, +10% jitter); samples older than this are skipped. */
const LIFE_MAX_S = 110;
/** Density fades smoothly to nothing between these altitudes (m). */
const ALT_FADE_START_M = 55_000;
const ALT_FADE_END_M = 80_000;
/** Exponent of the pressure ratio in the opacity: pr^0.45 = exp(-alt / 17.8 km). */
const DENSITY_EXP = 0.45;
/** Density, life and size multipliers: unknown propellant keeps the original look. */
const CHAR_NEUTRAL = { dens: 1, life: 1, size: 1 };
const CHAR_SOLID = { dens: 1, life: 1.3, size: 1.15 };
const CHAR_LIQUID = { dens: 0.3, life: 0.45, size: 0.8 };
const GROUND_CLOUD_S = 7;
const GROUND_LIFE_S = 60;
/** Soft edges look smaller than hard spheres of the same size, so the quads are drawn a bit larger. */
const SPRITE_GAIN = 1.7;

export interface ExhaustTrail {
  /** Add to the rotating Earth group. */
  trail: THREE.InstancedMesh;
  /** Add to the pad group (pad-local frame: +X east, +Y up, +Z south). */
  groundCloud: THREE.InstancedMesh;
  /**
   * `solidStages` (optional, one flag per vehicle stage, same index as FlightSample.stage) tells solid
   * from liquid stages; without it every stage keeps the neutral look.
   */
  setRecord(record: FlightRecord, vehicleRadius: number, solidStages?: boolean[]): void;
  /**
   * Rebuild the smoke for mission time t. `sunLit` is 0..1 (night..day). `sunDirWorld` is an optional
   * world-space unit vector pointing from the scene toward the sun, used for the sun-side highlight.
   */
  update(t: number, sunLit: number, sunDirWorld?: THREE.Vector3): void;
  dispose(): void;
}

function hash(i: number): number {
  const h = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return h - Math.floor(h);
}

const PUFF_VERT = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
#include <logdepthbuf_pars_vertex>

attribute float aAlpha;
uniform vec3 uSunDir;
varying float vAlpha;
varying vec2 vLocal;
varying float vSeed;
varying vec3 vSunS;

void main() {
  mat4 im = mat4(1.0);
#ifdef USE_INSTANCING
  im = instanceMatrix;
#endif
  // Centre in world space; the Earth group's rotation is already in modelMatrix.
  vec3 centre = (modelMatrix * im * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  // Seed from the instance-local position so the look does not shimmer while the Earth turns.
  vec3 lp = im[3].xyz;
  float seed = fract(sin(dot(lp, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  float ang = seed * 6.2831853 + fract(seed * 91.7) * 2.0;
  float ca = cos(ang), sa = sin(ang);
  vec2 r = vec2(ca * position.x - sa * position.y, sa * position.x + ca * position.y);

  // Camera axes in world space (rows of the view matrix).
  vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float sx = length(im[0].xyz) * ${SPRITE_GAIN.toFixed(2)};
  float sy = length(im[1].xyz) * ${SPRITE_GAIN.toFixed(2)};
  vec3 wpos = centre + camRight * (r.x * sx) + camUp * (r.y * sy);

  vec4 mvPosition = viewMatrix * vec4(wpos, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  // Sun direction expressed in the billboard frame: (right, up, towards viewer).
  vec3 toCam = normalize(cameraPosition - centre);
  vec3 sd = normalize(uSunDir);
  vSunS = vec3(dot(sd, camRight), dot(sd, camUp), dot(sd, toCam));

  vLocal = r;
  vAlpha = aAlpha;
  vSeed = seed;
  #include <logdepthbuf_vertex>
  #include <fog_vertex>
}
`;

const PUFF_FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>

uniform float uSunLit;
varying float vAlpha;
varying vec2 vLocal;
varying float vSeed;
varying vec3 vSunS;

float hash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash2(i);
  float b = hash2(i + vec2(1.0, 0.0));
  float c = hash2(i + vec2(0.0, 1.0));
  float d = hash2(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Four octaves, normalised to about 0..1.
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int k = 0; k < 4; k++) {
    v += a * vnoise(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return v / 0.9375;
}

void main() {
  #include <logdepthbuf_fragment>
  float r2 = dot(vLocal, vLocal);
  float r = sqrt(r2);
  // Soft round mask: 1 at the centre, fading to 0 at the quad's inscribed circle.
  float mask = 1.0 - smoothstep(0.25, 1.0, r);
  // Lumpy cauliflower density, different for every sprite.
  float n = fbm(vLocal * 1.7 + vec2(vSeed * 31.0, vSeed * 17.0));
  float dens = clamp(mask * (0.85 + 0.6 * (n - 0.5)), 0.0, 1.0);
  float alpha = min(1.0, dens * 0.85) * vAlpha;
  if (alpha < 0.003) discard;

  // Fake sphere normal in the billboard frame; the sun-facing side is brighter.
  vec3 nrm = vec3(vLocal, sqrt(max(0.0, 1.0 - min(r2, 1.0))));
  float diff = dot(nrm, normalize(vSunS));
  float wrap = clamp(diff * 0.5 + 0.5, 0.0, 1.0);
  float light = clamp((0.38 + 0.62 * wrap) * mix(0.82, 1.05, n), 0.0, 1.0);

  vec3 shadowTint = vec3(0.26, 0.28, 0.32);
  vec3 litTint = vec3(0.97, 0.96, 0.93);
  // Keep a floor so the smoke still reads at night rather than vanishing.
  vec3 col = mix(shadowTint, litTint, light) * (0.3 + 0.7 * uSunLit);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;


function smooth(a: number, b: number, x: number): number {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
}

export function buildExhaustTrail(maxPuffs = 700): ExhaustTrail {
  // Unit quads, billboarded and shaded per instance by the puff shader. Each mesh has its own
  // geometry because the per-instance opacity attribute (aAlpha) lives on the geometry.
  const groundMax = 320;
  const makeGeo = (n: number, alpha: number): THREE.PlaneGeometry => {
    const g = new THREE.PlaneGeometry(2, 2);
    const a = new Float32Array(n);
    if (alpha !== 0) a.fill(alpha);
    const attr = new THREE.InstancedBufferAttribute(a, 1);
    attr.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aAlpha', attr);
    return g;
  };
  const trailGeo = makeGeo(maxPuffs, 0);
  const groundGeo = makeGeo(groundMax, 1);
  const mat = new THREE.ShaderMaterial({
    vertexShader: PUFF_VERT,
    fragmentShader: PUFF_FRAG,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uSunDir: { value: new THREE.Vector3(0.5, 0.6, 0.6).normalize() },
        uSunLit: { value: 1 },
      },
    ]),
    fog: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const trail = new THREE.InstancedMesh(trailGeo, mat, maxPuffs);
  trail.name = 'exhaust-trail';
  trail.frustumCulled = false;
  trail.count = 0;
  trail.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const groundCloud = new THREE.InstancedMesh(groundGeo, mat, groundMax);
  groundCloud.name = 'exhaust-ground-cloud';
  groundCloud.frustumCulled = false;
  groundCloud.count = 0;
  groundCloud.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const alphaAttr = trailGeo.getAttribute('aAlpha') as THREE.InstancedBufferAttribute;
  const alphaArr = alphaAttr.array as Float32Array;

  let rec: FlightRecord | null = null;
  let radius = 2;
  // Earth-fixed sample positions relative to the first sample, plus the local east and up there.
  let fixed: Float64Array = new Float64Array(0);
  let times: Float64Array = new Float64Array(0);
  let firing: Uint8Array = new Uint8Array(0);
  let alts: Float64Array = new Float64Array(0);
  /** 0..1 throttle per sample (1 when the record has none). */
  let thrs: Float32Array = new Float32Array(0);
  /** 0 liquid .. 1 solid per sample; -1 when the propellant is unknown (neutral look). */
  let solidK: Float32Array = new Float32Array(0);
  const east = new THREE.Vector3();
  const up = new THREE.Vector3();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const sc = new THREE.Vector3();
  let lastT = NaN;
  /** Record time the engines light; the ground cloud starts then, while the vehicle is still held. */
  let ignitionT = 0;

  function setRecord(record: FlightRecord, vehicleRadius: number, solidStages?: boolean[]): void {
    rec = record;
    radius = Number.isFinite(vehicleRadius) ? vehicleRadius : 2;
    lastT = NaN;
    const n = record.samples.length;
    fixed = new Float64Array(n * 3);
    times = new Float64Array(n);
    firing = new Uint8Array(n);
    alts = new Float64Array(n);
    thrs = new Float32Array(n);
    solidK = new Float32Array(n);
    ignitionT = Math.min(0, record.samples.find((s) => s.thrust > 0)?.t ?? 0);
    if (n === 0) return;
    const a0 = record.earth?.angleAtLiftoff ?? 0;
    const rate = record.earth?.rate ?? 0;
    let ox = 0, oy = 0, oz = 0;
    for (let i = 0; i < n; i++) {
      const s = record.samples[i];
      const ang = -(a0 + rate * s.t);
      const c = Math.cos(ang), sn = Math.sin(ang);
      const x = s.pos[0] * c + s.pos[2] * sn, y = s.pos[1], z = -s.pos[0] * sn + s.pos[2] * c;
      if (i === 0) {
        ox = x; oy = y; oz = z;
        up.set(x, y, z).normalize();
        east.set(0, 1, 0).cross(up).normalize();
      }
      fixed[i * 3] = x - ox;
      fixed[i * 3 + 1] = y - oy;
      fixed[i * 3 + 2] = z - oz;
      times[i] = s.t;
      firing[i] = s.thrust > 0 ? 1 : 0;
      alts[i] = Number.isFinite(s.altitude) ? Math.max(0, s.altitude) : 0;
      // Throttle and solid share of what is burning, from the per-stage throttles when present.
      let thr = 1;
      let solid = solidStages ? (solidStages[s.stage] ? 1 : 0) : -1;
      const st = s.stageThrottle;
      if (st && st.length > 0) {
        let sum = 0, mx = 0, sol = 0;
        for (let k = 0; k < st.length; k++) {
          const v = Number.isFinite(st[k]) ? Math.max(0, st[k]) : 0;
          sum += v;
          if (v > mx) mx = v;
          if (solidStages && solidStages[k]) sol += v;
        }
        if (sum > 0) {
          thr = Math.min(1, mx);
          if (solidStages) solid = sol / sum;
        }
      }
      thrs[i] = thr;
      solidK[i] = solid;
    }
    trail.position.set(ox, oy, oz);
  }

  /** Number of live puffs found by the last pass (including those not written because of the cap). */
  let puffTotal = 0;
  /**
   * One pass over the puffs alive at time t, oldest first. Writes up to `cap` instances. When `thin`,
   * old puffs are dropped by a deterministic hash test so that about `ratio` of them survive (more of
   * the new ones, fewer of the old ones) and the newest `reserve` are always kept.
   */
  function puffPass(t: number, cap: number, thin: boolean, ratio: number, total: number, reserve: number): number {
    let count = 0;
    let seq = 0;
    const n = times.length;
    // First sample at or after the oldest time a puff can still be alive (binary search).
    let lo = 0, hi = n;
    const tmin = t - LIFE_MAX_S;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid] < tmin) lo = mid + 1; else hi = mid;
    }
    puffTotal = 0;
    for (let i = Math.max(lo, 1); i < n && times[i - 1] <= t; i++) {
      if (!firing[i]) continue;
      const t0 = times[i - 1], t1 = times[i];
      const ax = fixed[i * 3 - 3], ay = fixed[i * 3 - 2], az = fixed[i * 3 - 1];
      const bx = fixed[i * 3], by = fixed[i * 3 + 1], bz = fixed[i * 3 + 2];
      const a0 = alts[i - 1], a1 = alts[i];
      const seg = Math.hypot(bx - ax, by - ay, bz - az);
      // Spacing depends on the birth altitude only, so puffs keep their identity as time passes.
      const k = Math.max(1, Math.min(14, Math.ceil(seg / (radius * 2.6 * (1 + a1 / 6000) * 0.55))));
      const sk = solidK[i];
      const neutral = sk < 0;
      const dens = neutral ? CHAR_NEUTRAL.dens : CHAR_LIQUID.dens + (CHAR_SOLID.dens - CHAR_LIQUID.dens) * sk;
      const lifeM = neutral ? CHAR_NEUTRAL.life : CHAR_LIQUID.life + (CHAR_SOLID.life - CHAR_LIQUID.life) * sk;
      const sizeM = neutral ? CHAR_NEUTRAL.size : CHAR_LIQUID.size + (CHAR_SOLID.size - CHAR_LIQUID.size) * sk;
      const thrF = 0.35 + 0.65 * thrs[i];
      for (let j = 0; j < k; j++) {
        const f = (j + 0.5) / k;
        const tb = t0 + (t1 - t0) * f;
        if (tb > t) break;
        const age = t - tb;
        const id = i * 16 + j;
        const alt = a0 + (a1 - a0) * f;
        // Smooth in altitude: dense low, thin and short-lived high, nothing above ~80 km.
        const pr = pressureRatio(alt, NaN);
        const prH = Math.sqrt(pr);
        const densAlt = Math.pow(pr, DENSITY_EXP) * (1 - smooth(ALT_FADE_START_M, ALT_FADE_END_M, alt));
        const life = TRAIL_LIFE_S * (0.22 + 0.78 * prH) * lifeM * (0.9 + 0.2 * hash(id + 5));
        const u = age / life;
        if (!(u < 1)) continue;
        const alpha = densAlt * dens * thrF * Math.pow(1 - u, 1.6) * (0.5 + 0.5 * Math.min(1, age * 0.8));
        if (!(alpha >= 0.004)) continue;
        puffTotal++;
        if (thin) {
          const keep = seq >= total - reserve || hash(id + 19) < ratio * (0.4 + 1.2 * (seq / total));
          seq++;
          if (!keep) continue;
        }
        if (count >= cap) continue;
        // Widens with age, faster in thin air (a wide, dispersing trail); starts small behind the nozzles.
        const altK = 1 + alt / 6000;
        const disp = 1 + 1.5 * (1 - prH);
        const size = (radius * 2.6 + 2.4 * Math.pow(age, 0.8) * disp) * altK * sizeM;
        const jitter = size * 0.45;
        // Wind: drift east, a little more higher up.
        const drift = age * (2.5 + alt / 2500);
        p.set(ax + (bx - ax) * f, ay + (by - ay) * f, az + (bz - az) * f)
          .addScaledVector(east, drift + (hash(id) - 0.5) * jitter)
          .addScaledVector(up, (hash(id + 7) - 0.5) * jitter);
        const young = Math.min(1, 0.45 + age * 0.6);
        const s = size * young * (0.8 + 0.4 * hash(id + 3));
        sc.set(s, s, s);
        trail.setMatrixAt(count, m.compose(p, q, sc));
        alphaArr[count] = alpha;
        count++;
      }
    }
    return count;
  }

  function update(t: number, sunLit: number, sunDirWorld?: THREE.Vector3): void {
    mat.uniforms.uSunLit.value = Number.isFinite(sunLit) ? sunLit : 1;
    if (sunDirWorld) mat.uniforms.uSunDir.value.copy(sunDirWorld);
    if (!rec || times.length === 0 || !Number.isFinite(t)) {
      trail.count = groundCloud.count = 0;
      lastT = NaN;
      return;
    }
    if (t === lastT) return;
    lastT = t;
    const cap = trail.instanceMatrix.count;
    let count = puffPass(t, cap, false, 1, 0, 0);
    if (puffTotal > cap) {
      // Too many puffs: thin the old ones out smoothly rather than dropping the head or the tail.
      const total = puffTotal;
      const reserve = Math.min(24, cap >> 2);
      const ratio = (0.9 * (cap - reserve)) / total;
      count = puffPass(t, cap, true, ratio, total, reserve);
    }
    trail.count = count;
    trail.instanceMatrix.needsUpdate = true;
    alphaAttr.needsUpdate = true;

    // Ground cloud: billows out north and south along the flame trench for the first seconds.
    let g = 0;
    const burning = t - ignitionT;
    if (burning > 0 && burning < GROUND_CLOUD_S + GROUND_LIFE_S) {
      const emitEnd = Math.min(burning, GROUND_CLOUD_S);
      for (let e = 0; e < emitEnd && g < groundMax - 6; e += 0.15) {
        const age = burning - e;
        if (age > GROUND_LIFE_S) continue;
        for (let d = 0; d < 2; d++) {
          const dir = d === 0 ? 1 : -1;
          for (let j = 0; j < 3; j++) {
            const id = Math.round(e * 100) * 8 + (dir > 0 ? 0 : 4) + j;
            // Rolls out of the trench exits fast, then slows and spreads sideways and up.
            const out = 10 + 85 * Math.pow(Math.min(age, 30), 0.5) * (0.55 + 0.7 * hash(id));
            const side = (hash(id + 11) - 0.5) * (8 + 14 * Math.pow(age, 0.8));
            const s = (3 + 4 * Math.pow(age, 0.6)) * (0.7 + 0.6 * hash(id + 5)) * (1 - Math.pow(age / GROUND_LIFE_S, 3));
            p.set(side + age * 2.5, -2 + s * 0.6 + age * 0.6 * hash(id + 9), dir * out);
            sc.set(s * 1.35, s, s * 1.35);
            groundCloud.setMatrixAt(g++, m.compose(p, q, sc));
          }
        }
      }
    }
    groundCloud.count = g;
    groundCloud.instanceMatrix.needsUpdate = true;
  }

  function dispose(): void {
    trail.dispose();
    groundCloud.dispose();
    trailGeo.dispose();
    groundGeo.dispose();
    mat.dispose();
  }

  return { trail, groundCloud, setRecord, update, dispose };
}
