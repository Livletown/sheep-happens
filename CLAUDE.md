# CLAUDE.md — The Mushroomer (formerly Sheep Happens)

Future sessions must follow every [MY REQUIREMENT] and every [DECISION] below. Do not change a
[DECISION] without asking the user first.

## 1. Purpose
A 2D physics destruction sandbox for Android browsers (Firefox for Android first, Chrome second),
landscape, mid-range phone. [MY REQUIREMENT] "The only purpose of this game is to let me blow off
steam by destroying and corrupting a small world." No win condition, no menus beyond a pause
panel. (Player death was added in the 2026-11-28 "Mushroomer" session, see 2c.)

## 2. Requirements and constraints (from the original spec)
- [MY REQUIREMENT] "Every decision must serve: immediate fun, zero frustration, no bugs, smooth frame rate. When in doubt, cut scope rather than ship something janky."
- [MY REQUIREMENT] Stack is fixed: TypeScript strict + noUncheckedIndexedAccess; Rapier 2D via `@dimforge/rapier2d-compat`; Canvas 2D; "No other runtime dependencies"; esbuild; Vitest (unit); Playwright on Chromium AND Firefox.
- [MY REQUIREMENT] Output in `dist/`: index.html (all JS inlined), manifest.webmanifest, sw.js (offline cache), an icon.
- [MY REQUIREMENT] Data-driven tables for materials, effects, interactions, tools, creatures: "adding content = editing a table".
- [MY REQUIREMENT] Fixed physics timestep 60 Hz with accumulator; max 4 substeps per frame, then drop the remaining time. Effects tick at 10 Hz.
- [MY REQUIREMENT] Hot loop: no per-frame allocations (pools), spatial hash for proximity, no DOM work per frame. Seeded RNG per world.
- [MY REQUIREMENT] Effects: six independent intensities 0–1 (fire, fungus, acid, wet, frozen, electrified). "Never enumerate combinations"; combinations come from independent effects plus the interaction table. Physics multipliers are recomputed only when a threshold is crossed. Fire engulfs a wooden hut in roughly 5–15 s.
- [MY REQUIREMENT] Destruction: convex fracture into 2–5 pieces, pieces inherit velocity and effects; tiny pieces become visual-only debris; hard body cap (start 350, adaptive); near the cap, despawn oldest small debris "with a fade, never a pop"; CCD on projectiles and small fast pieces.
- [MY REQUIREMENT] (original, superseded in 2c) Creatures were "goofy, never gory". Population cap 15.
- [MY REQUIREMENT] Controls (joystick zone changed in 2c): left third = floating joystick; big jump button bottom-right; rest = tool action area; Pointer Events; multi-touch (move + aim at the same time) must work; prevent all browser gestures.
- [MY REQUIREMENT] Performance: 60 fps target, never below 30 fps in heavy chaos. Adaptive quality degrades in this order: particles → fragments per break → body cap → render resolution scale (min 0.6). Measure with Playwright Chromium + CDP throttling ×4, 60 s heavy chaos, p50/p95/p99 in REPORT.md; target p95 ≤ 25 ms.
- [MY REQUIREMENT] Bug prevention: unit tests, browser tests on Chromium AND Firefox with screenshots that are actually inspected, a soak test (3 seeds × 10 simulated minutes), guards (clamping, NaN removal, pause on hidden tab without simulating elapsed time, resize/rotation). "If the Firefox test browser cannot be downloaded … say so clearly in REPORT.md; never skip it silently."
- [MY REQUIREMENT] Work milestone by milestone; "run the full test suite and fix every failure before moving on"; commit after each milestone.
- [MY REQUIREMENT] Out of scope: liquid simulation, destructible ground, levels, saving, multiplayer, ads, "any network request at runtime".
- [MY REQUIREMENT] Deployment: GitHub Actions on push to main → build, run all tests, deploy dist/ to GitHub Pages. PWA installable from Firefox.
- [MY REQUIREMENT] (this session) No optional work when the token budget is tight: "don't worry with optional things".
- Full spec details (materials list, effect lifecycles, interaction rules, tools, deaths, juice, audio list) are implemented as described in REPORT.md and the data tables in `src/data/`.

## 2b. Requirements from the "mushroom wizard" session (2026-11-28)
- [MY REQUIREMENT] The player "is a mushroom wizard": keep bomb, sledgehammer and telekinesis, but he should look "more like Radagast than a random worker" (scruffy woodland wizard; drawn as an original character, not a copy).
- [MY REQUIREMENT] "Several types of mushroom potions (approximately 5 or 6)", not just the classic fly agaric: "mérules on people, a zombie mushroom, etc."
- [MY REQUIREMENT] "Rien ne se perd, rien ne se crée, tout se transforme" is what "destroying everything" means: burnt wood turns into ash, it does not disappear; same for every other effect and their combinations.
- [MY REQUIREMENT] The ground can't be dug ("that's alright") but must react to effects (a bomb leaves a trace, etc.).
- [MY REQUIREMENT] Weapons: sword, rocket launcher, AK-47, little pistol, laser pistol.
- [MY REQUIREMENT] Policemen trying to stop the player.
- [MY REQUIREMENT] "Don't hesitate to invent things, some mechanisms I would not expect: create surprise!"
- Bugs reported and fixed: ground drawn ≠ ground collided after "Reset world"; NPC heads "always falling".

## 2c. Requirements from "The Mushroomer" session (2026-11-28, second request)
- [MY REQUIREMENT] Rename the game "The Mushroomer" (the GitHub repo / Pages URL keep the old name).
- [MY REQUIREMENT] "I can fire on the right as well as on the left" with sword, guns and hammer.
- [MY REQUIREMENT] The Mushroomer is "vulnerable to his own potions and weapons, except mushrooms (eg he dies if he is on fire)".
- [MY REQUIREMENT] Weapons on NPCs: they must react ("ak47 on a policeman kills him, a sword cut him in half"). "Add blood". This replaces the original "never gory" rule.
- [MY REQUIREMENT] "Rien ne se perd... tout se transforme: enforce it more": acid dissolves into powder, burning wood goes through more states.
- [MY REQUIREMENT] Amadouvier lasts longer and explodes in contact with fire.
- [MY REQUIREMENT] The police alert decays slowly when nothing chaotic happens.
- [MY REQUIREMENT] Trees and houses in the background that react to what happens in front of them (e.g. lots of mérule affects the houses).
- [MY REQUIREMENT] Zoom out: the camera was too close.

## 2d. Requirements from the "town" session (2026-11-28, third request)
- [MY REQUIREMENT] "When I walk toward the left, I would like to shoot or slice toward the left."
- [MY REQUIREMENT] Less ground on screen: camera more toward the sky.
- [MY REQUIREMENT] Police alert must not increase when policemen kill each other.
- [MY REQUIREMENT] "Total rework of the scene": big buildings hiding the horizon that behave like the houses (burning etc.) and "must still hide the horizon even when affected (if they burn they don't collapse entirely)". Between them and the street: trees, benches, sometimes vehicles (I chose village props instead of cars: hay carts, an ice-cream cart, a fountain, lamps), all interacting with the street.
- [MY REQUIREMENT] "I must be able to enter certain buildings, and create scenes in the buildings."
- [MY REQUIREMENT] Items are no longer given: "I need to explore the map". Different buildings, never everything in the same place.
- [MY REQUIREMENT] Mushroom potions are obtained in a special way.

