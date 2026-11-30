import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { buildLauncherMesh, disposeLauncher, type LauncherMesh, type LauncherSpec } from './launcherMesh';
import { updateLauncherStaging } from './launcherStaging';

const lvm3: LauncherSpec = {
  name: 'LVM3',
  stages: [
    { name: 'L110 core', length: 21.4, radius: 2, engineCount: 2 },
    {
      name: 'S200 boosters',
      length: 25,
      radius: 1.6,
      engineCount: 1,
      parallel: { count: 2, radialOffset: 3.6, attachStation: 0 },
    },
    { name: 'C25 cryogenic stage', length: 13.5, radius: 2, engineCount: 1 },
  ],
  payload: { length: 4, radius: 1.8 },
  fairing: { length: 10.7, radius: 2.5 },
};

describe('updateLauncherStaging', () => {
  it('with all-null input keeps the mesh exactly as built', () => {
    const mesh = buildLauncherMesh(lvm3);
    updateLauncherStaging(mesh, lvm3, {
      stages: [null, null, null],
      fairing: null,
    });

    for (const g of mesh.stageGroups) {
      expect(g.visible).toBe(true);
      expect(g.position.x).toBe(0);
      expect(g.position.y).toBe(0);
      expect(g.position.z).toBe(0);
    }
    const [b0, b1] = mesh.stageGroups[1].children;
    expect(b0.position.x).toBeCloseTo(3.6, 6);
    expect(b1.position.x).toBeCloseTo(-3.6, 6);
    expect(mesh.fairingHalves?.[0].visible).toBe(true);
    expect(mesh.fairingHalves?.[1].visible).toBe(true);
    expect(mesh.fairingHalves?.[0].position.x).toBe(0);
    expect(mesh.fairingHalves?.[1].position.x).toBe(0);
    disposeLauncher(mesh);
  });

  it('at t = 0 all separated parts remain visible at initial positions', () => {
    const mesh = buildLauncherMesh(lvm3);
    updateLauncherStaging(mesh, lvm3, {
      stages: [0, 0, 0],
      fairing: 0,
    });

    for (const g of mesh.stageGroups) {
      expect(g.visible).toBe(true);
      expect(g.position.y).toBe(0);
    }
    expect(mesh.stageGroups[1].children[0].position.x).toBeCloseTo(3.6, 6);
    expect(mesh.fairingHalves?.[0].visible).toBe(true);
    expect(mesh.fairingHalves?.[0].position.x).toBe(0);
    disposeLauncher(mesh);
  });

  it('at t = 1 boosters move outward, fall back and tilt; core falls straight back; fairing swings apart', () => {
    const mesh = buildLauncherMesh(lvm3);
    updateLauncherStaging(mesh, lvm3, {
      stages: [1, 1, null],
      fairing: 1,
    });

    // Core stage 0 falls straight back (-Y)
    expect(mesh.stageGroups[0].visible).toBe(true);
    expect(mesh.stageGroups[0].position.x).toBe(0);
    expect(mesh.stageGroups[0].position.y).toBeLessThan(0);
    expect(mesh.stageGroups[0].position.z).toBe(0);

    // Boosters move outward radially, fall back, and tilt
    const [b0, b1] = mesh.stageGroups[1].children;
    expect(mesh.stageGroups[1].visible).toBe(true);
    expect(b0.position.x).toBeGreaterThan(3.6);
    expect(b1.position.x).toBeLessThan(-3.6);
    expect(b0.position.y).toBeLessThan(0);
    expect(b0.rotation.z).not.toBe(0);

    // Attached stage 2 never moves
    expect(mesh.stageGroups[2].visible).toBe(true);
    expect(mesh.stageGroups[2].position.x).toBe(0);
    expect(mesh.stageGroups[2].position.y).toBe(0);
    expect(mesh.stageGroups[2].position.z).toBe(0);

    // Fairing halves open like clamshells about their outer base edges: the top of each moves outward
    // (left toward +X, right toward -X). Group positions are not checked here, since they are set so the
    // hinge point stays put, which puts them away from the origin.
    const [left, right] = mesh.fairingHalves!;
    expect(left.visible).toBe(true);
    expect(right.visible).toBe(true);
    expect(worldPoint(mesh, left, [2.5, 41.32, 0]).x).toBeGreaterThan(2.5);
    expect(worldPoint(mesh, right, [-2.5, 41.32, 0]).x).toBeLessThan(-2.5);
    expect(left.rotation.z).not.toBe(0);
    expect(right.rotation.z).not.toBe(0);

    disposeLauncher(mesh);
  });

  it('at t >= 8 separated parts become invisible while attached parts stay visible and unmoved', () => {
    const mesh = buildLauncherMesh(lvm3);
    updateLauncherStaging(mesh, lvm3, {
      stages: [8, 8.5, null],
      fairing: 9,
    });

    expect(mesh.stageGroups[0].visible).toBe(false);
    expect(mesh.stageGroups[1].visible).toBe(false);
    expect(mesh.stageGroups[2].visible).toBe(true);
    expect(mesh.stageGroups[2].position.y).toBe(0);
    expect(mesh.fairingHalves?.[0].visible).toBe(false);
    expect(mesh.fairingHalves?.[1].visible).toBe(false);
    disposeLauncher(mesh);
  });
});

