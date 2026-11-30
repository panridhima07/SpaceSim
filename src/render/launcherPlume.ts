import * as THREE from 'three';
import type { LauncherMesh, LauncherSpec } from './launcherMesh';

const SEA_LEVEL_PA = 101325;
/** Exponential-atmosphere scale height (m), used when an altitude is supplied. */
const SCALE_HEIGHT_M = 8000;
/** Exponent that turns the pressure ratio into the plume expansion: e = 1 - pr^0.15. */
const EXPANSION_EXPONENT = 0.15;
/** Plume width multiplier gained between sea level and vacuum (width = 1 + 5.5 e). */
const EXPANSION_WIDTH = 5.5;
/** Time constant (s) of the ignition / cutoff ease. */
const THROTTLE_TAU = 0.15;

export type Propellant = 'solid' | 'kerolox' | 'hydrolox' | 'hypergolic';

export interface PropellantLook {
  outer: number;
  inner: number;
  /** Outer shell radius vs the exit radius at sea level. */
  width: number;
  /** Length multiplier. */
  length: number;
  /** Fade exponent along the length (lower = denser, longer-lasting smoke). */
  bodyExp: number;
  /** Silhouette exponent (lower = opaque right to the rim). */
  edgeExp: number;
  /** 0..1 darkening of the rim. */
  soot: number;
  /** Overall opacity of the shell and the core. */
  outerAlpha: number;
  innerAlpha: number;
  /** Mach diamonds strength at sea level. */
  diamonds: number;
}

export const LOOKS: Record<Propellant, PropellantLook> = {
  solid: {
    outer: 0xff9a30, inner: 0xfff6d2, width: 1.55, length: 1.25, bodyExp: 0.85, edgeExp: 0.45,
    soot: 0, outerAlpha: 1.15, innerAlpha: 1.0, diamonds: 0,
  },
  kerolox: {
    outer: 0xff7418, inner: 0xffe2a0, width: 1.0, length: 1.0, bodyExp: 1.6, edgeExp: 1.1,
    soot: 0.55, outerAlpha: 0.9, innerAlpha: 1.0, diamonds: 1,
  },
  hydrolox: {
    outer: 0x6fa6ff, inner: 0xe2f1ff, width: 0.9, length: 0.8, bodyExp: 2.0, edgeExp: 1.3,
    soot: 0, outerAlpha: 0.32, innerAlpha: 0.75, diamonds: 0.6,
  },
  // UDMH/N2O4 and MMH/MON: a faint, translucent orange-pink flame with a small bright core,
  // almost invisible at altitude, no smoke and weaker Mach diamonds than kerolox.
  hypergolic: {
    outer: 0xff8a7a, inner: 0xfff0e6, width: 0.95, length: 0.85, bodyExp: 1.9, edgeExp: 1.25,
    soot: 0, outerAlpha: 0.28, innerAlpha: 0.7, diamonds: 0.35,
  },
};

export interface PlumeInstance {
  group: THREE.Group;
  outer: THREE.Mesh;
  inner: THREE.Mesh;
  baseRadius: number;
  baseLength: number;
  solid: boolean;
  /** Global engine index, seeds the deterministic flicker. */
  seed: number;
}

export interface LauncherPlumes {
  stages: {
    stageGroup: THREE.Group;
    plumes: PlumeInstance[];
    propellant: Propellant;
    /** Shared by every engine of the stage; uniforms carry colour and intensity. */
    outerMaterial: THREE.ShaderMaterial;
    innerMaterial: THREE.ShaderMaterial;
    /** Eased throttle actually shown (0..1). */
    level: number;
  }[];
  geometry: THREE.BufferGeometry;
  materials: THREE.Material[];
  /** Sim time of the last update, for the ignition / cutoff ease. */
  lastTime: number;
}