## 2e. Requirements from the "polish" session (2026-11-28, fourth request)
- [MY REQUIREMENT] Buildings must not burn their neighbours too easily / too fast, and must not react to the street too easily ("one fire potion is not enough, 10 or several bombs are needed"). Tasers must not electrocute buildings.
- [MY REQUIREMENT] Fire must look like "transparent red circles" (the user rejected the drawn flame tongues).
- [MY REQUIREMENT] Police can enter buildings. A building's state shows inside (a burning building has flames inside) and what happens inside affects the building.
- [MY REQUIREMENT] Picking up a new item must NOT change the selected tool.
- [MY REQUIREMENT] Sounds: people screaming, fire burning, acid dissolving. No police whistles.

## 2f. Requirements from the "farm" session (2026-11-28, fifth request)
- [MY REQUIREMENT] Policemen say "hey" at most once every 20 s, cooldown shared by all of them.
- [MY REQUIREMENT] Asphalt ("bitume") instead of grass and dirt in the town; no bombs (TNT) in front of the buildings; town objects are bins, cars, bushes... not wood / metal / hay.
- [MY REQUIREMENT] A farmland outside the town, with other objects.
- [MY REQUIREMENT] "Every object should appear only through conditions (eg kill a policeman to get a gun)."
- [MY REQUIREMENT] Dead people never disappear: their corpse stays.
- [MY REQUIREMENT] Little grenades that explode without creating fire.
- [MY REQUIREMENT] No fire "roar" sound (it was choppy); the crackles stay.
- [MY REQUIREMENT] Fire should not spread between buildings in general: a small chance, rolled once when the fire starts.
- [MY REQUIREMENT] A more realistic mérule look.

## 2g. Requirements from the "storeys" session (2026-11-28, sixth request)
- [MY REQUIREMENT] Dead entities must never disappear. Nothing should catch fire when an entity dies / rots.
- [MY REQUIREMENT] Deeper voices for police and villagers ("they sound like mice").
- [MY REQUIREMENT] Bug: selected items got mixed (water threw fire, the pistol slashed).
- [MY REQUIREMENT] "The more destructive an object is, the harder it should be to get."
- [MY REQUIREMENT] Several storeys in the enterable buildings, not accessible once the building has burnt.
- [MY REQUIREMENT] Fire spreads more in town than in the countryside. Fungi spreading between buildings follow the fire rule (rare, rolled once). Wild mérule must spawn more rarely.
- [MY REQUIREMENT] Police must never shoot each other.
- [MY REQUIREMENT] Villagers now and then say funny lines that hint at how to get an item.
- [MY REQUIREMENT] "Rename several objects properly, so that it is cleaner" (interpreted as player-facing names; see decisions).

## 2h. Requirements from the "world" session (2026-11-28, seventh request)
- [MY REQUIREMENT] Improve all the graphics: "more realistic and less 'we see that this is a quick svg'". Improve the menu.
- [MY REQUIREMENT] World at least 5x bigger, new buildings, storeys and caves, new objects (funny ones and very destructive ones), new particles; split the world into sections that load only when you enter them.
- [MY REQUIREMENT] New gameplay mechanisms (inspired by similar games / GTA) and features that make it more fun.
- [MY REQUIREMENT] Proper English names instead of the French mushroom names (e.g. "explosive mushroom"). (Easter eggs were asked, then cancelled: "Forget the easter eggs".)

## 2i. Requirements from the "police" session (2026-11-28, eighth request)
- [MY REQUIREMENT] Police harder to escalate: "one star is still easy to get, but 5 star is now very hard to get; I should burn the whole city to get that".
- [MY REQUIREMENT] Policemen spawn from the police office, and "only if someone actually sees me misbehaving".
- [MY REQUIREMENT] They can imprison him when surrounded (~8 policemen); they jump on him, slow him with handcuffs, tasers, can kill him (he still sprouts back). At 4-5 stars: rocket launchers, traps.
- [MY REQUIREMENT] Escaping from prison must be possible "without money" and challenging.
- [MY REQUIREMENT] Hiding: houses, bins, cars, an invisibility potion, a villager disguise ("if I don't act as a villager they know it's me").
- [MY REQUIREMENT] The disguise uses "the same sprite as villagers". Add music.

## 2j. Requirements from the "feedback" session (2026-11-28, ninth request)
- [MY REQUIREMENT] Stars decay slower; the wizard dies less easily from fire; police must not taser each other (through water); buildings a bit less resilient to explosions (between the original and the previous version).
- [MY REQUIREMENT] At 4-5 stars the police can fight fire. Gunshots and killing people are enough for the first star. Arrest: 3 policemen when handcuffed, 5 when not.
- [MY REQUIREMENT] Music must be melodic (the rhythm was good).
- [MY REQUIREMENT] A tiny nuclear bomb setting everything on screen on fire, hard to get.
- [MY REQUIREMENT] The menu must be scrollable to its last items (a scrollbar).

## 2k. Requirements from the "content" session (2026-11-29, tenth request)
- [MY REQUIREMENT] "Add plenty of contents. Narrative content, funny objects, easter eggs (not necessarily linked to my chats), buildings, undergrounds... and plenty of other things you invent."
- [MY REQUIREMENT] "Rework the objects (potions, mushrooms, weapons...) so that they are obtained in different ways. Avoid concentrating all of them" in one place; "make it hard to obtain the most destructive ones".

## 2l. Requirements from the "systems" session (2026-11-29, eleventh request)
- [MY REQUIREMENT] New tree sprites; furniture that looks like what it is ("a chair should look like a chair, a vial like a vial").
- [MY REQUIREMENT] Cars destroy weak objects and explode against strong ones. A truck and a bulldozer, "not easy to get".
- [MY REQUIREMENT] Ammunition (bought, sometimes found). Mushroom power needed for mushrooms, which become spores; find a way to refill it. Potions refilled where they were found (10 shots per refill). Bombs a bit more powerful. Traps for the Mushroomer (TNT, C4, bear trap).
- [MY REQUIREMENT] The fifth star easier (special conditions).
- [MY REQUIREMENT] Firefighters (remove fire progressively unless their station is destroyed; the truck is theirs), pest control (removes mushrooms when there are too many), a builder (repairs slowly, people come back; priority: his own building, fire station, pest control, police station, town hall, the rest), an undertaker (removes bodies slowly, only with no fire / mushrooms). This overrides "bodies never disappear" for the undertaker only.
- [MY REQUIREMENT] Firefighters, pest control and the undertaker do not work once their building is destroyed; the builder carries on (his own building first). Bigger, detailed truck and bulldozer that do not get stuck.
- Bugs: "iron crates burning" were the always-lit barbecues drawn as metal boxes (now drawn as barbecues); mines / rock buildings no longer burn.

## 2m. Bug report after the systems update (2026-11-29)
- [MY REQUIREMENT] (user report) worker buildings not findable, villagers / police rare, truck parked randomly ("in front of the firefighter building; place it before all other objects"), vehicles struggle with bumps and explode too easily, bulldozer never found, rooms empty, very laggy, too much rain, infinite bombs, spores still sorted as potions, spore power too easy, nowhere obvious to buy ammo.
- [MY REQUIREMENT] The wizard spawns in the middle of the map. Night = holes in a filter (first black, then "way too strong... more transparent... a night blue filter"). The 4 workers respawn when dead (while their building stands).

