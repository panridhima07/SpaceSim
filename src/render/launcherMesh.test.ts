import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  buildLauncherMesh,
  disposeLauncher,
  setLauncherState,
  type LauncherSpec,
} from './launcherMesh';
import { lvm3 as lvm3Preset, twoStageKerolox } from '../../rocket-physics/src/index.ts';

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

describe('buildLauncherMesh', () => {
  it('1. stageGroups has 3 entries and their names match the spec', () => {
    const mesh = buildLauncherMesh(lvm3);
    expect(mesh.stageGroups).toHaveLength(3);
    expect(mesh.stageGroups.map((g) => g.name)).toEqual([
      'L110 core',
      'S200 boosters',
      'C25 cryogenic stage',
    ]);
    disposeLauncher(mesh);
  });

  it('2. totalLength is 45.6 (21.4 + 13.5 + 10.7) to within 1e-6', () => {
    const mesh = buildLauncherMesh(lvm3);
    expect(mesh.totalLength).toBeCloseTo(45.6, 6);
    disposeLauncher(mesh);
  });

  it('3. bounding box max.y is within 0.05 of 45.6 and min.y is below 0 but above -3', () => {
    const mesh = buildLauncherMesh(lvm3);
    const box = new THREE.Box3().setFromObject(mesh.group);
    expect(Math.abs(box.max.y - 45.6)).toBeLessThan(0.05);
    expect(box.min.y).toBeLessThan(0);
    expect(box.min.y).toBeGreaterThan(-3);
    disposeLauncher(mesh);
  });

  it('4. booster stage group has 2 direct children at 3.6 m from Y axis on opposite sides', () => {
    const mesh = buildLauncherMesh(lvm3);
    const boosterStage = mesh.stageGroups[1];
    expect(boosterStage.children).toHaveLength(2);

    const [b0, b1] = boosterStage.children;
    const r0 = Math.hypot(b0.position.x, b0.position.z);
    const r1 = Math.hypot(b1.position.x, b1.position.z);
    expect(r0).toBeCloseTo(3.6, 6);
    expect(r1).toBeCloseTo(3.6, 6);

    // Opposite sides: sum of x and z positions is ~0
    expect(b0.position.x + b1.position.x).toBeCloseTo(0, 6);
    expect(b0.position.z + b1.position.z).toBeCloseTo(0, 6);
    disposeLauncher(mesh);
  });

  it('5. top of a booster is at y = 25 (max.y within 0.05 of 25)', () => {
    const mesh = buildLauncherMesh(lvm3);
    const boosterBox = new THREE.Box3().setFromObject(mesh.stageGroups[1]);
    expect(Math.abs(boosterBox.max.y - 25)).toBeLessThan(0.05);
    disposeLauncher(mesh);
  });

  it('6. C25 stage sits on L110 (max.y within 0.05 of 34.9)', () => {
    const mesh = buildLauncherMesh(lvm3);
    const c25Box = new THREE.Box3().setFromObject(mesh.stageGroups[2]);
    expect(Math.abs(c25Box.max.y - 34.9)).toBeLessThan(0.05);
    disposeLauncher(mesh);
  });

  it('7. payload bounding box lies within fairing radius (2.5) in x and z, and max.y < totalLength', () => {
    const mesh = buildLauncherMesh(lvm3);
    const payloadBox = new THREE.Box3().setFromObject(mesh.payload);
    expect(Math.abs(payloadBox.min.x)).toBeLessThanOrEqual(2.5 + 1e-6);
    expect(Math.abs(payloadBox.max.x)).toBeLessThanOrEqual(2.5 + 1e-6);
    expect(Math.abs(payloadBox.min.z)).toBeLessThanOrEqual(2.5 + 1e-6);
    expect(Math.abs(payloadBox.max.z)).toBeLessThanOrEqual(2.5 + 1e-6);
    expect(payloadBox.max.y).toBeLessThan(mesh.totalLength);
    disposeLauncher(mesh);
  });

  it('8. setLauncherState hides detached boosters and fairing, and restores them when attached', () => {
    const mesh = buildLauncherMesh(lvm3);
    setLauncherState(mesh, {
      stagesAttached: [true, false, true],
      fairingAttached: false,
    });

    expect(mesh.stageGroups[0].visible).toBe(true);
    expect(mesh.stageGroups[1].visible).toBe(false);
    expect(mesh.stageGroups[2].visible).toBe(true);
    expect(mesh.payload.visible).toBe(true);
    expect(mesh.fairingHalves?.[0].visible).toBe(false);
    expect(mesh.fairingHalves?.[1].visible).toBe(false);

    setLauncherState(mesh, {
      stagesAttached: [true, true, true],
      fairingAttached: true,
    });

    expect(mesh.stageGroups[0].visible).toBe(true);
    expect(mesh.stageGroups[1].visible).toBe(true);
    expect(mesh.stageGroups[2].visible).toBe(true);
    expect(mesh.fairingHalves?.[0].visible).toBe(true);
    expect(mesh.fairingHalves?.[1].visible).toBe(true);
    disposeLauncher(mesh);
  });

  it('9. setLauncherState with empty stagesAttached leaves every stage visible', () => {
    const mesh = buildLauncherMesh(lvm3);
    setLauncherState(mesh, {
      stagesAttached: [],
      fairingAttached: true,
    });
    for (const g of mesh.stageGroups) {
      expect(g.visible).toBe(true);
    }
    disposeLauncher(mesh);
  });

  it('10. spec with no fairing gives fairingHalves === null and totalLength = core + payload', () => {
    const noFairing: LauncherSpec = {
      name: 'NoFairing',
      stages: [
        { name: 'Core 1', length: 20, radius: 2, engineCount: 1 },
        { name: 'Core 2', length: 10, radius: 1.5, engineCount: 1 },
      ],
      payload: { length: 4 },
    };
    const mesh = buildLauncherMesh(noFairing);
    expect(mesh.fairingHalves).toBeNull();
    expect(mesh.totalLength).toBeCloseTo(34, 6);
    disposeLauncher(mesh);
  });

  it('11. spec with one stage, no boosters and no fairing builds without throwing', () => {
    const minimal: LauncherSpec = {
      name: 'Minimal',
      stages: [{ name: 'Single', length: 12, radius: 1, engineCount: 1 }],
      payload: { length: 2 },
    };
    const mesh = buildLauncherMesh(minimal);
    expect(mesh.stageGroups).toHaveLength(1);
    expect(mesh.fairingHalves).toBeNull();
    expect(mesh.totalLength).toBeCloseTo(14, 6);
    disposeLauncher(mesh);
  });

  it('12. booster stage with count 4 has 4 direct children, 90 degrees apart', () => {
    const quad: LauncherSpec = {
      name: 'Quad',
      stages: [
        { name: 'Core', length: 20, radius: 2, engineCount: 1 },
        {
          name: 'Boosters',
          length: 15,
          radius: 1,
          engineCount: 1,
          parallel: { count: 4, radialOffset: 3, attachStation: 0 },
        },
      ],
      payload: { length: 3 },
    };
    const mesh = buildLauncherMesh(quad);
    const boosterStage = mesh.stageGroups[1];
    expect(boosterStage.children).toHaveLength(4);

    const angles = boosterStage.children.map((b) => Math.atan2(b.position.z, b.position.x));
    for (let i = 0; i < 4; i++) {
      const next = (i + 1) % 4;
      let diff = angles[next] - angles[i];
      if (diff < 0) diff += 2 * Math.PI;
      expect(diff).toBeCloseTo(Math.PI / 2, 6);
    }
    disposeLauncher(mesh);
  });

  it('13. calling disposeLauncher twice does not throw', () => {
    const mesh = buildLauncherMesh(lvm3);
    expect(() => {
      disposeLauncher(mesh);
      disposeLauncher(mesh);
    }).not.toThrow();
  });

  it('14. accepts real VehicleSpec presets (lvm3 and twoStageKerolox) without conversion', () => {
    for (const preset of [lvm3Preset(), twoStageKerolox()]) {
      const mesh = buildLauncherMesh(preset);
      const coreLength = preset.stages
        .filter((s) => !s.parallel)
        .reduce((sum, s) => sum + s.length, 0);
      const expectedTotal = coreLength + (preset.fairing ? preset.fairing.length : preset.payload.length);

      expect(mesh.stageGroups).toHaveLength(preset.stages.length);
      expect(mesh.totalLength).toBeGreaterThan(0);
      expect(mesh.totalLength).toBeCloseTo(expectedTotal, 6);
      disposeLauncher(mesh);
    }
  });
});