export interface PlumeUpdateState {
  /** Throttle 0..1 per stage (same index as spec.stages). */
  throttles: number[];
  /** Ambient atmospheric pressure in Pa (101325 at sea level, 0 in vacuum). */
  ambientPressure: number;
  /** Optional altitude (m). When finite it wins over ambientPressure (8 km exponential atmosphere). */
  altitude?: number;
  /** Optional sim time (s): drives flicker and the ease at ignition / cutoff. */
  time?: number;
}

/**
 * Pressure ratio 0..1 (1 = sea level). Altitude, when finite, is used with an 8 km scale height;
 * otherwise ambientPressure; NaN everywhere falls back to sea level. Negative altitude is sea level.
 */
export function pressureRatio(altitude: number | undefined, ambientPressure: number): number {
  if (altitude !== undefined && Number.isFinite(altitude)) {
    return Math.exp(-Math.max(0, altitude) / SCALE_HEIGHT_M);
  }
  if (!Number.isFinite(ambientPressure)) return 1;
  return Math.max(0, Math.min(1, ambientPressure / SEA_LEVEL_PA));
}

/** 0 at sea level, rising smoothly to 1 in vacuum: e = 1 - pr^0.15. */
export function plumeExpansion(pr: number): number {
  return 1 - Math.pow(Math.max(0, Math.min(1, pr)), EXPANSION_EXPONENT);
}

/** Deterministic length flicker (about +-3.5%) for an engine at a sim time. */
export function plumeFlicker(time: number, index: number): number {
  const k = index * 2.399;
  return 1 + 0.035 * (0.6 * Math.sin(time * 31 + k) + 0.4 * Math.sin(time * 53 + k * 1.7 + 1));
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * Unit flame: nozzle exit at y = 0, tip at y = -1, radius 1 at the exit with only a slight
 * bulge (the sea-level plume is narrow and long; altitude widening is done by the scale).
 * uv.y is 0 at the exit, 1 at the tip, which the flame shader uses for its colour ramp.
 */
function unitFlameGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const n = 20;
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    const r = (1.0 + 0.1 * Math.sin(Math.min(1, s * 3) * Math.PI * 0.5)) * Math.pow(1 - s, 0.7) + 0.02;
    pts.push(new THREE.Vector2(r, -s));
  }
  const g = new THREE.LatheGeometry(pts.reverse(), 24);
  // LatheGeometry's uv.y runs along the profile (tip first after the reverse): flip so 0 = exit.
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  return g;
}

const flameTime = { value: 0 };
/** Set the flame shader clock (seconds). updatePlumes does this itself when given a sim time. */
export function setPlumeTime(t: number): void {
  flameTime.value = t % 1000;
}