/** Position and orientation of every stage group, booster and fairing half, in a fixed order. */
function poseSnapshot(mesh: LauncherMesh): { p: number[]; q: number[] } {
  const objs: THREE.Object3D[] = [];
  for (const g of mesh.stageGroups) {
    objs.push(g, ...g.children);
  }
  if (mesh.fairingHalves) objs.push(...mesh.fairingHalves);
  return {
    p: objs.flatMap((o) => [o.position.x, o.position.y, o.position.z]),
    q: objs.flatMap((o) => [o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w]),
  };
}

function angleFromIdentity(o: THREE.Object3D): number {
  return o.quaternion.angleTo(new THREE.Quaternion());
}

describe('updateLauncherStaging separated-part motion', () => {
  it('at separation time every dropped part sits exactly at its attached pose', () => {
    const mesh = buildLauncherMesh(lvm3);
    updateLauncherStaging(mesh, lvm3, { stages: [null, null, null], fairing: null });
    const attached = poseSnapshot(mesh);

    updateLauncherStaging(mesh, lvm3, { stages: [0, 0, null], fairing: 0 });
    const atSep = poseSnapshot(mesh);

    expect(atSep.p.length).toBe(attached.p.length);
    atSep.p.forEach((v, n) => expect(Math.abs(v - attached.p[n])).toBeLessThan(1e-9));
    atSep.q.forEach((v, n) => expect(Math.abs(v - attached.q[n])).toBeLessThan(1e-9));
    disposeLauncher(mesh);
  });

  it('pose is a pure function of time: t = 5 gives the same pose after visiting other times', () => {
    const mesh = buildLauncherMesh(lvm3);
    const state = (t: number) => ({ stages: [t, t + 0.5, null] as (number | null)[], fairing: t });

    updateLauncherStaging(mesh, lvm3, state(5));
    const direct = poseSnapshot(mesh);

    for (const t of [1, 2, 9]) updateLauncherStaging(mesh, lvm3, state(t));
    updateLauncherStaging(mesh, lvm3, state(5));
    const revisited = poseSnapshot(mesh);

    expect(revisited).toEqual(direct);
    disposeLauncher(mesh);
  });

  it('two meshes from the same spec get identical poses (no scratch aliasing)', () => {
    const a = buildLauncherMesh(lvm3);
    const b = buildLauncherMesh(lvm3);
    const state = { stages: [3, 4.5, 2] as (number | null)[], fairing: 3.5 };
    updateLauncherStaging(a, lvm3, state);
    updateLauncherStaging(b, lvm3, state);
    updateLauncherStaging(a, lvm3, state);
    updateLauncherStaging(b, lvm3, state);
    expect(poseSnapshot(b)).toEqual(poseSnapshot(a));
    disposeLauncher(a);
    disposeLauncher(b);
  });

  it('different specs do not share cached core base heights', () => {
    const other: LauncherSpec = {
      ...lvm3,
      stages: [
        { name: 'A', length: 10, radius: 2, engineCount: 1 },
        { name: 'B', length: 7, radius: 2, engineCount: 1 },
        { name: 'C', length: 5, radius: 2, engineCount: 1 },
      ],
    };
    const m1 = buildLauncherMesh(lvm3);
    const m2 = buildLauncherMesh(other);
    const state = { stages: [null, 6, 6] as (number | null)[], fairing: null };
    updateLauncherStaging(m1, lvm3, state);
    updateLauncherStaging(m2, other, state);
    updateLauncherStaging(m1, lvm3, state);
    const fresh = buildLauncherMesh(other);
    updateLauncherStaging(fresh, other, state);
    expect(poseSnapshot(m2)).toEqual(poseSnapshot(fresh));
    expect(poseSnapshot(m2)).not.toEqual(poseSnapshot(m1));
    disposeLauncher(m1);
    disposeLauncher(m2);
    disposeLauncher(fresh);
  });

  it('a booster moves steadily away from the core axis over 0.5, 1, 2, 4 and 8 s', () => {
    const mesh = buildLauncherMesh(lvm3);
    const booster = mesh.stageGroups[1].children[0];
    const distances = [0.5, 1, 2, 4, 8].map((t) => {
      updateLauncherStaging(mesh, lvm3, { stages: [null, t, null], fairing: null });
      return Math.hypot(booster.position.x, booster.position.z);
    });
    for (let n = 1; n < distances.length; n++) {
      expect(distances[n]).toBeGreaterThan(distances[n - 1]);
    }
    disposeLauncher(mesh);
  });

  it('a core stage tumbles: rotation is nonzero at 3 s and larger at 6 s', () => {
    const mesh = buildLauncherMesh(lvm3);
    const core = mesh.stageGroups[0];

    updateLauncherStaging(mesh, lvm3, { stages: [3, null, null], fairing: null });
    const at3 = angleFromIdentity(core);
    updateLauncherStaging(mesh, lvm3, { stages: [6, null, null], fairing: null });
    const at6 = angleFromIdentity(core);

    expect(at3).toBeGreaterThan(0);
    expect(at6).toBeGreaterThan(at3);
    disposeLauncher(mesh);
  });

  it('two boosters of the same set have different rotation angles at t = 5 s', () => {
    const mesh = buildLauncherMesh(lvm3);
    updateLauncherStaging(mesh, lvm3, { stages: [null, 5, null], fairing: null });
    const [b0, b1] = mesh.stageGroups[1].children;
    expect(Math.abs(angleFromIdentity(b0) - angleFromIdentity(b1))).toBeGreaterThan(1e-3);
    disposeLauncher(mesh);
  });

  it('attached parts are untouched while other parts separate', () => {
    const mesh = buildLauncherMesh(lvm3);
    updateLauncherStaging(mesh, lvm3, { stages: [null, 4, null], fairing: null });

    const core = mesh.stageGroups[0];
    expect(core.position.x).toBe(0);
    expect(core.position.y).toBe(0);
    expect(core.position.z).toBe(0);
    expect(angleFromIdentity(core)).toBe(0);

    const top = mesh.stageGroups[2];
    expect(top.position.y).toBe(0);
    expect(angleFromIdentity(top)).toBe(0);

    expect(mesh.fairingHalves?.[0].position.x).toBe(0);
    expect(angleFromIdentity(mesh.fairingHalves![0])).toBe(0);
    disposeLauncher(mesh);
  });
});

