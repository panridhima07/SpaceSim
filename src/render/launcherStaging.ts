import * as THREE from 'three';
import type { LauncherMesh, LauncherSpec } from './launcherMesh';

export interface SeparationState {
  /** Seconds since separation for each stage (same index as spec.stages), or null if attached. */
  stages: (number | null)[];
  /** Seconds since fairing separation, or null if attached. */
  fairing: number | null;
}

const HIDE_AFTER_S = 8;
const DEG = Math.PI / 180;

/** Peak opening angle of a fairing half, rad (about 38 deg); a slow roll continues after it. */
const FAIRING_OPEN_RAD = 0.66;
/** Time constant (s) over which a fairing half's opening angle eases in from zero. */
const FAIRING_OPEN_TAU_S = 1.5;
/** Time after fairing separation (s) before a half starts to drift sideways and fall back. */
const FAIRING_DRIFT_DELAY_S = 1;
/** Sideways drift of a fairing half, m/s^2 (quadratic in time after the delay, so it accelerates). */
const FAIRING_DRIFT_ACCEL = 0.4;
/** Fall back (aft, down the vehicle axis) of a fairing half, m/s^2 (quadratic after the delay). */
const FAIRING_FALL_ACCEL = 0.5;
/** Hinge axis of a fairing half: the vehicle's horizontal Z axis. */
const AXIS_Z = new THREE.Vector3(0, 0, 1);
/** Core stage tumble rate before per-part variation, rad/s (about 6 deg/s). */
const CORE_TUMBLE_RATE = 6 * DEG;

/**
 * Deterministic hash of an integer part id, mapped to [-1, 1). Integer mixing (no Math.random),
 * so the same id always gives the same value and a pose stays a pure function of time.
 */
function signedHash(id: number): number {
  let x = (id + 0x9e3779b9) | 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  x ^= x >>> 16;
  return ((x >>> 0) / 4294967296) * 2 - 1;
}

/**
 * Core stage tumble angle (rad) at dt seconds: the integral of rate * smoothstep(0, 1, t), so the
 * angular rate starts at zero and reaches the full rate after one second, with no jump at separation.
 */
function coreTumbleAngle(dt: number, rate: number): number {
  if (dt <= 0) return 0;
  if (dt < 1) return rate * (dt * dt * dt - (dt * dt * dt * dt) / 2);
  return rate * (dt - 0.5);
}

/** Outward radial drift of a booster (m) at dt: eases in from zero, then grows roughly linearly. */
function boosterRadialDrift(dt: number): number {
  return (1.2 * dt * dt) / (1 + 0.25 * dt);
}

/** Small aft (backward) drift of a booster (m, negative = down). */
function boosterAftDrift(dt: number): number {
  return -(0.6 * dt + 0.4 * dt * dt);
}

/** Booster pitch-over (rad) about its tangent axis: about 34 deg at 6 s, still creeping after. */
function boosterPitch(dt: number): number {
  return 38 * DEG * (1 - Math.exp(-dt / 2.6));
}

// Per-frame scratch objects. Each live value in one pose computation has its own object.
const _boosterAxis = new THREE.Vector3();
const _coreAxis = new THREE.Vector3();
const _corePivot = new THREE.Vector3();
const _coreRotated = new THREE.Vector3();
const _fairingPivot = new THREE.Vector3();
const _fairingTurned = new THREE.Vector3();
const _fairingQuat = new THREE.Quaternion();

const coreBaseCache = new WeakMap<LauncherSpec, number[]>();

/** Base height (m, along the vehicle axis) of each core stage; 0 for boosters and for the bottom stage. Cached per spec object. */
function coreBaseHeights(spec: LauncherSpec): number[] {
  const cached = coreBaseCache.get(spec);
  if (cached) return cached;
  const bases = computeCoreBaseHeights(spec);
  coreBaseCache.set(spec, bases);
  return bases;
}

