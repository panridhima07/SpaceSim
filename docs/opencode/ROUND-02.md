# Round 2 — fly LVM3 and get a flight record back

Paste everything below the line into opencode. Start opencode in `C:\Users\medha\Desktop\Hackathons\Astra` on the branch `app`.

---

You are continuing work on Astra, a TypeScript + Three.js + Vite web app that flies rockets in 3D. Round 1 (yours) put the web app and the `rocket-physics/` library in one tree and added `src/mission/engine.ts`, `record.ts` and `adapter.ts`. This round makes the library fly ISRO's LVM3 and return the whole flight as a `FlightRecord`. There is no 3D or UI work in this round.

Read first: `docs/PROGRESS.md` (your round 1 notes), `docs/SYSTEM_DESIGN.md`, `src/mission/adapter.ts`, `src/mission/record.ts`, `rocket-physics/examples/lvm3-gto.ts`, and in `rocket-physics/src/sim/simulation.ts` the members `step`, `run`, `events`, `rt`, `liftoffTime`, `missionTime`, `earthAngle`, `ended`, `lowestCore`.

## Rules

- Do the steps in order. After each step run its check. If it passes, commit and go on.
- If a check fails, try to fix it at most twice. If it still fails, stop, write what happened in `docs/PROGRESS.md` (the command, the last 30 lines of output, what you tried), commit that file, and end the session. Never delete, skip or loosen a test to pass a check.
- PowerShell on Windows, Node v26. Run from `C:\Users\medha\Desktop\Hackathons\Astra`.
- Stay on branch `app`. Commits are local only: never `git push`, never open a pull request. Plain one-line messages. No mention of any AI tool or assistant and no `Co-Authored-By` line anywhere.
- Another agent works in `.claude\worktrees\ag` on its own branch. Do not touch that folder. In this round, edit only files under `src\mission\`, plus `src\app\main.ts` (step 6 only), `docs\SYSTEM_DESIGN.md` (step 1 only) and `docs\PROGRESS.md`. Do not edit anything under `src\render\`, `src\physics\`, `src\ork\`, `src\world\` or `rocket-physics\`.
- If you think the library needs a change, do not make it. Work around it in `src\mission\` and note it in `docs\PROGRESS.md`.
- Add a `## Round 2` heading to `docs\PROGRESS.md`, one line per finished step, included in each commit.

Start by confirming the baseline: `npm run typecheck` and `npm test` (expected 218 tests in 22 files).

## Step 1 — extend the record types

The view will need to know when parts separate, how hard each stage is thrusting, and how the Earth is turned. In `src\mission\record.ts` add these **optional** fields and change nothing else:

```ts
// in FlightSample
stageThrottle?: number[];   // one entry per vehicle stage, 0..1; 0 when the engine is off or the stage is gone

// in FlightRecord
vehicleName?: string;
/** Seconds since liftoff when each stage separated, same index as the vehicle's stages; null if it never did. */
stageSeparation?: (number | null)[];
/** Seconds since liftoff when the fairing was jettisoned; null if never or if there is none. */
fairingSeparation?: number | null;
/** Earth rotation: angle (rad) of the prime meridian from the inertial X axis at liftoff, and rate (rad/s). */
earth?: { angleAtLiftoff: number; rate: number };
reachedTarget?: boolean;
```

Update the code block under "The shared contract" in `docs\SYSTEM_DESIGN.md` so it matches the file.

Check: `npm run typecheck`. Commit: `Extend flight record with staging and Earth rotation`.

## Step 2 — pin the roll axis in the adapter test

The existing attitude test only proves the nose direction. Add one test to `src\mission\adapter.test.ts`, for the same three quaternions, proving the other two body axes too:

- rotating app body `[0, 0, 1]` by `attitudeToApp(q)` equals `eciToApp(qrot(q, [0, 0, 1]))`;
- rotating app body `[1, 0, 0]` by `attitudeToApp(q)` equals `eciToApp(qrot(q, [0, -1, 0]))`.

Both to 1e-9. These follow from the comment at the top of `adapter.ts`. If either fails, do not change the test: stop and record it, because it means the adapter is wrong.

Check: `npm test`. Commit: `Test all three body axes in the frame adapter`.

## Step 3 — events to markers

In `src\mission\adapter.ts` add:

```ts
export interface ReferenceEvent { label: string; pattern: RegExp; t: number }  // t = real-flight seconds after liftoff
export function toMarkers(
  events: ReadonlyArray<{ t: number; type: string; message: string }>,
  liftoffTime: number,
  reference?: ReadonlyArray<ReferenceEvent>,
): FlightMarker[];
```

