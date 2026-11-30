// The hand-off camera move from the journey view to the lunar descent view, as pure maths (THREE only,
// no DOM, no module state) so it can be unit-tested. main.ts owns the clock and applies the pose.
import * as THREE from 'three';

/** Seconds the descent camera takes to fly down to the lander. */
export const FLY_IN_S = 5;

const Y = new THREE.Vector3(0, 1, 0);

export interface FlyInStart { pos: THREE.Vector3; target: THREE.Vector3; up: THREE.Vector3 }
export interface FlyInPose { position: THREE.Vector3; up: THREE.Vector3; lookAt: THREE.Vector3; done: boolean }

/**
 * Start state for the fly-in from the journey camera expressed in the descent frame (metres, lander at
 * the origin, +Y local up): corrects for the two cameras' fields of view and clamps the distance.
 * Returns null when there is nothing sensible to start from (non-finite or tiny distance).
 */
export function flyInStart(
  posM: THREE.Vector3, targetM: THREE.Vector3, upDir: THREE.Vector3,
  journeyFovDeg: number, descentFovDeg: number, maxDistM: number,
): FlyInStart | null {
  const DEG = Math.PI / 180;
  const pos = posM.clone(), target = targetM.clone(), up = upDir.clone();
  // The two cameras have different lenses: stand where the Moon looks the same size.
  const lens = Math.tan((journeyFovDeg * DEG) / 2) / Math.tan((descentFovDeg * DEG) / 2);
  pos.sub(target).multiplyScalar(lens).add(target);
  const d = pos.length();
  if (!(d > 1) || !Number.isFinite(d) || !Number.isFinite(up.x) || !Number.isFinite(up.y) || !Number.isFinite(up.z)) return null;
  if (d > maxDistM) { pos.multiplyScalar(maxDistM / d); target.multiplyScalar(maxDistM / d); }
  return { pos, target, up };
}

/** Camera pose `t` seconds into the fly-in. Writes into `out` and returns it. Pure: same inputs, same pose. */
export function flyInPose(start: FlyInStart, end: THREE.Vector3, t: number, out: FlyInPose): FlyInPose {
  const u = Math.min(1, t / FLY_IN_S), s = u * u * u * (u * (6 * u - 15) + 10);
  const d0 = start.pos.length(), d1 = end.length();
  const fEnd = out.lookAt; // scratch until the final look-at is written
  const fDir = out.position;
  fEnd.copy(end).normalize();
  fDir.copy(start.pos).normalize().lerp(fEnd, s);
  if (fDir.lengthSq() < 1e-8) fDir.copy(fEnd); else fDir.normalize();
  // A journey camera on the far side of the Moon starts below the lander's horizon. It must be above
  // it before the distance closes, or the path would run through the ground: lift it over the first
  // quarter of the move, while it is still thousands of kilometres out.
  const floor = -1 + 1.2 * Math.min(1, s / 0.25);
  if (fDir.y < floor) { fDir.y = floor; const h = Math.hypot(fDir.x, fDir.z); const k = h > 1e-9 ? Math.sqrt(Math.max(0, 1 - floor * floor)) / h : 0; fDir.x *= k; fDir.z *= k; if (k === 0) fDir.set(0, 1, 0); }
  // The lift above the horizon must be finished before the distance starts to close: lifting only the
  // direction let a far-side start slide to 1000 km while still below the horizon, which is inside the Moon.
  // At a fixed distance from the lander, raising the camera only ever takes it farther from the Moon's centre,
  // so the swing is safe; above the lander's horizontal there is no Moon to hit on the way in.
  const lift = d0 > 0 && start.pos.y / d0 < 0.2 ? 0.25 : 0;
  const x = lift > 0 ? Math.max(0, (s - lift) / (1 - lift)) : s, sd = lift > 0 ? x * x * (3 - 2 * x) : s;
  out.position.multiplyScalar(Math.exp(Math.log(d0) + (Math.log(d1) - Math.log(d0)) * sd));
  out.up.copy(start.up).lerp(Y, s);
  // A start up-vector pointing straight down passes through zero half way: fall back to the local vertical.
  if (out.up.lengthSq() < 1e-6) out.up.copy(Y); else out.up.normalize();
  out.lookAt.copy(start.target).multiplyScalar(1 - s);
  out.done = u >= 1;
  return out;
}
