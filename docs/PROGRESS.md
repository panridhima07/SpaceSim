## Round 1

- Step 1: created the `app` branch, copied the web app and `rocket-physics/` into the repo, added `space-flight-godot` and `.claude` to `.gitignore`, and copied the design docs.
- Step 1 check: `npm test` passed 211 tests in 20 files, `npm run build` passed, and `rocket-physics` `npm test` passed 200 tests with 0 failures.
- Step 1 note: added `vitest.config.ts` scoping app tests to `src/` so the sibling worktrees and the `rocket-physics` Node tests are not collected.
- Step 2: widened the sample motor mount to a 0.0096 m outer radius with a 0.0005 m wall (18.2 mm inner diameter), and added a parser test that the C6 motor fits.
- Step 2 check: `npm test` passed 212 tests in 20 files.
- Step 2 note: the motor-fit rule is in `src/app/main.ts` (`preflightFlaws`), not `src/physics/flaws.ts`; the old mount was 18 mm inside before floating-point rounding, not 17 mm.
- Step 3: added `allowImportingTsExtensions` to the root `tsconfig.json`, created `src/mission/engine.ts` with re-exports for all requested names, and added `src/mission/engine.test.ts`.
- Step 3 check: `npm run typecheck` passed, `npm test` passed 226 tests in 22 files, and `npm run build` passed.
- Step 3 note: every requested export exists. Untracked `src/render/launcherMesh.ts` and `src/render/launcherMesh.test.ts` appeared in the working tree during this session; they are not part of this round, so they were left untouched and out of the commit (the committed tree has 213 tests in 21 files).
- Step 4: added `src/mission/record.ts` with the `FlightSample`, `FlightMarker` and `FlightRecord` types from the system design, importing `Vec3` and `Quat` from `src/types.ts`.
- Step 4 check: `npm run typecheck` passed.
- Step 5: added `src/mission/adapter.ts` with `eciToApp`, `appToEci`, `attitudeToApp` and `toSample`, plus `src/mission/adapter.test.ts`. Both quaternion types are `[x, y, z, w]` and rotate body vectors into the world; the library nose is body +X and the app nose is body +Y, so `qApp = Cq * q * Bq` with `Cq` a -90 degree X rotation and `Bq` a -90 degree Z rotation.
- Step 5 check: `npm run typecheck` passed and `npm test` passed 218 tests in 22 files.
- Step 5 note: every `FlightSample` field has a source, so none were set to 0. Before liftoff `sim.missionTime` is NaN, so `t` falls back to `sim.t` (pad time); `stage` is the lowest attached core stage. The library uses a WGS-84 ellipsoid, so at Sriharikota `|r|` is about 1.19 km below equatorial `RE` plus site altitude; the sample test therefore compares against the site's local geocentric radius, still within 1 km.
- Step 6 checks: `npm run typecheck` passed; `npm test` passed 218 tests in 22 files; `npm run build` built 58 modules (`dist/assets/index-DIicZwBA.js`, 837.87 kB); `rocket-physics` `npm test` passed 200 tests with 0 failures.

### Done

- Consolidated the web app and `rocket-physics/` into the repository on branch `app`, with `space-flight-godot` and `.claude` ignored.
- Fixed the bundled sample's motor mount so the 18 mm motor fits, with a regression test.
- Wired the app to the physics library through `src/mission/engine.ts` and added the shared `FlightRecord` types.
- Added `src/mission/adapter.ts` (frame conversion, attitude conversion, `toSample`) with tests, and documented the quaternion orders in the file.
- All app and library checks pass from one tree.

### Not done or failed

- None of the six steps failed. Nothing was skipped.

### Things I noticed

- Both quaternion types are `[x, y, z, w]` and rotate body vectors into the world, so the adapter composes them without reordering; only the nose axis differs (library body +X, app body +Y).
- The motor-fit rule lives in `src/app/main.ts` (`preflightFlaws`), not `src/physics/flaws.ts` as Step 2 suggested, and the old mount was 18 mm inside before floating-point rounding rather than 17 mm.
- The library uses a WGS-84 ellipsoid (`RE` is the 6,378,137 m equatorial radius). At Sriharikota `|r|` is about 1.19 km below `RE` plus site altitude, so the Step 5 sample test compares against the site's local geocentric radius to keep the 1 km tolerance meaningful.
- `Simulation.missionTime` is NaN before liftoff, so `toSample` falls back to pad time `sim.t`. `FlightSample.stage` has no direct field; it is the lowest attached core stage.
- `docs/SYSTEM_DESIGN.md` also gives the adapter the job of turning engine events into `FlightMarker`s. Round 1 did not ask for that, so it is left for a later round.
- The untracked `src/render/launcherMesh.ts` and `src/render/launcherMesh.test.ts` noted in Step 3 are no longer in the working tree; the app test count is 218 without them.

## Round 2

