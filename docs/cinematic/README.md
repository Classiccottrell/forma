# Forma cinematic roadmap

## Where things stand (Dec 23, 2026)

Read this first. Update it whenever a phase merges or a blocker clears.

| Phase | State | Where |
| --- | --- | --- |
| Step 0: pin cc-webgl, Solid to Gas without Liquid | On main | #57 |
| C1 lens presets, C2 placement and guides, C4 camera moves, C3 preset shots | On main | #62 (#58 to #61 merged into each other's branches first) |
| Surprise me rolls a camera shot (first part of phase 5) | On main | #63 |
| cc-webgl form weights (`uForm`) | Open | cc-webgl #8 |
| F1 finish chain, L1 rig model, G1 gas light, D1 particle blur | Not started | Need WebGL |
| Palettes (F2, L2) | Not started | Need Matt's pick of names and looks |

- **Stacked pull requests:** one whose base is another branch merges into that branch, not main. Retarget it to main before merging.
- **cc-webgl #8:** merge with a merge commit, not a squash, and keep branch `fix/matter-form-weights` until then. Forma's deploy builds the cc-webgl commit in `package.json` `ccWebgl.ref`, which lives only on that branch.
- **Preset captures:** the Pages build fails at the capture check whenever a library change lands without fresh captures (it did on Dec 23; refreshed the same day). Run `npm run presets:capture` in Chrome with a dev server on port 5183 after the library build, then commit. It forces SwiftShader, so the iMac reproduces the committed pictures; a clean `npm ci` with `cc-webgl` at `ccWebgl.ref` gives CI's bundle hash.
- **Needs a Mac with Chrome:** preset captures, the visual review steps in `app/reviews/2026-12-2*`, and all shader, lighting, finish and Gas work. Cloud agents have no WebGL.
- **Bundle budgets** (`app/scripts/check-bundle-size.mjs`): editor with context snapshot 270,000 gzip (raised Dec 22, about 2.7 KB left); the lazy editor chunk is at 216,988 of 217,000 gzip, so the next editor change needs that budget raised, with Matt's OK.
- **Next step:** F1 finish chain and L1 rig model on a Mac. Palettes wait on Matt's names (see Open questions in roadmap.md).

## Files

The plan for making Forma's output more cinematic: palettes and finish, camera and
framing, depth and blur, lighting, and the gas look. Start with
[build-loop.md](build-loop.md).

| File | What it holds |
| --- | --- |
| [build-loop.md](build-loop.md) | The ordered steps, the build, capture and review loop each agent runs, the target look, capture commands, a phase brief template and the open calls |
| [roadmap.md](roadmap.md) | The assessment and the reasoning: what holds the look back, liquid, the phases, depth of field, lighting, what belongs in cc-webgl. Other files call this the Roadmap tab |
| [lighting-rig.md](lighting-rig.md) | Lighting rig spec, phases L1 to L5 |
| [camera-framing.md](camera-framing.md) | Camera and framing spec, phases C1 to C4 |
| [finish-grade.md](finish-grade.md) | Finish and grade spec, phases F1 to F4 |
| [gas-look.md](gas-look.md) | Gas look spec, phases G1 to G4 |

These were copied on Dec 22, 2026 from a Claude Doc written Dec 20 and 21, so "this
doc", "this tab" and "I" in them mean that doc and the Claude that wrote it. From here
on, this folder is the copy to update: the doc doesn't change these files, and they
don't change the doc. The impact and effort chart from the doc isn't included.

Step 0 (pin cc-webgl, Solid to Gas without Liquid) is built in the pull request that
added this folder; see [its review note](../../app/reviews/2026-12-22-step-0/README.md).
