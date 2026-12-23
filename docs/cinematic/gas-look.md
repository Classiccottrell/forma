# Gas look spec

Dec 21, 2026 · Research and handoff spec. No code has changed.

Gas is unlit today. Each particle is a soft dot coloured from two palette colours by a random seed, added on top of the others, and the dots get smaller as the matter turns to gas. That’s why it reads as fine speckle rather than smoke. The fix is cheap: light each particle from the rig with a scattering term, shade the side facing the light, let the cloud grow softer as it spreads, and keep a denser core. All of it lives in the particle shader, so it costs almost nothing per frame.

## Where it stands

From cc-webgl’s `src/matter/materials.ts` and Forma’s `MatterLayer.ts`:

- **Shading:** none. Colour is a mix of two palette colours by seed, with a third tint further from the camera. No light direction is used.
- **Size:** sprites shrink by up to 45% as the form turns to gas, and Gas draws 1.6× more of them. More, smaller dots is exactly the speckle look.
- **Shape:** a soft round falloff per dot, added together. Dense areas push toward white; the gain rule (√(25,000 ÷ count)) keeps it in check.
- **Spread:** #51 delays the visual spread through the midpoint, so shapes hold to about 0.55, but from 0.85 every shape becomes the same even haze.
- **Depth:** particles don’t write depth, so any depth-based blur can’t see them.

## How smoke is made to look like volume

- **Scattering toward the viewer.** Real smoke and haze scatter light mostly forward, so a cloud between you and a light glows at its edges. The standard model is the Henyey-Greenstein phase function, with one value (anisotropy, often written g) from minus 1 (light bounces back) to 1 (light carries straight through). Around 0.5 to 0.7 reads as smoke.
- **A lit side and a shadow side.** Particles facing the light are brighter and those on the far side are darker, as if the cloud shadows itself. A cheap stand-in is to shade by how far each particle sits along the light direction from the cloud’s centre, with no extra pass.
- **Size and softness.** Smoke reads as volume when its puffs grow and soften as it spreads, mixed with a few fine sharp grains.
- **A core.** Keeping the middle denser than the edges stops a cloud from becoming even noise.
- **Light shafts.** A screen-space radial blur from the light’s position over a mask of the object (the GPU Gems 3 “volumetric light scattering” technique) gives rays through gas for one extra half-resolution pass. Raymarched shafts like three-good-godrays need shadow maps and the pmndrs postprocessing composer, which Forma doesn’t use.
- **True raymarched volumes** of a 3D density texture look best but cost a full-screen march every frame and would replace Forma’s particles. Not a fit.

## Costs

| Piece | Where | Cost per frame | Use it? |
| --- | --- | --- | --- |
| Scattering from rig lights | Particle vertex shader | A few maths operations per particle | Yes |
| Lit side and shadow side | Particle vertex shader, plus one value per particle stored at sampling | Same as above | Yes |
| Growing soft puffs and a core | Particle vertex shader and the disperse mapping | None extra | Yes |
| Depth blur on particles | Particle shader | None extra | Yes, from the depth of field work |
| Light shafts | One extra half-resolution pass | Moderate, measure on a phone | Later, optional |
| Raymarched volume | Full-screen pass | High | No |

The particle count stays the same, so frame time should barely move. Gas with large soft puffs does draw more pixels per particle, so check overdraw on a phone at full Disperse.

## Build phases

G1 and G2 change cc-webgl’s shared matter shader, so they land there first, then in Forma.

1. **G1 Light the gas.**
   - Files: cc-webgl `src/matter/materials.ts`, `src/matter/glsl.ts`, `src/matter/sample.ts` (store each particle’s depth into the shape), `src/matter/index.ts`; Forma `src/runtime/MatterLayer.ts` (feed rig light directions and colours) and `src/scene/AtmosphereLayer.ts` (same for haze and dust).
   - Accept when: under the Rim rig, gas glows at the edges with the rim behind it; under Window, the lit side is clearly brighter than the far side; normals and light directions are guarded so no pixel goes NaN (a lesson from the prototype); cc-webgl’s tests pass and the built module renders without shader errors.
2. **G2 Shape the cloud.**
   - Files: cc-webgl `src/matter/materials.ts` (size and softness by Disperse, two particle sizes); Forma `src/runtime/MatterLayer.ts` (a core that disperses less than the edge, replacing #51’s visual delay if it’s no longer needed).
   - Accept when: on the Gas sheet (Soft Blob, Torus, Spring at Disperse 0.25, 0.55, 0.85 and 1), shapes still read at 0.85 and full Disperse looks like soft smoke, not speckle; dense areas don’t clip to white; frame time within 10% of before.
3. **G3 Depth blur on particles.** Shared with the depth of field work on the Roadmap tab.
4. **G4 Light shafts, optional.**
   - Files: a new pass, in cc-webgl’s proposed `lens` subpath if you approve it.
   - Accept when: shafts show only with a light behind and near the object; transparent PNGs keep their alpha; cost is measured on a phone and a mid-range laptop.

## Calls for Matt

- [ ] Should gas keep its two-colour seed mix, or take colour mainly from the light?
- [ ] Is light shafts through gas worth a later phase?
- [ ] A particle budget for phones, if overdraw at full Disperse turns out heavy?

## Sources

- [Volumetric light scattering as a post-process (GPU Gems 3 technique), three.js gist](https://gist.github.com/wonglok/2bc240ae814b44f1dc359fd3350a87b6)
- [three-good-godrays README](https://cdn.jsdelivr.net/npm/three-good-godrays@0.12.0/README.md)
- cc-webgl at main `8e864c4`: `src/matter/materials.ts`; Forma at `ad398da`: `MatterLayer.ts`, `AtmosphereLayer.ts`, PR #51