## 2n. Requirements from the "alive area" session (2026-11-29)
- [MY REQUIREMENT] The exterminator must be immune to mushrooms. The prison key must never be destroyed or end up under the jump button. Rework the UI. No room may have less furniture than it should, the first time it is entered or after it has been repaired.
- [MY REQUIREMENT] Sections of the world that the player is not in do not live; the creature cap counts only the alive area. Police and the 4 workers that come from far away are not simulated on the way: their travel time from their building is computed, and they appear (at the alive area's edge) after it, as if they had walked. Workers detect the work in the alive area (a building on fire there starts the firefighters' trip).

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
- [DECISION] Rapier revolute joint limits are NOT used: `JointData.limits` is ignored for revolute joints and `setLimits()` measures the angle with an offset that depends on the mirrored anchors (it pinned right-facing heads to the limit = the "falling heads" bug). Creatures use `softLimits()` (one-sided spring, all states) and `holdHead()` (gravity compensation + PD torque while conscious). Heads have no joint motor.
- [DECISION] The renderer clears its ground tile cache when the Game object changes (reset), and repaints tiles whose ground cells changed, at most 2 tiles per frame (`Ground.dirty` → stale set).
- [DECISION] One FUNGUS effect channel + `EffectState.strain` (data/fungi.ts STRAINS table) instead of one channel per species: still six independent intensities, species behaviour is table data. Strains fight for the same host (`FungusSystem.infect`).
- [DECISION] Potions are indexed (POTIONS table); indices 0–5 keep the effect ids (index 1 = mérule), 6–10 are the other fungi.
- [DECISION] Conservation: charred things smoulder to ash (`ASH_RATE`), ash on the ground fertilises grass; rot → rotwood pieces → litter + humus; coprin → ink; acid → slurry (+ H2 from metal); melted ice → water; settling particles (shards, wool, feathers, confetti, casings, ash, ink, drops) land as ground litter/layers; debris faded near the body cap is deposited as litter.
- [DECISION] Ground = per-cell layers (src/entities/ground.ts), not decals: scorch, ash, ember, crater, wet, ice, ink, acid, mycelium(+strain), lush, soap, fulgurite glass, rubble, litter. Embers spread as a grass fire across unburnt, dry grass.
- [DECISION] Police are creatures (type 'police', weight 0 so never random); wanted level from crime (src/entities/police.ts); up to CREATURE_CAP+4 creatures with police; police spawning is off for `new Game({creatures:false})` (headless tests). Since 2i police bullets hurt (POLICE_BULLET 7 HP, death 'shot'); baton = short daze, tasers lock tools longer when wet.
- [DECISION] A frozen-solid creature (frozen ≥ 0.8) shatters on any blow ≥ 20 damage.
- [DECISION] The camera has no look-ahead while a tap/shoot tool (hammer, weapons) is selected, so the wizard stays centred. With look-ahead he sat at the edge of the left-third joystick zone and taps on things to his left moved him instead of hitting (user report: "I could not hit things on my left with the sledge hammer"). Known edge: near the left arena wall the camera is clamped, so the wizard is still left of centre there.
- [DECISION] Breaks requested during the 10 Hz effect tick (police shots, gas) are processed in the same step, then the object list is compacted.

- [DECISION] Controls: the joystick zone is only the bottom-left corner (x < w/3 and y > JOY_TOP h, JOY_TOP now 0.70, see 2d), so everything at his height on his left is tool area. VIEW_H = 17 m (zoomed out from 13).
- [DECISION] Player health: 100 HP, regenerates 10/s after 3 s without damage. Burning 24 HP/s (fireT 4 s, refreshed by fire: deadly unless he reaches water), acid 34·v HP/s, frost slows him and kills at 0.95 (own frost cloud ≈1.5-2 s), lightning 40·v per hit (×1.6 wet), own explosions 85·f²·power + 12·f with f measured inside the blast radius only. Laser reflections can burn him. Mushroom clouds never affect him. Police stay non-lethal (push, bonk, taser): not part of "his own" weapons.
- [DECISION] Death: the capsule unlocks rotation and keels over, tinted by cause, RESPAWN_T = 3 s, then a mushroom "sprouts him back" where he fell with 1.5 s of grace; remains stay (ash / bone-meal powder + acid / ice / blood). Death halves the crime (police lose interest). `player.god` is a test hook.
- [DECISION] Bullets: pistol hurt 34, AK 26 (a cop, 120 HP, dies in a ~0.5 s burst), headshots ×2.5; the hit part jerks and blood sprays (P_BLOOD particles settle into the ground 'blood' layer, which soaks in and feeds the grass). The laser cauterises (no blood).
- [DECISION] Sword on a (non-frozen) creature = cut in half: the torso box is split across its long axis (humans at the waist, animals front/back), two 'corpse' statue objects with a red cut (StatuePart.cut) that bleed for 2.5 s. Sword shearing of sheep is no longer used.
- [DECISION] Dead ragdolls become one 'corpse' statue object after deathT (one body instead of 4-6); corpses decompose over 40 s (12 s if charred; faster when > 4 / > 8 corpses) fresh -> pale -> rotten with flies, then bones (litter) + humus (lush) or ash. Puff remains as fallback when there is no room.
- [DECISION] Fire stages: fresh -> toasted (tint by burnt fuel) -> charred -> at ash ≥ 0.35 it cracks into 'charcoal' pieces (still smouldering, ash restarts) -> ash on the ground -> lush grass.
- [DECISION] Acid: dissolving objects shed P_POWDER particles of `Material.powder` colour, and on dissolve leave a powder heap (ground 'powder' layer + powderCol, compacts slowly into rubble); ice gives water; creatures leave bone meal + bones.
- [DECISION] Amadouvier: rule 'fire+amadou' (fungus strain AMADOU ≥ 0.15 with fire) and 'fire+tinder-bracket' (material amadou) raise ev.tinder -> Game.tinderBlast (explosion power 0.45-0.8, "FWOOMP!"); the fire+fungus rule no longer burns amadou away; its potion cloud lasts 2.5× (StrainDef.zoneLife); brackets are never faded near the body cap.
- [DECISION] Wanted: only crime added in chunks ≥ CHAOS_CRIME (1) resets the calm timer; after CALM_DELAY 6 s it drains at 1.2 + 3.5 % of crime per second (≈ one star per 8-15 s); the stars flash when they change.
- [DECISION] Backdrop (src/entities/backdrop.ts, tuning in src/data/backdrop.ts, drawn by src/render/drawBackdrop.ts behind the ground tiles, own seeded Rng so world generation is unchanged): houses and trees with fire/burnt/rot/shroom+strain/frost/wet/acid+etched/damage/soot/elec/lush/cover/broken windows/ruin. Sampled at 10 Hz from ground cells and Game.near() in front of them; explosions call backdrop.blast. Burning ones drop embers in front and spread to neighbours within 4.5 m; rot ≥ 1 or burnt-out or damage ≥ 1 -> collapse (rubble / ash / fallen tree on the ground).

