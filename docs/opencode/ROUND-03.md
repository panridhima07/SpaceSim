# Round 3 — put the LVM3 flight on screen (mission page)

For opencode with DeepSeek flash, medium reasoning. Start opencode in `C:\Users\medha\Desktop\Hackathons\Astra` on the branch `app`, then paste everything below the line.

---

You are continuing work on Astra, a TypeScript + Three.js + Vite web app that flies rockets in 3D. Earlier rounds built `src/mission/`: it can fly ISRO's LVM3 and return the whole flight as a `FlightRecord` (plain data). In this round you build a new, separate web page, `mission.html`, that plays that flight back in 3D.

Work slowly and exactly. This prompt gives you the file names, function signatures and the important maths. Use them as written. Do not redesign.

## Rules (read twice)

1. Do the steps in order. After each step run its **Check**. Only when it passes, commit and go to the next step.
2. If a check fails, try to fix your own code at most twice. If it still fails: stop, write in `docs\PROGRESS.md` the command, the last 30 lines of its output and what you tried, commit only that file, and end the session. Never delete, skip or loosen a test.
3. Shell is PowerShell on Windows. Node v26. Run everything from `C:\Users\medha\Desktop\Hackathons\Astra`. Stay on branch `app`.
4. **Other people are working in this same folder.** `git status` shows changes that are not yours. You must not edit, delete, stage or commit any of these:
   - `.gitignore`, `README.md`, `src\app\ui.ts`, `src\world\solarSystem.ts`
   - `landing.html`, `src\landing\`, `src\lunar\`, `public\assets\`, `src\world\skyData.ts`, `src\world\skyData.test.ts`
   - anything under `.claude\`
5. **Never run** `git add -A`, `git add .`, `git commit -a`, `git stash`, `git reset`, `git restore`, `git checkout .`, `git clean`, `git push`. To stage, always name the exact files: `git add path1 path2`. Before every commit run `git status --short` and make sure only your files are staged (lines starting with `A ` or `M ` in the first column).
6. Commit messages: one plain line. No mention of any AI tool, model or assistant. No `Co-Authored-By` line.
7. Do not add npm packages. Do not edit `package.json`, `tsconfig.json`, `vitest.config.ts`, or anything under `rocket-physics\`, `src\physics\`, `src\ork\`, `src\world\`, `src\app\`.
8. You may only create or edit: files under `src\mission\`, the file `mission.html`, the file `vite.config.ts` (step 7 only, one line), and `docs\PROGRESS.md`. In step 2 you also copy ten files into `src\render\` with one git command; do not edit them afterwards.
9. Strict TypeScript. No `any`. Tests run in Node with no browser: a test must never create a `WebGLRenderer` or use `document` or `window`.
10. Add a heading `## Round 3` to `docs\PROGRESS.md` and write one line per finished step. Include that file in each commit.

Start by checking the baseline:

```powershell
npx tsc --noEmit
npx vitest run
```

