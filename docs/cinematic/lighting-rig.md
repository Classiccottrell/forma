# Lighting rig spec

Dec 21, 2026 · Research and handoff spec. No code has changed.

Light Forma mostly with glowing panels baked into the reflection map, the way product renderers do, and drive those panels, one real key light, the contact shadow and the gas glow from a single list of lights. That makes the shading and the reflections agree by construction, costs nothing per frame, and works on 19 of Forma’s 21 materials.

The rig changes only when someone picks a preset, palette or angle, so the expensive part (rebuilding the reflection map) happens on a click, not every frame. Turning the rig with the camera is free. Area lights, shadow maps and screen-space ambient occlusion all stay out of the first build: each costs real frame time or bundle size, and the panels plus the existing contact shadow cover what they’d add.

The bundle budgets are tight. The editor route’s gzip budget is 265,000 bytes and the last measured total was 258,943 (Nov 23, before December’s merges), so the rig has to be small code, not a new library. Measure the current size before starting.

## How cinematic real-time tools light a hero object

The tools that make objects look expensive light them with big soft shapes the object can reflect, not with point lights. A glossy surface shows you the light source itself, so the shape, size and placement of each source is what the viewer reads.

- **Light panels in the environment.** drei’s Lightformers place glowing rectangles and rings around the object and bake them into the environment map. The object is lit and reflects the panels without any real light, and a commenter in that thread notes it avoids the cost of area lights. Forma’s own reverse-engineering of the Vanta generator (#44) found the same thing: the reflection map was the biggest lever, more than tone mapping or mesh detail.
- **Photographers’ layout.** A key from an angle, strip lights along the sides to draw the edges, and a low fill to lift the dark side. The ratio of key to fill sets the mood: around 2:1 reads bright and commercial, 8:1 and up reads dramatic.
- **Rim light separates the subject.** On a dark backdrop, a strip behind and to the side gives every glossy shape a bright edge. Forma only has this in two environments today.
- **Shading and reflection have to agree.** Three.js has no light linking, so the only way to keep a key light and its highlight on the same side is to build both from the same description. Forma’s current reflection panels sit in the same place for every environment, independent of its lights.
- **Tone mapping sets the base look.** Khronos PBR Neutral, which Forma uses since #40, keeps colours faithful and suits product work. AgX is flatter and a good base for grading. ACES adds contrast but shifts hues (oranges go yellow). With a grade per palette on top, Neutral stays the right default.
- **Contact and occlusion ground the object.** Soft contact shadows (Forma has one) and darkening in creases do most of the grounding. Screen-space AO passes exist, but for a single object, occlusion baked into each shape once is cheaper and steadier.

## What three.js supports and what it costs

Everything the rig needs is already in three r185, which Forma pins. Costs are relative, from how each piece works; the one measured number is the author’s own.

| Piece | In three.js | Cost | Use it? |
| --- | --- | --- | --- |
| Light panels baked into the environment map | `PMREMGenerator.fromScene`, already used by `reflections.ts` | One rebuild when the rig changes. Nothing per frame | Yes, the core of the rig |
| Turning the rig with the camera | `scene.environmentRotation`, already used | Free | Yes |
| One real key light | `DirectionalLight` | Negligible | Yes, for crisp shading on matte, toon and standard materials and to set the shadow direction |
| Sky-and-ground fill | `HemisphereLight` | Negligible | Yes, replaces today’s flat ambient |
| Area lights | `RectAreaLight` | Per pixel per light, physical and standard materials only, no shadows, needs extra lookup tables in the bundle | Not in the first build. The panels give the same look on glossy materials |
| Contact shadow | Forma’s own `ContactShadow.ts` | Already paid | Yes, aim and soften it from the key |
| Shadow maps | PCF soft or VSM | An extra depth render every frame, plus tuning for acne and edges | No. The contact shadow already grounds a single object |
| Screen-space AO | `GTAOPass`, or N8AO (about 0.7 ms at 1080p on an Apple M5 Max, author’s figure, more on mid-range) | A full-screen pass every frame and a depth buffer | No |
| AO baked into each shape | Computed once when the shape is built | Once per shape change, zero per frame | Later, optional |
| Exposure | `renderer.toneMappingExposure` | Free | Yes, set by the palette |

Two materials sit outside the environment lighting: Toon (`MeshToonMaterial`) and the one `MeshBasicMaterial`. The real key light covers Toon; Basic is unlit by design.

## The rig model

One small data shape describes the lighting, and everything that lights or shades the object is built from it. A proposed shape, to adjust during the build:

```ts
type LightRole = 'key' | 'fill' | 'rim' | 'kicker';

interface RigLight {
  role: LightRole;
  azimuth: number;    // degrees around the object, 0 = from the camera, +90 = from the right
  elevation: number;  // degrees above the horizon
  shape: 'panel' | 'strip' | 'ring';
  size: [number, number]; // world units; bigger = softer light and broader highlight
  color: 'paletteKey' | 'paletteRim' | 'paletteFill' | string; // a palette slot or a fixed colour
  intensity: number;  // panel brightness before tone mapping
}

interface LightRig {
  id: string;
  follow: 'camera' | 'world'; // camera: the look holds as you orbit; world: light moves across the object
  exposure: number;
  lights: RigLight[];
}
```

From one `LightRig` plus the palette, Forma builds:

1. **The environment map.** The palette’s backdrop on a sphere, a floor band, and one glowing panel, strip or ring per light at its angle, run through PMREM. This replaces the two fixed panels in `reflections.ts` and drives both diffuse and reflected light on every physical and standard material.
2. **One real key light** in the key’s direction, at a low strength, for crisp shading and for Toon.
3. **A sky-and-ground fill** from the palette’s fill colour, replacing each environment’s flat ambient.
4. **The contact shadow,** nudged away from the key’s direction and softened by the key’s size.
5. **Gas and dust glow.** The rim direction and colour go to the matter shader, so particles between the camera and a rim light brighten. This is a small change in cc-webgl’s matter shader.

When `follow` is camera, orbiting turns the environment and key together (free). Changing preset, palette, key angle or softness rebuilds the map once.

**Environments become backdrops.** Today each of the 14 environments bundles a backdrop and its own hand-built lights. Under the rig, an environment keeps its backdrop and names a default rig and palette. Each old environment maps to a rig and palette that look close to today’s, so saved scenes and links keep working. The three HDRI environments (Courtyard, Canal dusk, Loft hall) keep their photo as the map and add only the real key and the contact shadow, since the photo already carries its own light.

## Rig presets and palettes

Five rigs cover the looks that matter, and each palette picks one as its default. The numbers are starting points to tune by eye on the fixed-camera contact sheets, not final values.

| Rig | Key (az, el, size, strength) | Fill | Rim and kicker | Reads as |
| --- | --- | --- | --- | --- |
| Three-point | 45°, 35°, large panel, 3.0 | -60°, 10°, very large, 0.6 | Rim strip at 160°, 25°, 2.5 | Clean studio, about 5:1 |
| Rembrandt | 55°, 45°, medium panel, 3.5 | -70°, 0°, 0.2 | Rim strip at -150°, 20°, 1.2 | Dramatic, deep shadow side, about 16:1 |
| Rim | 30°, 60°, small, 0.3 | None | Two strips at ±140°, 15°, 3.0 each | Outline on black |
| Window | 90°, 15°, very large panel, 2.5 | -90° bounce, 0.5 | None, plus a floor bounce | Soft daylight from one side |
| Neon split | Top ring at 0°, 75°, 0.6 | None | Strips at ±120°, 10°, 3.0, one per palette colour | Two-colour edges |

Forma’s palettes should borrow linefield’s five preset names, because they already mean a shared intent on every linefield piece and the page current carries them. linefield tunes each preset per piece rather than fixing colours, and Forma should do the same per backdrop.

| Palette | Default rig | Backdrop and colour | Exposure |
| --- | --- | --- | --- |
| Ink | Rim | Near black, white light, almost no colour. Matches linefield’s house look (monochrome white on near-black, saturation at most 0.06) | Low |
| Whisper | Window | Near white or pale grey, soft warm key | High |
| Drift | Three-point | Muted dusk gradient, warm key against a cool rim | Middle |
| Dense | Rembrandt | Dark with one rich hue, strong contrast | Middle |
| Neon | Neon split | Near black, two saturated rim colours | Low |

Gas follows the same rig: under Rim and Neon split it glows at the edges, under Window it reads as soft haze. Surprise Me rolls a palette first, takes its default rig most of the time, and swaps in another rig now and then.

## Editor controls

A Lighting section replaces today’s Environment/Directional switch and light pad. Six controls cover almost everything; the full light list sits behind an Advanced toggle.

| Control | What it changes | Notes |
| --- | --- | --- |
| Rig | The five presets, as chips | Picking a palette sets its default rig |
| Key angle | One dial around the object, drag up and down for height | Moves the key panel, its highlight, the real key and the shadow together |
| Contrast | Key against fill, from flat (2:1) to dramatic (16:1) | Changes fill strength only |
| Rim | Rim strength, 0 to 2× the preset | Also sets how much gas glows at the edge |
| Softness | Size of the key panel | Bigger is softer light and a broader highlight |
| Follow camera | On by default | Off lets the light travel across the object as it spins |

All of it goes through undo and redo, saves in scene links and JSON, and reaches embeds and exports unchanged. The dial and sliders need arrow-key and Home/End support like the existing shape grid.

## Build phases

Five phases, one pull request each, in this order. L1 can run alongside the palette work (phase 1 on the Roadmap tab), since palettes supply the rig’s colours. Every phase ships with fixed-camera before and after contact sheets from the existing capture scripts, and a real GPU check before it’s accepted.

1. **L1 Rig model and environment map.**
   - Files: new `src/scene/lightRig.ts`; replace the panels in `src/scene/reflections.ts`; `src/content/environments.ts` (lights to rig defaults); `src/runtime/FormaRuntime.ts` (build, rotate, rebuild on change); `src/scene/ContactShadow.ts` (offset and softness); `src/types.ts`, `src/runtime/serialize.ts`.
   - Accept when: on a chrome Soft Blob at two orbit angles, the brightest highlight is on the lit side; switching Studio → Softbox → Studio twice fast leaves the right map; transparent PNG corners stay at zero alpha; HDRI environments still load their photo; every old preset and scene link opens close to how it did (side-by-side sheet); a unit test checks each rig light’s direction matches its panel in the map; serialization round-trips; no change in frame time on the default scene.
2. **L2 Presets and palettes.**
   - Files: new `src/content/lightRigs.ts`; the palette file from phase 1; `src/content/presets.ts`; `src/content/surpriseMe.ts`.
   - Accept when: a sheet of six scenes by five rigs reads as five distinct looks at card size; every combination passes the legibility check; Gas under Rim shows a bright edge.
3. **L3 Editor controls.**
   - Files: `app/src/components/ControlPanel.tsx`, `app/src/components/Viewport.tsx`, `app/src/sceneLink.ts`.
   - Accept when: keyboard only works end to end; undo and redo cover each control; a scene link and an embed reproduce the editor exactly; the phone layout fits.
4. **L4 Gas glow from the rig.**
   - Files: cc-webgl `src/matter/materials.ts` and `src/matter/glsl.ts` (lands first), then Forma’s `src/runtime/MatterLayer.ts` and `src/scene/AtmosphereLayer.ts`.
   - Accept when: particles in front of the rim brighten and the rest don’t; reduced motion still renders a lit still; cc-webgl’s own tests pass.
5. **L5 Baked occlusion, optional.**
   - Files: new `src/scene/bakeOcclusion.ts`, called from shape creation.
   - Accept when: creases on Torus Knot, Spring and Soft Blob darken; build time per shape is measured and reported; the 30-shape sheet shows no new artefacts.

Out of the first build: area lights, shadow maps and screen-space AO. Revisit only if the contact sheets show a gap the panels can’t close.

## Calls for Matt

- [ ] Which palette opens the editor? I’d pick Ink with the Rim rig, since it matches linefield’s house look and the homepage scenes.
- [ ] Should environments become backdrops that name a default rig and palette, as above?
- [ ] Should the rig follow the camera by default?
- [ ] Keep the three HDRI environments as photo-lit options?
- [ ] Show Exposure as a control, or leave it to the palette?
- [ ] Raise the bundle budget if the rig needs it, or hold the line?

## Sources

- [Lightformers thread on the three.js forum](https://discourse.threejs.org/t/more-natural-ways-to-see-any-objects-with-lightformers-of-environments/47684)
- [Tone mapping overview on the three.js forum](https://discourse.threejs.org/t/tone-mapping-overview/75204)
- [RectAreaLight docs](https://threejs.org/docs/pages/RectAreaLight.html.md)
- [GTAOPass docs](https://threejs.org/docs/pages/GTAOPass.html.md)
- [N8AO](https://github.com/N8python/n8ao)
- Forma at main `ad398da` (Dec 12): `environments.ts`, `reflections.ts`, `createFormaScene.ts`, `materials.ts`, `ContactShadow.ts`, `app/scripts/check-bundle-size.mjs`, PR #44
- linefield at main: `README.md` (presets), `ROADMAP.md` (house look), `shared/current.js`
