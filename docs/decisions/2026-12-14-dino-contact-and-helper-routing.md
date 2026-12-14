# ADR 004 — Dino contact and companion routing

Accepted on 2026-12-14.

## Context

Two kinematic sweeps could target overlapping positions before the same physics step. A head-on test at 60 Hz measured 1.071 m between centers for 1.08 m of combined diameter. Coincident idle spawns stayed together. The rescued helper used fixed gate waypoints and chose the first cooked batch without considering spoilage or other helpers.

## Decision

- Sweep the horizontal circles of the two upright capsules against the other player's pending kinematic position. The sum of the Rapier collider radii defines contact. Stop at direct contact, preserve rest and retreat, and spend continued inward movement along the contact arc. Try the opposite side if scenery blocks the first slide. Correct penetration after a shared spawn.
- Use Rapier to sweep each adjusted move against scenery and dynamic bodies. Lift the invisible capsule above the floor margin to prevent straight steps from deflecting on flat ground. Only player bodies are kinematic in this world.
- The previous camera and facing margins kept the dinos from touching. Keep the visual response in the animation layer. The measured reach of the animated muzzle controls a sideways turn without changing positions or interaction aim.
- Route both kinds of companions through the existing bounded path search. Dinobot checks segments with the same circle sweep as movement and can keep its place when approached. The smaller kitchen helper uses a 0.4 m probe, avoids both players and does not block them.
- Assign table slots to loaded helpers before new jobs. Renew claims every frame. Prefer reachable cooking deadlines and use spare capacity for tortillas. Keep the 45 s lifetime tied to active kitchen time.
- Keep continuously projected labels independent from the slower HUD snapshot. Reuse realm objective rows and the valley outline.

Verified the installed `@dimforge/rapier3d-compat` 0.21.0 declarations against the [character controller filtering guide](https://rapier.rs/docs/user_guides/javascript/character_controller/#filtering) and [kinematic translation API](https://rapier.rs/javascript3d/classes/RigidBody.html#nextTranslation) on 2026-12-14.

## Tradeoffs

Movement order affects which player reserves space first. A passage physically narrower than two players may still require backing out. Kitchen deadlines use straight-line distance as a lower bound. Detours or moving obstacles can still cost a batch.

## Validation

Run `npm test` and `npm run build`. Coverage includes contact and animated head clearance at 24, 60 and 120 Hz, turning in place, immediate retreat, passing a stationary partner beside a wall, straight travel after teleportation, overlapping spawns, narrow routes, actual kitchen deliveries, orb resets and solar gate escape.

## Affected documents

- [Game design](../../GDD.md)
- [Controls and verification](../../README.md)
