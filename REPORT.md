# The Mushroomer (formerly Sheep Happens): build report

## Update 2026-11-28: the mushroom wizard (branch feature/mushroom-wizard)

| Area | What changed |
|---|---|
| Bugs | **Invisible/misplaced ground after "Reset world"**: the renderer kept the old world's cached ground tiles; it now drops them when the world changes (browser test checks sky/ground pixels around the real surface after a reset). **Falling heads**: Rapier's revolute limits were never applied (ignored by `JointData`, offset by `setLimits`), so heads hung or spun around the neck; replaced by custom soft joint limits + a head-hold controller (unit test: heads stay within 0.3 rad standing, walking and turning, both facings). |
| Player | Scruffy woodland wizard: patched robe, wild beard with a twig, floppy crumpled hat with a mushroom, a bird nest and a bird (it flies off on explosions, comes back), staff crowned with glowing mushrooms (telekinesis comes from it). Every tool and weapon is drawn in his hand. |
| Fungi | Six species (data table): mérule, cordyceps, vesse-de-loup, armillaire, coprin, amadouvier. Different growth rates per material, spread, physics, looks on objects/creatures/ground, maturity (rot to rotten wood, spore spires, balloon burst, ink, falling tinder brackets), creature fates (crust statue, zombie → husk with a stalk, balloon, rooted, ink puddle, tinder). Species fight each other for the same host. |
| Conservation | Charcoal smoulders to ash; ash lies on the ground and greens the grass; ash + water → soap foam; acid + ash → fizz; ice → water; acid dissolve → slurry (+ hydrogen from metal, which explodes near fire/sparks/laser); rot → rotwood → litter + humus; ink; debris, wool, feathers, confetti, casings settle as litter; explosions blow ash and litter outwards. |
| Ground | Can't be dug, but keeps everything: craters, scorch, embers (grass fires spread), ash, puddles, ice sheets (slippery), ink, acid etching, mycelium with mushrooms, morels after fires, soap foam, fulgurite glass from lightning and lasers, rubble and litter. |
| Weapons | Sword (slices objects along the blade, metal clangs, shears sheep), pistol, AK-47 (full auto, recoil, brass casings), rocket launcher, laser pistol (heats, melts ice, reflects off glass/ice/metal, up to 4 bounces). Shooting flying bombs/potions sets them off. |
| Police | Wanted stars from crime (explosions, breaks, deaths, hurting cops); cops walk in from the nearest edge: baton (short daze), pistols from 2 stars, tasers from 3; they get zombified, burnt, frozen like everyone; they leave when you lie low. Never kills the player. |
| Surprises | Morels after fires, soap foam, hydrogen FOOM, laser mirrors, sheep shearing, balloon creatures, zombie summit disease, rhizomorph ropes that yank things back, grass fires, the hat bird, shell-casing litter, fulgurite. |

Tests at this update: typecheck clean; **167 unit tests**, **33 browser tests × Chromium + Firefox = 66**, soak 3 seeds × 10 simulated minutes + body-cap stress: all pass (0 NaN, heap flat ~23–24 MB). Soak cost per step: 0.93–1.07 ms (was 0.53–0.65 ms; the bot now does much more). The ×4-throttled perf test was not re-run for this update.

## What was built

A 2D physics destruction sandbox for phone browsers, landscape, built to the spec in milestones
M1–M6 (one commit per milestone).

