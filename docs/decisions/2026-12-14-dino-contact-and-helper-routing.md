# ADR 004 — Dino contact and companion routing

Accepted on 2026-12-14.

## Context

Two kinematic sweeps could target overlapping positions before the same physics step. A head-on test at 60 Hz measured 1.071 m between centers for 1.08 m of combined diameter. Coincident idle spawns stayed together. The rescued helper used fixed gate waypoints and chose the first cooked batch without considering spoilage or other helpers.

## Decision

- Use the other player's pending kinematic position to limit approach per movement substep. Preserve retreat, add lateral motion on a direct approach and separate overlapping capsules gradually. Rapier still sweeps each adjusted move against geometry and dynamic bodies. Only player bodies are kinematic in this world.
- A follow-up report showed two visible heads intersecting even when the 1.08 m capsule diameter check passed. Estimate reach along the contact normal from the current turn, shoulders, snout and tail. Keep extra depth clearance for the camera. Lift the invisible capsule above the floor margin to prevent straight steps from deflecting on flat ground.
- Route both kinds of companions through the existing bounded path search. The hat partner checks route segments against the player's pending position, leaves passing space and steps aside when approached. The smaller kitchen helper uses a 0.4 m probe, avoids both players and does not block them.
- Assign table slots to loaded helpers before new jobs. Renew claims every frame. Prefer reachable cooking deadlines and use spare capacity for tortillas. Keep the 45 s lifetime tied to active kitchen time.
- Keep continuously projected labels independent from the slower HUD snapshot. Reuse realm objective rows and the valley outline.

Verified the installed `@dimforge/rapier3d-compat` 0.21.0 declarations against the [character controller filtering guide](https://rapier.rs/docs/user_guides/javascript/character_controller/#filtering) and [kinematic translation API](https://rapier.rs/javascript3d/classes/RigidBody.html#nextTranslation) on 2026-12-14.

## Tradeoffs

Movement order affects which player reserves space first. A passage physically narrower than two players may still require backing out. Kitchen deadlines use straight-line distance as a lower bound. Detours or moving obstacles can still cost a batch.

## Validation

Run `npm test` and `npm run build`. Coverage includes animated head and chest clearance at 24, 60 and 120 Hz, tail clearance during a turn, wall contact, straight travel after teleportation, overlapping spawns, a blocked route, actual kitchen deliveries, orb resets and solar gate escape.

## Affected documents

- [Game design](../../GDD.md)
- [Controls and verification](../../README.md)
