# CLAUDE.md — Sheep Happens

Future sessions must follow every [MY REQUIREMENT] and every [DECISION] below. Do not change a
[DECISION] without asking the user first.

## 1. Purpose
A 2D physics destruction sandbox for Android browsers (Firefox for Android first, Chrome second),
landscape, mid-range phone. [MY REQUIREMENT] "The only purpose of this game is to let me blow off
steam by destroying and corrupting a small world." No win condition, no player death, no menus
beyond a pause panel.

## 2. Requirements and constraints (from the original spec)
- [MY REQUIREMENT] "Every decision must serve: immediate fun, zero frustration, no bugs, smooth frame rate. When in doubt, cut scope rather than ship something janky."
- [MY REQUIREMENT] Stack is fixed: TypeScript strict + noUncheckedIndexedAccess; Rapier 2D via `@dimforge/rapier2d-compat`; Canvas 2D; "No other runtime dependencies"; esbuild; Vitest (unit); Playwright on Chromium AND Firefox.
- [MY REQUIREMENT] Output in `dist/`: index.html (all JS inlined), manifest.webmanifest, sw.js (offline cache), an icon.
- [MY REQUIREMENT] Data-driven tables for materials, effects, interactions, tools, creatures: "adding content = editing a table".
- [MY REQUIREMENT] Fixed physics timestep 60 Hz with accumulator; max 4 substeps per frame, then drop the remaining time. Effects tick at 10 Hz.
- [MY REQUIREMENT] Hot loop: no per-frame allocations (pools), spatial hash for proximity, no DOM work per frame. Seeded RNG per world.
- [MY REQUIREMENT] Effects: six independent intensities 0–1 (fire, fungus, acid, wet, frozen, electrified). "Never enumerate combinations"; combinations come from independent effects plus the interaction table. Physics multipliers are recomputed only when a threshold is crossed. Fire engulfs a wooden hut in roughly 5–15 s.
- [MY REQUIREMENT] Destruction: convex fracture into 2–5 pieces, pieces inherit velocity and effects; tiny pieces become visual-only debris; hard body cap (start 350, adaptive); near the cap, despawn oldest small debris "with a fade, never a pop"; CCD on projectiles and small fast pieces.
- [MY REQUIREMENT] Creatures are "goofy, never gory": never blood, never dismemberment. Population cap 15.
- [MY REQUIREMENT] Controls: left third = floating joystick; big jump button bottom-right; rest = tool action area; Pointer Events; multi-touch (move + aim at the same time) must work; prevent all browser gestures.
- [MY REQUIREMENT] Performance: 60 fps target, never below 30 fps in heavy chaos. Adaptive quality degrades in this order: particles → fragments per break → body cap → render resolution scale (min 0.6). Measure with Playwright Chromium + CDP throttling ×4, 60 s heavy chaos, p50/p95/p99 in REPORT.md; target p95 ≤ 25 ms.
- [MY REQUIREMENT] Bug prevention: unit tests, browser tests on Chromium AND Firefox with screenshots that are actually inspected, a soak test (3 seeds × 10 simulated minutes), guards (clamping, NaN removal, pause on hidden tab without simulating elapsed time, resize/rotation). "If the Firefox test browser cannot be downloaded … say so clearly in REPORT.md; never skip it silently."
- [MY REQUIREMENT] Work milestone by milestone; "run the full test suite and fix every failure before moving on"; commit after each milestone.
- [MY REQUIREMENT] Out of scope: liquid simulation, destructible ground, player death, levels, saving, multiplayer, ads, "any network request at runtime".
- [MY REQUIREMENT] Deployment: GitHub Actions on push to main → build, run all tests, deploy dist/ to GitHub Pages. PWA installable from Firefox.
- [MY REQUIREMENT] (this session) No optional work when the token budget is tight: "don't worry with optional things".
- Full spec details (materials list, effect lifecycles, interaction rules, tools, deaths, juice, audio list) are implemented as described in REPORT.md and the data tables in `src/data/`.