function computeCoreBaseHeights(spec: LauncherSpec): number[] {
  const bases: number[] = [];
  let y = 0;
  for (const stage of spec.stages) {
    if (stage.parallel) {
      bases.push(0);
    } else {
      bases.push(y);
      y += stage.length;
    }
  }
  return bases;
}

/** Hinge geometry of a fairing half, in the vehicle frame: base height and outer X extent. */
interface FairingHinge {
  baseY: number;
  minX: number;
  maxX: number;
}

/**
 * Finds a fairing half's base height (its bottom edge along the vehicle axis) and its X extent from the
 * mesh itself. Computed once per half from the child geometry (independent of the current pose) and
 * cached on userData, so it never runs per frame.
 */
function fairingHinge(half: THREE.Group): FairingHinge {
  const cached = half.userData.fairingHinge as FairingHinge | undefined;
  if (cached) return cached;
  const box = new THREE.Box3();
  for (const child of half.children) {
    if (!(child instanceof THREE.Mesh)) continue;
    child.updateMatrix();
    const geom = child.geometry as THREE.BufferGeometry;
    geom.computeBoundingBox();
    if (geom.boundingBox) box.union(geom.boundingBox.clone().applyMatrix4(child.matrix));
  }
  const hinge: FairingHinge = { baseY: box.min.y, minX: box.min.x, maxX: box.max.x };
  half.userData.fairingHinge = hinge;
  return hinge;
}

/**
 * Opening angle (rad) of a fairing half at dt. The ease term starts with zero rate and reaches about
 * 0.66 rad (38 deg) after a few seconds; the roll term starts from zero too and keeps the half turning
 * slowly (about 1.7 deg/s) afterwards. About 40 deg at 3 s, about 45 deg at 6 s.
 */
function fairingOpenAngle(dt: number, amp: number): number {
  const ease = 1 - Math.exp(-(dt * dt) / (FAIRING_OPEN_TAU_S * FAIRING_OPEN_TAU_S));
  const roll = (0.015 * dt * dt) / (1 + 0.5 * dt);
  return amp * ease + roll;
}

