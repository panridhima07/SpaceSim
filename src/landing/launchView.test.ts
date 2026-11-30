import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  createLaunchView, groundRelativeDir, launchCameraDistanceKm, launchStagingTimes, launchWarp,
  type LaunchView, type LaunchViewState,
} from './launchView';

const PAD = new THREE.Vector3(5800, 1500, -2400).setLength(6376); // km, a low-latitude pad
const UP = PAD.clone().normalize();
const VEL = new THREE.Vector3(0.3, 0.2, 0.9).normalize();

function state(over: Partial<LaunchViewState> & { altKm?: number } = {}): LaunchViewState {
  const alt = over.altitudeM ?? (over.altKm ?? 0) * 1000;
  return {
    posKm: over.posKm ?? PAD.clone().addScaledVector(UP, alt / 1000),
    velDir: over.velDir ?? VEL.clone(),
    altitudeM: alt,
    tSinceLiftoff: over.tSinceLiftoff ?? 0,
    burning: over.burning ?? true,
    earthRotationRad: over.earthRotationRad,
  };
}

function rocketAxis(v: LaunchView): THREE.Vector3 {
  v.group.updateMatrixWorld(true);
  return new THREE.Vector3(0, 1, 0).applyQuaternion(v.rocket.getWorldQuaternion(new THREE.Quaternion()));
}

describe('launchCameraDistanceKm', () => {
  it('is 0.35 km at the pad and 3500 km from 250 km up', () => {
    expect(launchCameraDistanceKm(0)).toBe(0.35);
    expect(launchCameraDistanceKm(50)).toBe(0.35);
    expect(launchCameraDistanceKm(250_000)).toBeCloseTo(3500, 6);
    expect(launchCameraDistanceKm(900_000)).toBe(3500);
  });
  it('rises strictly over 200 altitudes', () => {
    let prev = launchCameraDistanceKm(50);
    for (let i = 1; i <= 200; i++) {
      const alt = 50 + ((250_000 - 50) * i) / 201;
      const d = launchCameraDistanceKm(alt);
      expect(d).toBeGreaterThan(prev);
      prev = d;
    }
    expect(prev).toBeLessThan(3500);
  });
  it('has no jumps', () => {
    let prev = launchCameraDistanceKm(0);
    for (let a = 1; a <= 260_000; a += 100) {
      const d = launchCameraDistanceKm(a);
      expect(Math.abs(d - prev)).toBeLessThan(15);
      prev = d;
    }
  });
});

describe('launchWarp', () => {
  it('is 1 before liftoff, 2 early, full at 60 s', () => {
    expect(launchWarp(-5, 30)).toBe(1);
    expect(launchWarp(0, 30)).toBe(2);
    expect(launchWarp(3, 30)).toBe(2);
    expect(launchWarp(60, 30)).toBe(30);
    expect(launchWarp(500, 30)).toBe(30);
  });
  it('never decreases', () => {
    let prev = launchWarp(-10, 30);
    for (let t = -10; t <= 120; t += 0.25) {
      const w = launchWarp(t, 30);
      expect(w).toBeGreaterThanOrEqual(prev);
      prev = w;
    }
  });
});

describe('groundRelativeDir', () => {
  it('is zero for a point at rest on the turning Earth and the velocity otherwise', () => {
    const r = new THREE.Vector3(6000, 0, 0);
    const rest = new THREE.Vector3(0, 0, -7.2921159e-5 * 6000); // omega x r with omega +Y
    expect(groundRelativeDir(r, rest, new THREE.Vector3()).length()).toBe(0);
    const out = groundRelativeDir(r, new THREE.Vector3(0, 1, 0.4375), new THREE.Vector3());
    expect(out.length()).toBeCloseTo(1, 9);
  });
});

