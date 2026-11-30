import type * as THREE from 'three';
import { describe, it, expect } from 'vitest';
import { buildLauncherMesh, disposeLauncher, type LauncherSpec } from './launcherMesh';
import {
  buildLauncherPlumes,
  disposeLauncherPlumes,
  updatePlumes,
  plumeFlicker,
  classifyPropellants,
  LOOKS,
} from './launcherPlume';
import { vehicleToLauncherSpec } from '../app/missionView';
import { getMission } from '../mission/vehicles';

function classesOf(missionId: string): Record<string, string> {
  const { spec, isSolid } = vehicleToLauncherSpec(getMission(missionId)!.vehicle());
  const cls = classifyPropellants(spec, isSolid);
  return Object.fromEntries(spec.stages.map((s, i) => [s.name, cls[i]]));
}

describe('classifyPropellants with real vehicles', () => {
  it('LVM3: S200 solid, L110 hypergolic, C25 hydrolox', () => {
    expect(classesOf('lvm3-m4')).toEqual({
      'L110 core': 'hypergolic',
      'S200 boosters': 'solid',
      'C25 cryogenic stage': 'hydrolox',
    });
  });

  it('Falcon 9: both stages kerolox', () => {
    expect(Object.values(classesOf('falcon9-starlink'))).toEqual(['kerolox', 'kerolox']);
  });

  it('PSLV-XL: PS1 and strap-ons solid, PS2 hypergolic, PS3 solid, PS4 hypergolic', () => {
    const c = classesOf('pslv-c61');
    expect(Object.values(c)).toEqual(['solid', 'solid', 'solid', 'hypergolic', 'solid', 'hypergolic']);
    expect(c['PS2 (Vikas)']).toBe('hypergolic');
    expect(c['PS4 (2 x storable)']).toBe('hypergolic');
  });

  it('a spec without propellant classifies as before', () => {
    const spec: LauncherSpec = {
      name: 'x',
      stages: [
        { name: 'a', length: 10, radius: 1, engineCount: 1 },
        { name: 'b', length: 5, radius: 1, engineCount: 1, parallel: { count: 2, radialOffset: 2, attachStation: 0 } },
        { name: 'c', length: 5, radius: 1, engineCount: 1 },
      ],
      payload: { length: 2 },
    };
    expect(classifyPropellants(spec)).toEqual(['kerolox', 'solid', 'hydrolox']);
  });

  it('the hypergolic look differs in colour from the other three', () => {
    const others = [LOOKS.solid, LOOKS.kerolox, LOOKS.hydrolox];
    for (const o of others) {
      expect(LOOKS.hypergolic.outer).not.toBe(o.outer);
      expect(LOOKS.hypergolic.inner).not.toBe(o.inner);
    }
    expect(LOOKS.hypergolic.diamonds).toBeLessThan(LOOKS.kerolox.diamonds);
    expect(LOOKS.hypergolic.soot).toBe(0);
  });
});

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