Rules: `t` is `event.t - liftoffTime`. `kind` is always `'event'`. `label` is the event message. `severity` is `'critical'` for types `abort` and `impact`, `'warning'` for type `warning`, otherwise `'info'`. If a reference entry's pattern matches the message, set `reference` to that entry's `t`; each reference entry is used at most once (first matching event wins). Keep the events' order.

Add tests in `adapter.test.ts` with a small hand-written event list: times are shifted by liftoff, severities map as above, a matching reference is attached, a reference is not attached twice.

Check: `npm run typecheck`, `npm test`. Commit: `Convert engine events to flight markers`.

## Step 4 — mission definitions

Create `src\mission\vehicles.ts`. You will need more exports from the library; add them to `src\mission\engine.ts` (for example `AscentAutopilot`, the type `AscentOptions`, `OMEGA_EARTH`) and import everything through `engine.ts`, not directly from `rocket-physics`.

```ts
export interface MissionDef {
  id: string;
  name: string;
  description: string;
  vehicle: () => VehicleSpec;
  config: SimConfig;
  ascent: AscentOptions;
  tMax: number;                         // s, safety limit
  reference: ReferenceEvent[];          // real-flight event times
  referenceSource: string;
}
export const MISSIONS: MissionDef[];
export function getMission(id: string): MissionDef | undefined;
```

One entry, id `'lvm3-m4'`, name `'LVM3-M4 / Chandrayaan-3'`. Take every number from `rocket-physics\examples\lvm3-gto.ts` and copy them exactly: vehicle `lvm3()`, site `SITES.sriharikota`, epoch `2023-07-14T09:05:17Z`, target perigee 170 km and apogee 36 500 km, pitch kick 8 degrees, `tMax` 3000, and the six rows of the `actual` table as `reference` (same labels, patterns and times). `referenceSource`: `'Published LVM3-M4 flight events, as listed in rocket-physics/examples/lvm3-gto.ts'`. Do not add events or numbers from memory.

Add `vehicles.test.ts`: `getMission('lvm3-m4')` exists, has six reference events in increasing time order, `getMission('nope')` is undefined, ids are unique.

Check: `npm run typecheck`, `npm test`. Commit: `Add LVM3-M4 mission definition`.

## Step 5 — fly it

Create `src\mission\fly.ts`:

```ts
export interface FlyOptions { sampleInterval?: number }   // s, default 0.5
export function flyMission(def: MissionDef, opts?: FlyOptions): FlightRecord;
```

How it works:

1. Build `const autopilot = new AscentAutopilot(def.ascent)` and `const sim = new Simulation(def.vehicle(), def.config, autopilot)`. This is what the library's `flyAscent` does; read `rocket-physics\src\sim\report.ts` to confirm.
2. Loop: `sim.step(sampleInterval)`, then stop if `sim.ended`, or `autopilot.phase` is `'done'` or `'aborted'`, or `sim.t >= def.tMax`.
3. After each step, if `sim.liftoffTime` is finite, push `toSample(sim)` with `stageThrottle` added: for each stage, `sim.rt.stages[i].throttle` if that stage is attached and its engine is on, else 0. Before liftoff push nothing. The first sample you push should be at or just after `t = 0`.
4. Also after each step, compare `sim.rt.stages[i].attached` and `sim.rt.fairingAttached` with their values from the previous step. When one turns false, store `sim.missionTime` in `stageSeparation[i]` or `fairingSeparation`. Initialise `stageSeparation` to all `null`; `fairingSeparation` to `null`.
5. Return the record: `source: 'mission'`, `samples`, `markers: toMarkers(sim.events, sim.liftoffTime, def.reference)`, `orbit` from `sim.elements()` (apoapsis and periapsis as altitudes in metres above the constant `RE`, inclination in degrees, the same way `flyAscent` computes them), `vehicleName`, `stageSeparation`, `fairingSeparation`, `earth: { angleAtLiftoff, rate: OMEGA_EARTH }`, `reachedTarget: autopilot.reachedTarget`.
   For `angleAtLiftoff`: `sim.earthAngle` is the angle at the current `sim.t`, so the angle at liftoff is `sim.earthAngle - OMEGA_EARTH * (sim.t - sim.liftoffTime)`.
6. If liftoff never happens (abort on the pad), return a record with no samples, the markers, and `reachedTarget: false`. Do not throw.

Everything in the record must be plain data (numbers, strings, arrays, plain objects), because it will be sent out of a Web Worker.