export function updateLauncherStaging(
  mesh: LauncherMesh,
  spec: LauncherSpec,
  state: SeparationState,
): void {
  const coreBase = coreBaseHeights(spec);

  for (let i = 0; i < mesh.stageGroups.length; i++) {
    const group = mesh.stageGroups[i];
    const stageSpec = spec.stages[i];
    const t = state.stages[i] ?? null;

    if (stageSpec?.parallel) {
      const { count, radialOffset, attachStation } = stageSpec.parallel;
      if (t === null) {
        group.visible = true;
        for (let k = 0; k < group.children.length && k < count; k++) {
          const angle = (stageSpec.parallel.phase ?? 0) + (2 * Math.PI * k) / count;
          const booster = group.children[k];
          booster.position.set(
            radialOffset * Math.cos(angle),
            attachStation,
            radialOffset * Math.sin(angle),
          );
          booster.rotation.set(0, 0, 0);
        }
      } else {
        // The pose keeps evolving after HIDE_AFTER_S; only visibility switches off.
        group.visible = t < HIDE_AFTER_S;
        const dt = Math.max(0, t);
        const dr = boosterRadialDrift(dt);
        const dy = boosterAftDrift(dt);

        for (let k = 0; k < group.children.length && k < count; k++) {
          const angle = (stageSpec.parallel.phase ?? 0) + (2 * Math.PI * k) / count;
          const ux = Math.cos(angle);
          const uz = Math.sin(angle);
          const booster = group.children[k];
          const partId = i * 64 + k;
          booster.position.set(
            (radialOffset + dr) * ux,
            attachStation + dy,
            (radialOffset + dr) * uz,
          );
          if (dt === 0) {
            booster.quaternion.identity();
          } else {
            // Tangent-axis pitch, tilted so the nose goes outward. The axis is nudged up to about
            // 11 deg toward vertical and the rate varies by +/-15 %, both fixed per booster.
            const axisTilt = 0.2 * signedHash(2 * partId + 1);
            const rateScale = 1 + 0.15 * signedHash(2 * partId);
            const pitch = boosterPitch(dt) * rateScale;
            const axis = _boosterAxis.set(
              uz * Math.cos(axisTilt),
              Math.sin(axisTilt),
              -ux * Math.cos(axisTilt),
            );
            booster.quaternion.setFromAxisAngle(axis, pitch);
          }
        }
      }
    } else {
      if (t === null) {
        group.visible = true;
        group.position.set(0, 0, 0);
        group.rotation.set(0, 0, 0);
      } else {
        group.visible = t < HIDE_AFTER_S;
        const dt = Math.max(0, t);
        const dy = dt === 0 ? 0 : -1.5 * dt - 3.0 * dt * dt;

        const partId = i * 64;
        const axisAngle = 0.5 * signedHash(2 * partId + 1);
        const rate = CORE_TUMBLE_RATE * (1 + 0.15 * signedHash(2 * partId));
        const theta = coreTumbleAngle(dt, rate);
        if (theta === 0) {
          group.quaternion.identity();
        } else {
          // Transverse tumble axis (horizontal, near the x axis).
          const axis = _coreAxis.set(Math.cos(axisAngle), 0, Math.sin(axisAngle));
          group.quaternion.setFromAxisAngle(axis, theta);
        }

        // Tumble about the stage's own base, so the base stays put while the body swings.
        const base = coreBase[i] ?? 0;
        if (base === 0) {
          group.position.set(0, dy, 0);
        } else {
          const pivot = _corePivot.set(0, base, 0);
          const rotatedPivot = _coreRotated.copy(pivot).applyQuaternion(group.quaternion);
          group.position.set(pivot.x - rotatedPivot.x, dy + pivot.y - rotatedPivot.y, pivot.z - rotatedPivot.z);
        }
      }
    }
  }

  if (mesh.fairingHalves) {
    const t = state.fairing;
    for (let idx = 0; idx < 2; idx++) {
      const half = mesh.fairingHalves[idx];
      if (t === null) {
        half.visible = true;
        half.position.set(0, 0, 0);
        half.rotation.set(0, 0, 0);
        continue;
      }
      half.visible = t < HIDE_AFTER_S;
      const dt = Math.max(0, t);
      if (dt === 0) {
        half.position.set(0, 0, 0);
        half.rotation.set(0, 0, 0);
        continue;
      }

      // Left half (idx 0) opens toward +X, right half toward -X. Each half hinges about a horizontal
      // axis (along Z) through its outer bottom edge: the outer X extent at the fairing base height.
      const side = idx === 0 ? 1 : -1;
      const hinge = fairingHinge(half);
      const pivot = _fairingPivot.set(side > 0 ? hinge.maxX : hinge.minX, hinge.baseY, 0);

      // Per-part deterministic variation: opening amplitude +/-6 %, drift and fall +/-10 %.
      const amp = FAIRING_OPEN_RAD * (1 + 0.06 * signedHash(9000 + idx));
      const open = fairingOpenAngle(dt, amp);
      // Top of the half moves outward: a negative turn about Z for the left half (as before).
      const q = _fairingQuat.setFromAxisAngle(AXIS_Z, -side * open);

      // Drift and fall start after FAIRING_DRIFT_DELAY_S, quadratically, so the speed ramps up smoothly.
      const s = Math.max(0, dt - FAIRING_DRIFT_DELAY_S);
      const accel = 1 + 0.1 * signedHash(9100 + idx);
      const dx = side * FAIRING_DRIFT_ACCEL * accel * s * s;
      const dy = -FAIRING_FALL_ACCEL * accel * s * s;

      // Rotate about the pivot, then translate. The pivot itself moves only by (dx, dy).
      const turned = _fairingTurned.copy(pivot).applyQuaternion(q);
      half.position.set(pivot.x - turned.x + dx, pivot.y - turned.y + dy, 0);
      half.quaternion.copy(q);
    }
  }
}