| Area | What exists |
|---|---|
| Stack | TypeScript (strict + `noUncheckedIndexedAccess`), Rapier 2D (`@dimforge/rapier2d-compat`, WASM inlined), Canvas 2D, esbuild. No other runtime dependencies. `dist/` = `index.html` (all JS + CSS inlined, ~3.4 MB, mostly the Rapier WASM), `manifest.webmanifest`, `sw.js`, two PNG icons (generated at build time). |
| Loop | Fixed 60 Hz physics with an accumulator, max 4 substeps per frame, the rest dropped. Under sustained load the cap drops to 3, then 2 (brief slow motion instead of a frame-time spiral). Effects tick at 10 Hz. Pauses when the tab is hidden; never catches up on return. |
| World | Seeded: ~100 m arena (about 4 screens wide), smooth hills, two raised ledges, invisible walls, kill plane. 5–8 structures per seed: wooden huts, stone tower, glass greenhouse, metal shed, metal fence, hay pile, crate stacks, TNT stacks, plus scattered crates and barrels. Structures spawn settled and asleep. "Reset world" uses a new seed. |
| Materials | Data table: wood, stone, metal, glass, hay, TNT, flesh, plus ice (statues/cubes) and mushroom (fungus deaths). |
| Effects | Fire, fungus, acid, wet, frozen and electrified as independent 0–1 intensities. A data-driven pairwise interaction table holds all 8 required rules, plus fire→TNT and electricity→hay. Physics multipliers are recomputed only on threshold crossings. Spreading uses Rapier contact pairs plus a spatial-hash heat radius; the electric flood fill is bounded (80 nodes per tick). |
| Destruction | Convex slicing into 2–5 pieces through the impact area. Pieces inherit velocity and effects; tiny pieces become fading debris particles. Body cap 350, adaptive, with the oldest small debris faded out first. Explosions push with clamped falloff, break, ignite, chain TNT, shake, flash and hit-stop. CCD on projectiles and small pieces. |
| Player | Rotation-locked capsule, run, jump with 0.1 s coyote time and 0.1 s buffering, air control, variable jump height. Pushed by explosions, invulnerable; when set on fire runs faster with flames on the head. |
| Tools | Bomb (dotted trajectory arc, 1.5 s fuse, bouncy, 0.4 s cooldown); 6 potions (2 m / 4 s zones); sledgehammer (tap to swing, weighty hit-stop + shake); telekinesis (grab, drag, fling with clamped finger velocity). |
| Creatures | Villager, sheep, chicken, cow as articulated ragdolls (4–6 bodies, revolute joints with limits). Hover spring, uprighting torque, walking forces, leg/arm motors; the ragdoll mirrors when turning. Behaviours: wander, sheep flocking, fleeing (explosions, fire, the player after a hit), panic animation with "!" bubble, limp then get back up. Every effect-specific death from the spec. Population cap 15; newcomers walk in from the edges. |
| Juice | Screen shake scaled to impact, 40 ms hit-stop (off when the frame rate is low), pooled particles, combo pop-ups, chaos meter (toggle). |
| Audio | All sounds synthesised with Web Audio: explosion, glass, wood, stone, metal, bleat, cluck, moo, villager waaah, kazoo death toot, sizzle, zap, splash, whoosh, pop, and more. Starts on first touch, voice cap, mute, silent fallback. |
| UI | Floating joystick, jump button, action area; top bar with tools, potion selector and pause. Pause panel: resume, reset world, sound, diagnostics, chaos meter. Fullscreen + landscape lock on first tap; "rotate your phone" overlay in portrait; all browser gestures blocked. |
| Diagnostics | Toggleable overlay: FPS, frame-time graph, body count and other counters, last error (`window.onerror` / `unhandledrejection`), "Copy report" button. |
| PWA | Manifest (`display: fullscreen`, `orientation: landscape`), offline service worker (cache-first, versioned), icons. No network requests at runtime. |
| CI/CD | `.github/workflows/deploy.yml`: on push to `main`, typecheck, unit tests, build, browser tests (Chromium + Firefox), soak test, then deploy `dist/` to GitHub Pages. |

Code size: ~7,700 lines of TypeScript in `src/`, ~2,200 lines of tests.

## Test results (all green at M6)

| Suite | Result |
|---|---|
| Typecheck (`tsc --noEmit`, strict) | clean |
| Unit tests (Vitest) | **127 passed** in 9 files: every effect lifecycle and interaction rule, material multipliers, fracture geometry (2,000 random fractures: convex, area conserved within 1%, no degenerate polygons), trajectory prediction vs real Rapier flight (< 2 cm), gesture mapping, coyote time / jump buffering, loop substep cap, quality ladder order, spawn test (KE < 1e-3 and drift < 1 cm after 2 s, 7 seeds), hut fire engulf time (8.2 s, target 5–15 s), each creature type × each death (forced and via real potion zones), tools, combos, hit-stop rules, pools. |
| Browser tests (Playwright) | **27 tests × 2 browsers = 54 passed** (Chromium + Firefox): zero console errors on load, walk + jump with multi-touch, throw while running, bomb every structure type, each potion, lightning → TNT, hammer a sheep, grab and fling a cow, every creature × every death, audio (all 24 sounds), mute, no-audio fallback, portrait overlay, resize, pause on hidden tab without catch-up, pause panel, combo pop-up, PWA files, no runtime network requests. |
| Soak (headless chaos bot, 3 seeds × 10 simulated min) | **passed**. Checked every simulated second: no NaN/Infinity, bodies ≤ cap and equal to Rapier's count, every collider owned by a live entity, object create/remove counts balance, pools bounded, nothing outside the world, no creature spinning. Per seed ~330 explosions, 600–1,400 breaks, 30–70 creature deaths; 0 NaN removals. JS heap minute 2 → minute 10: 21.3→21.6, 21.6→21.6, 21.8→21.9 MB (stable). 0.53–0.65 ms per step. |
| Body cap stress (240 crates bombed repeatedly) | passed: peaked > 250 bodies, never above 350, old debris faded out. |