- Baseline: `npm run typecheck` passed and `npm test` passed 218 tests in 22 files.
- Step 1: extended `FlightSample` with optional `stageThrottle` and `FlightRecord` with optional `vehicleName`, `stageSeparation`, `fairingSeparation`, `earth` and `reachedTarget`; updated the contract block in `docs/SYSTEM_DESIGN.md` to match.
- Step 1 check: `npm run typecheck` passed.
- Step 2: added an adapter test that checks app body +Z and +X against library body +Z and -Y for the same three quaternions, pinning all three axes.
- Step 2 check: `npm test` passed 219 tests in 22 files.
- Step 3: added `ReferenceEvent` and `toMarkers` to `src/mission/adapter.ts`, mapping event times to liftoff-relative markers, severities, and one-use reference times; added three tests.
- Step 3 check: `npm run typecheck` passed and `npm test` passed 222 tests in 22 files.
- Step 4: added `AscentAutopilot`, `OMEGA_EARTH` and the `AscentOptions` type to `src/mission/engine.ts`; created `src/mission/vehicles.ts` with the `lvm3-m4` definition copied from `rocket-physics/examples/lvm3-gto.ts`, plus `vehicles.test.ts`.
- Step 4 check: `npm run typecheck` passed and `npm test` passed 226 tests in 23 files.
- Step 5: added `RE` to `src/mission/engine.ts`; created `src/mission/fly.ts` (0.5 s default sampling, stage and fairing separation times, orbit, markers, Earth angle at liftoff, pad-abort guard) and `src/mission/fly.test.ts` with orbit, sampling, marker, staging, throttle, JSON and coarse-interval checks.
- Step 5 check: `npm run typecheck` passed and `npm test` passed 249 tests in 25 files.
- Step 6: created `src/mission/worker.ts` (module worker, mission lookup, `ok`/`error` replies) and `src/mission/client.ts` (`runMission`, worker when available, in-thread fallback otherwise), plus `client.test.ts`; added the `window.astraRunMission` hook at the end of `src/app/main.ts`.
- Step 6 note: `main.ts` already exposes its debug hook with a local interface and a window cast instead of a `declare global` block, so the mission hook follows that pattern.
- Step 6 check: `npm run typecheck` passed, `npm test` passed 251 tests in 26 files, and `npm run build` emitted a worker chunk. `Get-ChildItem dist\assets | Select-Object Name, Length`:
```
Name              Length
----              ------
space
client-Cr_nTx1U.js 45728
index-BaiA4cDd.js  857972
index-DsDxnDuL.css 15978
worker-_eyFj4rI.js 45520
```

## 2026-11-27

- Hand-flown flight (`src/physics/sim.ts`): once the pilot has sent throttle or steering, the ejection charge and all automatic parachute triggers are skipped. The pilot opens the parachute with the stage control (Space, "Chute", `sim.deployChutes()`). Unpiloted runs (Launch, flaw report, sweeps, server stress test) are unchanged.
- Moon page (`landing.html`, `src/landing/main.ts`, `src/lunar/cruise.ts`) is now one flight from the pad to touchdown. `flyCruise()` samples the LVM3 launch (about one sample a second) into the `CruiseRecord`; new field `injectT` and first event `liftoff`; `CRUISE_PHYSICS_REV` is 2.
- The lander and landing-site terrain are built ahead of time (`prepareDescent()` at load and on restart) and the live `LanderSim` takes over at the hand-off (`engageDescent()`) with no pause, the log kept and the mission clock running. Dock now has Restart (whole flight), Pause/Play (also in the descent) and Retry landing. The launch plays at x30 with the camera following the rocket. `?stage=descent` still starts at the hand-off.
- Lunar autopilot hand-back (`src/lunar/lander.ts`): `setMode('AUTO')` now re-plans from the lander's actual state (`replan()`). It flies each option ahead on a copy and takes the first that lands softly: coast to a re-computed ignition point (this pass or the next), resume the planned approach, or a contingency descent to the nearest safe ground (`divertGuide`). Swept over 252 hand-back cases from the real hand-off: 117 soft landings before, 208 after; the untouched descent is unchanged. The page fast-forwards a coast the autopilot chooses and draws ground under a landing away from the site patches.
- Braking-burn margin (`vikramSpec` in `src/lunar/cruise.ts`): `brakeFrac` 0.86 -> 0.78, `CRUISE_PHYSICS_REV` 3. At 0.86 the burn ran at 100 % throttle for all of its 705 s; at 0.78 it starts about 70 km earlier, peaks at 95 % and lasts about 800 s. Late ignition (10 s, 30 s), engine cuts (5 s and 15 s mid-burn) and a 10 s held pitch now all end on the site instead of 2 to 23 km past it. Cost: 37 kg of propellant left at touchdown instead of 65.

## 2026-11-27 (store readiness: Google Play first, iOS scaffolded)

- Account deletion (Play account-deletion policy, App Store 5.1.1(v)):
  - Account menu → Delete account. You type DELETE to confirm. Keys are trapped in the dialog, and Escape and Android Back close it (`src/auth/gate.ts`).
  - `deleteAccount()` (`src/auth/client.ts`) works in three steps: a dry run of `delete_my_account`, then removing the user's `rocket-files/<uid>/*` through the Storage API, then the real delete. It handles offline and already-deleted accounts. It clears the account's local keys; rockets saved on the device stay.
  - New migration `supabase/migrations/0005_delete_account.sql` (security definer, deletes only `auth.uid()`). **Not applied: run `supabase db push`.** Until then the button says to ask on the support page.
- Policy pages: `privacy.html`, `terms.html` (minimum age 13), `support.html` (with `#delete-account`), `licenses.html`, `public/legal.css`, `public/sitemap.xml`. They are in the Vite inputs and linked from the sign-in card, the account menu, the consent dialog, the settings panel, landing and parts. In the app they open the live site in the system browser (`src/auth/links.ts`).
- Data & privacy dialog:
  - New switch "Count my app use anonymously" (`astra-usage-off`, `src/cloud/usage.ts`). Turning it off forgets the install id. "No thanks" turns it off too.
  - The training wording now says only import corrections are used.
