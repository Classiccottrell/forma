# C1 lens presets

Branch `cinematic/c1-lens-presets`, stacked on step 0. Spec: [camera-framing.md](../../../docs/cinematic/camera-framing.md), phase C1.

## What changed

- The Camera section's Lens control is in millimetres, 14 to 200 mm, with presets 24, 35, 50, 85 and 135 mm. It used to be 25 to 80° of vertical angle, which is about 15 to 54 mm, so there was no portrait or long lens.
- `fovForLens` and `lensForFov` (in `src/scene/framing.ts`, exported) convert on a fixed 24 mm frame height, so a lens looks the same in a card and a wide hero.
- The scene still stores the vertical angle (`fov`), so old scenes, links and embeds open exactly as before. Scene links now accept angles down to 6° (200 mm).
- The default stays 50° (about 26 mm). Moving the default to 85 mm is your call on the camera spec.

## Checks

- Library typecheck, harness typecheck, 186/186 tests, library build, app typecheck: pass.
- New `tests/lens.test.ts`: the conversions round-trip, and the framed object's screen height at every preset lens is within 3% of 50 mm, with nothing past the far plane up to 200 mm.
- Editor route bundle 265,134 gzip. That was 134 bytes over the old 265,000 budget, so the editor route's gzip budget is now 270,000 (your call, Dec 22), leaving about 4.9 KB for the next phases.
- App build still stops at the stale-capture check (from step 0).

## Still to do (needs Chrome)

- The object at 24, 85 and 135 mm on a few presets, with Atmosphere on. Dust sits in a shell 14 to 36 units from the centre; at 135 mm the camera is about 27 units out, so check that haze and dust still surround the object rather than sitting behind it.
- PNG export at 135 mm matches the editor.
