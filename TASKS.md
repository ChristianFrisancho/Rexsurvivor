# RexSurvivor Implementation Checklist

## Phase 0: Toolchain, Documentation & Core Contracts
- [x] Initialize `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `index.html`, `.env.example`, and `amplify.yml`
- [x] Pin Phaser `^3.90.0` (Phaser 3), Vite `^6.4.6`, TypeScript `^5.9.3`, Vitest `^3.2.7`
- [x] Author `GDD.md`, `TASKS.md`, and ADR `docs/decisions/2026-12-12-architecture-and-aws-readiness.md`
- [x] Create `src/types/gameTypes.ts`, `src/config/gameConfig.ts`, `src/systems/EventBus.ts`, and `src/main.ts`

## Phase 1: Procedural Graphics, World Map, Dinosaurs & Chef Hat
- [x] Implement `src/scenes/BootScene.ts` with 100% procedural textures
- [x] Implement `src/entities/Dinosaur.ts` with smooth movement, collisions, animations, and item slot
- [x] Implement `src/entities/ChefHat.ts` with parabolic throw, shadow, foot bounce, and `1.5s` cooldown arc
- [x] Build `2000x1500` 4-quadrant world and kitchen boundaries in `src/scenes/GameScene.ts`
- [x] Verify Phase 1 build (`npm run build`)

## Phase 2: Kitchen Stations, Recipes, Laser Core, HUD & EndScene
- [x] Implement pure `src/domain/recipeLogic.ts` and unit tests
- [x] Implement `src/systems/KitchenSystem.ts` (crates, chopping boards, comales, assembly, trash, extinguisher stand, Laser Core)
- [x] Implement parallel `src/scenes/UIScene.ts` (laser bar, `240s` meteor countdown, stocks, dino cards, alerts, edge arrows)
- [x] Implement `src/scenes/EndScene.ts` (victory laser animation + defeat meteor impact)
- [x] Verify Phase 2 tests and build (`npm test && npm run build`)

## Phase 3: Exterior World, Dinobot AI, Mutation Totem, Puzzle & Mini-Dino
- [x] Implement pure `src/domain/dinobotBrain.ts` and `src/domain/puzzleLogic.ts` with unit tests
- [x] Implement `src/entities/ResourceNode.ts` (West chili bushes & meat nests with `6s` regen)
- [x] Implement `src/entities/PushableRock.ts`, Mutation Totem (`2.5s` channel), and 2-plate pressure puzzle
- [x] Implement `src/entities/MiniDino.ts` (`45s` automated cooked-meat transfer)
- [x] Wire Dinobot autonomous AI + smooth hat interruption in `Dinosaur.ts` and `GameScene.ts`
- [x] Verify Phase 3 tests and build (`npm test && npm run build`)

## Phase 4: Unique Abilities, Fires, Extinguisher & Pterodactyls
- [ ] Implement Velociraptor Dash, Triceratops `2.2x` chop + Charge, and Pyroraptor Flame Cone
- [ ] Implement `src/systems/FireSystem.ts` (`8s` fire spread, path blocking, foam extinguisher, danger-zone wildfires)
- [ ] Implement `src/entities/Pterodactyl.ts` (>30% laser threshold, `28s` raids, loot theft, ability repel)
- [ ] Verify Phase 4 tests and build (`npm test && npm run build`)

## Phase 5: Procedural Audio, MenuScene, 2P Local Co-op & AWS Client
- [ ] Implement `src/systems/AudioSystem.ts` using Web Audio API
- [ ] Implement `src/scenes/MenuScene.ts` (`1P` vs `2P` selector, controls guide, recipe banner)
- [ ] Complete `2P` Local Co-op inputs and dynamic zoom camera in `GameScene.ts`
- [ ] Implement `src/domain/leaderboardValidation.ts`, `src/services/awsService.ts`, and `EndScene.ts` leaderboard UI
- [ ] Verify Phase 5 tests and build (`npm test && npm run build`)

## Phase 6: AWS Infrastructure, Juice Polish, Docs & End-to-End Browser QA
- [ ] Create `infra/aws/template.yaml`, `infra/aws/lambdas/scores/index.mjs`, and `infra/aws/README.md`
- [ ] Add unit tests for AWS Lambda handler (`tests/infra/scoresLambda.test.ts`)
- [ ] Audit screen-shake, floating texts, and off-screen directional edge arrows
- [ ] Update `README.md`, `docs/README.md`, and `docs/reference/aws-deployment-guide.md`
- [ ] Run full `tsc`, `vitest`, `vite build`, and live browser verification