function flameMaterial(look: PropellantLook, core: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uOuter: { value: new THREE.Color(core ? look.inner : look.outer) },
      uInner: { value: new THREE.Color(core ? 0xffffff : look.inner) },
      uTime: flameTime,
      uCore: { value: core ? 1 : 0 },
      uBodyExp: { value: look.bodyExp },
      uEdgeExp: { value: core ? Math.min(look.edgeExp, 0.6) : look.edgeExp },
      uSoot: { value: core ? 0 : look.soot },
      uAlpha: { value: core ? look.innerAlpha : look.outerAlpha },
      uDiamond: { value: 0 },
      uIntensity: { value: 0 },
    },
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      varying float vFacing;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * normal);
        vFacing = abs(dot(n, normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform vec3 uOuter;
      uniform vec3 uInner;
      uniform float uTime;
      uniform float uCore;
      uniform float uBodyExp;
      uniform float uEdgeExp;
      uniform float uSoot;
      uniform float uAlpha;
      uniform float uDiamond;
      uniform float uIntensity;
      varying vec2 vUv;
      varying float vFacing;
      void main() {
        #include <logdepthbuf_fragment>
        float v = vUv.y;
        // Subtle shimmer; uTime is sim time, so a frame is a pure function of the flight time.
        float flick = 0.96 + 0.04 * sin(uTime * 47.0 + v * 23.0) * sin(uTime * 31.0 + vUv.x * 40.0);
        // Static shock-diamond banding on the core, faded out with altitude (uDiamond).
        float diamonds = 1.0 + uCore * uDiamond * 0.7 * pow(abs(sin(v * 26.0)), 6.0) * (1.0 - v);
        float body = pow(max(1.0 - v, 0.0), mix(uBodyExp, uBodyExp * 1.5, uCore)) * smoothstep(0.0, 0.04, v + 0.02);
        float edge = pow(vFacing, uEdgeExp);
        float soot = 1.0 - uSoot * (1.0 - smoothstep(0.1, 0.7, vFacing));
        vec3 col = mix(uInner * 1.6, uOuter, smoothstep(0.0, mix(0.55, 0.3, uCore), v));
        float a = body * edge * soot * flick * diamonds * uAlpha * uIntensity;
        gl_FragColor = vec4(col * a, a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

function makePlume(
  geometry: THREE.BufferGeometry,
  outerMat: THREE.Material,
  innerMat: THREE.Material,
  baseRadius: number,
  baseLength: number,
  solid: boolean,
  seed: number,
): PlumeInstance {
  const group = new THREE.Group();
  group.name = 'plume';
  group.visible = false;

  const outer = new THREE.Mesh(geometry, outerMat);
  outer.name = 'plume-outer';
  const inner = new THREE.Mesh(geometry, innerMat);
  inner.name = 'plume-inner';

  group.add(outer, inner);
  return { group, outer, inner, baseRadius, baseLength, solid, seed };
}

/**
 * Propellant class of each stage. A stage's explicit `propellant` wins. Otherwise guess: solid
 * (from isSolid, else parallel) = solid; the first liquid stage = kerolox (sea-level lift-off
 * stage, orange-yellow with sooty edge); later liquid stages = hydrolox (faint blue).
 */
export function classifyPropellants(spec: LauncherSpec, isSolid?: boolean[]): Propellant[] {
  let firstLiquidSeen = false;
  return spec.stages.map((stage, i) => {
    const solid = isSolid ? Boolean(isSolid[i]) : Boolean(stage.parallel);
    if (stage.propellant) {
      if (stage.propellant !== 'solid') firstLiquidSeen = true;
      return stage.propellant;
    }
    if (solid) return 'solid';
    if (!firstLiquidSeen) {
      firstLiquidSeen = true;
      return 'kerolox';
    }
    return 'hydrolox';
  });
}

export function buildLauncherPlumes(
  mesh: LauncherMesh,
  spec: LauncherSpec,
  isSolid?: boolean[],
): LauncherPlumes {
  const geometry = unitFlameGeometry();
  const props = classifyPropellants(spec, isSolid);

  const materials: THREE.Material[] = [];
  const stages: LauncherPlumes['stages'] = [];

  let coreTopY = 0;
  let seed = 0;

  for (let i = 0; i < spec.stages.length; i++) {
    const stage = spec.stages[i];
    const stageGroup = mesh.stageGroups[i];
    const propellant = props[i];
    const solid = propellant === 'solid';
    const look = LOOKS[propellant];
    const outerMat = flameMaterial(look, false);
    const innerMat = flameMaterial(look, true);
    materials.push(outerMat, innerMat);

    const nozzleHeight = 0.6 * stage.radius;
    const nozzleRadius = stage.engineCount === 1 ? 0.32 * stage.radius : 0.24 * stage.radius;
    const baseLength = 10 * stage.radius;
    const ringRadius = 0.5 * stage.radius;

    const stagePlumes: PlumeInstance[] = [];

    if (stage.parallel) {
      for (const booster of stageGroup.children) {
        for (let e = 0; e < stage.engineCount; e++) {
          const p = makePlume(geometry, outerMat, innerMat, nozzleRadius, baseLength, solid, seed++);
          if (stage.engineCount === 1) {
            p.group.position.set(0, -nozzleHeight, 0);
          } else {
            const angle = (2 * Math.PI * e) / stage.engineCount;
            p.group.position.set(
              ringRadius * Math.cos(angle),
              -nozzleHeight,
              ringRadius * Math.sin(angle),
            );
          }
          booster.add(p.group);
          stagePlumes.push(p);
        }
      }
    } else {
      const exitY = coreTopY - nozzleHeight;
      for (let e = 0; e < stage.engineCount; e++) {
        const p = makePlume(geometry, outerMat, innerMat, nozzleRadius, baseLength, solid, seed++);
        if (stage.engineCount === 1) {
          p.group.position.set(0, exitY, 0);
        } else {
          const angle = (2 * Math.PI * e) / stage.engineCount;
          p.group.position.set(
            ringRadius * Math.cos(angle),
            exitY,
            ringRadius * Math.sin(angle),
          );
        }
        stageGroup.add(p.group);
        stagePlumes.push(p);
      }
      coreTopY += stage.length;
    }

    stages.push({
      stageGroup,
      plumes: stagePlumes,
      propellant,
      outerMaterial: outerMat,
      innerMaterial: innerMat,
      level: 0,
    });
  }

  return { stages, geometry, materials, lastTime: Number.NaN };
}

export function updatePlumes(plumes: LauncherPlumes, state: PlumeUpdateState): void {
  const pr = pressureRatio(state.altitude, state.ambientPressure);
  const e = plumeExpansion(pr);
  // Width grows smoothly with altitude: 1x at sea level, 6.5x in vacuum.
  const widthFactor = 1 + EXPANSION_WIDTH * e;
  const outerLenFactor = 1 - 0.3 * e;
  const coreLenFactor = 1 - 0.5 * e;
  const diamondFade = Math.sqrt(pr);

  const time = state.time !== undefined && Number.isFinite(state.time) ? state.time : undefined;
  if (time !== undefined) flameTime.value = time % 1000;
  const dt = time !== undefined ? time - plumes.lastTime : Number.NaN;
  // Ease only while sim time advances by a small step; otherwise (paused, first frame, scrub,
  // backwards, warp) snap so the level is a pure function of the inputs.
  const easeK = dt > 0 && dt <= 1 ? 1 - Math.exp(-dt / THROTTLE_TAU) : 1;
  plumes.lastTime = time ?? Number.NaN;
  const t = time ?? 0;

  for (let i = 0; i < plumes.stages.length; i++) {
    const stage = plumes.stages[i];
    const { stageGroup, plumes: stagePlumes } = stage;
    const raw = state.throttles[i];
    const target = Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : 0;
    stage.level += (target - stage.level) * easeK;
    if (Math.abs(target - stage.level) < 5e-3) stage.level = target;
    const level = stage.level;
    const active = level > 1e-2 && stageGroup.visible;

    const look = LOOKS[stage.propellant];
    // Length and brightness vanish smoothly as the level goes to zero (no pop).
    const lenEnv = (0.3 + 0.7 * level) * smoothstep(0, 0.2, level);
    const bright = Math.pow(level, 0.7);
    stage.outerMaterial.uniforms.uIntensity.value = bright * (1 - 0.55 * e);
    stage.innerMaterial.uniforms.uIntensity.value = bright * (1 - 0.6 * e);
    stage.innerMaterial.uniforms.uDiamond.value = look.diamonds * diamondFade;

    for (const p of stagePlumes) {
      if (!active) {
        p.group.visible = false;
        continue;
      }
      p.group.visible = true;
      const flick = time !== undefined ? plumeFlicker(t, p.seed) : 1;
      const length = p.baseLength * look.length * lenEnv * flick;
      const width = p.baseRadius * 1.1 * look.width * widthFactor;
      p.outer.scale.set(width, length * outerLenFactor, width);
      const coreW = p.baseRadius * 0.55 * (1 + 1.5 * e);
      p.inner.scale.set(coreW, length * 0.6 * coreLenFactor, coreW);
    }
  }
}

export function disposeLauncherPlumes(plumes: LauncherPlumes): void {
  plumes.geometry.dispose();
  for (const m of plumes.materials) {
    m.dispose();
  }
}
