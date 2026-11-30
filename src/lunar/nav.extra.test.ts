// Route cost per cell and route metrics for the rover planner, on small hand-set grids.
import { describe, expect, it } from 'vitest';
import { ROVER, RouteFollower, cellCost, routeStats, type RouteMode } from './nav';
import type { HazardMap } from './terrain';

// A small grid with one value per cell (1 m cells), built directly so each number can be derived
// by hand. It has the four fields the planner reads plus idx() and elev(); nothing else is faked.
function grid({ n = 60, slope = 0, clear = 60, rough = 0, block = 0, elev = ((): number => 0) as (x: number, y: number) => number } = {}) {
  const N = n * n;
  const map = {
    n, cell: 1,
    block: new Uint8Array(N).fill(block),
    slope: new Float32Array(N).fill(slope),
    clear: new Float32Array(N).fill(clear),
    rough: new Float32Array(N).fill(rough),
    idx(x: number, y: number) {
      const i = Math.floor(x), j = Math.floor(y);
      return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i;
    },
    elev,
  };
  return map as unknown as HazardMap & typeof map;
}

const MODES: RouteMode[] = ['SHORTEST', 'BALANCED', 'SAFEST'];

describe('cellCost', () => {
  it('makes a blocked cell impassable in every mode', () => {
    const map = grid({ block: 1 });
    for (const mode of MODES) expect(cellCost(map, 0, mode)).toBe(Infinity);
  });

  it('charges 1 per cell in SHORTEST whatever the terrain', () => {
    const map = grid({ slope: 20, rough: 1, clear: 0 });
    expect(cellCost(map, 0, 'SHORTEST')).toBe(1);
  });

  it('prices a steep, rough, hazard-adjacent cell in BALANCED by its formula', () => {
    // slope 14 deg, no roughness, clearance 60 m: 1 + 0.05*14 + 0.9*(14/14)^2 = 2.6
    expect(cellCost(grid({ slope: 14, clear: 60 }), 0, 'BALANCED')).toBeCloseTo(2.6, 6);
    // slope 0, roughness 0.5, clearance 3 m: 1 + 0.8*0.5 + 1.2*exp(-1)
    expect(cellCost(grid({ rough: 0.5, clear: 3 }), 0, 'BALANCED')).toBeCloseTo(1.4 + 1.2 * Math.exp(-1), 6);
  });

  it('prices the same cell higher in SAFEST than in BALANCED', () => {
    const cell = { slope: 10, rough: 0.2, clear: 2 };
    expect(cellCost(grid(cell), 0, 'SAFEST')).toBeGreaterThan(cellCost(grid(cell), 0, 'BALANCED'));
  });

  it('rises with slope in BALANCED and never falls below 1 on open ground', () => {
    const at = (slope: number) => cellCost(grid({ slope, clear: 60 }), 0, 'BALANCED');
    expect(at(0)).toBeLessThan(at(5));
    expect(at(5)).toBeLessThan(at(10));
    expect(at(0)).toBeCloseTo(1, 6);
    for (const mode of MODES) expect(cellCost(grid(), 0, mode)).toBeGreaterThanOrEqual(1);
  });
});

describe('routeStats', () => {
  it('reports zero length, time and energy for an empty or single-point route', () => {
    const map = grid();
    const empty = routeStats(map, []);
    expect(empty.length).toBe(0);
    expect(empty.time).toBe(0);
    expect(empty.energyWh).toBe(0);
    expect(empty.minClear).toBe(60);
    expect(empty.waypoints).toBe(0);
    expect(routeStats(map, [[5, 5]]).waypoints).toBe(1);
  });

  it('measures a flat 10 m straight at nominal speed', () => {
    const L = 10;
    const s = routeStats(grid(), [[0, 0], [L, 0]]);
    expect(s.length).toBeCloseTo(L, 9);
    expect(s.time).toBeCloseTo(L / ROVER.vNom, 9);
    expect(s.maxSlope).toBe(0);
    expect(s.meanSlope).toBe(0);
    expect(s.climb).toBe(0);
    expect(s.risk).toBeCloseTo(0, 9);
    // Rolling resistance only, plus base power over the drive time, converted to Wh.
    const wh = (ROVER.mass * ROVER.g * ROVER.crr * L / ROVER.eff + ROVER.pBase * (L / ROVER.vNom)) / 3600;
    expect(s.energyWh).toBeCloseTo(wh, 9);
    expect(s.waypoints).toBe(2);
  });

  it('adds the length of each leg and counts every waypoint', () => {
    const s = routeStats(grid(), [[0, 0], [5, 0], [5, 5]]);
    expect(s.length).toBeCloseTo(10, 9);
    expect(s.time).toBeCloseTo(10 / ROVER.vNom, 9);
    expect(s.waypoints).toBe(3);
  });

  it('slows the rover on a slope, by the speed formula', () => {
    const s = routeStats(grid({ slope: 12 }), [[0, 0], [10, 0]]);
    const v = ROVER.vNom * (1 - (12 / 32) ** 2);
    expect(s.time).toBeCloseTo(10 / v, 9);
    expect(s.maxSlope).toBe(12);
    expect(s.meanSlope).toBeCloseTo(12, 6);
  });

  it('counts climb only on the way up, not on the way down', () => {
    const ramp = (x: number) => 0.5 * x;               // 0.5 m of height per metre along x
    const up = routeStats(grid({ elev: (x: number) => ramp(x) }), [[0, 0], [10, 0]]);
    const down = routeStats(grid({ elev: (x: number) => ramp(x) }), [[10, 0], [0, 0]]);
    expect(up.climb).toBeCloseTo(5, 9);
    expect(down.climb).toBeCloseTo(0, 9);
  });

  it('scores risk from slope and from a clearance under 5 m', () => {
    const route: [number, number][] = [[0, 0], [10, 0]];
    // Clearance 0 m with no slope: the clearance term alone, 0.4 per metre, as a percentage.
    expect(routeStats(grid({ clear: 0 }), route).risk).toBeCloseTo(40, 6);
    // Slope 24 deg with clearance 60 m: the slope term alone, 0.6 per metre.
    expect(routeStats(grid({ slope: 24 }), route).risk).toBeCloseTo(60, 6);
  });

  it('reports the closest clearance the route passes', () => {
    const map = grid({ clear: 60 });
    map.clear[5] = 2;                                  // cell (5, 0), on the route
    expect(routeStats(map, [[0, 0], [10, 0]]).minClear).toBeCloseTo(2, 6);
  });
});

describe('RouteFollower', () => {
  it('stays on the only point of a one-point route instead of throwing', () => {
    const f = new RouteFollower([[3, 4]]);
    expect(f.at(0)).toEqual({ x: 3, y: 4, heading: 0 });
    expect(f.at(10)).toEqual({ x: 3, y: 4, heading: 0 });
  });

  it('walks a two-point route by distance and reports its heading', () => {
    const f = new RouteFollower([[0, 0], [0, 10]]);
    expect(f.total).toBeCloseTo(10, 9);
    const mid = f.at(5);
    expect(mid.x).toBeCloseTo(0, 9);
    expect(mid.y).toBeCloseTo(5, 9);
    expect(mid.heading).toBeCloseTo(Math.PI / 2, 9);
    expect(f.at(99).y).toBeCloseTo(10, 9);
  });
});