describe('createLaunchView', () => {
  it('builds, with the real staging times', () => {
    const v = createLaunchView();
    expect(v.group.visible).toBe(false);
    const t = launchStagingTimes();
    expect(t.strapOnS).toBeGreaterThan(100);
    expect(t.fairingS).toBeGreaterThan(t.strapOnS);
    expect(t.coreS).toBeGreaterThan(t.fairingS);
    v.dispose();
  });

  it('stands the rocket on the pad, at true size, along the local vertical', () => {
    const v = createLaunchView();
    v.update(state());
    v.group.updateMatrixWorld(true);
    expect(v.rocket.getWorldPosition(new THREE.Vector3()).distanceTo(PAD)).toBeLessThan(1e-9);
    expect(v.rocket.getWorldScale(new THREE.Vector3()).x).toBeCloseTo(0.001, 12);
    expect(rocketAxis(v).angleTo(UP)).toBeLessThan(1e-6);
    expect(v.group.visible).toBe(true);
    v.dispose();
  });

  it('points along the velocity high up', () => {
    const v = createLaunchView();
    v.update(state());
    v.update(state({ altKm: 100, tSinceLiftoff: 150 }));
    const deg = (rocketAxis(v).angleTo(VEL) * 180) / Math.PI;
    expect(deg).toBeLessThan(1);
    v.dispose();
  });

  it('keeps the strap-ons on until their time and drops them after', () => {
    const v = createLaunchView();
    const boosters = v.mesh.stageGroups[1].children[0];
    v.update(state({ tSinceLiftoff: 60, altKm: 30 }));
    const attached = boosters.position.clone();
    expect(v.mesh.stageGroups[1].visible).toBe(true);
    v.update(state({ tSinceLiftoff: launchStagingTimes().strapOnS + 3, altKm: 70 }));
    expect(boosters.position.distanceTo(attached)).toBeGreaterThan(0.01);
    v.dispose();
  });

  it('fades the ground out with height and hides the rocket far up', () => {
    const v = createLaunchView();
    v.update(state({ altKm: 1 }));
    expect(v.groundOpacity).toBe(1);
    expect(v.ground.visible).toBe(true);
    v.update(state({ altKm: 50, tSinceLiftoff: 200 }));
    expect(v.groundOpacity).toBe(0);
    expect(v.ground.visible).toBe(false);
    expect(v.rocket.visible).toBe(true);
    v.update(state({ altKm: 500, tSinceLiftoff: 250 }));
    expect(v.rocket.visible).toBe(false);
    expect(v.group.visible).toBe(false);
    v.dispose();
  });

  it('keeps the ground at the pad as the rocket leaves, and turns it with the Earth', () => {
    const v = createLaunchView();
    v.update(state({ earthRotationRad: 1 }));
    const at = v.ground.position.clone();
    v.update(state({ altKm: 2, tSinceLiftoff: 40, earthRotationRad: 1 }));
    expect(v.ground.position.distanceTo(at)).toBeLessThan(1e-9);
    v.update(state({ altKm: 2, tSinceLiftoff: 40, earthRotationRad: 1.001 }));
    expect(v.ground.position.distanceTo(at)).toBeGreaterThan(1);
    expect(v.ground.position.length()).toBeCloseTo(at.length(), 6);
    v.dispose();
  });

  it('ignores non-finite input', () => {
    const v = createLaunchView();
    v.update(state({ altKm: 5, tSinceLiftoff: 50 }));
    v.group.updateMatrixWorld(true);
    const before = v.rocket.matrix.clone();
    v.update(state({ posKm: new THREE.Vector3(NaN, 1, 1) }));
    v.update(state({ velDir: new THREE.Vector3(0, NaN, 0) }));
    v.update({ ...state(), altitudeM: NaN });
    v.update({ ...state(), tSinceLiftoff: Infinity });
    expect(v.rocket.matrix.equals(before)).toBe(true);
    expect(v.rocket.matrix.elements.every(Number.isFinite)).toBe(true);
    v.dispose();
  });

  it('disposes safely, twice', () => {
    const v = createLaunchView();
    v.update(state());
    expect(() => { v.dispose(); v.dispose(); }).not.toThrow();
  });
});

describe('launch scenery', () => {
  const smokeOf = (v: LaunchView): THREE.Object3D => v.ground.getObjectByName('launch-smoke') as THREE.Object3D;
  const pose = (v: LaunchView): number[] => {
    const out: number[] = [];
    for (const s of smokeOf(v).children as THREE.Sprite[]) {
      out.push(s.visible ? 1 : 0, s.position.x, s.position.y, s.position.z, s.scale.x, s.material.opacity, s.material.rotation);
    }
    return out;
  };

  it('builds without a document', () => {
    expect(typeof document).toBe('undefined');
    const v = createLaunchView();
    expect(v.ground.children.length).toBeGreaterThan(3);
    v.dispose();
  });

  it('has a lattice tower: many members, at most 2 geometries', () => {
    const v = createLaunchView();
    const tower = v.ground.getObjectByName('launch-tower') as THREE.Object3D;
    const meshes: THREE.Mesh[] = [];
    tower.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    expect(meshes.length).toBeGreaterThan(8);
    expect(meshes.length).toBeLessThan(40);
    expect(new Set(meshes.map((m) => m.geometry)).size).toBeLessThanOrEqual(2);
    v.dispose();
  });

  it('shows pad smoke only from liftoff, low down, for about 25 s', () => {
    const v = createLaunchView();
    v.update(state({ tSinceLiftoff: -5, burning: false }));
    expect(smokeOf(v).visible).toBe(false);
    v.update(state({ tSinceLiftoff: 2 }));
    expect(smokeOf(v).visible).toBe(true);
    expect((smokeOf(v).children as THREE.Sprite[]).some((s) => s.visible && s.material.opacity > 0.05)).toBe(true);
    v.update(state({ tSinceLiftoff: 40 }));
    expect(smokeOf(v).visible).toBe(false);
    v.update(state({ altitudeM: 5000, tSinceLiftoff: 2 }));
    expect(smokeOf(v).visible).toBe(false);
    v.dispose();
  });

  it('smoke pose is a pure function of the state', () => {
    const a = createLaunchView();
    a.update(state({ tSinceLiftoff: 2 }));
    const b = createLaunchView();
    b.update(state({ tSinceLiftoff: 10 }));
    b.update(state({ tSinceLiftoff: 2 }));
    expect(pose(b)).toEqual(pose(a));
    expect(pose(a).every(Number.isFinite)).toBe(true);
    a.dispose(); b.dispose();
  });

  it('produces no NaN from NaN input', () => {
    const v = createLaunchView();
    v.update(state({ tSinceLiftoff: 3 }));
    const before = pose(v);
    v.update({ ...state(), tSinceLiftoff: NaN });
    v.update({ ...state(), altitudeM: NaN, tSinceLiftoff: 3 });
    expect(pose(v)).toEqual(before);
    v.ground.updateMatrixWorld(true);
    expect(v.ground.matrix.elements.every(Number.isFinite)).toBe(true);
    v.dispose();
  });

  it('disposes without throwing', () => {
    const v = createLaunchView();
    v.update(state({ tSinceLiftoff: 2 }));
    expect(() => v.dispose()).not.toThrow();
  });
});
