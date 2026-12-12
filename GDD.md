# GDD: RexSurvivor

## 1. Concept & Objective

A team of prehistoric chef dinosaurs must frantically prepare tacos to power a Giant Defense Laser and destroy an approaching meteor before it impacts Earth. **RexSurvivor** blends chaotic Overcooked-style kitchen coordination in the central arena with semi-open-world resource foraging, fast pressure-plate puzzles, mini-dino rescues, wildfire suppression, and pterodactyl defense across the outer quadrants.

- **Genre:** 2D Top-Down Co-op Kitchen Action + Semi-Open World Exploration
- **Engine & Stack:** Phaser 3 (`3.90.0`), strict TypeScript (`5.9.3`), Vite (`6.4.6`), Web Audio API
- **Assets Policy:** 100% procedural graphics (Phaser `Graphics` / `generateTexture`) and 100% procedural audio (Web Audio API oscillators and filtered noise). Zero external `.png` or `.mp3` dependencies.
- **UI Language:** In-game player-facing labels, alerts, and floating feedback appear in Spanish (e.g., `"1 Jugador (Modo Sombrero + Dinobot)"`, `"2 Jugadores Local"`, `"¡AVISTAMIENTO DE PTERODÁCTILO!"`, `"+15% LÁSER"`, `"+25% LÁSER"`, `"+35% LÁSER"`, `"¡CHILE AGOTADO!"`, `"¡DINOBOT RECOLECTANDO!"`).

## 2. Folder Architecture

- `src/main.ts`: Phaser 3 bootstrap (`1280x720`, `Phaser.Scale.FIT`, Arcade Physics).
- `src/config/gameConfig.ts`: Centralized balancing constants (timings, speeds, laser charges, cooldowns, bounds).
- `src/types/gameTypes.ts`: Shared TypeScript enums, union types, and data contracts.
- `src/domain/`: Pure, framework-agnostic game rules and validation logic:
  - `recipeLogic.ts`: Chopping, grilling, burning, assembly, and laser charge rules.
  - `dinobotBrain.ts`: Autonomous Dinobot state transitions and kitchen-gate waypoint routing.
  - `puzzleLogic.ts`: Pressure plate puzzle state, rewards, and Mutation Totem cycling.
  - `leaderboardValidation.ts`: Team name validation and leaderboard ranking.
- `src/scenes/BootScene.ts`: Procedural texture generation for dinosaurs, chef hat, tiles, stations, items, enemies, mini-dinos, particles, and meteor.
- `src/scenes/MenuScene.ts`: Title screen (`"REXSURVIVOR"`), mode selector (`1P` vs `2P`), controls guide, and prehistoric recipe-of-the-day banner.
- `src/scenes/GameScene.ts`: `2000x1500` seamless world simulation, camera control, input routing, spawns, hazards, and win/loss triggers.
- `src/scenes/UIScene.ts`: Parallel HUD scene (laser charge bar, `240s` meteor countdown, crate stock pills, dino status cards, alerts, off-screen directional arrows).
- `src/scenes/EndScene.ts`: Victory (vertical laser shattering meteor) / Defeat (meteor impact explosion) screen with team score submission and Top 5 AWS leaderboard.
- `src/entities/Dinosaur.ts`: Playable dinosaur with class switching, 1-item hand slot, abilities, Chef Hat ownership, and Dinobot AI integration.
- `src/entities/ChefHat.ts`: Parabolic chef hat throw (`0.45s` flight, ground shadow, foot-bounce reception, `1.5s` cooldown ring).
- `src/entities/Pterodactyl.ts`: Aerial raider that spawns when laser > 30% every `28s`, swoops to steal tacos or ingredients, and drops loot when repelled by abilities.
- `src/entities/MiniDino.ts`: Rescued helper (`45s` duration) that automatically carries cooked meat from comales to assembly tables.
- `src/entities/ResourceNode.ts`: Regenerating West-quadrant chili bushes and prehistoric meat nests (`6s` regeneration).
- `src/entities/PushableRock.ts`: Movable stone block for the East-quadrant pressure-plate puzzle.
- `src/systems/EventBus.ts`: Typed event bridge between `GameScene` and `UIScene`.
- `src/systems/KitchenSystem.ts`: Interactive crates, chopping boards, comales, assembly tables, trash, extinguisher stand, ground drops, and central Laser Core.
- `src/systems/FireSystem.ts`: Animated flames, `8s` fire propagation, extinguisher foam suppression, and wildfire rewards.
- `src/systems/AudioSystem.ts`: Procedural Web Audio synthesizer.
- `src/services/awsService.ts`: REST client for AWS API Gateway + Lambda + DynamoDB (+ optional Bedrock) with automatic `localStorage` fallback.
- `infra/aws/`: AWS SAM template (`template.yaml`) and Node.js 22 Lambda (`lambdas/scores/index.mjs`).

## 3. World Design (`2000 x 1500 px`)

Seamless 4-quadrant world with no loading screens:

1. **Center (`x: 700..1300`, `y: 500..1000`) — La Taquería & Laser Core**
   - Warm tiled kitchen floor enclosed by low stone walls with 4 wide exits (North, South, East, West).
   - **Laser Core** (`1000, 750`): Accepts finished tacos and golden chilies; displays an energy ring filling from `0%` to `100%`.
   - **Stations:**
     - Tortilla Crate (infinite stock `∞`)
     - Meat Crate (finite: starts at `5`, max `10`)
     - Chili Crate (finite: starts at `3`, max `8`)
     - 2 Chopping Boards
     - 2 Comales / Grills
     - 2 Assembly Tables
     - 1 Trash Can
     - 1 Fire Extinguisher Stand
2. **West (`x: 100..650`, `y: 300..1200`) — Volcanic Chili & Meat Garden**
   - 4 harvestable Chili bushes (`6s` regeneration after harvest).
   - 3 prehistoric Meat nests (`6s` regeneration after harvest).
   - Harvest time: `1.2s` for active human players, `4.0s` for Dinobot.
3. **East (`x: 1350..1900`, `y: 300..1200`) — Puzzle Ruins & Ancestral Totem**
   - **Mutation Totem:** Channels for `2.5s` to cycle the active dinosaur class (`Velociraptor` -> `Triceratops` -> `Pyroraptor`).
   - **2-Plate Pressure Puzzle:** Activating both stone pressure plates simultaneously (with both dinosaurs or by pushing the movable boulder onto one plate while standing on the other) unlocks the reward cage—alternating between releasing a **Mini-Dino Ayudante** (`45s`) and opening a **Cofre de Chile Dorado** (`+35%` direct laser fuel item).
4. **North (`y: 60..430`) & South (`y: 1070..1440`) — Danger & Rescue Zones**
   - Spontaneous bush wildfires erupt periodically, blocking corridors until extinguished with the kitchen fire extinguisher (rewarding bonus supplies).

## 4. Recipes, Classes & Threat Rules

### Recipes & Laser Fuel
- **Taco Clásico** (`Tortilla + Cooked Meat + 1 Chopped Chili`): `+15%` Laser Charge.
- **Taco Súper Picante** (`Tortilla + Cooked Meat + 2 Chopped Chilies`): `+25%` Laser Charge.
- **Chile Dorado** (East Puzzle Reward): `+35%` Laser Charge directly upon delivery to Laser Core.
- **Comal Cooking:** Raw meat cooks in `4.5s`; chopped meat cooks in `2.5s`. Leaving cooked meat on the comal for `4.0s` extra burns it and ignites a fire.

### Dinosaur Classes & Abilities (`F` in 1P; `Q`/`F` for P1, `Shift` for P2 in 2P)
- **Velociraptor (Green):** Fast movement (`310 px/s`) + **Dash** (`F`, speed burst + trail particles).
- **Triceratops (Blue):** `2.2x` faster chopping + **Embestida / Charge** (`F`, armored lunge that shoves puzzle boulders and stuns pterodactyls).
- **Pyroraptor (Red):** **Cono de Fuego** (`F`, flame cone that instantly cooks meat on a targeted comal; if no comal is in front, ignites the ground).

### Chef Hat & Dinobot AI (1P Mode)
- Pressing `Q` or `Shift` throws the Chef Hat (`0.45s` parabolic arc, `1.5s` cooldown) to the partner dinosaur, transferring player control and smoothly panning the camera.
- The dinosaur without the hat becomes **Dinobot**: monitors kitchen crate stock, travels through kitchen gates to the West quadrant, harvests missing Chili/Meat in `4.0s`, and deposits it into kitchen crates. Throwing the hat to Dinobot interrupts AI immediately and hands control back to the player.

### Threats
- **Spreading Fires:** Ignite from burned comal meat or spontaneous North/South danger-zone eruptions. Unattended flames spread every `8s` until extinguished.
- **Pterodactyl Raids:** Once Laser Charge exceeds `30%`, a pterodactyl spawns every `28s` with a HUD warning (`"¡AVISTAMIENTO DE PTERODÁCTILO!"`), swoops in to snatch assembled tacos or ground items, and flees unless repelled with any active dinosaur ability (`F` / `Q` / `Shift`).

## 5. Controls & Game Modes

- **1 Jugador (Modo Sombrero + Dinobot):** Move `WASD` or `Arrows` · Interact `E` or `Space` · Throw Hat `Q` or `Shift` · Class Ability `F`
- **2 Jugadores Local:**
  - Player 1: Move `WASD` · Interact `E` · Class Ability `Q` (or `F`)
  - Player 2: Move `Arrows` · Interact `Enter` · Class Ability `Shift`
  - Dynamic co-op camera centers between both dinosaurs and zooms smoothly to keep both visible.

## 6. AWS Serverless Deployment Architecture

- **AWS Amplify:** Builds from GitHub (`amplify.yml`) and serves `dist/` over HTTPS.
- **Amazon API Gateway (HTTP API):** Exposes CORS-enabled `POST /scores`, `GET /leaderboard`, and `GET /recipe`.
- **AWS Lambda (Node.js 22):** Validates submissions, reads/writes DynamoDB, and optionally queries Amazon Bedrock for creative prehistoric taco names.
- **Amazon DynamoDB:** Table `RexSurvivorScores` (`id` partition key, `timeRemaining` sort key, `LeaderboardIndex` GSI).
