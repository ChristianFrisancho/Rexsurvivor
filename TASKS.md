# RexSurvivor Implementation Checklist

## Phase 0: Toolchain, Documentation & Core Contracts
- [x] Initialize `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `index.html`, `.env.example`, and `amplify.yml`
- [x] Configure `Three.js` (`0.187.0`), `@dimforge/rapier3d-compat` (`0.21.0`), `zod` (`4.6.7`), `simplex-noise` (`4.0.3`), Vite (`6.4.6`), TypeScript (`5.9.3`), and Vitest (`3.2.7`)
- [x] Author `GDD.md`, `TASKS.md`, ADR 001 (`2026-12-12-architecture-and-aws-readiness.md`), and ADR 002 (`2026-12-12-3d-engine-physics-and-asset-pipeline.md`)
- [x] Create `src/types/gameTypes.ts`, `src/config/gameConfig.ts`, `src/domain/worldCoordinates.ts`, and `src/main.ts`

## Phase 1: Procedural Graphics, World Map, Dinosaurs & Chef Hat
- [x] Build [`scripts/generate_assets.py`](./scripts/generate_assets.py) using NumPy `2.5.5` + Pillow `13.0.0` to synthesize 23 seamless PBR textures (`public/textures/`) and 14 embedded 16-bit WAV audio assets (`src/generated/audioData.ts`)
- [x] Implement [`src/engine3d/AssetRegistry.ts`](./src/engine3d/AssetRegistry.ts) and [`src/engine3d/MeshFactory.ts`](./src/engine3d/MeshFactory.ts) (articulated 3D Velociraptor, Triceratops, Pyroraptor, Chef Hat, stations, items, props, pooled materials)
- [x] Implement [`src/engine3d/PhysicsWorld.ts`](./src/engine3d/PhysicsWorld.ts) (`KinematicCharacterController` wall sliding + CCD dynamic puzzle boulder)
- [x] Implement [`src/game3d/DinoController3D.ts`](./src/game3d/DinoController3D.ts) (`ChefHat3D` parabolic throw, projected shadow, foot bounce, `1.5s` cooldown)
- [x] Build `80m x 60m` 4-quadrant world with symmetric instanced stone kitchen walls, grounded gate pillars, lintels, braziers, torches, and perimeter boulders in [`src/engine3d/WorldBuilder.ts`](./src/engine3d/WorldBuilder.ts)

## Phase 2: Kitchen Stations, Recipes, Laser Core, HUD & End Screen
- [x] Implement pure [`src/domain/recipeLogic.ts`](./src/domain/recipeLogic.ts) and unit tests
- [x] Implement [`src/game3d/KitchenManager3D.ts`](./src/game3d/KitchenManager3D.ts) (crates, chopping boards, comales, assembly counters, trash, extinguisher stand, Laser Core)
- [x] Implement DOM [`src/ui/HudOverlay.ts`](./src/ui/HudOverlay.ts) & [`src/ui/styles.css`](./src/ui/styles.css) (10Hz throttled laser bar, `240s` meteor countdown, stocks, dino cards, zero-lag projected tags, off-screen directional arrows)
- [x] Implement Victory Laser Blast + Defeat Meteor Impact 3D cutscenes and AWS Top 5 leaderboard screen in [`src/game3d/GameApp3D.ts`](./src/game3d/GameApp3D.ts) and `HudOverlay`

## Phase 3: Exterior World, Dinobot AI, Mutation Totem, Puzzle & Mini-Dino
- [x] Implement pure [`src/domain/dinobotBrain.ts`](./src/domain/dinobotBrain.ts) and [`src/domain/puzzleLogic.ts`](./src/domain/puzzleLogic.ts) with unit tests
- [x] Implement [`src/game3d/ExteriorManager3D.ts`](./src/game3d/ExteriorManager3D.ts): West chili bushes & meat nests (`6s` regen, clear of walkways), Mutation Totem (`2.5s` channel), 2-plate puzzle (`0/2`..`2/2`), rolling CCD boulder, cage/chest unlock animations, and Mini-Dino (`45s` automated meat carrier)
- [x] Wire Dinobot autonomous AI + instant hat-throw interruption in [`src/game3d/GameApp3D.ts`](./src/game3d/GameApp3D.ts)

## Phase 4: Unique Abilities, Fires, Extinguisher & Pterodactyls
- [x] Implement Velociraptor Dash, Triceratops `2.2x` chop + boulder-shoving Charge (`F`), and Pyroraptor Flame Cone
- [x] Implement [`src/game3d/HazardsManager3D.ts`](./src/game3d/HazardsManager3D.ts) (`8s` fire propagation, foam extinguisher suppression, danger-zone wildfires)
- [x] Implement 3D Pterodactyl (>30% laser charge threshold, `28s` raids, swoop loot theft, ability repel)

## Phase 5: Procedural Audio, 3D Menu Showcase, 2P Local Co-op & AWS Client
- [x] Implement [`src/systems/AudioSystem.ts`](./src/systems/AudioSystem.ts) backed by embedded NumPy WAV buffers + Web Audio fallback
- [x] Implement 3D orbiting taqueria Menu showcase + mode selector (`1P` vs `2P`) in `HudOverlay` & `GameApp3D`
- [x] Complete `2P` Local Co-op controls and dynamic zoom camera (`camTarget` + `camZoom`)
- [x] Implement Zod schemas in [`src/domain/schemas.ts`](./src/domain/schemas.ts), [`src/domain/leaderboardValidation.ts`](./src/domain/leaderboardValidation.ts), and [`src/services/awsService.ts`](./src/services/awsService.ts)

## Phase 6: AWS Infrastructure, Visual/Physics Audit, Optimization & QA
- [x] Create [`infra/aws/template.yaml`](./infra/aws/template.yaml), [`infra/aws/lambdas/scores/index.mjs`](./infra/aws/lambdas/scores/index.mjs), and [`infra/aws/README.md`](./infra/aws/README.md)
- [x] Add unit tests for domain, AWS service, Lambda handler, and Rapier3D physics (`tests/engine3d/physicsWorld.test.ts` — 8 test files, 25 tests passing)
- [x] Optimize draw calls (`InstancedMesh` batching, pooled materials), adaptive software WebGL scaling, HUD/telemetry throttling, parallel camera glide, and zero-lag `updateMatrixWorld` label projections
- [x] Complete multi-pass visual/physics frame audit and live browser verification (`0` console errors, `0` failed requests, `23/23` PBR textures verified)
- [x] Update documentation and verify `tsc --noEmit`, `vitest run`, and `vite build` (`dist/`)

## Phase 7: AAA 3D Overhaul — Skeletal Dinosaurs, Sculpted Food, Open World & 3 Dimensional Realms
- [x] Upgrade [`scripts/generate_assets.py`](./scripts/generate_assets.py) to `512x512` PBR maps (`44` PNG textures including `tortilla`, `meat_raw`, `meat_cooked`, `sandstone`, `ice`, `lava`, `canyon`) and `20` 16-bit WAV SFX
- [x] Implement articulated skeletal rigs (`DinoRigBuilder.ts`), expressive procedural animator (`DinoAnimator3D.ts` with blinking eyelids, jaw roars/flames, 3-joint strides, chop strikes), and 4-stage Chef Hat parabolic throw with foot-catch kick -> head bounce
- [x] Implement sculpted realistic 3D food (`FoodMeshBuilder.ts`: curved U-shell tacos, carne asada, marbled bone-in steaks, curved chiles), layered Taquería assembly previews, Aztec gyro Laser Core, and T-Rex idol Totem
- [x] Expand playable Open World valley to `136m x 108m` across 5 biomes with GLSL Sky Dome (`SkyDomeBuilder.ts`), lava rivers & bridges, fossil ribcage arches, `papel picado`, volcano caldera, Mayan pyramid, crystal waterfall cliff, `6` Golden Relics, `3` breakable boulders, and `3` speed geysers
- [x] Build `3` playable Dimensional Puzzle Realms ([`src/domain/realmPuzzleLogic.ts`](./src/domain/realmPuzzleLogic.ts) + [`src/game3d/RealmManager3D.ts`](./src/game3d/RealmManager3D.ts)): *Santuario de Magma*, *Templo del Sol Jurásico*, and *Caverna de Cristales Congelados* (`7x5` sliding frost cube solver) with unit tests (`9` test files, `28` tests passing)
- [x] Implement `Mundo Abierto (Exploración Libre)` mode, `C` camera presets (`Aventura` / `Cerca` / `Táctica`) + mouse wheel zoom, Radar Mini-Map & Realm Objective HUD card, circular SVG hat cooldown ring, and horizon/HUD visual polish fixes

## Phase 8: Gameplay Feel, Pause/Audio, Dynamic Weather, Combos & Gamepad Polish
- [x] Implement full Pause Menu (`Esc` / `P` / `⏸`) with Resume, Warp Home (`H` / Mini-Map click), Restart, Main Menu, Open World Save Reset, SFX/Music sliders, and Hardware Bloom toggle
- [x] Implement adaptive multi-mood Web Audio procedural soundtrack (`MENU`, `OVERWORLD`, `URGENT`, `MAGMA_SANCTUARY`, `SUN_TEMPLE`, `CRYSTAL_CAVERN`) with independent SFX/Music gain buses in [`src/systems/AudioSystem.ts`](./src/systems/AudioSystem.ts)
- [x] Implement pure [`src/domain/gameplayModifiers.ts`](./src/domain/gameplayModifiers.ts): Difficulty Presets (`Normal` / `Volcánico` / `Extinción`), Timed Special Taco Orders, Delivery Combo Streaks (`x2..x4`), Mastery Rank (`S/A/B/C`) + Achievements/Medals, and 8-way Exploration Compass
- [x] Implement Zod-validated Open World `localStorage` auto-save ([`src/services/openWorldSave.ts`](./src/services/openWorldSave.ts)) restoring relics, breakables, and conquered portals
- [x] Implement hardware-only `EffectComposer` + `UnrealBloomPass` + `OutputPass`, meteor storm crimson SkyDome shader + meteor scaling/trail sparks, periodic NW volcano eruptions, HTML5 [`GamepadInput`](./src/game3d/GamepadInput.ts) for 1P/2P, and branded WASM/texture splash loader (`index.html`, `src/main.ts`)
- [x] Add regression unit tests ([`tests/domain/gameplayModifiers.test.ts`](./tests/domain/gameplayModifiers.test.ts), [`tests/services/openWorldSave.test.ts`](./tests/services/openWorldSave.test.ts)) and verify `tsc --noEmit`, `vitest run`, and `vite build`

## Phase 9: Procedural Dinosaur Audio, Danger Atmosphere, HUD Recipes & Extinction Event (Three.js + DOM HUD + Web Audio)
- [x] **Preparatory Task:** Add dinosaur vocalization cooldown/pitch constants, Pterodactyl danger red-tint & music tempo parameters, and Extinction (`EXTINCTION_THRESHOLD_SECONDS = 10`, `#cc0000`, `0.30`–`0.40` pulse) constants to [`src/config/gameConfig.ts`](./src/config/gameConfig.ts); document specifications in [`GDD.md`](./GDD.md) and [`TASKS.md`](./TASKS.md)
- [x] **Phase 9.1 — Procedural Dinosaur Vocalizations & Adaptive Danger/Extinction Audio:** Synthesize species-distinct Web Audio vocalizations (`Velociraptor`, `Triceratops`, `Pyroraptor`, `Pterodactyl`, `Mini-Dino`) with global/per-dino cooldowns & pitch variation, plus `DANGER`/`EXTINCTION` music tempo modes and extinction alarm in [`src/systems/AudioSystem.ts`](./src/systems/AudioSystem.ts) & [`src/domain/atmosphereAndAudioLogic.ts`](./src/domain/atmosphereAndAudioLogic.ts), wired into [`src/game3d/GameApp3D.ts`](./src/game3d/GameApp3D.ts), [`src/game3d/HazardsManager3D.ts`](./src/game3d/HazardsManager3D.ts), and [`src/game3d/ExteriorManager3D.ts`](./src/game3d/ExteriorManager3D.ts)
- [x] **Phase 9.2 — Dynamic Pterodactyl Danger Atmosphere & M2 Extinction Siren/Ash:** Add smooth red danger overlay (`#ff2222`, target alpha `0.16 ± 0.025`, `transitionSpeed: 2.5`), blinking threatened target badges, seamless `OVERWORLD` (~115 BPM marimba) <-> `DANGER` (~155 BPM minor staccato + screech echoes) Web Audio sequencer, `startExtinctionAlarm()` / `stopExtinctionAlarm()` detuned siren + 1 Hz sub-bass, falling ash/ember particles, and progressive camera micro-tremor in [`src/systems/AudioSystem.ts`](./src/systems/AudioSystem.ts), [`src/game3d/HazardsManager3D.ts`](./src/game3d/HazardsManager3D.ts), [`src/ui/HudOverlay.ts`](./src/ui/HudOverlay.ts), [`src/ui/styles.css`](./src/ui/styles.css), and [`src/game3d/GameApp3D.ts`](./src/game3d/GameApp3D.ts)
- [x] **Phase 9.3 — HUD Recipe Visibility & Diegetic Assembly Indicators (M3):** Add compact top-left Recipe Quick-Reference panel (`< 4%` screen footprint at `1280x720`) with real-time carried/nearest-assembly ingredient checks and next-step pulse, plus miniature diegetic slot badges & golden ready glow over both Assembly Tables in [`src/ui/HudOverlay.ts`](./src/ui/HudOverlay.ts), [`src/ui/styles.css`](./src/ui/styles.css), and [`src/game3d/KitchenManager3D.ts`](./src/game3d/KitchenManager3D.ts)
- [x] **Phase 9.4 — QA & Regression Tests:** Verify state priority (`Extinction #cc0000 0.30–0.40` overrides `Pterodactyl #ff2222 0.16`), clean alarm/tint teardown on `END`/`MENU`/`PAUSE`, and add unit tests in [`tests/domain/atmosphereAndAudioLogic.test.ts`](./tests/domain/atmosphereAndAudioLogic.test.ts) *(pending local `npm run build` & `npm test` verification)*