- Settings & about panel (`src/app/settings.ts`): graphics Auto/High/Low, version, policy links. WebGL context-loss recovery added in `main.ts`.
- Android:
  - Back closes sheets, modals, drawers, the mission view and the delete dialog (`onBack` in `src/app/native.ts`).
  - Phone Mirror/Center buttons, tap-to-explain stat chips, "tap" wording.
  - App name "ASTRA Spaceflight"; the launcher label is "ASTRA".
  - `scripts/strip-app-pages.mjs android|ios` removes admin and presentation pages from app builds.
  - App links intent-filter and `public/.well-known/assetlinks.json`. **The fingerprint is a TODO: use the upload and Play signing SHA-256.**
  - `@capacitor/filesystem` and `@capacitor/share` need JDK 21, so `android.includePlugins` keeps them out of the Android build. Sharing on Android falls back to the clipboard.
- iOS:
  - `ios/` was generated with `npx cap add ios` (SPM). It has the `com.astra.spaceflightbuilder` URL scheme, `ITSAppUsesNonExemptEncryption=false`, the app icon and a #101c30 splash.
  - Sign in with Apple is shown on iOS only. **The Supabase Apple provider still has to be enabled.**
  - Exports go through the Files/Share sheet. `.github/workflows/ios.yml` builds an unsigned simulator build on macOS. New script `npm run ios:sync`.
- Store material:
  - `docs/STORE-LISTING.md`: Play listing, Data safety, IARC, Apple privacy label, checklists.
  - `store/play/feature-graphic-1024x500.png`.
  - README top section rewritten as a product README.
- Other: the service worker precaches the landing and policy pages and has a proper offline page; the sign-in journey has a pixel-ratio cap and context-loss handling; there is an on-screen Constellations toggle; a failed account save now shows a notice.
- Left for you: apply 0004 and 0005, add the Supabase redirect URL, a real support email (placeholder "support@YOUR-DOMAIN (to be set)" in the pages), phone screenshots, the Play Console account, the assetlinks fingerprint, and JDK 21 for Android if the share plugin is wanted there.
- Follow-up fixes (same day):
  - `strip-app-pages` keeps any chunk the app still loads; it only removes a presentation chunk when no remaining file mentions it. It also survives a bad hash file.
  - Play bundles build with `VITE_APP_BUNDLE_FEED=off`, so Play installs update only through Play.
  - The launcher name is "ASTRA Spaceflight", matching the listing.
  - Android Back also closes the settings panel, the consent dialog and the account menu.
  - The iOS app does not send usage counts until a migration adds 'ios' to the usage platform check.

## 2026-11-29 (agent rounds: fixes, parts, .ork matching, launcher graphics, Moon mission as one view)

Nothing here is committed or deployed. Checks at 05:53: `npm run typecheck`, strict unused check, `npm test` (2372 tests in 123 files), `rocket-physics` tests (303) and `npm run build` all passed; later edits are listed under "Not yet re-checked" below.

- Fixes from read-only audits (each checked against the code before changing):
  - `.ork` export wrote the wrong pitch for star clusters (centre tube plus a ring), so a re-import put the outer tubes twice as far out (`src/builder/orkExport.ts`; round-trip tests for 8 layouts).
  - RockSim import: fallbacks for missing dimensions were millimetre numbers used as metres (a missing `BaseDia` gave a 50 m nose). Now metres. Numbers with a decimal comma are read (`src/io/rocksim.ts`).
  - `scripts/build-vercel-output.mjs` stamped the service-worker cache name by looking for `sfb-v3`; `public/sw.js` says `sfb-v4`, so deploys were not evicting old caches. It now matches any `sfb-*` name.
  - `scripts/strip-app-pages.mjs` compares its own path without case on Windows.
  - Weather: a non-numeric hour gives "Pick a valid launch hour."; `averageYears([])` no longer loops forever.
  - Rover route: start and goal in the same cell gave a one-point route that crashed `RouteFollower.at` (`src/lunar/nav.ts`).
  - Share link: no "Copied" toast when the legacy copy command fails; five unused declarations removed.
- `.ork` import hardening (`src/ork/parser.ts`): fin cant, ejection delay, deploy altitude/delay and parachute Cd are clamped; a streamer and unmodelled side-body shoulders each push a warning.
- Catalogue: 51 -> 81 parts (`src/builder/parts.ts`): BT-5 and BT-70 sizes, more noses, tubes, transitions, fin sets, chutes, a streamer, payload masses, rings, and C11 / H128 / H125 mounts. `src/builder/parts.smoke.test.ts` builds, thumbnails, meshes and round-trips every part.
- Imported parts as standard parts:
  - `src/builder/presetMatch.ts`: `matchPreset`, `standardLabel`, `tubeSizeName` match a component to the catalogue by kind, sub-type and size.
  - `src/builder/standardize.ts`: the import toast now ends with, for example, "1 of 13 parts are standard parts; 7 more are a standard width."; the part editor names the matched part and offers "Make it the standard size" (widths and wall only, one undo step). The button has not been clicked in the running app.
- Mission-mode graphics (LVM3, Falcon 9, PSLV; all three checked on screen with an off-screen render in the dev page):
  - Falcon 9 first stage has stowed grid fins and landing legs (`src/render/launcherMesh.ts`, set in `vehicleToLauncherSpec`).
  - Separated boosters peel away and pitch over, core stages tumble, fairing halves hinge open from their base edge (`src/render/launcherStaging.ts`); all are pure functions of time since separation.
  - Breakup is a flash, fire, smoke and debris (`src/render/fireball.ts`) instead of a sphere.
  - Plumes widen with altitude and differ for solid, kerolox and upper stages (`src/render/launcherPlume.ts`). Propellant is guessed from `isSolid` and stage order, so LVM3's L110 is drawn as kerolox.