- [DECISION] Aim follows the run: while |moveX| > 0.3, a tap / trigger point behind the wizard is mirrored in front of him (Game.runAim) for hammer, sword and guns (not for throws / telekinesis).
- [DECISION] Camera: goalY = ty + 0.09·VIEW_H (wizard ≈ 59 % down the screen); joystick zone = x < w/3 and y > 0.70 h.
- [DECISION] Friendly fire: a creature hit by a police bullet / taser gets policeHitT = 4 s; while > 0 its injuries and death add no crime.
- [DECISION] World layout (src/core/world.ts): street 0..ARENA_W; 8 interior rooms (ROOM_W 18 × ROOM_H 6.5, pitch 24) from ROOMS_X0 = ARENA_W + 20, in the same physics world (flat terrain, one floor box + walls + ceiling per room, built in Game.buildGround). Region helpers (roomAt, regionX0/X1, sameRegion) bound creature wandering, respawn and telekinesis. Kill bounds use WORLD_W.
- [DECISION] Town (src/entities/backdrop.ts, data in src/data/backdrop.ts + src/data/buildings.ts, drawn by src/render/drawBackdrop.ts): far layer = edge-to-edge buildings (fillers at both ends, every ENTERABLE building exactly once, door moved off structure sites), never ruined: burnt / gutted ones lose the roof and keep ≥ SHELL_MIN (82 %) of their height. Mid layer = trees (fall), benches, lamps (bulbs pop with lightning), hay carts, one fountain, one ice-cream cart, kept ≥ 2.7 m from doors. Fire spreads between neighbours within 3.5 m at 0.08/s.
- [DECISION] Rooms (src/entities/rooms.ts, decor in src/render/drawRooms.ts): furnished lazily on first entry (objects placed at rest and put to sleep), NPCs spawned then, find placed then. Door button (gestures zone 'door', left of jump; keyboard E / Enter) only when Game.canUseDoor(). Inside, the camera frames the room (zoom = VIEW_H / (ROOM_H + 2.3), floor + 2.4). What burns / rots / freezes inside a room feeds its building outside (RoomSystem.tick), and the building's state tints the room walls. Jars carry Obj.payload (potion index) and spill it as a cloud when broken or sliced.
- [DECISION] Exploration (src/entities/inventory.ts, pickups.ts, data/items.ts, data/discover.ts): the app runs explore mode (start with telekinesis only); `?all=1` unlocks everything; headless Game() defaults to everything unlocked (tests), `new Game({explore:true})` for exploration. Finds: pistol = police station, fire potion = bakery, acid = apothecary, sword = museum, AK-47 = pawn shop, rocket launcher = fireworks shop, laser = laboratory, lightning = power station; hammer by the shed site, bombs by the tower site, water at the fountain, frost at the ice-cream cart. Walk into a find to take it; the HUD hides tools you don't have, dims unfound potions / weapons and shows where to find them when tapped. The chaos bot unlocks everything. E2E helper adds `&all=1` unless the query contains "explore".
- [DECISION] Mushroom potions grow wild (src/entities/wild.ts): one specimen per species at a time, only for species not yet learned, picked by walking into it: mérule on wood wet ≥ 0.3 for 5 s (or a soaked bench / hay cart), cordyceps on a corpse with decay > 0.3, puffball on lush ≥ 0.25 + wet ≥ 0.2 ground, armillaire at a fallen tree or rotwood, coprin on blood ≥ 0.18 ground, amadouvier on a scorched / damaged standing tree. Hints in data/discover.ts.

- [DECISION] Town sensitivity (data/backdrop.ts): buildings igniteAt 0.5, heatGain 0.1, cooling BACK_COOL 0.06/s, blastDamage 0.11 per bomb (≈ 9-10 bombs to gut), window break chance f·0.45, a blast only warms a building (never lights it). Fire spreads only from fire > 0.6 to neighbours within 2.5 m at 0.01/s net (≈ 50 s). Lightning reaches the town only from ELEC potion zones, never from objects (taser hits).
- [DECISION] Fire look: Renderer.flame() = 7 transparent circles per flame looping upward (orange base → red tip, alpha ≤ 0.55) + a small bright base; P_FLAME particles = transparent circles coloured by age (yellow-orange → red), alpha ≤ 0.6.
- [DECISION] Police follow the wizard into a building after waiting 1.2 s at its door (CreatureSystem.teleport); officers who came in leave through the exit when the stars drop; room NPCs are marked `stationed` and stay.
- [DECISION] Building → room (RoomSystem.fromOutside, 10 Hz): fire lights flammable furniture and drops embers, rot infects organic furniture, frost frosts, damage sheds plaster; drawRooms shows fire/smoke, rot, mushrooms, acid streaks, icicles, cracks, holes and a ceiling lamp that flickers / goes out.
- [DECISION] Finding an item never changes the selection (HUD.onFound only shows a message).
- [DECISION] Audio: police voice 'hey' (shout), no whistle; humans 'shriek' when panicking / burning (≤ 1 per 1.1 s each); Game.amb {fire, acid} measured at 10 Hz around the wizard drives two looping noise voices (fire roar + random crackles, acid fizz) via Audio.ambience().

- [DECISION] Street = ARENA_W 160: town 0..TOWN_W (100, asphalt + gravel drawn by drawGround `paved()`, gentle hills, sites car / bins / bushes / booth + 2 fire hydrants and bins; people spawn here), farm TOWN_W..ARENA_W (grass, sites hut / tower / greenhouse / shed (toolbox) / hay / quarry (dynamite crate) [+ fence / crates], the 2 raised ledges, never at the ends; animals spawn here). No TNT is generated anywhere. New materials carbody, plastic, leaves (strength 7: villagers must not break bushes by walking), castiron.
- [DECISION] Town far layer stays edge-to-edge 0..~104; the farm has barn / farmhouse / windmill (turning sails) / silo standing apart (5-11 m gaps) so the countryside shows; farm mid props: tree, haystack, scarecrow, fence, hay cart.
- [DECISION] Nothing lies around (no outdoor finds, no room items). Finds come from conditions: objects with `holds` release it when removed for any reason (Game.removeObj → release) or on `releaseOn` ('elec' tesla coil); creatures drop loot when they die (CreatureSystem.dropLoot): police → pistol, then grenades (≥ 2 stars), AK-47 (≥ 3 stars, also in the pawn-shop safe); baker → fire potion. Hammer: farm toolbox; bombs: quarry dynamite crate; water: fire hydrant (also spills a water cloud); acid: apothecary jars; sword: museum display-case glass; rocket launcher: fireworks boxes (they explode); laser: tesla coil jolted; lightning: power-station fuse box; frost: ice-cream cart when hot or smashed. Hints in data/discover.ts HOW. Containers glint.
- [DECISION] Corpses never disappear: decay stops at 1 (dried-out look). A melted ice statue leaves a wet corpse. (Acid / ink / ash deaths still transform the body.)
- [DECISION] Grenade: tool 'grenade' (throw, fuse GRENADE_FUSE 1.2 s) → Game.grenadeBlast = explode(power 0.8, radius 3.2) with blastFire = false: no FIRE on objects / creatures / player / backdrop, no ground embers.
- [DECISION] Police "hey": Game.sound drops 'hey' within HEY_COOLDOWN (20 s) of the last one (all officers).
- [DECISION] Fire sound: no roar loop; crackles only (density follows a smoothed fire level).
- [DECISION] Scenery fire spread: when a piece catches fire it rolls once (`spreads`, BackTuning.spreadChance: buildings 0.1, props 0.3); only then does it pass fire to neighbours.
- [DECISION] Mérule look: render/drawFungi.ts drawMerule (creeping strands + cottony sheet, then flat irregular rust-brown fruiting bodies with white margin, honeycomb wrinkles, droplets, spore dust) used on objects, creatures, building walls and room walls.

