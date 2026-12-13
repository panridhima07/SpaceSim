# Antigravity prompt: the rocket builder ("Lego" mode)

Paste everything below the line into Antigravity, with this folder open as the workspace.

---

You are working on **Space Flight Builder**, a TypeScript + three.js game that runs as a website (Vite) and as an Android app (Capacitor). Today a player can only import an OpenRocket `.ork` file, see it in 3D on a launch pad, fly it with 6-DOF physics and get a flaw report. Your job is to add the missing half: a **build mode** where the player snaps a rocket together from parts, like building with Lego, and then flies it with the existing physics.

Work on this continuously. Do not stop to ask me questions and do not wait for approval. When a task is done, start the next one. The loop and the rules for it are at the end.

## Read first

1. `docs/PLAN.md` for what the product is and what is already built.
2. `src/types.ts`. This is the contract. `RocketModel` and its `Component` union (nose cone, body tube, transition, fin set, inner tube with motor, parachute, mass component, ring) are what the physics, the mesh builder and the flaw analyzer all consume. Read the conventions at the top: SI units, station `x` = metres aft of the nose tip, body +Y = nose.
3. `src/render/rocketMesh.ts` (`buildRocketMesh` turns a `RocketModel` into a three.js group), `src/physics/massprops.ts`, `src/physics/aero.ts`, `src/physics/flaws.ts`.
4. `src/app/main.ts`, `src/app/ui.ts`, `src/app/uiTypes.ts`, `src/app/style.css` for how the app, the desktop panels and the phone HUD are wired.
5. `src/ork/motors.ts` for the motor list.

## The one design rule that matters

**The builder outputs a `RocketModel`. Nothing else.** A built rocket and an imported `.ork` must be indistinguishable to the physics, the mesh, the flaw analyzer and the stress test. Do not write a second physics path, a second mesh path or a second rocket format. If the builder needs something `RocketModel` cannot express, add an optional field to `src/types.ts` and keep every existing test passing.

## What to build

The reference for feel is the build screen of mobile rocket sims such as Spaceflight Simulator: a parts list on one side, a build area, parts that snap end to end, and a single button to go to the pad. Take the interaction ideas (snap points, drag from a palette, instant feedback). Do **not** copy that game's art, part names, icons, UI layout pixel for pixel, or any of its assets. Our look is our own: flat colours, thin white text on dark translucent panels, one blue accent (`#4da3ff`), as already defined in `src/app/style.css`.

Target experience:

- A **Build** button (desktop top panel, and a tab or rail button on the phone HUD) switches from the pad to a build view: the rocket standing upright on a neutral background with a height ruler.
- A **parts palette** grouped by kind: nose cones, body tubes, transitions, fin sets, motor mounts and motors, recovery (parachute, streamer), payload and mass, rings and bulkheads. Each part is a preset with real dimensions (standard model-rocket tube sizes such as 18, 24, 29, 38, 54 mm motor classes and BT-style airframes are good defaults).
- **Snap to build.** Drag a part from the palette onto the stack. Valid snap points light up: top of stack, bottom of stack, between two parts, and inside a tube for internal parts. Diameters must match, or a transition is offered automatically. On a phone a tap on the part then a tap on the snap point must work as well as a drag.
- **Select and edit.** Tap a part to select it. A small inspector shows its editable numbers (length, diameter, fin count, root and tip chord, span, sweep, material, parachute diameter, mass) with sliders and number boxes. Changes rebuild the mesh at once.
- **Move, duplicate, delete, undo, redo.** Undo and redo must cover every edit. Keyboard shortcuts on desktop, buttons on phone.
- **Live readout while building:** total length, mass, CG and CP markers on the rocket, stability margin in calibres with the same colour coding the flight HUD uses, thrust-to-weight for the chosen motor, and the pre-flight flaws from `analyzeFlight`'s pre-flight rules. The point of the product is to show a student where the design is wrong, so a part that makes the rocket unstable should show it the moment it is placed.
- **Symmetry and mirroring** for fins (count 3 or 4, evenly spaced) and for side-mounted parts if you add them.
- **Save and load.** Designs saved to `localStorage` with a name and a thumbnail, a list to reopen them, and export and import as a JSON file. Importing a `.ork` should open it in the builder for editing.
- **Export to `.ork`** so a design can go back to OpenRocket. Write the inverse of `src/ork/parser.ts` and round-trip test it: build, export, parse, compare.
- **Go to pad.** One button hands the `RocketModel` to the existing flight code. After the flight, "Back to builder" returns with the design intact and the flaws from that flight listed beside the parts that caused them.