- Moon page (`src/landing/main.ts`), watched in the browser:
  - Launch: the LVM3 itself on its pad with staging and a ground patch (`src/landing/launchView.ts`); the camera starts 0.35 km away and draws back to the orbital view; playback starts at x2 and reaches x30 by 60 s.
  - Hand-off: the descent camera starts where the journey camera stood and flies down to the lander in 5 s (`startFlyIn`), replacing the cut and fade. `?stage=descent` and Retry still cut.
  - Earth has an atmosphere rim; the descent engine raises dust below 30 m (`src/landing/fx.ts`). The dust has not been watched at touchdown.
- Docs: `docs/RENDER-AUDIT.md` corrected (export does write paint, fin rotation, fillets, tabs, fitting angles and clusters; clusters fly with every motor) and gained a section on catalogue matching.
- Left as found: the HUD altitude on the pad reads about -1.2 km (it is measured from the reference sphere); a stale tab can re-stamp an old consent answer on Escape (`src/cloud/consent.ts:192`, reported by an audit, not verified).
- Later the same session (checks at 06:03: typecheck, strict unused check, 2387 app tests in 124 files, 303 physics tests all pass; `npm run build` last passed at 05:53, before the two items below):
  - `.ork` named parts: a component's `<preset manufacturer partno type>` is kept as `catalog` (`src/types.ts`), survives the sanitizer (`src/io/limits.ts`), is written back on export and shown in the part editor as "From the file: ...". None of the four fixture files contains a `<preset>`, so this is tested on hand-written XML only.
  - Launch pad polish (`src/landing/launchView.ts`): textured pad and coastline, liftoff plume and pad smoke, lattice tower. Seen in the browser: pad, smoke and plume draw. **Open defect: the tower does not appear in the pad view** although its meshes report visible and project beside the rocket; not yet diagnosed.
  - The launch camera stays close for the first kilometres (`altM^2 / (altM + 15 km)` fed to `launchCameraDistanceKm`) and uses the local vertical as "up" near the pad.

- Resumed later the same day (checks at 17:56: typecheck, strict unused check, 2387 app tests in 124 files and `npm run build` pass):
  - Launch tower fixed. Cause: three.js sorts by the nearest Group's `renderOrder` first; the tower's nested group was left at 0, so it drew before the ground (group order 1), and the ground ignores depth and painted over it. `tower.renderOrder = 2` in `src/landing/launchView.ts`. Seen in the browser beside the rocket.
  - Seen in the browser: climb-out at 38 s and 75 s, the ground patch fading into the globe.
  - Not seen: the hand-off fly-in after the launch-view wiring, and the touchdown dust. The Browser pane was hidden, which stops animation frames, so the camera never moved; the fly-in had been watched earlier the same day before the launch view was wired in.

- A further hour the same evening (checks at 18:22: typecheck, strict unused check, 2469 app tests in 127 files and `npm run build` pass). The Browser pane was hidden throughout, so none of this was seen on screen:
  - An independent review of the uncommitted diff found 12 defects; all but two low ones are fixed:
    - Moon page ground and pad never faded (changing `transparent` needs a shader recompile); dragging during the launch orbited about celestial north; one tap during the launch froze the camera beside the rocket (a zoom is now a factor on the automatic distance).
    - "Make it the standard size" copied the standard part's wall and so changed weight. It now changes outside widths only, and refuses when a mount's motor would not fit.
    - Matching: a tube coupler or engine block is no longer called a centering ring; noses also compare `shapeParam`, fins tip chord and sweep.
    - A paused plume showed a half-eased level; staging allocated per frame; row and grid clusters exported as stars; a `<preset>` with an unknown type is no longer written; RockSim reads `0,5` but not `1,234`.
    - Not changed: `launchView.update` keeps the last pose for one frame on non-finite input; `cleanCatalog` accepts inherited properties (not reachable from JSON).
  - Fly-in maths moved to `src/landing/flyIn.ts` with tests. A test found the path ran 108 km inside the Moon for a far-side start; the camera now rises above the lander's horizon before the distance closes.
  - Plume class per stage from tank contents (`vehicleToLauncherSpec`): LVM3 L110 and PSLV PS2/PS4 hypergolic, C25 hydrolox, Falcon 9 kerolox.
  - Moon page launch readout: height above the pad and speed over the ground (was -1.2 km and 450 m/s on the pad).
  - Privacy dialog: Escape or Back on a reopened dialog returns the earlier answer with its own date, so a stale tab cannot outrank a later withdrawal (`src/cloud/consent.ts`).
  - Update check waits an hour after an error response instead of retrying on every start (`src/app/appUpdate.ts`).
  - Accessibility: stat chips are buttons, the menu sheet has `role="dialog"`, inputs get a focus-visible outline, three small buttons get slightly larger tap areas on coarse pointers (about 30 px, not 40; the row clips more).
  - README lists the new features. New tests for lunar orbit helpers and file limits.
  - A headless-browser check of the Moon page was attempted and blocked by the permission system.