- [DECISION] Bodies never vanish: corpses / halves / statues / thawed bodies are created with `structure: true` (createObj never refuses them near the body cap); acid and ink-cap deaths leave a skeleton corpse (StatueData.bones, 'bones' palette); a shattered ice statue leaves its body among the ice cubes. Only falling out of the world removes one.
- [DECISION] A wild mushroom appearing uses Game.sporePuff (no fire, no infection). (sporeBurst set rotting corpses alight.)
- [DECISION] HUD.sync always pushes the shown potion / weapon to the game (after a reset the game had its defaults while the HUD showed the old choice).
- [DECISION] Police bullets use a ray predicate that ignores policemen (WeaponSystem.notPolice).
- [DECISION] Voices: 'waaah' 150-190 Hz, 'scream' 240-300 Hz, 'shriek' 230-340 Hz with formants 650-800 / 1700-2100, 'hey' 95-135 Hz.
- [DECISION] Difficulty tiers: easy (telekinesis can do it): pistol (any cop), sword (museum glass), hammer (farm toolbox), water (hydrant), acid (apothecary jar); medium: fire (baker), grenades (cop at 2 stars), frost (hot / smashed ice-cream cart), lightning (cast-iron fuse box); hard: bombs (steel explosives locker at the quarry: needs a blast), AK-47 (cop at 3 stars or the pawn-shop safe), laser (tesla coil + lightning), rocket launcher (cop at 4 stars only).
- [DECISION] Storeys: BuildingDef.floors (police, bakery, apothecary, museum, pawn shop 2; lab 3; fireworks, power station 1); every storey is its own room (MAX_ROOMS 24, Backdrop.roomBuilding / roomFloor); upper storeys use UPPER_FLOORS (flat, office, attic). Stairs up at ROOM_STAIRS_DX (right), stairs down at ROOM_EXIT_DX on upper storeys (left); door button label from Game.doorLabel (ENTER / EXIT / UP / DOWN); no stairs up once building.burnt ≥ STAIRS_BURNT (0.5). Police follow storey by storey (Game.chaseX → stairs / exit) and come back down and out.
- [DECISION] Spread: fire spreadChance × TOWN_SPREAD (1) in town, × FARM_SPREAD (0.2) on the farm (buildings 0.2 base, props 0.3); fungus on scenery rolls once when rot or shroom passes 0.5 (FUNGUS_SPREAD_CHANCE 0.12 × the same factor), then creeps to neighbours within 2.5 m at 0.015/s. Wild mérule: DAMP_TIME 15 s and MERULE_CHANCE 0.08 per check.
- [DECISION] Gossip: CreatureSystem.gossip every 30-55 s, a calm villager within 9 m (same room / street, ≤ 1 star) says a line from data/discover.ts GOSSIP / WILD_GOSSIP about something not yet found. Popups wrap long text and are kept on screen only when near the view.
- [DECISION] Names: tools "Bombs", "Potions", "Sledgehammer", "Telekinesis", "Weapons", "Grenades"; sign "POWER STATION"; combo "POLICEMAN"; package "the-mushroomer". (`window.__sheep` kept: the tests use it.)