Expected: no type errors, and all tests pass (about 280 tests in 28 files; the exact number may differ because of other people's files).

## Step 1 — finish round 2's notes

The file `src\mission\tmp.measure.test.ts` is a leftover measuring script from the last session.

1. Run `npx vitest run src/mission/tmp.measure.test.ts` and copy the line that starts with `COLD_MS` into `docs\PROGRESS.md` under the existing `## Round 2` section, in a new sub-heading `### Things I noticed`.
2. Delete `src\mission\tmp.measure.test.ts` (use `Remove-Item`; it was never committed).
3. Under `## Round 2` also add `### Done` listing steps 1 to 6, and `### Not done or failed` saying "None".

Check: `npx vitest run src/mission` passes. Commit: `git add docs/PROGRESS.md` then `git commit -m "Finish round 2 notes"`.

## Step 2 — bring in the 3D parts

Another branch, `ag-work`, has finished 3D modules. Copy exactly these ten files from it (one command, all on one line):

```powershell
git checkout ag-work -- src/render/launcherMesh.ts src/render/launcherMesh.test.ts src/render/launcherStaging.ts src/render/launcherStaging.test.ts src/render/launcherPlume.ts src/render/launcherPlume.test.ts src/render/orbitLine.ts src/render/orbitLine.test.ts src/render/launchComplex.ts src/render/launchComplex.test.ts
```

This stages them. Do not edit them. Read all five `.ts` modules now (not the tests) so you know their exported functions:

- `launcherMesh.ts`: `buildLauncherMesh(spec)`, `disposeLauncher(mesh)`, types `LauncherMesh`, `LauncherSpec`. The mesh origin is the base of the rocket, nose toward +Y, metres.
- `launcherStaging.ts`: `updateLauncherStaging(mesh, spec, { stages: (number|null)[], fairing: number|null })`. Each number is seconds since that part separated; `null` means still attached.
- `launcherPlume.ts`: `buildLauncherPlumes(mesh, spec)`, `updatePlumes(plumes, { throttles: number[], ambientPressure: number })`, `disposeLauncherPlumes(plumes)`.
- `launchComplex.ts`: `buildLaunchComplex({ vehicleHeight, maxRadius })`, `disposeLaunchComplex(group)`. The pad top is at y = 0.
- `orbitLine.ts`: `orbitPoints(elements, n)`, `buildOrbitLine(points, color?)`.

Check: `npx tsc --noEmit` and `npx vitest run src/render`. Commit (the ten files are already staged; add the notes): `git add docs/PROGRESS.md` then `git commit -m "Add launcher, plume, orbit and launch pad meshes"`.

## Step 3 — playback helpers (pure functions)

Create `src\mission\playback.ts`. No three.js import. It reads a `FlightRecord` at any time `t` (seconds since liftoff).

```ts
import type { Quat, Vec3 } from '../types';
import type { FlightMarker, FlightRecord, FlightSample } from './record';

/** Time of the last sample, s. 0 for an empty record. */
export function duration(record: FlightRecord): number;

/** Interpolated sample at time t. t is clamped to [first sample time, last sample time]. Returns null for an empty record. */
export function sampleAt(record: FlightRecord, t: number): FlightSample | null;

export interface PartState {
  /** Per stage: seconds since separation at time t, or null if still attached. */
  stages: (number | null)[];
  /** Seconds since fairing separation at time t, or null if still attached (or no fairing time recorded). */
  fairing: number | null;
}
export function partStateAt(record: FlightRecord, t: number, stageCount: number): PartState;

/** Markers with marker.t <= t, in order. */
export function markersUpTo(record: FlightRecord, t: number): FlightMarker[];
```

How `sampleAt` must work:

- Find the two neighbouring samples `a` and `b` with `a.t <= t <= b.t` using a binary search (the list can have 2000 entries and this runs every frame).
- `u = (t - a.t) / (b.t - a.t)`; if `b.t === a.t` use `u = 0`.
- `pos`, `vel`: linear interpolation of each component.
- `altitude`, `speed`, `mach`, `q`, `accelG`, `mass`, `thrust`: linear interpolation.
- `quat`: normalised linear interpolation with a sign fix. Quaternions are `[x, y, z, w]`:
  ```ts
  let d = a.quat[0]*b.quat[0] + a.quat[1]*b.quat[1] + a.quat[2]*b.quat[2] + a.quat[3]*b.quat[3];
  const s = d < 0 ? -1 : 1;
  const q = [0,1,2,3].map((i) => a.quat[i] + u * (s * b.quat[i] - a.quat[i]));
  const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  // result is q / n
  ```
- `stage` and `stageThrottle`: take them from `a` (no interpolation).
- `t` in the result is the clamped `t`.

`partStateAt`: for stage `i`, look at `record.stageSeparation?.[i]`. If it is a number and `t >= that number`, the value is `t - that number`; otherwise `null`. Same rule for `record.fairingSeparation`. The `stages` array always has `stageCount` entries.

Create `src\mission\playback.test.ts`. Build a tiny record by hand with three samples at t = 0, 10, 20 (positions `[0,0,0]`, `[100,0,0]`, `[300,0,0]`, altitudes 0, 1000, 3000, identity quaternion `[0,0,0,1]` for the first two and `[0,0,1,0]` for the third, `stage` 0, 0, 1, `stageThrottle` `[1,0]`, `[1,0]`, `[0,1]`), `stageSeparation: [15, null]`, `fairingSeparation: 12`, and two markers at t = 5 and t = 15. Test:

- `duration` is 20; for an empty record it is 0 and `sampleAt` returns null.
- `sampleAt(r, 5)`: pos `[50,0,0]`, altitude 500.
- `sampleAt(r, 15)`: pos `[200,0,0]`, altitude 2000, quaternion has length 1 (to 1e-12), `stage` is 0, `stageThrottle` is `[1,0]`.
- `sampleAt(r, -5)` equals the first sample's values; `sampleAt(r, 99)` equals the last sample's values.
- With `a.quat = [0,0,0,1]` and `b.quat = [0,0,0,-1]` (the same rotation with opposite sign), the midpoint is `[0,0,0,1]` or `[0,0,0,-1]`, not zero.
- `partStateAt(r, 10, 2)` is `{ stages: [null, null], fairing: null }`; at t = 13 the fairing is 1 and stages are still null; at t = 18 stages are `[3, null]` and fairing is 6.
- `markersUpTo(r, 10)` has one marker; at 15 it has two; at 0 it has none.

Check: `npx tsc --noEmit` and `npx vitest run src/mission`. Commit: `git add src/mission/playback.ts src/mission/playback.test.ts docs/PROGRESS.md`, `git commit -m "Add flight record playback helpers"`.

## Step 4 — the mission scene (three.js objects, no renderer)

First add two exports to `src\mission\engine.ts`: `atmosphere` and `elementsFromState` and `MU_EARTH` (all exist in `rocket-physics/src/index.ts`; check the names).

Create `src\mission\missionScene.ts`. It builds the objects for one flight and moves them for a given time. It must not create a renderer or a camera.

```ts
import * as THREE from 'three';
import type { VehicleSpec } from './engine';
import type { FlightRecord, FlightSample } from './record';

export interface MissionScene {
  /** Add this to a THREE.Scene. */
  root: THREE.Group;
  /** Height of the vehicle, m. Useful for placing the camera. */
  vehicleHeight: number;
  /** Move everything to time t (s since liftoff). Returns the interpolated sample, or null for an empty record. */
  update(t: number): FlightSample | null;
  dispose(): void;
}
export function createMissionScene(record: FlightRecord, vehicle: VehicleSpec): MissionScene;
```

### Layout (follow exactly)

Positions in the record are metres from the Earth's centre, about 6.4 million. Graphics cards use 32-bit numbers and cannot hold that precisely, so the **rocket is always at the origin** and the world moves instead. Also, the record's Y axis is the Earth's spin axis, but on screen "up" must be the local up at the launch pad. So everything sits inside a `frame` group that turns the pad's up direction to +Y.

Let `s0 = record.samples[0]` and `p0 = s0.pos`. Then:

```
root
└─ frame                      quaternion: rotates unit(p0) onto (0,1,0). Set once.
   ├─ rocket                  position (0,0,0). quaternion = sample.quat, every update.
   │   ├─ launcher.group      from buildLauncherMesh(vehicle)
   │   └─ (plumes are children of the launcher's stage groups; buildLauncherPlumes adds them)
   └─ world                   position = (-pos.x, -pos.y, -pos.z) of the current sample, every update.
       ├─ earthSpin           rotation.y = record.earth.rate * t, every update (0 if record.earth is missing)
       │   ├─ earth           sphere mesh, centre at (0,0,0), radius = |p0| - s0.altitude
       │   └─ pad             launch complex. position = p0. quaternion: rotates (0,1,0) onto unit(p0).
       ├─ trail               line of the flown path
       └─ orbit               line of the final orbit (step 5; leave it out for now)
```

Code for the two fixed rotations:

```ts
const up0 = new THREE.Vector3(p0[0], p0[1], p0[2]).normalize();
frame.quaternion.setFromUnitVectors(up0, new THREE.Vector3(0, 1, 0));
pad.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up0);
pad.position.set(p0[0], p0[1], p0[2]);
```

Details:

- **Earth:** `new THREE.SphereGeometry(radius, 96, 64)` with `new THREE.MeshLambertMaterial({ color: 0x2f6fb5 })`. Name the mesh `'earth'`. (A texture is added in the page, not here.)
- **Pad:** `buildLaunchComplex({ vehicleHeight: launcher.totalLength, maxRadius })` where `maxRadius` is the largest of `stage.radius` over all stages, and for stages with `parallel`, `parallel.radialOffset + stage.radius`. Name it `'pad'`.
- **Rocket quaternion:** the record's `quat` is `[x, y, z, w]`, the same order as `THREE.Quaternion(x, y, z, w)`: `rocket.quaternion.set(q[0], q[1], q[2], q[3])`. The launcher mesh has its nose along +Y, which is what this quaternion expects.
- **Trail:** a `THREE.Line` with one vertex per sample. Store each vertex **relative to p0** (`pos - p0`) in a `Float32Array`, and set `trail.position` to `p0`. Colour `0xffc861`. Use `geometry.setDrawRange(0, n)` in `update` so only the part flown up to time `t` is drawn (`n` = number of samples with `sample.t <= t`).
- **Staging:** in `update`, call `partStateAt(record, t, vehicle.stages.length)` and pass the result to `updateLauncherStaging(launcher, vehicle, state)`.
- **Plumes:** in `update`, call `updatePlumes(plumes, { throttles: sample.stageThrottle ?? [], ambientPressure: atmosphere(Math.max(0, sample.altitude)).pressure })`. Call this **after** `updateLauncherStaging`, because plumes of hidden stages must hide.
- `update` uses `sampleAt(record, t)` from `playback.ts`.
- **Empty record** (`samples.length === 0`): build only `root` and `frame` with the launcher at the origin, `update` returns null and does nothing, `dispose` still works.
- `dispose`: `disposeLauncher`, `disposeLauncherPlumes`, `disposeLaunchComplex`, and dispose the earth and trail geometry and material.
- `VehicleSpec` can be passed directly where a `LauncherSpec` is expected.

Create `src\mission\missionScene.test.ts`. Fly the mission **once** in `beforeAll` with `flyMission(getMission('lvm3-m4')!, { sampleInterval: 1 })` (hook timeout 60 s) and build one scene from `lvm3()`. After each `update(t)` call `scene.root.updateMatrixWorld(true)` before reading world positions. Tests:

- At `t = first sample time`: the pad's world position (`getWorldPosition`) is within 60 m of the origin. The rocket's nose direction in world space (`new THREE.Vector3(0,1,0).applyQuaternion(rocket.getWorldQuaternion(...))`) has a y component above 0.99 (the rocket stands upright on screen).
- At the same time: the earth's world position is at distance within 1 km of `|p0|` from the origin and its y coordinate is negative (the Earth is below the rocket).
- At `t = 60`: the earth's world-position distance from the origin is larger than at the first time (the rocket climbed).
- At `t = 200`: the booster stage group (index 1) is not visible; the core (index 0) is visible. At `t = 400`: index 0 is not visible, index 2 is visible.
- At `t = 50` at least one plume group under stage 1 is visible; at `t = 500` no plume under stage 1 is visible.
- The trail's draw range count grows: count at `t = 100` is greater than at `t = 10`, and at the last time equals the number of samples.
- At the last time the earth's distance from the origin is more than `|p0|` + 150 000.
- An empty record (`{ source: 'mission', samples: [], markers: [] }`) builds, `update(10)` returns null, `dispose()` does not throw.
- `dispose()` on the real scene does not throw.

To find objects in tests, give these names and use `root.getObjectByName`: `'frame'`, `'rocket'`, `'world'`, `'earthSpin'`, `'earth'`, `'pad'`, `'trail'`. Stage groups are already named with the stage names (`'L110 core'`, `'S200 boosters'`, `'C25 cryogenic stage'`); it is simpler to also expose them: add `launcher: LauncherMesh` to the returned `MissionScene` object and use `scene.launcher.stageGroups[i]` in the tests.

Check: `npx tsc --noEmit` and `npx vitest run src/mission`. Commit: `git add src/mission/engine.ts src/mission/missionScene.ts src/mission/missionScene.test.ts docs/PROGRESS.md`, `git commit -m "Add mission scene"`.

## Step 5 — the orbit line

Read `rocket-physics\src\orbit\kepler.ts` to see what `elementsFromState(r, v, mu)` takes and which fields it returns. It works in the library's own frame (Z-up). Our record is in the app frame. `src\mission\adapter.ts` has `appToEci(v)` to convert a vector back.

In `createMissionScene`, when the record has at least one sample and `record.reachedTarget` is true:

1. Take the last sample. `const el = elementsFromState(appToEci(last.pos), appToEci(last.vel), MU_EARTH)`.
2. Map its fields to `orbitPoints`'s input `{ a, e, i, raan, argp }` (semi-major axis, eccentricity, inclination, right ascension of the ascending node, argument of periapsis; all angles in radians). Use the real field names you found. Write the mapping in a comment.
3. `const pts = orbitPoints(input, 720)` (these are already in the app frame). Because the numbers are large, store them relative to the last sample: subtract `last.pos` from every point, build the line with `buildOrbitLine(relativePoints, 0x4cc9f0)`, set `orbit.position` to `last.pos`, name it `'orbit'`, add it to `world`.
4. Add `orbit: THREE.Line | null` to `MissionScene`. It is `null` if there is no orbit. Dispose its geometry and material in `dispose`.

Add tests: the scene from the LVM3 flight has a non-null `orbit`; converting its vertices back to absolute positions (add `last.pos`), the smallest distance from the Earth's centre is within 20 km of `6378137 + record.orbit.periapsis` and the largest is within 300 km of `6378137 + record.orbit.apoapsis`; one of the orbit's vertices lies within 50 km of the last sample's position (the rocket is on its own orbit). An empty record has `orbit === null`.

If the third test fails but the first two pass, the angles are mapped wrongly (for example degrees instead of radians, or two fields swapped). Fix the mapping, not the test.

Check: `npx tsc --noEmit` and `npx vitest run src/mission`. Commit: `git add src/mission/missionScene.ts src/mission/missionScene.test.ts docs/PROGRESS.md`, `git commit -m "Draw the final orbit in the mission scene"`.

## Step 6 — HUD text helpers (pure functions)

Create `src\mission\hud.ts`, no DOM and no three.js:

```ts
/** "T+ 02:07" for 127.4; "T- 00:03" for -3. Minutes can exceed 59 ("T+ 15:35"). */
export function formatMissionTime(t: number): string;
/** Altitude: "850 m" below 1000 m, "12.4 km" below 1000 km, "36,500 km" above (thousands separator, no decimals). */
export function formatAltitude(m: number): string;
/** Speed: "452 m/s" below 1000, "7.82 km/s" above. */
export function formatSpeed(mps: number): string;
/** One row of the timeline: simulated time, real-flight time and the difference. */
export interface TimelineRow { label: string; simulated: string; actual: string; delta: string; reached: boolean }
export function timelineRows(record: FlightRecord, t: number): TimelineRow[];
```

`timelineRows` returns one row for every marker that has a `reference` time, in marker order. `simulated` is `formatMissionTime(marker.t)`, `actual` is `formatMissionTime(marker.reference)`, `delta` is the difference `marker.t - marker.reference` with a sign and one decimal, like `"+1.5 s"` or `"-18.7 s"`. `reached` is `marker.t <= t`. Shorten the label: cut the marker label at the first `" ("` if there is one (so `"L110 core ignition (2 x Vikas)"` becomes `"L110 core ignition"`).

Create `src\mission\hud.test.ts` covering each example string above, a negative time, and `timelineRows` on a hand-made record with two markers that have references and one without (two rows; `reached` flips at the marker time; the delta sign and the shortened label are right).

Check: `npx tsc --noEmit` and `npx vitest run src/mission`. Commit the two files and the notes: `git commit -m "Add mission HUD formatting"`.

## Step 7 — the page

Read `landing.html` and the first 60 lines of `src\landing\main.ts` to see how an existing second page of this project is set up (renderer options, resize handling, panel styling). **Do not edit or import from those files.** Copy the look: dark background, translucent panels, same fonts and button style.

Create `mission.html` in the repo root, modelled on `landing.html`: a full-screen `<div id="view">`, and panels:

- `#brand` top left: the title "LVM3-M4 · Chandrayaan-3" and a link back to `./index.html` ("Rocket builder").
- `#hud` top right: a large mission clock, the current stage name, and a table with Altitude, Speed, Mach, Acceleration (g), Mass (tonnes).
- `#timeline` left side under the brand: a table with columns Event, Simulated, Actual, Δ. Rows not yet reached are dimmed.
- `#dock` bottom centre: a Play/Pause button, speed buttons `1x`, `5x`, `20x`, `100x`, a Restart button, and a wide `<input type="range">` scrubber.
- `#status` centre: shows "Computing flight…" until the record arrives, then hides. Shows the error message if the flight fails.
- `<script type="module" src="/src/mission/page.ts"></script>`

Create `src\mission\page.ts` (browser only, no test):

1. Renderer exactly like the landing page: `new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true })`, pixel ratio `Math.min(devicePixelRatio, 2)`, appended to `#view`, resized on `window` resize.
2. `scene.background = new THREE.Color(0x05070c)`. Add `new THREE.AmbientLight(0xffffff, 0.55)` and a `THREE.DirectionalLight(0xffffff, 1.6)` at position `(1, 0.6, 0.4)`.
3. Camera: `new THREE.PerspectiveCamera(50, aspect, 1, 5e8)`. `OrbitControls` from `'three/examples/jsm/controls/OrbitControls.js'`, target `(0, vehicleHeight / 2, 0)`, start position `(vehicleHeight * 2.2, vehicleHeight * 0.9, vehicleHeight * 2.2)`, `minDistance = 20`, `maxDistance = 5e7`, `enableDamping = true`. The rocket stays at the origin, so the camera simply orbits it and the user zooms out to see the Earth and the orbit.
4. Call `runMission('lvm3-m4')` from `./client`. When it resolves: `createMissionScene(record, getMission('lvm3-m4')!.vehicle())`, add `root` to the scene, set the scrubber's `max` to `duration(record)`, hide `#status`. On rejection show the message in `#status`.
5. Try to put a texture on the Earth: `new THREE.TextureLoader().load('assets/space/earth_atmos_2048.jpg', (tex) => { tex.colorSpace = THREE.SRGBColorSpace; material.map = tex; material.color.set(0xffffff); material.needsUpdate = true; })`. Find the mesh with `root.getObjectByName('earth')`. If the file is missing the blue colour stays; do not treat that as an error.
6. Animation loop with `requestAnimationFrame`: if playing, `t += realSeconds * speed`, where `realSeconds` is the frame time capped at 0.1 s; stop at `duration` and switch to paused. Call `missionScene.update(t)`, update the HUD from the returned sample using the helpers in `hud.ts`, update the timeline rows (rebuild them only when the number of reached rows changes), set the scrubber value, `controls.update()`, render.
7. Scrubber `input` event: set `t` from it and pause. Speed buttons set `speed` and get the class `on`. Restart sets `t` to 0 and plays. The Space key toggles play.
8. Stage name in the HUD: `vehicle.stages[sample.stage]?.name`.
9. When the flight has ended and `record.orbit` exists, show under the HUD table: `Orbit: <periapsis> × <apoapsis>, inclination <x.x>°` using `formatAltitude`.

Then make the production build include the page. `vite.config.ts` in the repo root belongs to someone else; make **one** change in it: inside `input`, after the `landing:` line, add

```ts
        mission: resolve(__dirname, 'mission.html'),
```

Do not change anything else in that file and **do not stage or commit it**. (If `vite.config.ts` does not exist, do not create it; write that in the notes and skip the build check.)

Check:

```powershell
npx tsc --noEmit
npx vitest run
npm run build
Get-ChildItem dist -Filter *.html | Select-Object Name
```

`mission.html` must be listed in `dist`. You cannot see the page, so do not claim it looks right; say in the notes that it has not been viewed in a browser.

Commit: `git add mission.html src/mission/page.ts docs/PROGRESS.md`, check `git status --short` shows `vite.config.ts` is **not** staged, then `git commit -m "Add mission playback page"`.

## Step 8 — finish

Run once more and paste the summary lines into `docs\PROGRESS.md`:

```powershell
npx tsc --noEmit
npx vitest run
npm run build
```

Finish the `## Round 3` section with three lists: **Done**, **Not done or failed** (with reasons), **Things I noticed** (include: the field names of `elementsFromState` you used; that `vite.config.ts` was changed but not committed; that the page has not been viewed in a browser; anything that surprised you). Commit: `git add docs/PROGRESS.md`, `git commit -m "Update progress notes"`. Then stop.