### Next steps
1. Done 2026-11-30: website deployed (build 20261130115249, version 1.1.2) with `npm run deploy` from PowerShell; `app-update/manifest.json` is live, so installed apps also take the web bundle by themselves. Note: `vercel` in Git Bash uses a different login from PowerShell on this PC; deploy from PowerShell.
2. On a real phone, install APK 1.1.2 over 1.1.1 from the Update bar and look at: the Moon page (new Earth shader: watch the frame rate while the Earth fills the screen during launch), the builder palette and outline at phone width.
3. Click through: import an `.ork`, read the "standard parts" line, use "Make it the standard size", undo.
4. Review the diff and commit when ready. Nothing from these sessions is committed.
5. Real thrust curves for 13, 24, 54 and 75 mm motors (`node scripts/fetch-data.mjs` needs the network); then add mounts for 13 and 75 mm.
6. Try a real OpenRocket file that uses database parts to confirm the `<preset>` reading and writing.
Addendum, same evening (18:30; typecheck, strict check, app tests, physics tests and build pass). A second review of the hour's changes found: the launch zoom factor lasted one frame (now its own state, `launchZoom`); an unchanged privacy answer was still re-sent to the account and could overwrite a withdrawal made elsewhere (now skipped in `src/cloud/session.ts`, pinned by `src/cloud/session.consent.test.ts`); a fly-in roll edge case; update checks locking out after the clock is set back. Left for a decision: closing the privacy dialog with Escape when the stored answer is for an OLDER wording carries an earlier opt-in forward under the new wording (`closeUnchanged` in `src/cloud/consent.ts`); `CONSENT_VERSION` is 1 today, so it cannot happen yet.

Addendum 2, same evening (18:33; typecheck, strict check, 2474 app tests in 128 files and build pass). A read-only security review of the unapplied account-deletion work found no fault in `supabase/migrations/0005_delete_account.sql` (search path pinned, only `auth.uid()` can be deleted, anon revoked, every user table cascades). Fixed in the client:
- `deleteAccount()` (`src/auth/client.ts`): a rate limit, server error or lapsed sign-in was reported as "already deleted" and signed the user out of a live account; only 403, 404 or `user_not_found` now count. The Storage clean-up could loop for ever if a remove silently removed nothing, and passed folder entries to `remove`; both guarded. Local clean-up also removes `sfb.import.corrections*` and leftover `sb-*` keys.
- Delete dialog (`src/auth/gate.ts`): typing during a deletion re-enabled the button, allowing a second concurrent delete; the field is now disabled and the handlers check the busy flag.
Left for a decision (not changed):
- Usage counting starts before any answer: `logUsage('open')` runs at boot, before the privacy dialog, and guests are never shown the dialog unprompted. An existing test pins that Escape on the first dialog leaves the usage switch as it was (on).
- A file uploaded by a queued sync between the Storage clean-up and the account delete would be orphaned; stopping sync first would close it.
- On the live database, check that nothing references `auth.users` without ON DELETE CASCADE before applying 0005: `select conname from pg_constraint where confrelid = 'auth.users'::regclass;`

Addendum 3, same evening (18:40). A follow-up review of the auth fixes led to: only 404 or `user_not_found` count as "already deleted" (a bare 403 is also sent for a damaged token or a banned account); a lapsed sign-in (400, 401, 403, refresh-token errors) says to sign in again; the Storage clean-up allows one repeat of the same page after a 400 ms wait before giving up; Tab stays in the delete dialog while everything is disabled and focus returns to the field after a failure; the privacy answer is compared with the one the dialog was opened with. Tests for all of these are in `src/auth/client.delete.test.ts`, `src/auth/gate.test.ts` and `src/cloud/session.consent.test.ts`.

Addendum 4, same night (22:30; typecheck, strict check, 4001 app tests in 140 files, 303 physics tests and build pass). About 20 agents in parallel, each owning its own files.
- Usage counting now waits for a privacy answer (`hasPrivacyAnswer` in `src/cloud/usage.ts`): nothing is sent and no install id is made before the Data & privacy dialog is answered; a first-time Escape or Back counts as "No thanks" and turns counting off; guests are not counted unless they open the dialog and choose it. `privacy.html`, `docs/STORE-LISTING.md` and `docs/MOBILE-RELEASE.md` say so. This reverses an earlier design choice (a test pinned the old behaviour and was rewritten).
- Catalogue: 81 -> 193 parts. `src/builder/parts.ts` holds 128; `src/builder/catalog/noseTransition.ts` (22), `tubes.ts` (23) and `fins.ts` (20) are joined on in `PART_PRESETS`. New: high-power sizes (57, 78.7, 102.1 mm), couplers, decouplers, engine blocks, rail buttons, a dual-deploy drogue and main, more motors. The built-in motor data has only 19 motors and none at 13 mm or 75 mm.
- Builder navigation:
  - Palette (`src/builder/paletteNav.ts`, `src/app/builderUi.ts`): "Fits my rocket" toggle with a count of hidden parts, size chips, groups by width, recently used row, counts on tabs, clear-filters empty state, arrow-key navigation.
  - Build guide strip (`src/builder/nextStep.ts`, `src/app/builderGuide.ts`): the next step in plain words, using the flaw report's own thresholds (stability 1 to 3, thrust-to-weight 5).
  - Outline view (`src/builder/outline.ts`, `src/app/builderOutline.ts`): a keyboard tree of the rocket by stage with widths, masses and "things to check"; switched with List | Outline in the right panel.
  - "Start from a rocket" (`src/builder/templates.ts`): seven starter designs, each proven to fly in the app's simulation; loaded through `onLoadTemplate`, which keeps undo.
  - Seen in the browser at phone width: guide, palette tabs, toggle, chips and cards render; two layout fixes made (guide dots under the account badge; parts drawer too short). Not seen: desktop width, the outline view, the template dialog.
