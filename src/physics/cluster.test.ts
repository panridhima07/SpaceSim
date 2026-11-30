// Which motors fire together: tube copies, clusters, pods, staging and strap-on boosters.
import { describe, expect, it } from 'vitest';
import type { Component, InnerTube, MotorRef, RocketModel } from '../types';
import { firingMotors, motorCount, tubeCopies } from './cluster';

const C6: MotorRef = { manufacturer: 'Estes', designation: 'C6', diameter: 0.018, length: 0.07, delay: 5 };
const D12: MotorRef = { manufacturer: 'Estes', designation: 'D12', diameter: 0.024, length: 0.07, delay: 7 };

const mount = (id: string, x: number, change: Partial<InnerTube> = {}): InnerTube => ({
  kind: 'innertube', id, name: id, x, length: 0.07, density: 600, outerRadius: 0.0095, thickness: 0.0005,
  isMotorMount: true, overhang: 0, motor: C6, ...change,
});
const body = (id: string, x: number): Component => ({
  kind: 'bodytube', id, name: id, x, length: 0.2, density: 600, outerRadius: 0.0125, thickness: 0.001,
});
const rocket = (components: Component[], change: Partial<RocketModel> = {}): RocketModel => ({
  name: 'test', length: 0.4, maxRadius: 0.0125, stageCount: 1, warnings: [], components, ...change,
});

describe('tubeCopies', () => {
  it('is one for a plain tube with no cluster and no radial count', () => {
    expect(tubeCopies(mount('m', 0.3))).toBe(1);
  });
  it('ignores a cluster list with zero or one entry', () => {
    expect(tubeCopies(mount('m', 0.3, { cluster: [] }))).toBe(1);
    expect(tubeCopies(mount('m', 0.3, { cluster: [[0, 0]] }))).toBe(1);
  });
  it('counts every tube of a cluster', () => {
    expect(tubeCopies(mount('m', 0.3, { cluster: [[-0.01, 0], [0.01, 0], [0, 0.02]] }))).toBe(3);
  });
  it('counts a radial ring of pods, and ignores radial counts below two', () => {
    expect(tubeCopies(mount('m', 0.3, { radialCount: 4 }))).toBe(4);
    expect(tubeCopies(mount('m', 0.3, { radialCount: 1 }))).toBe(1);
    expect(tubeCopies(mount('m', 0.3, { radialCount: 0 }))).toBe(1);
  });
  it('rounds the radial count and multiplies it by the cluster size', () => {
    expect(tubeCopies(mount('m', 0.3, { radialCount: 2.4 }))).toBe(2);
    expect(tubeCopies(mount('m', 0.3, { radialCount: 2, cluster: [[0, 0], [0.01, 0], [0, 0.01]] }))).toBe(6);
  });
});

describe('motorCount and firingMotors', () => {
  it('reports one motor and no mount for a rocket without a motor mount', () => {
    const r = rocket([body('b', 0)]);
    expect(firingMotors(r)).toEqual([{ mount: null, count: 1 }]);
    expect(motorCount(r)).toBe(1);
  });

  it('counts a single mount as one motor', () => {
    const m = mount('main', 0.3);
    const r = rocket([body('b', 0), m]);
    expect(motorCount(r)).toBe(1);
    expect(firingMotors(r)[0].mount).toBe(m);
  });

  it('counts a clustered mount as all of its tubes', () => {
    const r = rocket([body('b', 0), mount('main', 0.3, { cluster: [[-0.012, 0], [0.012, 0], [0, 0.02]] })]);
    expect(motorCount(r)).toBe(3);
  });

  it('fires a second mount only when it names the same motor', () => {
    const other = rocket([body('b', 0), mount('a', 0.3, { motor: C6 }), mount('b', 0.1, { motor: D12 })]);
    const same = rocket([body('b', 0), mount('a', 0.3, { motor: C6 }), mount('b', 0.1, { motor: C6 })]);
    expect(motorCount(other)).toBe(1);
    expect(motorCount(same)).toBe(2);
  });

  it('counts only the primary mount when it has no motor designation', () => {
    const r = rocket([body('b', 0), mount('a', 0.3, { motor: undefined }), mount('b', 0.1, { motor: C6 })]);
    expect(firingMotors(r)).toHaveLength(1);
    expect(motorCount(r)).toBe(1);
  });

  it('counts only the bottom stage, ignoring spent upper stages', () => {
    const r = rocket(
      [
        body('upper', 0), mount('upper-mount', 0.13, { cluster: [[0, 0], [0.01, 0], [0, 0.01], [-0.01, 0]] }),
        body('lower', 0.2), mount('lower-mount', 0.33),
      ],
      {
        stageCount: 2,
        stages: [
          { name: 'Sustainer', startComponent: 0, componentCount: 2 },
          { name: 'Booster', startComponent: 2, componentCount: 2 },
        ],
      },
    );
    expect(motorCount(r)).toBe(1);
  });

  it('adds strap-on boosters that carry the same motor, scaled by their count', () => {
    const booster = (id: string, cluster?: [number, number][]) => ({
      id, name: id, type: 'booster' as const, count: 3, radialOffset: 0.05, angle: 0,
      components: [body(`${id}-body`, 0.1), mount(`${id}-mount`, 0.2, cluster ? { cluster } : {})],
    });
    const plain = rocket([body('b', 0), mount('main', 0.3)], { sideBodies: [booster('solid')] });
    const clustered = rocket([body('b', 0), mount('main', 0.3)], {
      sideBodies: [booster('pair', [[0, 0], [0.01, 0]])],
    });
    expect(motorCount(plain)).toBe(4);
    expect(motorCount(clustered)).toBe(7);
  });

  it('ignores side-body mounts with a different motor', () => {
    const side = {
      id: 'pod', name: 'pod', type: 'pod' as const, count: 2, radialOffset: 0.05, angle: 0,
      components: [mount('pod-mount', 0.2, { motor: D12 })],
    };
    expect(motorCount(rocket([body('b', 0), mount('main', 0.3)], { sideBodies: [side] }))).toBe(1);
  });

  it('excludes a side-body mount that sits forward of the firing stage', () => {
    const side = (id: string, x: number) => ({
      id, name: id, type: 'booster' as const, count: 2, radialOffset: 0.05, angle: 0,
      components: [mount(`${id}-mount`, x)],
    });
    const r = rocket(
      [
        body('upper', 0), mount('upper-mount', 0.13),
        body('lower', 0.2), mount('lower-mount', 0.33),
      ],
      {
        stageCount: 2,
        stages: [
          { name: 'Sustainer', startComponent: 0, componentCount: 2 },
          { name: 'Booster', startComponent: 2, componentCount: 2 },
        ],
        // The firing stage starts at x = 0.2, so a mount at 0.13 is in the spent stage's zone.
        sideBodies: [side('forward', 0.13), side('aft', 0.25)],
      },
    );
    // Lower stage mount (1) plus the aft side pair (2); the forward pair is excluded.
    expect(motorCount(r)).toBe(3);
  });
});