## Phase 10: Spicy Laser Overheat & Cryo S3 Cube
- [x] Audit the existing `MAX_SPICY_OVERHEAT`, meltdown/spawn timers, `CRYO_S3_CUBE` item label and procedural mesh. The active Three.js implementation is in [`src/engine3d/FoodMeshBuilder.ts`](./src/engine3d/FoodMeshBuilder.ts), not a Phaser `BootScene`.
- [x] Implement mission-mode spicy heat tracking, classic-taco immunity, critical delivery lock, countdown, pulsing red core VFX, ice-cube cooling, and meltdown defeat handling across [`src/domain/laserOverheatLogic.ts`](./src/domain/laserOverheatLogic.ts), [`src/game3d/KitchenManager3D.ts`](./src/game3d/KitchenManager3D.ts), and [`src/game3d/GameApp3D.ts`](./src/game3d/GameApp3D.ts).
- [x] Spawn one randomized cube at a traversable exterior resource-node position at `120s`, and add heat/countdown, spawn alert, and custom defeat reason presentation in [`src/ui/HudOverlay.ts`](./src/ui/HudOverlay.ts) and [`src/ui/styles.css`](./src/ui/styles.css).
- [x] Add state-transition regression coverage in [`tests/domain/laserOverheatLogic.test.ts`](./tests/domain/laserOverheatLogic.test.ts).
- [x] Run `npm run build` and `npm test` locally to verify the complete integration.