- Graphics:
  - Part thumbnails redrawn (`src/builder/partThumb.ts`): duplicate pictures within a category fell from 55 of 193 to 5.
  - Mission launch complex rebuilt (`src/render/launchComplex.ts`): lattice tower, mount and flame trench, four lightning masts, tanks; 10 draw calls. Not seen in the browser.
  - Exhaust trail (`src/render/exhaustTrail.ts`): fades with altitude to 80 km, solid vs liquid, thinning instead of truncation; `missionView.ts` passes `isSolid`. Not seen in the browser.
  - Model-rocket flight effects (`src/render/effects.ts`): softer flame with ignition flare, tracking smoke, ejection puff, inflating canopy, streamer ribbon. Only the streamer flag is wired from `src/app/main.ts`; tracking smoke, the ejection puff and touchdown dust need cue arguments the app does not pass yet. Not seen in the browser.
  - Vikram and Pragyan model (`src/landing/vikram.ts`): seen in the browser in the descent view.
  - `src/landing/bodies.ts` (Earth with clouds, night lights and glint; star field; sun glare) is written and tested but NOT wired in: it uses a custom shader that should be watched compiling. Wiring: `const earth = createEarth(RE * KM); loadTexture('earth_atmos_2048.jpg', (t) => earth.setMap(t)); const earthMesh = earth.surface; cScene.add(earth.group);` then `earth.update({ sunDir: cTmp, rotationY: earthMesh.rotation.y, timeS: cruiseT })` after the sun position is set in `placeCruise`; `createStarfield(4e6)` in place of `starField(4e6)`; `createSunGlare()` updated every cruise frame with `(cTmp, cCamera.position, 3e6, RE * KM)`.
- Parts page (`parts.html`, `src/gallery/catalogue.ts`): a searchable catalogue above the 3D designs, with links such as `parts.html#part=<id>`. Seen in the browser at phone width.
- Standard size names for 12 more tube sizes (`src/builder/presetMatch.ts`).
- Moon hand-off fly-in now runs on the wall clock: with frame time capped at 0.1 s it dragged at low frame rates (the preview pane was giving 6 fps). Seen completing in the browser.

Addendum 5, 2026-11-30 (17:20; typecheck, strict check, 4064 app tests in 142 files, 303 physics tests pass). Seen in the browser at 1280 px unless noted.
- Moon page: `src/landing/bodies.ts` is wired into `src/landing/main.ts` (Earth with clouds, night lights and glint; star field in both views; sun glare). Compiles with no console errors; seen from the pad, during the climb and from orbit. After a review: no `pow()` of a negative base in the shader; night-light noise only runs on the night side and clouds use 4 octaves; the globe is scaled to sit 0.6 km under the pad so the launch ground is never inside it; the glare is depth-tested (it was drawn over the Moon and the rocket); the stars follow the camera (they were clipped by the far plane when zoomed out past 2 million km).
- Model-rocket flight effects are now driven by flight events (`src/app/flightCues.ts`, used in `placeRocket` and `updateLandingDust` in `src/app/main.ts`): tracking smoke after burnout, ejection puff, touchdown dust. Seen: flame, tracking smoke, parachute, landing. The dust itself was not caught in a screenshot.
- Motors: nine real AeroTech curves (G64W, H148R, H242T, H669N, H999N, I59WN, I357T, I1299N, J570W) taken from the OpenRocket example files, in `src/ork/motorsExtra.ts`, joined in `CERTIFIED_MOTORS`. None at 13, 24, 54 or 75 mm: no local data.
- Builder fixes from a review: one Delete press in the outline could delete two parts, and type-ahead letters fired shortcuts (tree keys now stop there; the window handler ignores keys from the tree); focus kept after Alt+Up, size chips, recent chips, "Show them" and "Clear filters"; Tab trapped in the Files and Challenges dialogs; selecting an outline row no longer scrolls the tree away; "Fits my rocket" no longer hides fin sets of another nominal width (they are resized to the tube) or nearly everything on an empty rocket; outline and guide use the same 1.2 mm joint tolerance; the guide skips its thrust step when more than one mount has a motor; outline rows are 40 px high in the phone layout; a part is recorded as recently used only when it was placed.
- Builder layout: the header stats were cut off at 1280 px once "Start from a rocket" and "Guide" joined the row (tighter header below 1500 and 1360 px); the guide strip follows the panels down between 761 and 940 px; short phones hide the recent row (and under 520 px the size chips) so the parts list keeps its height; starter-rocket descriptions are in ordinary case. Seen: outline view, starter dialog, loading the high-power rocket with its confirmation.
- The pre-flight warning for a short rail is now titled "Slow off the rail" when thrust-to-weight is fine (it said "Low thrust-to-weight" at 12 to 1).
- Mission mode (LVM3) seen from liftoff to 69 km: launch, plumes, exhaust trail, no console errors.
- Version 1.1.2. The APK and its GitHub release are recorded in the line below this entry once done.
- Released: `release/astra-1.1.2.apk` (signed, 10.0 MB) is published as GitHub release `v1.1.2` on `panridhima07/SpaceSim`. On the emulator it installed over 1.1.1 (same key, version code 10102) and started. Installed apps offer it from the Update bar at their next check (at most 6 hours apart). The website was deployed afterwards the same day (Next steps 1).