describe('stowed grid fins and landing legs', () => {
  const R = 1.83;
  const STAGE_LENGTH = 42;
  const withAppendages: LauncherSpec = {
    name: 'F9-like',
    stages: [
      {
        name: 'Stage 1',
        length: STAGE_LENGTH,
        radius: R,
        engineCount: 9,
        gridFins: { count: 4, span: 1.5, chord: 1.2, stationFromTop: 2.0 },
        legs: { count: 4, length: 10 },
      },
      { name: 'Stage 2', length: 14, radius: R, engineCount: 1 },
    ],
    payload: { length: 4, radius: 1.5 },
    fairing: { length: 13, radius: 2.6 },
  };
  const withoutAppendages: LauncherSpec = {
    ...withAppendages,
    stages: [
      { name: 'Stage 1', length: STAGE_LENGTH, radius: R, engineCount: 9 },
      withAppendages.stages[1],
    ],
  };

  function countDescendants(obj: THREE.Object3D): number {
    let n = 0;
    obj.traverse(() => {
      n++;
    });
    return n - 1; // exclude the root itself
  }

  function namedMeshes(root: THREE.Object3D, prefix: 'gridfin-' | 'leg-'): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    root.traverse((o) => {
      if (o instanceof THREE.Mesh && o.name.startsWith(prefix)) out.push(o);
    });
    return out;
  }

  it('a spec without the new fields adds no gridfin-/leg- objects and the difference in size is exactly 8 meshes', () => {
    const plain = buildLauncherMesh(withoutAppendages);
    expect(namedMeshes(plain.group, 'gridfin-')).toHaveLength(0);
    expect(namedMeshes(plain.group, 'leg-')).toHaveLength(0);
    const full = buildLauncherMesh(withAppendages);
    expect(countDescendants(full.group) - countDescendants(plain.group)).toBe(4 + 4);
    disposeLauncher(plain);
    disposeLauncher(full);
  });

  it('with the fields set, there are exactly count fins and legs, all children of the stage group', () => {
    const mesh = buildLauncherMesh(withAppendages);
    const stage = mesh.stageGroups[0];
    const fins = namedMeshes(mesh.group, 'gridfin-');
    const legs = namedMeshes(mesh.group, 'leg-');
    expect(fins).toHaveLength(4);
    expect(legs).toHaveLength(4);
    for (const m of [...fins, ...legs]) expect(m.parent).toBe(stage);
    expect(fins.map((m) => m.name)).toEqual(['gridfin-0', 'gridfin-1', 'gridfin-2', 'gridfin-3']);
    expect(legs.map((m) => m.name)).toEqual(['leg-0', 'leg-1', 'leg-2', 'leg-3']);
    disposeLauncher(mesh);
  });

  it('every fin and leg stays radially within the skin (R - 0.01 .. R + 1.2) and within the stage length', () => {
    const mesh = buildLauncherMesh(withAppendages);
    const parts = [...namedMeshes(mesh.group, 'gridfin-'), ...namedMeshes(mesh.group, 'leg-')];
    expect(parts).toHaveLength(8);
    const v = new THREE.Vector3();
    for (const m of parts) {
      m.updateMatrixWorld(true);
      const pos = m.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        const radial = Math.hypot(v.x, v.z);
        expect(radial).toBeGreaterThanOrEqual(R - 0.01);
        expect(radial).toBeLessThanOrEqual(R + 1.2);
        expect(v.y).toBeGreaterThanOrEqual(-1e-6);
        expect(v.y).toBeLessThanOrEqual(STAGE_LENGTH + 1e-6);
      }
    }
    disposeLauncher(mesh);
  });

  it('all fins share one geometry and all legs share one geometry, and each fin is under 60 triangles', () => {
    const mesh = buildLauncherMesh(withAppendages);
    const fins = namedMeshes(mesh.group, 'gridfin-');
    const legs = namedMeshes(mesh.group, 'leg-');
    expect(new Set(fins.map((m) => m.geometry)).size).toBe(1);
    expect(new Set(legs.map((m) => m.geometry)).size).toBe(1);
    const finTris = fins[0].geometry.index
      ? fins[0].geometry.index.count / 3
      : fins[0].geometry.attributes.position.count / 3;
    expect(finTris).toBeLessThan(60);
    disposeLauncher(mesh);
  });
});
