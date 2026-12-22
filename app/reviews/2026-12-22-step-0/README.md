# Cinematic roadmap step 0: pin cc-webgl, Solid to Gas without Liquid

Branch: `cinematic/step-0-pin-and-solid-gas`. Depends on cc-webgl branch
`fix/matter-form-weights`, which adds the `uForm` uniform.

## What changed

- **Pin.** The Pages workflow and `vercel.json` check out cc-webgl at
  `package.json`'s `ccWebgl.ref`, a full commit hash, instead of the tip of `main`.
  The daily 09:17 UTC run still picks up linefield changes, and no longer picks up
  cc-webgl ones. A cc-webgl merge now reaches the live site only when Forma bumps the
  ref.
- **Solid to Gas.** Form used to ease along one 0..2 axis (Solid 0, Liquid 1, Gas 2),
  so Solid to Gas went through Liquid: sprites faded, particles slumped toward the
  pool floor and the fluid pass switched on part-way. `MatterLayer` now eases the three
  Form weights directly and hands them to the shader through cc-webgl's `uForm`. Solid
  to Gas crossfades the two with no Liquid weight at any point. The same holds for a
  Form trigger (Drive: Form) with Gas chosen.
- **Liquid is unchanged.** Solid to Liquid, Liquid to Gas, the Liquid presets and old
  scene links behave as before.

## Checks

| Check | Main (`ad398da`, cc-webgl `8e864c4`) | Branch |
| --- | --- | --- |
| Library typecheck | Pass | Pass |
| Harness typecheck | Not run | Pass |
| Library tests | 181/181 (one timing flake on a first run) | 184/184 |
| Library build | Pass | Pass |
| App typecheck | Pass | Pass |
| App build | Pass | Stops at `presets:check`: captures are stale, as expected after a library change |
| Editor route bundle, gzip | 264,978 / 265,000 | 264,987 / 265,000 |
| cc-webgl `npm run check` | Pass, 75 tests | Pass, 78 tests |

New tests in `tests/matter.test.ts`: Solid to Gas and back from the panel keeps the
Liquid weight at exactly 0 and is a real crossfade, not a jump; a Form trigger toward
Gas keeps Liquid at 0; Solid to Liquid still reaches full Liquid. The first two fail on
main.

## Still to do (needs Chrome)

The capture scripts run headless Chrome with SwiftShader, which the cloud machine that
built this branch doesn't have. On a Mac, with cc-webgl checked out at the pinned
commit and built:

```bash
npm run build
cd app && npm run dev -- --port 5183 --strictPort
npm run presets:capture        # refreshes public/presets and preset-captures.json
npm run presets:check
node scripts/capture-gas-review.mjs
```

For the before and after, capture Gold Torus and Silver Knot part-way through a Solid
to Gas switch (about 0.3 s after picking Gas) on main and on this branch. Main should
show the slumped, faded Liquid frame; the branch should show the mesh cracking away
into gas particles. Add the frames here.