describe('launcherPlume', () => {
  it('hides plumes when throttle is 0', () => {
    const mesh = buildLauncherMesh(lvm3);
    const plumes = buildLauncherPlumes(mesh, lvm3, [false, true, false]);

    updatePlumes(plumes, { throttles: [0, 0, 0], ambientPressure: 101325 });
    for (const s of plumes.stages) {
      for (const p of s.plumes) {
        expect(p.group.visible).toBe(false);
      }
    }

    disposeLauncherPlumes(plumes);
    disposeLauncher(mesh);
  });

  it('plume length grows monotonically with throttle', () => {
    const mesh = buildLauncherMesh(lvm3);
    const plumes = buildLauncherPlumes(mesh, lvm3, [false, true, false]);

    updatePlumes(plumes, { throttles: [0.2, 0, 0], ambientPressure: 101325 });
    const lenLow = plumes.stages[0].plumes[0].outer.scale.y;

    updatePlumes(plumes, { throttles: [0.6, 0, 0], ambientPressure: 101325 });
    const lenMid = plumes.stages[0].plumes[0].outer.scale.y;

    updatePlumes(plumes, { throttles: [1.0, 0, 0], ambientPressure: 101325 });
    const lenHigh = plumes.stages[0].plumes[0].outer.scale.y;

    expect(lenMid).toBeGreaterThan(lenLow);
    expect(lenHigh).toBeGreaterThan(lenMid);

    disposeLauncherPlumes(plumes);
    disposeLauncher(mesh);
  });

  it('plume width grows monotonically as ambient pressure falls (>= 4x wider in vacuum)', () => {
    const mesh = buildLauncherMesh(lvm3);
    const plumes = buildLauncherPlumes(mesh, lvm3, [false, true, false]);

    updatePlumes(plumes, { throttles: [1, 0, 0], ambientPressure: 101325 });
    const wSea = plumes.stages[0].plumes[0].outer.scale.x;

    updatePlumes(plumes, { throttles: [1, 0, 0], ambientPressure: 50000 });
    const wMid = plumes.stages[0].plumes[0].outer.scale.x;

    updatePlumes(plumes, { throttles: [1, 0, 0], ambientPressure: 0 });
    const wVac = plumes.stages[0].plumes[0].outer.scale.x;

    expect(wMid).toBeGreaterThan(wSea);
    expect(wVac).toBeGreaterThan(wMid);
    expect(wVac / wSea).toBeGreaterThanOrEqual(4);

    disposeLauncherPlumes(plumes);
    disposeLauncher(mesh);
  });

  it('hides plumes of a hidden stage even if throttle > 0', () => {
    const mesh = buildLauncherMesh(lvm3);
    const plumes = buildLauncherPlumes(mesh, lvm3, [false, true, false]);

    mesh.stageGroups[1].visible = false;
    updatePlumes(plumes, { throttles: [1, 1, 0], ambientPressure: 101325 });

    expect(plumes.stages[0].plumes[0].group.visible).toBe(true);
    for (const p of plumes.stages[1].plumes) {
      expect(p.group.visible).toBe(false);
    }

    disposeLauncherPlumes(plumes);
    disposeLauncher(mesh);
  });

  const setup = () => {
    const mesh = buildLauncherMesh(lvm3);
    const plumes = buildLauncherPlumes(mesh, lvm3, [false, true, false]);
    return { mesh, plumes, done: () => { disposeLauncherPlumes(plumes); disposeLauncher(mesh); } };
  };

  it('altitude widens the outer plume at least 2.5x at 60 km vs sea level and dims the core', () => {
    const { plumes, done } = setup();
    updatePlumes(plumes, { throttles: [1, 1, 1], ambientPressure: 101325, altitude: 0 });
    const wSea = plumes.stages[0].plumes[0].outer.scale.x;
    const coreSea = plumes.stages[0].innerMaterial.uniforms.uIntensity.value as number;
    const coreLenSea = plumes.stages[0].plumes[0].inner.scale.y;
    updatePlumes(plumes, { throttles: [1, 1, 1], ambientPressure: 0, altitude: 60000 });
    const wHigh = plumes.stages[0].plumes[0].outer.scale.x;
    expect(wHigh / wSea).toBeGreaterThanOrEqual(2.5);
    expect(plumes.stages[0].innerMaterial.uniforms.uIntensity.value as number).toBeLessThan(coreSea);
    expect(plumes.stages[0].plumes[0].inner.scale.y).toBeLessThan(coreLenSea);
    // Sea level is narrow: outer diameter about 1 to 1.3 exit diameters (liquid first stage).
    const p = plumes.stages[0].plumes[0];
    const ratio = (2 * wSea * 1.1) / (2 * p.baseRadius);
    expect(ratio).toBeGreaterThan(0.95);
    expect(ratio).toBeLessThan(1.35);
    done();
  });

  it('width is smooth in altitude (no steps)', () => {
    const { plumes, done } = setup();
    let prev = 0;
    for (let h = 0; h <= 120000; h += 500) {
      updatePlumes(plumes, { throttles: [1, 0, 0], ambientPressure: 0, altitude: h });
      const w = plumes.stages[0].plumes[0].outer.scale.x;
      expect(w).toBeGreaterThanOrEqual(prev);
      if (prev > 0) expect(w - prev).toBeLessThan(0.1 * prev + 0.05);
      prev = w;
    }
    done();
  });

  it('zero throttle gives an invisible plume with zero intensity', () => {
    const { plumes, done } = setup();
    updatePlumes(plumes, { throttles: [1, 1, 1], ambientPressure: 101325, time: 1 });
    updatePlumes(plumes, { throttles: [0, 0, 0], ambientPressure: 101325, time: 20 });
    for (const s of plumes.stages) {
      expect(s.outerMaterial.uniforms.uIntensity.value).toBe(0);
      for (const p of s.plumes) expect(p.group.visible).toBe(false);
    }
    done();
  });

  it('cutoff eases out over a few tenths of a second instead of popping', () => {
    const { plumes, done } = setup();
    updatePlumes(plumes, { throttles: [1, 0, 0], ambientPressure: 101325, time: 10 });
    updatePlumes(plumes, { throttles: [0, 0, 0], ambientPressure: 101325, time: 10.05 });
    const p = plumes.stages[0].plumes[0];
    expect(p.group.visible).toBe(true);
    expect(p.outer.scale.y).toBeGreaterThan(0);
    updatePlumes(plumes, { throttles: [0, 0, 0], ambientPressure: 101325, time: 11 });
    expect(p.group.visible).toBe(false);
    done();
  });

  it('paused playback shows the full level: repeated updates at the same time snap to the target', () => {
    const { plumes, done } = setup();
    const st = { throttles: [1, 0, 0], ambientPressure: 101325, time: 5 };
    updatePlumes(plumes, { ...st, throttles: [0, 0, 0], time: 4.95 });
    updatePlumes(plumes, st); // ignition step, eases
    updatePlumes(plumes, st); // same time (paused): dt = 0
    expect(plumes.stages[0].level).toBe(1);
    done();
  });

  it('time advancing 0.05 s per call still eases monotonically to the target within 1.5 s', () => {
    const { plumes, done } = setup();
    let time = 10;
    updatePlumes(plumes, { throttles: [0, 0, 0], ambientPressure: 101325, time });
    time += 0.05;
    updatePlumes(plumes, { throttles: [1, 0, 0], ambientPressure: 101325, time });
    const first = plumes.stages[0].level;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(1);
    let prev = first;
    let elapsed = 0.05;
    while (elapsed < 1.5 - 1e-9) {
      time += 0.05;
      elapsed += 0.05;
      updatePlumes(plumes, { throttles: [1, 0, 0], ambientPressure: 101325, time });
      const lv = plumes.stages[0].level;
      expect(lv).toBeGreaterThanOrEqual(prev);
      prev = lv;
    }
    expect(prev).toBeGreaterThan(0.98);
    done();
  });

  it('a backwards time jump snaps the level to the target', () => {
    const { plumes, done } = setup();
    updatePlumes(plumes, { throttles: [0, 0, 0], ambientPressure: 101325, time: 20 });
    updatePlumes(plumes, { throttles: [1, 0, 0], ambientPressure: 101325, time: 5 });
    expect(plumes.stages[0].level).toBe(1);
    done();
  });

  it('solid, kerolox and hydrolox plumes differ in colour', () => {
    const { plumes, done } = setup();
    const col = (i: number) => (plumes.stages[i].outerMaterial.uniforms.uOuter.value as THREE.Color).getHex();
    expect(plumes.stages.map((s) => s.propellant)).toEqual(['kerolox', 'solid', 'hydrolox']);
    expect(col(0)).not.toBe(col(1));
    expect(col(1)).not.toBe(col(2));
    expect(col(0)).not.toBe(col(2));
    done();
  });

  it('is deterministic for the same inputs and differs slightly per engine', () => {
    const a = setup();
    const b = setup();
    const st = { throttles: [0.8, 1, 0.5], ambientPressure: 20000, altitude: 12000, time: 37.31 };
    updatePlumes(a.plumes, st);
    updatePlumes(b.plumes, st);
    const pa = a.plumes.stages[0].plumes;
    const pb = b.plumes.stages[0].plumes;
    expect(pa[0].outer.scale.toArray()).toEqual(pb[0].outer.scale.toArray());
    expect(pa[1].outer.scale.toArray()).toEqual(pb[1].outer.scale.toArray());
    const y0 = pa[0].outer.scale.y;
    const y1 = pa[1].outer.scale.y;
    expect(y0).not.toBe(y1);
    expect(Math.abs(y0 / y1 - 1)).toBeLessThan(0.08);
    expect(plumeFlicker(5, 0)).toBe(plumeFlicker(5, 0));
    a.done();
    b.done();
  });

  it('never produces NaN for bad altitude or throttle', () => {
    const { plumes, done } = setup();
    for (const altitude of [Number.NaN, -500, Infinity, 1e9]) {
      for (const throttle of [2, -1, Number.NaN]) {
        updatePlumes(plumes, { throttles: [throttle, throttle, 1.5], ambientPressure: Number.NaN, altitude, time: 3 });
        for (const s of plumes.stages) {
          expect(Number.isFinite(s.outerMaterial.uniforms.uIntensity.value)).toBe(true);
          for (const p of s.plumes) {
            for (const v of [...p.outer.scale.toArray(), ...p.inner.scale.toArray()]) {
              expect(Number.isFinite(v)).toBe(true);
            }
          }
        }
      }
    }
    done();
  });

  it('shares geometry and materials between the engines of a stage', () => {
    const { plumes, done } = setup();
    for (const s of plumes.stages) {
      for (const p of s.plumes) {
        expect(p.outer.geometry).toBe(plumes.geometry);
        expect(p.inner.geometry).toBe(plumes.geometry);
        expect(p.outer.material).toBe(s.outerMaterial);
        expect(p.inner.material).toBe(s.innerMaterial);
      }
    }
    expect(plumes.stages[0].plumes.length).toBe(2);
    done();
  });
});