## Phase 11: Organic Non-Square Open World, Full 3D Physics Collisions & AWS S3 Cryo Bucket 3-Marker Hunt
- [x] Create [`src/domain/worldShape.ts`](./src/domain/worldShape.ts) defining the multi-lobed organic oval valley boundary, S-curved river/stream splines, and clamping helpers with unit tests ([`tests/domain/worldShape.test.ts`](./tests/domain/worldShape.test.ts)).
- [x] Replace rectangular world terrain & Mini-Map quadrants with organic curved biome islands, Catmull-Rom pathways, chamfered Taquería courtyard with cylindrical watchtowers, 72-rock canyon cliff rim, and a matching 48-segment Rapier3D oval perimeter + sub-stepped anti-tunneling capsule movement in [`src/engine3d/PhysicsWorld.ts`](./src/engine3d/PhysicsWorld.ts), [`src/engine3d/WorldBuilder.ts`](./src/engine3d/WorldBuilder.ts), and [`src/ui/HudOverlay.ts`](./src/ui/HudOverlay.ts).
- [x] Complete Rapier3D collision coverage for all trees, chili bushes, meat nests, ribcage arch feet, hoodoo spires, ruin columns, crystal spires, bridge curbs/rails, portal pillars, kitchen stations, iron cage, golden chest, magma forge, and sliding Frost Cubes across [`src/game3d/ExteriorManager3D.ts`](./src/game3d/ExteriorManager3D.ts), [`src/game3d/KitchenManager3D.ts`](./src/game3d/KitchenManager3D.ts), and [`src/game3d/RealmManager3D.ts`](./src/game3d/RealmManager3D.ts) with regression tests in [`tests/engine3d/physicsWorld.test.ts`](./tests/engine3d/physicsWorld.test.ts).
- [x] Redesign `CRYO_S3_CUBE` into a 3D animated AWS S3 Bucket with translucent ice cubes & spinning 6-point snowflake ([`src/engine3d/FoodMeshBuilder.ts`](./src/engine3d/FoodMeshBuilder.ts)), expand overheat countdown to `25s`, and spawn 3 dispersed icy beacons (1 real + 2 fake decoys) every time critical overheat triggers, complete with Mini-Map, Compass, and off-screen arrow guidance.
- [x] Verify `npm run typecheck`, `npm test`, and `vite build` cleanly.