/** A point given in a fairing half's attached (vehicle-frame) coordinates, mapped to world coordinates. */
function worldPoint(mesh: LauncherMesh, half: THREE.Object3D, local: [number, number, number]): THREE.Vector3 {
  mesh.group.updateMatrixWorld(true);
  return new THREE.Vector3(...local).applyMatrix4(half.matrixWorld);
}

// lvm3 fairing: base at the top of the core stages (21.4 + 13.5 m), radius 2.5 m, cylinder 6.42 m long.
const FAIRING_HINGE_Y = 34.9;
const FAIRING_TOP_Y = 41.32;
const FAIRING_R = 2.5;
const NO_CORE_STATE = { stages: [null, null, null] as (number | null)[], fairing: null as number | null };

describe('updateLauncherStaging fairing clamshell opening', () => {
  it('at dt = 0 both fairing halves sit exactly at the attached pose', () => {
    const mesh = buildLauncherMesh(lvm3);
    updateLauncherStaging(mesh, lvm3, NO_CORE_STATE);
    const attached = mesh.fairingHalves!.map((h) => ({ p: h.position.clone(), q: h.quaternion.clone() }));

    updateLauncherStaging(mesh, lvm3, { stages: [null, null, null], fairing: 0 });
    mesh.fairingHalves!.forEach((h, n) => {
      expect(h.position.equals(attached[n].p)).toBe(true);
      expect(h.position.equals(new THREE.Vector3())).toBe(true);
      expect(h.quaternion.equals(attached[n].q)).toBe(true);
      expect(h.quaternion.equals(new THREE.Quaternion())).toBe(true);
    });
    disposeLauncher(mesh);
  });

  it('at 2 s the outer base-edge hinge barely moves while the top of each half swings more than 2 m outward', () => {
    const mesh = buildLauncherMesh(lvm3);
    updateLauncherStaging(mesh, lvm3, NO_CORE_STATE);
    const [left, right] = mesh.fairingHalves!;
    const attachedHinge = [worldPoint(mesh, left, [FAIRING_R, FAIRING_HINGE_Y, 0]), worldPoint(mesh, right, [-FAIRING_R, FAIRING_HINGE_Y, 0])];
    const attachedTop = [worldPoint(mesh, left, [FAIRING_R, FAIRING_TOP_Y, 0]), worldPoint(mesh, right, [-FAIRING_R, FAIRING_TOP_Y, 0])];

    updateLauncherStaging(mesh, lvm3, { stages: [null, null, null], fairing: 2 });
    const hinge = [worldPoint(mesh, left, [FAIRING_R, FAIRING_HINGE_Y, 0]), worldPoint(mesh, right, [-FAIRING_R, FAIRING_HINGE_Y, 0])];
    const top = [worldPoint(mesh, left, [FAIRING_R, FAIRING_TOP_Y, 0]), worldPoint(mesh, right, [-FAIRING_R, FAIRING_TOP_Y, 0])];

    for (const n of [0, 1]) {
      expect(hinge[n].distanceTo(attachedHinge[n])).toBeLessThan(1.5);
    }
    expect(top[0].x - attachedTop[0].x).toBeGreaterThan(2);
    expect(attachedTop[1].x - top[1].x).toBeGreaterThan(2);
  });

  it('the two fairing halves open in opposite directions', () => {
    const mesh = buildLauncherMesh(lvm3);
    updateLauncherStaging(mesh, lvm3, NO_CORE_STATE);
    const [left, right] = mesh.fairingHalves!;
    const topL0 = worldPoint(mesh, left, [FAIRING_R, FAIRING_TOP_Y, 0]).x;
    const topR0 = worldPoint(mesh, right, [-FAIRING_R, FAIRING_TOP_Y, 0]).x;

    updateLauncherStaging(mesh, lvm3, { stages: [null, null, null], fairing: 3 });
    const dL = worldPoint(mesh, left, [FAIRING_R, FAIRING_TOP_Y, 0]).x - topL0;
    const dR = worldPoint(mesh, right, [-FAIRING_R, FAIRING_TOP_Y, 0]).x - topR0;
    expect(dL).toBeGreaterThan(0);
    expect(dR).toBeLessThan(0);
    disposeLauncher(mesh);
  });

  it('the fairing pose at 4 s is the same applied directly or after 1, 7 and 2 s', () => {
    const mesh = buildLauncherMesh(lvm3);
    const state = (t: number) => ({ stages: [null, null, null] as (number | null)[], fairing: t });

    updateLauncherStaging(mesh, lvm3, state(4));
    const direct = poseSnapshot(mesh);
    for (const t of [1, 7, 2]) updateLauncherStaging(mesh, lvm3, state(t));
    updateLauncherStaging(mesh, lvm3, state(4));

    expect(poseSnapshot(mesh)).toEqual(direct);
    disposeLauncher(mesh);
  });

  it('the fairing opening angle at 6 s is larger than at 3 s, and about 35 to 50 deg at 3 s', () => {
    const mesh = buildLauncherMesh(lvm3);
    const left = mesh.fairingHalves![0];

    updateLauncherStaging(mesh, lvm3, { stages: [null, null, null], fairing: 3 });
    const at3 = angleFromIdentity(left);
    updateLauncherStaging(mesh, lvm3, { stages: [null, null, null], fairing: 6 });
    const at6 = angleFromIdentity(left);

    expect(at3).toBeGreaterThan((35 * Math.PI) / 180);
    expect(at3).toBeLessThan((50 * Math.PI) / 180);
    expect(at6).toBeGreaterThan(at3);
    disposeLauncher(mesh);
  });
});