- [DECISION] Mushroom names: Dry rot, Zombie fungus, Puffball, Honey fungus, Ink cap, Exploding tinder (latin names kept in the tooltip).
- [DECISION] World: ARENA_W 800 in 7 sections (data/sections.ts: town 0-100, farm 100-160, forest 160-290, mine 290-390, harbour 390-520, suburbs 520-650, downtown 650-800), each with its ground kind, hills factor, ledges, sites, scatter, people. Terrain lays out every section's sites; drawGround / renderer colour the ground by section (asphalt & concrete are paved).
- [DECISION] Streaming (entities/sections.ts): a section's structures / scattered things / people are created when the wizard is within LOAD_DIST (50 m) of it (first time: generated, objects put to sleep; Game.settle only at start); beyond UNLOAD_DIST (120 m) its objects are saved (shape, pose, effects, statue, holds...) and removed without releasing their contents, and its non-stationed creatures removed; coming back restores them. Not while inside a room. Tests use `g.sections.loadAt(x)` / teleport. Backdrop scenery only ticks within ACTIVE_RANGE (70 m).
- [DECISION] Creatures appear just off screen near the wizard (offScreen: 21-26 m away), off-duty police go home once > 24 m away; reinforcements use the current section's people.
- [DECISION] New far buildings (data/buildings.ts SECTION_SKYLINE): forest cabin (1) + cave (2 chambers) + cliffs; mine: minehead (2 levels) + cliffs; harbour: warehouse2 (1) + cranes + warehouses; suburbs: 2 houses (2 storeys) + bungalows; downtown: office tower (4 storeys, offices all the way up), bank (vault = big 'atm'), café + skyscrapers. MAX_ROOMS 36. BuildingDef.interior 'cave' = rock walls / floor, stalactites, crystals, no windows, stairs labelled DEEPER / BACK UP.
- [DECISION] New objects (entities/things.ts, tags): gas cylinders (blast 1.9 / r 6.5 when broken, shot or hot), fuel drums (blast + burning fuel), beehives (a swarm chases the nearest living thing, stings; player death 'stung'), watermelons (splat), gnomes (squeak), piano (chord), toilets (water), ATMs / bank vault (coins), barbecues (always lit); plus logs, boulders, mine carts, containers, explosive boxes, statues. New materials porcelain, fruit. Cars are one convex body with the cabin drawn on.
- [DECISION] Money: P_COIN particles fly to the wizard (Particles.magnet*) → Things.money (+5 each); HUD shows it; the menu can bribe the police ($100 per star).
- [DECISION] Jobs (entities/jobs.ts): a villager near the wizard gets a "!", walking up to him starts a random JOBS entry (progress = counter increase, e.g. Game.stats.brokenTags); reward in coins. Rampage: a red skull token per section → 45 s to reach 20 breaks + kills → $300.
- [DECISION] Driving (entities/vehicle.ts): door button 'DRIVE' next to an upright car; the player collider is disabled and rides along; the car's friction is 0.03 with the Min combine rule while driven (else it slides on its belly), velocity servo to 15 m/s, upright torque; 'GET OUT' exits; a wrecked car throws him out. The player is not drawn while driving (his hat shows in the window).
- [DECISION] Hiding: Wanted.hiding (set by Stealth: nobody has seen him for 3 s) → calm delay 2 s and 3x faster decay.
- [DECISION] Escalation (police.ts): WANTED_AT [10, 70, 220, 520, 1100], CRIME_MAX 1500, CALM_SHARE 0.02; CRIME.buildingFire 40 / buildingBurnt 80 (backdrop, far layer, once per building), escape 15; copsWanted [0,1,3,5,8,10].
- [DECISION] Witnesses: every crime goes through Game.crime(n, x): it counts only if a living villager / policeman is within WITNESS_R 14 m (same region); otherwise Game.unseen. A witnessed crime marks Stealth.seen and blows a disguise. Police rockets: Game.blame 'police' + policeBlastT, so their blasts / breaks are not his crimes and the creatures hit get policeHitT.
- [DECISION] Stealth (entities/stealth.ts): police see him within SIGHT 18 m unless concealed (in a bin, invisible, disguised, indoors with no cop in the room, in a stationary car with no cop within 8 m). Not seen → cops search around lastSeenX (CreatureSystem.search); they follow him into a building only if they saw him within FOLLOW_MEMORY 8 s. Bins: door button HIDE / GET OUT (player collider disabled, eyes peek out). Disguise: DISGUISE next to a knocked-out / dead villager (or villager corpse); blown by any crime or by running (|vx| > 4.2), jumping or using a tool within 12 m of a cop. Vanishing draughts: 35 % of broken gnomes (DRAUGHT_CHANCE), button VANISH when wanted, INVISIBLE_T 20 s.
- [DECISION] Disguise look: drawPlayer calls drawFakeVillager (render/drawCreature.ts): the villager parts / palette / face with a simple walk swing, nothing of the wizard shows.
- [DECISION] Music (audio/synth.ts Audio.music): generated, no files; mood 0 calm (D major, plucks + pad), 1 wanted (D minor, faster, square lead, kick + hats), 2 prison (slow, sparse); scheduled 0.25 s ahead on the audio clock; MUSIC_VOL 0.18; menu Settings "Music: on/off" (data-action music, not saved).
- [DECISION] (2j) Decay: CALM_DELAY 10, CALM_BASE 0.6, CALM_SHARE 0.01; out of sight (Stealth LOST_T 6 s) the drain starts after HIDE_DELAY 5 s at HIDE_MUL 1.6. CRIME.death 10, shot (hitting a person) 4, gunfire 1.5 per player shot (WeaponSystem.fire), nuke 400. ARREST_COPS 5 / 3 cuffed. Player fire: FIRE_DPS 11, FIRE_T 3 s. Buildings blastDamage 0.2 (was 0.11; originally 0.5).
- [DECISION] Police tasers jolt only what they hit: no ELEC on objects or creatures (no flood through water); a tased villager flees.
- [DECISION] Firefighters: at FIREFIGHT_STARS (4) police never flee from fire and every 1.6-2.4 s spray the nearest fire within SPRAY_R 8 m (object, creature, burning wizard, backdrop item, ground embers): a water zone + backdrop fire -0.45 + embers cleared (CreatureSystem.spray).
- [DECISION] Tiny nuke: tool 'nuke' (☢️, throw, NUKE_FUSE 2.5 s, NUKE_RECHARGE 60 s via Game.nukeCd): Game.nukeBlast = explode(2.2, 7.5) + FIRE on everything within NUKE_R 18 m in the same region (objects, creatures, backdrop items, ground embers) + mushroom cloud. Found only on a policeman killed at 5 stars (first in dropLoot).
- [DECISION] Music melodies are written out (synth.ts MELODY, 8 steps per bar, 0 = hold): calm 8 bars D G Bm A D G A D, chase 8 bars Dm Bb C A, prison 4 bars Am Em Am E; a new mood restarts its tune.
- [DECISION] Menu scrolling: only .card.menu scrolls (panes no longer have their own max-height); touch pan-y is allowed inside it (main.ts blockBrowserGestures skips it); menu buttons fire on pointerup if the finger moved < 12 px (onTap); a wide draggable scrollbar (.mscroll / .mthumb, data-action scrollbar) next to the card, synced on scroll, hidden when everything fits.
- [DECISION] (2k) New buildings (data/buildings.ts, BuildingDef.levels = rooms of storeys 1+): townhall (town, Mayor Bumble, council chamber), library (suburbs, red book), arcade (downtown, 3 cabinets, jukebox), haunted (suburbs, ghost in the attic at night), lighthouse (harbour, 3 storeys, golden mushroom on top), outfall (harbour, interior 'sewer', the gator 1 level down), bunker (forest, interior 'bunker', 3 levels, big red button). underground() = cave / sewer / bunker (DEEPER / BACK UP, no windows). MAX_ROOMS 48 (prison = last).
- [DECISION] Funny objects (entities/fun.ts Fun.onBreak, drawn in render/drawThings.ts FUNNY_TAGS): duck (QUACK), flamingo / extinguisher (punctured: zoom around for ZOOM_T 3.5 s, the extinguisher sprays water clouds; onBreak returns true so they don't fracture yet), vending (cans + coins), jukebox (disco DISCO_T 20 s: lights overlay + music mood 3), pinata (confetti + coins), cuckoo, arcade (GAME OVER), cone, can, gnome / gnomeking drawn. New materials rubber, paper. Scattered via sections scatter lists.
- [DECISION] Secrets (Fun.SECRETS, 9): golden (lighthouse top: golden hat, Player.golden), gator (sewer: lunges and bites, death 'eaten'), button (bunker: countdown, confetti, 45 s of fireworks outdoors), ghost (haunted attic, daylight < 0.35), gnomeking (GNOME_KING_AT 10 gnomes broken), sheep (a sheep 20 m up), arcade (3 cabinets), library (red book: 2 vanishing draughts), mayor (hear all his lines).
- [DECISION] Story (entities/story.ts): CHAPTERS (12) whispered by the Mycelium, one unlocked per second at most, shown as a popup and kept in the menu's Journal tab (with the secrets). Named NPCs (RoomDef npcs name + lines -> Creature.talk) say their next line within 2.4 m, 6 s apart.
- [DECISION] Weather (entities/weather.ts, own Rng so world generation is unchanged): showers every DRY_T 100-220 s for RAIN_T 35-75 s, wet everything outdoors within RAIN_R 40 m, beat fires down, wet the wizard; at night 60 % are storms with lightning strikes 9-20 m away every 12-30 s. Automatic only with GameOptions.weather (the app and the soak test); tests call weather.set().
- [DECISION] Item homes (2k): town = water (hydrant), acid (apothecary jars), pistol (any cop), fire (the baker), museum sword = replica (hint); farm = hammer (shed toolbox), frost (dairy chest freezer, releaseOn fire); forest = sword in the stone (swordstone site: stone 13 < hammer 17); mine = bombs (quarry steel locker, needs a blast); harbour = lightning (power station fuse box), laser (lab tesla coil + lightning); suburbs = AK-47 (pawn shop safe, or 3-star cop); police only: grenades 2, rocket 4, nuke 5 stars. The ice-cream cart gives coins. Town far layer ENTERABLE = police, bakery, apothecary, museum, townhall; the others moved to SECTION_SKYLINE.
- [DECISION] Messages (2k follow-up, user: "they disappear too fast... disappear only when the player skips them, like a RPG"): fx/dialog.ts Dialog queue (max 12), shown by HUD.showDialog in a box at the top (DOM updated only when Dialog.version changes), tapped away one by one. Used for chapters, character lines, gossip, job offers, secrets, finds and hints; short exclamations stay popups. Characters and gossip wait while a message is open.
- [DECISION] (2l) Inventory (entities/inventory.ts): AMMO per weapon (start / pack / price / max), POTION_CHARGES 10 per elemental potion refilled within REFILL_R 4 m of Inventory.foundAt (where it was picked up), spores cost SPORE_COST 25 mushroom power (POWER_MAX 100; regen supplies.ts: mycelium / lush ground 6/s, the woods 1.5/s, night 0.5/s, eating a 'mushroom' object +30), TRAP_KIT counts, keys (truck, dozer). Inventory.infinite (unlockAll: tests, ?all=1) skips every cost. Item kinds 'key' and 'ammo' added; fungal potions are named '... spores'.
- [DECISION] Pawn shop counter (SHOP_DX 7.5): door button BUY sells ammo for the held gun or traps of the selected kind (Supplies.offer). Police drop ammo half the time once they have nothing else; 'ammobox' scatter in the mine / harbour.
- [DECISION] Traps (entities/traps.ts, tool 'trap' 🪤, tap mode; tap the button again to cycle TNT / C4 / bear): TNT = a 'tnt' object; C4 'c4' objects, DETONATE door button (max C4_MAX 6); bear traps catch any creature (BEAR_HURT 25, limp BEAR_HOLD 5 s). The trap kit is in a crate one level down in the bunker.
- [DECISION] Vehicles (entities/vehicle.ts VEHICLES): car / truck / dozer: speed, crush strength (smashed in front above RAM_SPEED 3.5 m/s), boom strength + speed (the vehicle explodes, the wizard is thrown clear, 20 HP), run-over damage. Truck ('truck', TRUCK_W 6.4 x 2.0, crushes up to 16 = cars too) parked at the fire station, dozer ('dozer', DOZER_W 4.4 x 2.3) at the builders' yard (Workers.placeVehicles: a free spot in the same section, people moved aside, highest ground under it, strengthMul BIG_TOUGH 4; not in structure-less test worlds). Driving: onGround measured from the vehicle's own height (debris counts), per-vehicle grip (car 0.03, truck 0.25, dozer 0.9), accel truck 13 / dozer 12; less than PROGRESS_MIN 0.5 m in PROGRESS_T 1 s while driven = lifted 0.8 m forward onto the ground ahead (Vehicle.climbs); locked without the key (a killed firefighter / builder drops it).
- [DECISION] Workers (entities/workers.ts, creature types firefighter / exterminator / builder / undertaker, isHuman / isWorker in data/creatures.ts, spawn cap +4 like police): firefighters (max 3, from the FIRE STATION in the old town while it is not destroyed = burnt or damage < 0.95) walk to the nearest fire within WORK_R 45 m and use CreatureSystem.spray; pest control (PEST CONTROL, suburbs, max 2) when >= PEST_AT 8 fungal things, fungicide 2.5 m; undertaker (FUNERAL HOME, old town) takes a corpse with no fire within 8 m and no fungus in BURY_T 5 s; the builder (BUILDERS' YARD, mine) repairs one building at a time in REPAIR_ORDER at REPAIR_RATE (1/180 per s, his yard at half), abstractly anywhere, shown working when near; a repaired building is reset and RoomSystem.repopulate brings its people back. Workers climb past obstacles they are stuck behind. Workers already out leave when their building is destroyed (not the builder).
- [DECISION] The fifth star: WANTED_AT[4] 750, and Story calls in the army (straight to 5 stars) once after ARMY_COPS 15 policemen killed (Game.copsKilled) or ARMY_BURNT 6 buildings burnt out. Bombs: BOMB_POWER 1.3, BOMB_RADIUS 5. Rock buildings (roof 'rock': mine, cave, bunker, cliffs) never burn (Backdrop.stony).
- [DECISION] Sprites: trees (drawBackdrop drawTree: flared trunk, branches, shaded leafy clumps; variant 2 = pine tiers); furniture Obj.look (rooms.ts inferLook from material and size, or Furn.look) drawn by render/drawLooks.ts (chair, table, counter, bed, wardrobe, bookcase, shelf, vial, jar, tv, mirror, locker, cabinet, safe, machine, workbench, pedestal, bust, fireplace, sofa, sack, bread, cup, pot, coil, lens, console); barbecue, C4, ammo box, truck and bulldozer in drawThings.
- [DECISION] (2m) Root causes fixed: (1) room residents now exist only while the wizard is in their building (RoomSystem.residents stashes / restores them): they had filled the 15-creature cap (empty rooms, no villagers, no police); CreatureSystem.civilians counts only street people. (2) The ground is ONE heightfield collider (was ~1600 convex pieces: 0.5 ms/step of broad phase, and seams cars caught on); physics with creatures 0.81 -> 0.40 ms/step headless. (3) Vehicles roll on two ball 'wheels' while driven (Vehicle.addWheels) and follow the road slope; small debris ahead is knocked away (never stops a vehicle); car boom only from 12.5 m/s against strength >= 13.
- [DECISION] The truck and bulldozer spots are structure sites ('firetruck', 'dozerpark') added by Backdrop.parkVehicles right after the far layer (same section, flat, never overlapping another site, x0 > 10), so they are built first, in front of their buildings. Workers' buildings (no room) get their sign; the fire station has garage doors; the builder's target shows scaffolding. Doors / signs use the ground at their own x (a leftover clamp to x <= 100 drew them at the old town's height).
- [DECISION] Tool 'spore' (🍄) apart from 'potion': the HUD bar shows only fungal or only elemental entries (HUD.sporeMode, state.spore); Inventory.toolAvailable('potion' | 'spore'). SPORE_COST 34; power regen ground 2/s, woods 0.3/s, night 0.15/s, eat +15. Bombs and grenades are counted (Inventory.bombs / grenades, THROWN start / pack / price), sold at the pawn shop; Supplies.shopHint says where to buy (once per 30 s). Weather: DRY_T 360-720 s, RAIN_T 30-60 s.
- [DECISION] GameOptions.spawnX (the app: ARENA_W / 2 on a flat free spot, Game.findSpawn; tests keep the old town). Game.spawnX is where he respawns if he falls out of the world.
- [DECISION] Night lighting (Renderer.lighting): a quarter-resolution canvas filled night blue rgba(14,28,78) at alpha 0.55 x night (user: black was far too strong); lit windows (drawBackdrop litWindows, same choice as when drawn) get soft holes too with 'destination-out' radial holes at lamps, burning scenery / objects / fire zones, a burning wizard, the staff (4.5 m) and a driven car's headlights; drawn over the scene. (Replaces the old blue wash + additive glows.)
- [DECISION] Dead workers are replaced: Workers.tick spawns one whenever there is work and fewer than the max are alive, as long as the building stands.
- [DECISION] Door button priority (Game.doorLabel): GET OUT (bin) > prison ESCAPE > GET OUT (car) > ENTER when at a street door > DRIVE > building ENTER/EXIT/UP/DOWN > HIDE > DISGUISE > VANISH.
- [DECISION] Police tactics: they come out of the police station door when the wizard is within STATION_RANGE 60 m, else a "SQUAD CAR" drops them off screen (CreatureSystem.policeEntry); flying tackle within TACKLE_R 3.6 m (tackleCd); at ≥ 2 stars half the close-range hits are handcuffs (CUFF_T 5 s: speed × CUFF_SLOW 0.4, no jump, no tools); ≥ 4 stars: police rockets (Game.policeRocket, go off within 0.75 m of him since he does not collide with projectiles) and bear traps (Prison.tick, trapT 3 s stuck + 12 HP).
- [DECISION] Prison (entities/prison.ts): PRISON_ROOM = MAX_ROOMS - 1 (MAX_ROOMS 37, no building uses it). Arrest = ARREST_COPS 7 policemen within 2.6 m (4 if cuffed) → BUSTED → cell: police removed, crime wiped, tools confiscated (Inventory.locked, telekinesis kept). Gate = static collider at GATE_DX; the key lies on the guard's (static) table at KEY_DX: bring it to the gate with telekinesis; if the guard (stationed, policeBrain ignores him) faces it within 6 m while it moves, he takes it back and tazes. Door ESCAPE at PRISON_EXIT_DX → street at the police station, tools returned, CRIME.escape.

- [DECISION] Graphics (render/textures.ts): procedural CanvasPatterns per material (wood, stone, metal, plastic, leaves, hay) overlaid on objects in their own frame; brick / plaster on building facades; soft contact shadow sprites; day/night (Game.dayT, DAY_LEN 360 s, daylight()): sky tint, stars, moon, darkness wash with additive glow sprites (lamps, fires, the staff), lit windows at night; cached vignette. Night darkness is not applied indoors.
- [DECISION] Menu (ui/hud.ts): tabs Map (sections strip, visited ones named, wizard position), Collection (found items / hints), Stats, Settings (reset, sound, diagnostics, chaos meter keep their data-action attributes); Resume; Bribe button when wanted. Data from App menuInfo() only when opened.

- [DECISION] (2n) Alive area = the loaded sections (SectionSystem.alive / aliveX0 / aliveX1 / aliveEdge), LOAD_DIST 50, UNLOAD_DIST 80. CreatureSystem.spawn's cap counts aliveCount (alive street + rooms), room residents may go RESIDENT_EXTRA (6) over it.
- [DECISION] Travel (entities/travel.ts): Trip {type, fromX, t, line, car}; walkers take |door - aliveEdge| / fleeSpeed, a squad car |station - wizard| / CAR_SPEED 14 (min MIN_TRIP 2 s); arrivals wait while the wizard is indoors and retry when the cap is full. Police come out of the station door only when it is within STATION_RANGE and alive, else a squad-car trip; extra police trips are cancelled when the stars drop. Workers: door in the alive area = walk out, else a trip; count includes trips; trips cancelled when their building is destroyed; work found anywhere in the alive area (Workers.workable); leaving workers walk home.
- [DECISION] Dozing (GameOptions.doze: the app and the soak test only): a calm local (wandering, no effects, not police / worker / stationed / talking) more than DOZE_DIST 30 m from the wizard becomes a note in CreatureSystem.dozers (no body) and comes back within WAKE_DIST 26 m; dropped when its section unloads; counted in civilians. (Putting ragdoll bodies to sleep was tried: they sank through the ground and launched the wizard.)
- [DECISION] Rooms are alive only while the wizard is in their building: RoomSystem.residents() stores the furniture of other buildings' rooms (sections.ts saveObj / restoreObj, look kept) like their people, and restores it on entry (called right after the door teleports too). build() makes room under the body cap first (ensureRoom). A repaired building is refurnish()ed: its rooms are cleared (bodies kept), forgotten, and furnished anew on entry (or at once if he is inside).
- [DECISION] Room dressing (data/roomkits.ts KITS by RoomTheme, roomTheme(bid, def)): RoomSystem.dress fills free floor up to ROOM_FULL 12 (DRESS_MIN 3 .. DRESS_MAX 8 pieces) with a seeded Rng per room; the door, the stairs (only if there is a storey above), the shop counter, people's spots and special pieces (gator / button 2.5 m, finds 1 m) are kept clear; a final sweep puts the narrowest pieces in the gaps; small things go on free tables / counters (own furniture too). Every room ends with ≥ 7 things.
- [DECISION] Exterminators: FUNGUS is cleared on them every effect tick (and zombie reset): immune.
- [DECISION] Prison key: Obj.keep (breakObj / slice / effects ignore it), 0.42 x 0.16; remade if gone; put back on the table after KEY_BACK_T 1.2 s at rest right of KEY_MAX_DX (KEY_DX + 1.4: under the jump button) or out of the room.
- [DECISION] UI: one dark-glass style (rgba(22,17,30,~0.55) + thin white border, gold for the selected / active). Tool dock with a label under each tool (ToolDef.short); status card top left drawn on the canvas (Renderer.drawGameHud: health, mushroom power, money, what the tool has left, chaos meter); stars on a glass card top right; message box between them; joystick, jump and door buttons in the same glass (door: gold ring + label chip).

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
- `src/debug/` — testApi (`window.__sheep`, incl. `zoom(k)` and `begin()` for close-up screenshots), chaosBot (seeded bot for soak/perf; uses weapons and all potions).
- `src/data/fungi.ts` (6 strains), `src/data/tools.ts` (tools, POTIONS, WEAPONS), `src/effects/fungi.ts` (strain behaviour, maturity, armillaire rope links), `src/effects/gases.ts` (spore clouds, hydrogen), `src/entities/ground.ts` (ground layers), `src/entities/police.ts` (wanted level), `src/tools/weapons.ts` (sword slicing, hitscan, laser reflections, rockets), `src/render/drawGround.ts` (ground tiles), `src/render/drawExtras.ts` (links, embers, gases, tracers, laser, sword arc, wanted stars), `src/render/drawPlayer.ts` (the wizard).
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
- Alive-area update (2026-11-29, branch feature/police): see 2n. Tests: 306 unit, 56 e2e x 2 browsers, soak passing. Perf not re-run alone.
- Bug-fix update (2026-11-29, branch feature/police): see 2m. Tests: 300 unit, 56 e2e x 2 browsers.
- Systems update (2026-11-29, branch feature/police): see 2l. Tests: 294 unit, 55 e2e x 2 browsers.
- Content update (2026-11-29, branch feature/police): see 2k. Tests: 257 unit, 53 e2e x 2 browsers.
- Feedback update (2026-11-28, branch feature/police): see 2j. Tests: 244 unit, 51 e2e x 2 browsers.
- Police update (2026-11-28, branch feature/police): see 2i. Tests: 238 unit, 48 e2e x 2 browsers. Perf not re-run.
- World update (2026-11-28, branch feature/world): see 2h. Perf not re-run (more drawing: textures, shadows, lights).
- Storeys update (2026-11-28, branch feature/storeys): see 2g. Tests: 225 unit, 46 e2e x 2 browsers (soak in final report). Perf not re-run.
- Farm update (2026-11-28, branch feature/farm): see 2f. Tests: 218 unit, 44 e2e x 2 browsers (soak in final report). Perf not re-run (the street is 60 % longer and has more objects).
- Town update (2026-11-28, branch feature/city): city, interiors, exploration, wild mushrooms. Tests: 207 unit, 42 e2e × 2 browsers (see final report for soak). Perf not re-run.
- The Mushroomer update (2026-11-28): see 2c. Tests: 188 unit, 37 e2e × 2 browsers. Soak and perf not re-run in this session unless noted in the final report.

- Mushroom-wizard update on branch `feature/mushroom-wizard`: 167 unit tests, 33 e2e × 2 browsers, soak 3 × 10 min: all passing. Soak cost rose to ~0.93–1.07 ms/step (bot now also shoots, fights police, spreads zombies); perf test not re-run. Real-device feel still unverified.

- M1–M6 done and committed; CI green; the game is live on GitHub Pages.
- Tests: 127 unit, 27 e2e × 2 browsers, soak 3 × 10 min + body-cap stress: all passing.
- **Unmet:** perf target p95 ≤ 25 ms at ×4 throttling. Measured heavy chaos ×4 GPU raster: p95 50–67 ms, ~30–37 fps (details in REPORT.md). Unthrottled: 58 fps.
- Known limitations: creatures can't climb raised ledges; real-device feel, Android fullscreen/orientation lock, PWA install, offline play and audio by ear are not verified.
- No known open bugs.

## 8. Open questions / [UNSURE]
- [UNSURE] Real phone frame rate: never measured on a device.
- [UNSURE] Whether reaching the perf target needs physics in a Web Worker or a lower physics rate (both outside the spec; ask the user before doing either).
- [UNSURE] Whether `CLAUDE.md`/the latest test fix should get their own milestone-style commit; the user hasn't said.