Later, once the above is solid, in this order: multi-stage stacks with a decoupler part (staging is not simulated yet, so this needs sim work in `src/physics/sim.ts` and tests), side boosters, a challenges list ("reach 300 m and land under 6 m/s with a C motor"), part colours and decals, a short first-run tutorial.

## Where the code goes

- `src/builder/` for all new logic. Keep it free of DOM and three.js where possible so it is unit-testable:
  - `parts.ts` part catalogue (presets).
  - `design.ts` the editable design: an ordered tree of parts with ids, plus pure functions to add, remove, move and edit. Convert with `toRocketModel(design): RocketModel` and `fromRocketModel(rocket): Design`.
  - `snap.ts` snap-point geometry and validity rules.
  - `history.ts` undo and redo.
  - `storage.ts` save, load, JSON import and export.
  - `orkExport.ts` the `.ork` writer.
- `src/builder/view.ts` the three.js build scene (reuse `buildRocketMesh`; add picking and snap highlights).
- `src/app/builderUi.ts` the palette and inspector DOM, styled in `src/app/style.css`, working in both the desktop layout and the `.sfb-mobile` phone layout.
- Touch `src/app/main.ts` and `src/app/ui.ts` only as much as needed to add the mode switch. Do not restructure them.

## Rules

- TypeScript strict. No new runtime dependencies unless there is no reasonable way without one; say why in the progress log if you add one.
- Every pure module gets Vitest unit tests next to it (`*.test.ts`). `npm test` and `npx tsc --noEmit` must both pass before a task counts as done. There are 211 passing tests now. Never delete or weaken an existing test to get green.
- Do not change the physics results. The validation tests in `src/validate/` compare against OpenRocket and must stay within their current tolerances.
- Touch targets on phone at least 44 px. Test every UI change at a 412 x 840 viewport as well as desktop.
- Performance: editing a part must feel instant. Rebuild only the mesh that changed; do not rebuild the scene per frame.
- Do not commit, push, deploy, or touch anything outside this folder. Do not kill or restart the Android emulator, and never run `adb kill-server`.
- Do not edit `android/` by hand. To check the phone build run `open-app.cmd build`.

## How to check your work

- `npm run dev` then open `http://localhost:5183` and actually use the builder: build a rocket from nothing, fly it, come back, edit it, fly again.
- `npm test`, `npx tsc --noEmit`, `npm run build`.
- Every few tasks, `open-app.cmd build` and try the same flow on the emulator with taps.

## The loop

Keep a file `docs/BUILDER-PROGRESS.md`. If it does not exist, create it with a backlog made from "What to build" above, split into tasks small enough to finish and test in one go, ordered so the app is usable after each one. The first milestone is the thinnest end-to-end slice: palette with three parts, stack them, go to pad, fly.

Then repeat, without stopping:

1. Read `docs/BUILDER-PROGRESS.md`. Take the first task that is not done.
2. Implement it with tests.
3. Run `npx tsc --noEmit`, `npm test` and `npm run build`. Fix until all three pass.
4. Try it in the browser at desktop and phone size. Fix what looks or feels wrong.
5. In `docs/BUILDER-PROGRESS.md` mark the task done with one or two lines: what changed, which files, anything left rough. Add any new tasks or bugs you found to the backlog.
6. Go to step 1.

If a task is blocked, write down why in the progress file, move it to the bottom, and take the next one. If the backlog is empty, play-test the whole builder as a new player would, write down everything confusing, slow or ugly as new tasks, and continue. There is always a next task: polish, edge cases, test coverage, accessibility, performance on the phone. Do not end the session with a summary and wait; only the progress file needs to be kept current.