Create `src\mission\fly.test.ts`. Fly `'lvm3-m4'` **once** in a `beforeAll` and share the record between tests (the flight takes a few seconds; set the hook timeout to 60 s). Assert:

- `reachedTarget` is true; perigee altitude is within 5 km of 170 km and apogee within 300 km of 36 500 km; inclination between 10 and 25 degrees.
- More than 500 samples; sample times strictly increase; the first is between 0 and 1 s.
- Every number in every sample is finite (including `pos`, `vel`, `quat`, `stageThrottle`).
- The first sample's `pos` has length within 30 km of 6 371 km, and altitude below 100 m. The last sample's altitude is above 150 km.
- Markers for these six events exist, each within 2 s of the simulated time below, and each carries the `reference` time from the mission definition:

  | Event (message contains) | simulated s |
  |---|---|
  | `L110 core ignition` | 108.0 |
  | `S200 boosters separation` | 126.7 |
  | `Fairing jettison` | 153.2 |
  | `L110 core separation` | 307.1 |
  | `C25 cryogenic stage ignition` | 309.5 |
  | `C25 cryogenic stage cutoff` | 935.7 |

- `stageSeparation` has three entries: index 0 (L110 core) within 2 s of 307.1, index 1 (S200 boosters) within 2 s of 126.7, index 2 (C25) is `null`. `fairingSeparation` is within 2 s of 153.2.
- At a sample near t = 50 s the booster stage's throttle (index 1) is above 0 and the core's (index 0) is 0; near t = 200 s the core's is above 0 and the boosters' is 0; near t = 600 s only index 2 is above 0.
- `JSON.parse(JSON.stringify(record))` deep-equals the record (proves it is plain data with no NaN).
- A second `flyMission` call with `sampleInterval: 2` reaches the same orbit: perigee within 1 km and apogee within 50 km of the first.
- An abort case: copy the mission with `vehicle: () => lvm3(400000)` (a 400-tonne payload). It must return without throwing, with `reachedTarget` false.

The simulated times above came from running the library's own example. If your markers differ from them by more than 2 s, the cause is almost certainly in how you step the simulation; do not widen the tolerance. If you cannot find it in two attempts, stop and record the times you got.

Check: `npm run typecheck`, `npm test`. Commit: `Fly a mission and return a flight record`.

## Step 6 — worker and client

Create `src\mission\worker.ts`, a module Web Worker. It receives `{ id: string; sampleInterval?: number }`, looks the mission up with `getMission`, runs `flyMission`, and posts back `{ ok: true, record }` or `{ ok: false, error: string }` (unknown id, or a thrown error's message). It must not import three.js or anything from `src\app\`, `src\render\` or `src\world\`.

Create `src\mission\client.ts`:

```ts
export function runMission(id: string, opts?: FlyOptions): Promise<FlightRecord>;
```

If `typeof Worker !== 'undefined'`, start the worker with Vite's syntax `new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })`, resolve or reject from its message, reject on its `error` event, and terminate it in every case. Otherwise (Node, tests) run `flyMission` directly inside the promise. Unknown ids reject with a clear message in both paths.

Add `client.test.ts` (it runs in Node, so it exercises the fallback): an unknown id rejects; `'lvm3-m4'` with `sampleInterval: 2` resolves to a record with `reachedTarget` true.

So that the production build really bundles the worker and it can be tried by hand, add a small debug hook at the end of `src\app\main.ts` and change nothing else in that file:

```ts
declare global {
  interface Window { astraRunMission?: (id?: string) => Promise<unknown> }
}
window.astraRunMission = (id = 'lvm3-m4') =>
  import('../mission/client').then((m) => m.runMission(id));
```

If `main.ts` already has a `declare global` block or is not a module, fit the declaration in the way the file already does things, and note what you did.

Check: `npm run typecheck`, `npm test`, `npm run build`. After the build, confirm a worker file was emitted: `Get-ChildItem dist\assets | Select-Object Name, Length` should list a file with `worker` in its name. Paste that listing into `docs\PROGRESS.md`. Commit: `Run missions in a web worker`.

## Step 7 — finish

Run once more and paste the summary lines into `docs\PROGRESS.md`:

```powershell
npm run typecheck
npm test
npm run build
```

Then finish the Round 2 section with **Done**, **Not done or failed** (with reasons), and **Things I noticed**. Under the last one, include: the six simulated event times you actually measured next to the six real-flight times; how long one `flyMission` call takes; the size of the emitted worker file; and anything in the library that made this harder than it should be. Commit: `Update progress notes`. Then stop. Do not start on 3D, meshes, the scene or UI; that is round 3.