## 3. Design decisions to keep
- [DECISION] Simulation (`src/game.ts`) never touches the DOM, so it runs headless in Vitest/soak tests.
- [DECISION] Fracture strength is a velocity change (m/s) per material, so it's scale-independent.
- [DECISION] Breaking is gated by real momentum change: `J = min(solver impulse, Δp(a) + Δp(b))`. Stops spurious breaks from resting/side-contact solver jitter.
- [DECISION] The player never breaks things by walking or landing on them, so you can stand on crates.
- [DECISION] Explosions/hammer use explicit damage values (`DMG = 38*power`, hammer 17) instead of contact forces.
- [DECISION] Rapier `numSolverIterations = 2` (`SOLVER_ITERATIONS`): ~25% cheaper physics, still stable. Trajectory prediction integrates the same number of substeps (`RAPIER_SUBSTEPS`); keep them equal.
- [DECISION] Substep cap drops 4 → 3 → 2 when the frame-time EMA exceeds 21/30 ms: brief slow motion instead of a frame-time spiral.
- [DECISION] Fire has an ignition threshold (`igniteAt 0.15`, cools below it) so the hut engulfs in ~8 s.
- [DECISION] Fungus zones/patches/spreading only seed spores up to `SPORE_CAP = 0.35`; growth then goes through its stages on its own. Rot fragments restart at 0. This keeps the overgrown/mushroom stage visible.
- [DECISION] wet+frozen refreeze applies only when frozen ≥ 0.3 and not burning, so meltwater from a fire doesn't refreeze.
- [DECISION] Creatures: hover spring + uprighting torque; creatures don't collide with each other; the ragdoll is mirrored when turning so the head leads; limp/death applies a "flop" impulse so corpses never stay standing.
- [DECISION] Telekinesis is a velocity-servo spring on the body, not a Rapier joint: more stable for fast fingers.
- [DECISION] Ice statue (frozen death) is an `ice` object; it shatters into ice cubes, and statues/cubes melt away.
- [DECISION] Defaults lowered for performance: particle pool 1100, creature target 9 (cap stays 15), max DPR 1.75, 10 audio voices; quality ladder body cap down to 160.
- [DECISION] Reinforcement creatures spawn only if there is room under the body cap (never pop debris for them).
- [DECISION] Fullscreen/audio unlock also runs on pointerup/touchend/click (pointerdown is not a user activation on touch).
- [DECISION] Combo pop-ups use a key and update in place (no overlapping text).
- [DECISION] Local Firefox tests use the installed Firefox via `channel: 'moz-firefox'` (Playwright's bundled Firefox fails here with a SxS "mozglue" error); CI uses bundled Firefox.
- [DECISION] Perf test also runs a GPU-raster mode (Windows D3D11 flags), because default headless uses SwiftShader software raster, unlike a phone.
- [DECISION] `window.__sheep` test API ships in the build (needed by the browser tests).

## 4. Tech stack and architecture
- `src/main.ts` — App: rAF loop, FixedLoop, quality, resize/rotation, visibility pause, fullscreen, wiring.
- `src/game.ts` — Game: Rapier world, objects, fracture, explosions, tools, zones, decals, 10 Hz effect system, guards, cleanup.
- `src/core/` — config constants, loop (accumulator), rng (mulberry32), math, pool, spatialHash.
- `src/data/` — tables: materials, effects (tuning), interactions (pairwise rules), tools + potions, creatures.
- `src/effects/` — EffectState + pure `tickEffects`, `addEffect`, multipliers, threshold keys.
- `src/fracture/geometry.ts` — pure convex geometry (clip, split, fracture, hull).
- `src/entities/` — types, terrain (seeded), structures, player, jump logic, creatures (ragdolls, AI, deaths).
- `src/tools/trajectory.ts`; `src/input/` (gestures = pure zone mapping, pointers = Pointer Events).
- `src/render/` — renderer (cached sky/hills/ground tiles, objects, effects, batched particles, UI), camera, colors, drawCreature, drawPlayer.
- `src/fx/` — particles (SoA pool), juice (shake, popups, combos, chaos meter, sound queue).
- `src/audio/synth.ts` — Web Audio synthesis. `src/ui/hud.ts` — DOM HUD built once. `src/diagnostics/` — overlay, quality ladder.
- `src/debug/` — testApi (`window.__sheep`), chaosBot (seeded bot for soak/perf).
- `build.mjs` (esbuild, inlines JS/CSS, writes manifest, sw.js, PNG icons), `serve.mjs` (static server on 4173).
- `tests/unit` (Vitest), `tests/e2e` (Playwright), `tests/soak` (Vitest, own config), `tests/perf` (Playwright perf project).

## 5. Run, build, test
Node is not on PATH in Git Bash here: prefix `export PATH="/c/Program Files/nodejs:$PATH"`.
- `npm run build` → dist/. `node serve.mjs` → http://localhost:4173 (`?seed=N`, `?manual=1`).
- `npm test` = typecheck + unit + build + e2e (Chromium + Firefox).
- `npm run test:soak` (SOAK_MINUTES env), `npm run test:perf` (PERF_SECONDS, PERF_DPRS, PERF_MODES=gpu,swiftshader, PERF_SCENARIO=heavy|typical, PERF_THROTTLE).
- Scratch experiments: `SCRATCH=1 npx vitest run` runs `tests/scratch/` (gitignored).
- Deploy: push to `main` of github.com/Livletown/sheep-happens → Actions → https://livletown.github.io/sheep-happens/.
- Git push needs `http.sslBackend=schannel` (set in this repo's local config). gh CLI is at "C:\Program Files\GitHub CLI\gh.exe".

## 6. Conventions
- Units: metres, seconds, kg, y up. Effect ids are numeric constants (FIRE=0…ELEC=5), not const enums.
- New content goes into the `src/data/` tables, not into special cases.
- No allocations in per-frame paths: reuse scratch vectors (`body.translation(SCRATCH)`), no closures per object per frame.
- Every new feature gets a unit test and, if visible, a browser test with a screenshot that is actually inspected.
- Tests must pass in both Chromium and Firefox before committing. Commit messages end with the Co-Authored-By line.
- Tests place objects on flat ground (x ≈ 3–12 is flat; raised ledges elsewhere can block creatures).

## 7. Current status
- M1–M6 done and committed; CI green; the game is live on GitHub Pages.
- Tests: 127 unit, 27 e2e × 2 browsers, soak 3 × 10 min + body-cap stress: all passing.
- **Unmet:** perf target p95 ≤ 25 ms at ×4 throttling. Measured heavy chaos ×4 GPU raster: p95 50–67 ms, ~30–37 fps (details in REPORT.md). Unthrottled: 58 fps.
- Known limitations: creatures can't climb raised ledges; real-device feel, Android fullscreen/orientation lock, PWA install, offline play and audio by ear are not verified.
- No known open bugs.

## 8. Open questions / [UNSURE]
- [UNSURE] Real phone frame rate: never measured on a device.
- [UNSURE] Whether reaching the perf target needs physics in a Web Worker or a lower physics rate (both outside the spec; ask the user before doing either).
- [UNSURE] Whether `CLAUDE.md`/the latest test fix should get their own milestone-style commit; the user hasn't said.