## Phase 12: Crystal River & Oasis, Expanded Open World, Colossal Horizon Vistas & Victory Laser Taco Rain
- [x] Fix North white strip bug by replacing `north_stream_ice` with custom animated GLSL crystal-water & radial spring-pool shaders, mossy bank stones/reeds, and lush sculpted oasis lagoons at `x = ±21.5`, plus animated molten lava river with a 3rd stone bridge at `z = +24` ([`src/engine3d/WorldBuilder.ts`](./src/engine3d/WorldBuilder.ts)).
- [x] Expand organic open-world valley bounds to `86 × 68` m (`172m × 136m`) across [`src/config/gameConfig.ts`](./src/config/gameConfig.ts), biome islands, canyon arches, ruin columns, 32 palms, relics, breakables, and Cryo S3 candidates, updating [`tests/domain/worldShape.test.ts`](./tests/domain/worldShape.test.ts) & [`tests/engine3d/physicsWorld.test.ts`](./tests/engine3d/physicsWorld.test.ts).
- [x] Restore & enlarge 360° colossal horizon landmarks (`72m` volcano + lava veins, 7-tier Mayan Sun Pyramid + obelisks + sunbeam, 5-peak waterfall massif, South Terracotta Mesas, double mountain ring) with expanded SkyDome radius (`420`), far camera plane (`560`), and crisp Overworld fog (`0.0021`).
- [x] Build 4-stage Victory Laser Destruction & endless 3D Taco Rain cutscene across [`src/domain/victoryCutsceneLogic.ts`](./src/domain/victoryCutsceneLogic.ts), [`src/engine3d/VictoryCutscene3D.ts`](./src/engine3d/VictoryCutscene3D.ts), [`src/systems/AudioSystem.ts`](./src/systems/AudioSystem.ts), [`src/game3d/GameApp3D.ts`](./src/game3d/GameApp3D.ts), [`src/ui/HudOverlay.ts`](./src/ui/HudOverlay.ts), [`src/ui/styles.css`](./src/ui/styles.css), and [`tests/domain/victoryCutsceneLogic.test.ts`](./tests/domain/victoryCutsceneLogic.test.ts).
- [x] Run final `npm run typecheck`, `npm test`, `npm run build`, live browser QA, commit & push to `origin/main`.