Screenshots of every scenario are written to `test-results/screens/<browser>/`. I inspected them
during development: fire, mushrooms, acid shrink, wet tint, ice and icicles, zigzags, skeleton
flash, ice statue, giant mushroom, flopped X-eyed corpses, combo text, portrait overlay.
That review led to fixes: overlapping combo text, floating mushroom caps, dead creatures that
stayed standing, a terrain spike, fungus rotting too fast, and the potion tool selected by default.

## Measured performance

Chromium (Playwright), CDP CPU throttling ×4, 915×412 landscape viewport, 60 s of scripted chaos.
"Heavy" = chaos bot at 2.5× (about 5 tool actions per second: bombs, all potions, hammer,
fling) plus a wave of 18 crates/TNT every 4 s. "Typical" = bot at 1× without waves.

| Scenario | Raster | DPR | avg FPS | frame p50 | frame p95 | frame p99 | CPU work p50 / p95 |
|---|---|---|---|---|---|---|---|
| heavy | GPU (Intel UHD, D3D11) | 1 | 31.7 | 33.3 ms | 66.6 ms | 83.3 ms | 23.7 / 50.8 ms |
| heavy | GPU | 2 | 37.3 | 16.7 ms | 50.1 ms | 83.3 ms | 17.2 / 46.1 ms |
| heavy | SwiftShader (software) | 1 | 23.5 | 33.4 ms | 83.3 ms | 133.3 ms | 19.7 / 44.8 ms |
| typical | GPU | 1 | 39.7 | 16.7 ms | 50.0 ms | 66.7 ms | 16.2 / 45.1 ms |

Unthrottled on the same machine, the heavy scenario runs at 58 fps (work p50 5 ms, p95 9 ms).
JS heap stayed at 13.4 MB before and after each 60 s run. No page errors.

**The target p95 ≤ 25 ms under ×4 throttling was not met** (best p95: 50 ms). What I did about it:
- Solver iterations 4 → 2: −25% physics, still stable (spawn and drift tests pass).
- Breaking gated by real momentum change, which removed spurious breaks.
- Batched particle drawing, one path per object, a lazily rebuilt spatial hash.
- Faster debris cleanup.
- Lower defaults: particles 2400 → 1100, creature population 11 → 9, max DPR 2 → 1.75, voices 14 → 10.
- A deeper quality ladder (body cap down to 160, resolution down to 0.6).
- Adaptive substep cap (4 → 3 → 2 under load: brief slow motion instead of a spiral).

What remains: physics is ~1.5 ms per step (real CPU) at ~120 awake bodies, which is
~6–7 ms per step at ×4. At 60 Hz physics that alone makes 16.7 ms frames impossible in the
heavy scenario. Reaching the target would need physics in a Web Worker or a lower physics rate,
both outside the spec. In practice the game degrades to ~30 fps with brief slow motion under
the heaviest chaos. Real-phone frame rate is **unverified**.

Note on the harness: default headless Chromium rasterises canvas in SwiftShader (software).
A bare page drawing 400 circles already drops to p95 33 ms under ×4 there, while the same page
with the machine's GPU stays at 16.7 ms. Phones rasterise on a GPU, so the GPU rows are the
closer approximation. `npm run test:perf` runs both.

## Firefox

Playwright's bundled Firefox build (firefox-1572) **could not start on this Windows machine**:
"side-by-side configuration is incorrect", assembly `mozglue` not found, even after a forced
reinstall. The Firefox tests therefore ran against the **locally installed Firefox 161** through
Playwright's WebDriver BiDi channel (`moz-firefox`). `playwright.config.ts` picks this
automatically on Windows when Firefox is installed (override with `PW_FIREFOX_CHANNEL`).
On GitHub Actions (Linux) the bundled Playwright Firefox is used. All 27 browser tests pass in
Firefox. Firefox for **Android** itself was not available to test.

## Known limitations

- Performance target missed under ×4 throttling (see above).
- Creatures cannot climb the raised ledges; they turn around.
- The player cannot break things by walking or landing on them (intentional: you can stand on crates).
- Telekinesis uses a velocity-servo spring (stiffer and more stable than a Rapier spring joint for fast fingers), not a literal joint.
- Synthetic pointer events are used in tests for multi-touch (identical code path on both browsers). Real touchscreen hardware, Android fullscreen/orientation lock and "Add to Home screen" were not tested.
- The test API `window.__sheep` ships in the build (harmless; used by the tests).

## Not verified (needs your phone)

Real-device frame rate and feel, touch latency, fullscreen and landscape lock in Firefox for
Android, audio quality (all sounds are synthesised; only checked to play without errors, not by
ear), the PWA install, and offline play.

## Deployment

The workflow is in `.github/workflows/deploy.yml`. On GitHub: **Settings → Pages → Build and
deployment → Source = "GitHub Actions"**. The URL will be `https://<user>.github.io/<repo>/`.
If something goes wrong on the phone: Pause → Diagnostics: on → "Copy report", and send me the
text or a screenshot.
