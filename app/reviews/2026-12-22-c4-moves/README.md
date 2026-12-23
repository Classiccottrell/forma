# C4 camera moves

Branch `cinematic/c4-camera-moves`, stacked on C2. Spec: [camera-framing.md](../../../docs/cinematic/camera-framing.md), phase C4.

## What changed

- `src/scene/cameraMoves.ts` (exported): `moveOffset(move, t, amount)` for Drift (8° sway, 12 s), Push in (10% closer and back, 10 s), Arc (40° round and back, 16 s) and Rise (8° up with a 4% push, 12 s). Each loop ends exactly where it began.
- **Editor:** a Camera move choice (Still, Drift, Push in, Arc, Rise). The move sits on top of the user's own pose: only the change since the last frame is applied, a drag or Pause motion holds it, and it carries on from the new pose. Off under reduced motion.
- **At rest:** PNG export, the context preview and the angle saved in a scene link all take the move's offset off first, through the same `formaAtRest` hook Presence uses.
- **Embeds:** `view.move` plays the move, combined with spin. Scene links carry `move`. Moves are off unless chosen, which is one answer to the open call on embeds; the other is on by default.

## Checks

- Library typecheck, harness typecheck, 192/192 tests, library build, app typecheck: pass.
- New `tests/camera-moves.test.ts`: every move ends within 0.01° of where it began after 1, 2 and 7 loops; each reaches its full range mid-loop; no frame-to-frame jump above 0.3°; amount scales it.
- Editor route bundle 266,558 / 270,000 gzip.

## Still to check in Chrome

- Each move in the editor: a drag pauses it and it resumes cleanly; frame time doesn't change.
- An exported PNG and a saved preview mid-move show the resting pose.
- An embed with `move` set, with and without `spin`.