Paused 2026-11-30 17:55 (typecheck and 4065 app tests pass; NOT built into an APK or deployed).
- Done, untested on a phone: Android Back no longer leaves the app from the flight screen. `src/app/main.ts` keeps a list of screens visited (`navStack`, `goBack`), registered through `setBackFallback` in `src/app/native.ts` and the new optional `onBack` callbacks of the builder and mission screens. Back now: closes anything open, ends hand flying, resets a flight in progress, then returns to the previous screen; on the first screen it says "Press Back again to leave the app" and a second press within 2.5 s leaves.
- Open: "I can't control every rocket I build or all the demo rockets" (reported from the phone). A sim experiment hand-flew the sample, all seven starter rockets and RH-200: every one lifts off, turns 38 degrees in a second in boost and coast, stages and opens its chute. So the physics is fine and the fault is in the phone UI or the path to hand flying, which has not been examined yet: check `src/app/ui.ts` (the `FLY` HUD button and `Fly manually`), `src/app/flightDeck.ts` on a 360x640 touch screen, whether the builder offers hand flying on a phone, and mission mode's "Fly it yourself". Ask which rocket and which screen if it cannot be reproduced.
- Next: reproduce on the emulator, fix, then ship as 1.1.3 (`npm version patch --no-git-tag-version`, `npm run deploy` from PowerShell for the web bundle; a new APK only if wanted).

2026-12-01 02:10 (typecheck and 4065 app tests pass; NOT deployed, no new APK). Hand control on a phone, after the report "I can't control the moon landing rocket and other test rockets":
- Moon page (`landing.html`, `src/landing/main.ts`): at phone width the control bar was one swipeable row about 1,070 px wide, so Next burn, Spacecraft and, in the descent, Autopilot and Controls sat off the right edge with nothing to show it. It now wraps into rows (3 rows at 375 px, every button on screen). New "Fly the landing" button jumps straight to the powered descent, the part flown by hand. Seen at 375x812: the journey bar, and after "Fly the landing" the flight deck with its steering, hold and engine buttons enabled. The lander's chip says "Locked · deorbit burn" while control is refused.
- Mission mode "Fly it yourself" (`src/app/pilotControls.ts`): on the pad every arrow is greyed out until release; the chip now counts down ("Liftoff in 4 s"). Checked at phone size that LVM3 and PSLV release and unlock the arrows; Falcon 9 was only seen on the pad.
- By design and unchanged: the Moon page's launch and coast are a replay, not hand-flown. The LVM3 launch can be flown by hand in mission mode.
- Still to do: build and ship (web deploy from PowerShell; APK optional), then try Back and these controls on a real phone.
- Shipped 2026-12-01 02:25 as 1.1.3: website deployed (build 20261130204028, manifest live) and `release/astra-1.1.3.apk` published as GitHub release `v1.1.3`. On the emulator it installed over 1.1.2; Back went builder to pad, one press on the pad kept the app, a double press left it. The "Press Back again" toast was not seen in the screenshot taken a second later: check it on a phone. The sign-in card still says "We count app use anonymously", which no longer matches the privacy change.

2026-12-13 00:55 (typecheck and 4113 app tests in 146 files pass, 1 skipped; nothing committed, NOT deployed, 1.1.4 NOT published as a GitHub release). Player aids in mission mode, version 1.1.4:
- Orbit timers: `src/mission/orbitTimes.ts` (Kepler) fills `timeToApoapsisS` / `timeToPeriapsisS` in `src/mission/snapshot.ts`; shown as "in ..." under Apoapsis and Periapsis in `src/app/missionUi.ts`, hidden while the apoapsis is not ahead or the periapsis is below ground.
- Stages panel: `src/mission/stageDeltaV.ts` (`stageBudget`, parallel boosters, vacuum and sea-level delta-v) and `src/app/stageList.ts`, mounted in the right column of `missionUi.ts`. Pad totals: LVM3 12,368 m/s, Falcon 9 9,954 m/s, PSLV 10,392 m/s. `src/app/stageList.test.ts` was never written.
- "Fly it yourself": attitude ball (`src/app/navball.ts`, `navballMath.ts`), Retrograde hold (button and key `h`, `src/mission/pilot.ts`, `src/app/pilotControls.ts`).
- Time warp slows itself (`src/app/warpGuard.ts`, used in `src/app/manualFlight.ts`). Tested in unit tests only; not seen in a browser or on the phone.
- Seen in the browser at 1024 px (LVM3): Stages panel, time lines, attitude ball. Not checked at phone width. The pad gating of the time lines was not re-viewed after the fix.
- `release/astra-1.1.4.apk` (signed) is installed on the Samsung SM-M566B over USB (versionName 1.1.4, app started). A debug build cannot install over it (different key): use `node scripts/android-release.mjs apk` and `adb install -r`.
- Not done: quicksave (needs `snapshot()/restore()` on the Sim in `src/physics/sim.ts` and `src/types.ts`), map trajectory line in builder flight, manoeuvre planning, guided first flight.
- Antigravity physics task: brief in `docs/antigravity/TASK-04-PHYSICS-DEPTH.txt`, four suggestion lists in `docs/antigravity/suggestions/` (only two were read here; the brief tells Antigravity to verify each). Worktree `.claude/worktrees/ag` on branch `ag-work`, level with `app` at 1277517. NOT started: `agy` stops at its first-run colour screen and needs Enter typed by the user (`agy --mode auto -i` from the worktree). Headless `agy --print` cannot read files. Review `ag-work` commits and `docs/AG_PROGRESS.md` before merging anything.
- Next: 1. try the new aids on the phone (stage panel and ball at phone width, warp slowing); 2. write `src/app/stageList.test.ts`; 3. when asked: commit, `npm run deploy` from PowerShell, publish `v1.1.4`; 4. start Antigravity on TASK-04.