## Phase 13: Music World Chill Mode (Interactive Piano Studio + Dancing Companion Dino)
- [x] Add `'MUSIC_CHILL'` to `PlayStyle` ([`src/types/gameTypes.ts`](./src/types/gameTypes.ts)) and implement equal-tempered pitch math & 25-key 2-octave chromatic layout in [`src/domain/musicStudioLogic.ts`](./src/domain/musicStudioLogic.ts) with unit tests in [`tests/domain/musicStudioLogic.test.ts`](./tests/domain/musicStudioLogic.test.ts).
- [x] Add polyphonic Web Audio synthesis (`PIANO`, `MARIMBA`, `GUITAR`, `SYNTH`) and 96 BPM lo-fi groove percussion (`playMusicalNote`, `playChillBeatStep`) to [`src/systems/AudioSystem.ts`](./src/systems/AudioSystem.ts).
- [x] Add rhythmic 3D dino dance animation (`danceEnergy`, `dancePhase`) in [`src/engine3d/DinoAnimator3D.ts`](./src/engine3d/DinoAnimator3D.ts) & [`src/game3d/DinoController3D.ts`](./src/game3d/DinoController3D.ts), plus the isolated 3D Music Amphitheater & walkable 25-key 3D piano floor in [`src/engine3d/MusicWorld3D.ts`](./src/engine3d/MusicWorld3D.ts) (`MUSIC_WORLD` SkyDome + Rapier floor at `x = 640`).
- [x] Build interactive 2-octave Piano Dock UI (`HudOverlay.ts`, `styles.css`) and wire `MUSIC_CHILL` mode in [`src/game3d/GameApp3D.ts`](./src/game3d/GameApp3D.ts).

