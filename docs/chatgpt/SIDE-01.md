# Side task 1 for ChatGPT — launcher mesh

Runs alongside opencode's round 1. It touches only two new files, so there is no conflict. Paste everything below the line into ChatGPT. Save its two answers as `src/render/launcherMesh.ts` and `src/render/launcherMesh.test.ts` on the `app` branch, then run `npm run typecheck` and `npm test`. If either fails, paste the error back to ChatGPT and ask for the corrected full file.

---

I need you to write two complete TypeScript files for an existing project. You cannot see the project, so everything you need is in this message. Reply with exactly two code blocks, each a whole file with nothing left out and no placeholders, followed by a short list of any assumptions you made. Do not ask me questions first; where something is unspecified, pick the simplest option and list it.

## Context

The project is a browser app (TypeScript strict mode, Vite, three.js version 0.170, tests in Vitest running in Node without a GPU). It shows rockets in 3D. I need a module that builds a simple 3D model of an orbital launch vehicle (for example ISRO's LVM3) from a data description, with parts that can be hidden when they separate in flight.

Visual style: flat and minimal. Solid colours, simple shapes, no textures, no images, no loaders, no canvas. Use only core three.js geometry (`CylinderGeometry`, `ConeGeometry`, `LatheGeometry`) and `MeshStandardMaterial` with `flatShading: true`.

## Coordinate convention

- Units are metres. Y is up. The vehicle's long axis is the Y axis, nose toward +Y.
- The origin of the returned group is on the axis at the base of the first core stage. Engine nozzles may hang below y = 0.

## File 1: `src/render/launcherMesh.ts`

Import three.js as `import * as THREE from 'three';` and nothing else.

Define and export these input types in the file (they are a subset of a larger type elsewhere, so keep the field names exactly):

```ts
export interface LauncherStage {
  name: string;
  length: number;        // m
  radius: number;        // m
  engineCount: number;
  /** Present on strap-on boosters: `count` copies around the first core stage. */
  parallel?: { count: number; radialOffset: number; attachStation: number };
}
export interface LauncherSpec {
  name: string;
  /** Core stages from the bottom up, plus strap-on boosters (those with `parallel`), in any order. */
  stages: LauncherStage[];
  payload: { length: number; radius?: number };
  fairing?: { length: number; radius: number; noseLength?: number };
}
```

Geometry rules:

1. Core stages are the stages without `parallel`. Stack them along +Y in array order: the first starts at y = 0, each next one starts where the previous ends. Each is a cylinder of its `length` and `radius`.
2. A stage with `parallel` is a set of `count` identical boosters. Each booster is a cylinder of the stage's `length` and `radius` topped by a cone of height `2 * radius` that fits inside the stage `length` (so the booster's total height is `length`). Booster centres sit at distance `radialOffset` from the Y axis, evenly spaced in angle starting on the +X axis, and their bases are at y = `attachStation`.
3. Each stage and each booster gets `engineCount` nozzles at its base: small open cones, wider end down, height `0.6 * radius`, hanging below the base. One nozzle is centred; more than one are arranged in a ring at `0.5 * radius`.
4. The payload is a cylinder of `payload.length` and radius `payload.radius ?? 0.8 * radius of the last core stage`, sitting on top of the last core stage.
5. If `fairing` is present it encloses the payload: its base is at the top of the last core stage, it is a cylinder of radius `fairing.radius` and height `length - noseLength`, topped by a rounded ogive-like nose of height `noseLength` (default 40 % of the fairing length) made with `LatheGeometry`. Build it as two half-shells split along a plane containing the Y axis, so the halves can be hidden or moved apart separately. Use `DoubleSide` for the fairing material.
6. Colours: core stages off-white, alternating slightly so stage boundaries are visible; boosters light grey; nozzles dark grey; fairing white; payload gold. Define the colours as constants at the top of the file.

Export this API:

```ts
export interface LauncherMesh {
  /** Everything. Add this to the scene. */
  group: THREE.Group;
  /** One group per entry of spec.stages, same index. A booster stage's group holds all its boosters. */
  stageGroups: THREE.Group[];
  /** [left half, right half], or null when the spec has no fairing. */
  fairingHalves: [THREE.Group, THREE.Group] | null;
  payload: THREE.Group;
  /** Height from y = 0 to the tip of the nose, m. */
  totalLength: number;
}

export interface LauncherState {
  /** Same length and index as spec.stages. false = separated, hide it. */
  stagesAttached: boolean[];
  fairingAttached: boolean;
}

export function buildLauncherMesh(spec: LauncherSpec): LauncherMesh;

/** Shows or hides parts to match the flight state. Missing array entries count as attached. */
export function setLauncherState(mesh: LauncherMesh, state: LauncherState): void;

/** Disposes every geometry and material under the group. */
export function disposeLauncher(mesh: LauncherMesh): void;
```

`totalLength` is the top of the fairing if there is one, otherwise the top of the payload.

Requirements: strict TypeScript with no `any`, no non-null `!` on things that can really be null, no unused variables. Share one material per colour instead of creating one per mesh. Give every `Group` a readable `name` (the stage name, `"fairing-left"`, `"fairing-right"`, `"payload"`).

## File 2: `src/render/launcherMesh.test.ts`

Vitest tests (`import { describe, it, expect } from 'vitest';`), importing from `./launcherMesh`. No renderer, no DOM. Use this fixture, which is the LVM3:

```ts
const lvm3: LauncherSpec = {
  name: 'LVM3',
  stages: [
    { name: 'L110 core', length: 21.4, radius: 2, engineCount: 2 },
    { name: 'S200 boosters', length: 25, radius: 1.6, engineCount: 1,
      parallel: { count: 2, radialOffset: 3.6, attachStation: 0 } },
    { name: 'C25 cryogenic stage', length: 13.5, radius: 2, engineCount: 1 },
  ],
  payload: { length: 4, radius: 1.8 },
  fairing: { length: 10.7, radius: 2.5 },
};
```

Test at least these:

- `stageGroups` has 3 entries and their names match the spec.
- `totalLength` is 45.6 (21.4 + 13.5 + 10.7) to within 1e-6.
- The bounding box of `group` (`new THREE.Box3().setFromObject(group)`) has `max.y` within 0.05 of 45.6 and `min.y` below 0 but above −3.
- The booster stage group has exactly 2 direct children, and each is 3.6 m from the Y axis (use world position x and z), on opposite sides.
- The second core stage (C25) starts at y = 21.4: the bounding box of its group, ignoring nozzles is hard, so instead check its `max.y` is within 0.05 of 34.9.
- The payload's bounding box lies inside the fairing's radius and below `totalLength`.
- `setLauncherState` with the boosters and fairing detached makes those groups `visible === false` and leaves the others visible; calling it again with everything attached restores them.
- A spec with no fairing gives `fairingHalves === null` and `totalLength` equal to the core stack plus the payload length.
- A spec with one stage and no boosters builds without throwing.
- After `disposeLauncher`, calling it a second time does not throw.

Before you answer, check your own work once: walk through the LVM3 fixture by hand and confirm the numbers in the tests match what your geometry code produces, including where `CylinderGeometry` is centred (three.js centres it on its own origin, so a cylinder of height h whose base should be at y0 must be positioned at y0 + h/2).