2026-12-13 01:35 (typecheck and 4133 app tests in 147 files pass, 1 skipped; nothing committed, NOT deployed, no new APK: the phone still has the 1.1.4 built before this entry).
- `src/app/stageList.test.ts` written (20 tests).
- Seen in the browser at 375x812: Stages panel (LVM3, pad and after booster burnout), "in ..." under Apoapsis in flight and blank on the pad, attitude ball with Airflow and Retrograde in "Fly it yourself", no sideways overflow. Warp guard seen in the builder's hand flying (sample rocket held at x2, chip "Warp limited: engine burning"); it is not part of mission mode, which has its own warp buttons.
- Changed after that check: the Stages panel now sits above Vehicle Health (`src/app/missionUi.ts`); on a phone it was below the health bars inside a 255 px scroll area. This is not in the installed APK.
- Next: 1. when asked: commit, rebuild the APK (`node scripts/android-release.mjs apk`), `npm run deploy` from PowerShell, publish `v1.1.4`; 2. start Antigravity on TASK-04 (needs Enter in its terminal); 3. quicksave, map trajectory line, manoeuvre planning, guided first flight.
- 2026-12-13 01:56: 1.1.4 rebuilt with the Stages panel move and installed on the Samsung SM-M566B over USB (versionName 1.1.4, app started). Still not committed, deployed or published.

2026-12-13 16:15 (typecheck clean; 4256 app tests in 156 files passed before two small later edits to `src/mission/objectives.ts`, after which typecheck and the objectives and missionUi tests were rerun and pass; NOT committed, NOT deployed, not in the APK on the phone). Website deploy skipped at the user's request: the Vercel CLI on this PC is not signed in as `panridhima07`. More player aids in mission mode:
- Predicted path: `src/render/predictPath.ts`, drawn in `src/app/missionView.ts` as a cyan line (`mission-predicted-path`) with apoapsis and periapsis markers, recomputed every 0.5 s of flight. Seen in the Earth view mid-flight: the arc ends at the impact ring.
- Burn planner: `src/mission/manoeuvre.ts` (`planBurns`, `hohmannDv`) and `src/app/burnPlanner.ts`; panel between Stages and Vehicle Health, with delta-v, time and "enough fuel" / "short by". Seen with LVM3.
- Flight coach while hand-flying: `src/mission/coach.ts` (rules), `src/app/pilotCoach.ts` (strip, closable, `localStorage` key `astra.missionCoach`), mounted in `src/app/pilotControls.ts`. `src/mission/coachFlight.test.ts` flies all three missions on autopilot: each runs climb, gravity turn, thickest air, raise apoapsis, circularise, orbit with no flicker. Seen at 375 px on the pad only.
- Save point while hand-flying: `checkpoint()` / `restore()` on `PilotedFlight` in `src/mission/pilot.ts`, by replaying the logged inputs from liftoff (the physics object cannot be copied from outside `rocket-physics`); "Save point" and "Load save" buttons; a flight that ends with a save waits for Load or Close. Load costs about 0.5 s per 100 s of flight, on the main thread. Buttons seen at 375 px; saving and loading NOT tried in a browser (the hidden preview pane barely advances a live flight).
- Objectives with a 0 to 3 star rating: `src/mission/objectives.ts`, `src/app/objectivesPanel.ts`, first panel in the right column. Seen: all six done, 3 stars at the end of the LVM3 replay.
- Review fixes: the time to apoapsis is blank once the high point of a ground-hitting path has passed (it showed a full revolution, 59 min); the thickest-air objective reads every recorded sample (it was missed at 100x).
- Antigravity (`ag-work` in `.claude/worktrees/ag`) had nine local commits on TASK-04 at 02:10 and was on step 2 of 4; not reviewed, not merged.
- Next: 1. try save and load, the coach through a whole flight and the new panels on a phone or a visible browser; 2. when asked: commit, rebuild the APK, publish; 3. ideas not started: a loading note while a save replays, hyperbolic predicted paths, target-orbit ghost line in the Earth view, a first-flight tutorial for the builder, review and merge of `ag-work`.

2026-12-13 16:30, version 1.1.5 (typecheck clean; 4302 app tests in 160 files passed, then two small edits to `src/app/missionView.ts` after which typecheck and the render, missionView and missionUi tests were rerun and pass). Committed on `app`, NOT pushed, NOT deployed.
- Predicted path: labels "Ap 238 km" / "Pe ..." / "Impact" beside the markers (`src/render/pathLabel.ts`), fed from the telemetry's own apoapsis and periapsis so label and panel agree; escape paths are drawn (`escapes` on `PredictedPath`). Labels seen in the Earth view; an escape path was not seen.
- Save point: `restoreAsync` on `PilotedFlight` replays in 12 ms slices with "Loading save... N%", abortable; the control log is stored in linked 4096-step segments, so a save costs the same however long the flight. Measured about 170 ms per 100 s of flight. Still NOT tried in a browser.
- Flight summary card at the end of a flight (`src/app/flightSummary.ts`, `src/mission/flightStats.ts`): stars, objectives, flight time, highest altitude, top speed, peak pressure, peak g, downrange, final orbit. Seen for the LVM3 replay.
- Best stars per mission on this device (`src/mission/progressStore.ts`, `localStorage` key `astra.missionStars`), shown as "Best: N of 3 stars" in Objectives. Only a hand-flown flight earns them (`applyMissionRecord(record, true)` from `endPilot` in `src/app/main.ts`). The "New best" path was not seen in a browser.
- Next: 1. on the phone: hand-fly to orbit with the coach, save, crash, load, check the summary and "Best" line; 2. when asked: push `app`, publish `v1.1.5`, deploy the website (needs `vercel login` as `panridhima07`); 3. review `ag-work`.
