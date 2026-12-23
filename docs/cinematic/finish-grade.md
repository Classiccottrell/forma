# Finish and grade spec

Dec 21, 2026 · Research and handoff spec. No code has changed.

Forma already has bloom, a colour grade, grain, vignette and chromatic aberration, but they’re picked one per slot, switched off by default, and grain and vignette can’t run together. This spec turns them into one fixed chain that’s always on, set by a Look that each palette chooses, and moves grain and vignette to after tone mapping where film effects belong. It also adds halation and split toning.

## Where it stands

- **Slots:** Texture (empty), Colour (duotone, grayscale, invert, colour grade), Glow (bloom), Finish (vignette, chromatic aberration, film grain). One effect per slot (`ControlPanel.tsx`, `EFFECT_STAGES`).
- **Order:** every effect runs before the `OutputPass` that applies tone mapping and sRGB (`createFormaScene.ts`, `ensureOutputPassLast`). So grain and vignette work in linear, unmapped light, and tone mapping then squeezes them unevenly.
- **Tone mapping:** Khronos PBR Neutral since #40, exposure 1.
- **Bloom:** three’s `UnrealBloomPass` with a fix so it doesn’t flatten the transparent canvas. Defaults strength 0.5, radius 0.35, threshold 0.85.
- **Grade:** lift, gamma, gain, saturation and temperature, in linear light.
- **Grain:** brightness-weighted so dark areas stay clean, with optional aberration in the same pass, on the frame clock.
- **Use:** the opening scene uses no effects, and 1 of 14 presets uses one (Obsidian Gem, vignette).
- **Composer targets:** half-float, so bloom and grade see real highlight values above 1.

## What the finish is for

- **Tone mapping** sets how highlights roll off. Neutral keeps colours true. AgX is flatter and grades well. ACES adds contrast but shifts hues (oranges toward yellow), so it doesn’t suit Forma’s palettes.
- **Bloom** is white light spreading from bright areas.
- **Halation** is film’s red-orange glow around bright highlights, caused by light scattering inside the emulsion. It’s a big part of why film frames feel warm at the edges of bright shapes.
- **Split toning** tints shadows and highlights differently, like teal shadows with amber highlights.
- **Grain, vignette and aberration** are display-space imperfections. They belong after tone mapping, at a fixed size relative to the frame.
- **A LUT** (`LUTPass` in three, loading .cube files) can carry a whole film emulation in one lookup. It’s optional.

## The chain

One fixed order, every stage on, values from the Look:

1. Scene render (later: depth of field).
2. **Glow:** bloom and halation from one shared blur, so halation costs almost nothing extra.
3. **Grade:** lift, gamma, gain, saturation, temperature, plus shadow and highlight tints. Optional LUT. In linear light, as today.
4. **Output:** tone mapping (Neutral or AgX, per Look) and exposure.
5. **Lens and film:** vignette, grain and aberration in one pass, after tone mapping.

Duotone, grayscale and invert stay as a Stylise option for people who want them.

## Looks per palette

Starting values to tune on contact sheets.

| Look | Tone map, exposure | Bloom (strength, threshold) | Halation | Grade | Grain, vignette, aberration |
| --- | --- | --- | --- | --- | --- |
| Ink | Neutral, 1.0 | 0.35, 0.9 | Off | Saturation 0.6, slightly cool shadows | 0.05, 0.35, 0 |
| Whisper | Neutral, 1.15 | 0.25, 0.95 | Off | Lifted blacks, warm highlights, saturation 0.85 | 0.03, 0.15, 0 |
| Drift | AgX, 1.0 | 0.4, 0.85 | Low, 0.15 | Teal shadows, amber highlights | 0.05, 0.3, 0 |
| Dense | Neutral, 0.95 | 0.5, 0.8 | 0.3 | Deep blacks, gain 1.05, saturation 1.15 | 0.06, 0.45, 0 |
| Neon | Neutral, 1.0 | 0.8, 0.7 | 0.2 | Saturation 1.2 | 0.04, 0.4, 0.002 |

The editor shows the Look as one choice with four sliders: Glow, Halation, Grain and Vignette. The full grade sits behind Advanced.

## Costs

| Stage | Cost | Note |
| --- | --- | --- |
| Bloom | The heaviest: several blur passes over a chain of smaller images | Already there; run it at a lower resolution on small screens |
| Halation | Close to free | Reuses the bloom blur with a red-orange tint and a tighter radius |
| Grade and LUT | One full-screen pass | A LUT is one extra texture lookup |
| Output | Already paid | Changing tone mapping recompiles only this pass, not the scene |
| Lens and film | One full-screen pass | Replaces up to three separate passes today |

With everything on, the chain is about as heavy as today’s maximum stack, but it now runs on every scene, including the opening one. Measure frame time on the default scene before and after, on a real mid-range GPU and a phone.

## Transparency

Every stage has to keep transparent PNGs and linefield overlays working:

- Bloom and halation glow over transparent areas must raise alpha there too, or the glow vanishes in a PNG over a page.
- Grain must not add noise to fully transparent pixels.
- Vignette darkens colour only and leaves alpha alone.

## Build phases

1. **F1 Fixed chain and order.**
   - Files: `src/content/effects.ts`, `src/scene/createFormaScene.ts`, `app/src/components/ControlPanel.tsx`, `src/export/exportPNG.ts`.
   - Accept when: grain and vignette run after the output pass; one lens-and-film pass replaces separate vignette, grain and aberration passes; the editor and a PNG export match at the same pose; transparent PNG corners stay at zero alpha and glow survives over a light and a dark page; old compositions with effects open close to before.
2. **F2 Looks per palette.**
   - Files: new `src/content/looks.ts`; the palette file; `src/content/presets.ts`; `src/scene/createFormaScene.ts` (tone mapping and exposure per Look).
   - Accept when: a sheet of six scenes by five Looks reads as five distinct grades at card size; switching Looks causes no visible hitch; every combination passes the legibility check.
3. **F3 Halation and split toning.**
   - Files: `src/content/effects.ts`.
   - Accept when: halation shows only around highlights above the threshold, red-orange, and is off in Ink and Whisper; shadow and highlight tints at zero match the image without them.
4. **F4 LUT support, optional.**
   - Files: `src/content/effects.ts`, a small set of Forma-authored .cube files in `app/public/luts/`.
   - Accept when: a LUT at zero intensity matches the image without it; LUTs load lazily like the HDRs; the bundle budget still passes.

## Calls for Matt

- [ ] Replace the one-per-slot effect picker with Looks, keeping Stylise for duotone, grayscale and invert?
- [ ] AgX for Drift only, or try it on more Looks?
- [ ] Should grain move in stills, or stay fixed?
- [ ] Author Forma’s own LUTs, or skip LUTs for now?

## Sources

- [Tone mapping overview on the three.js forum](https://discourse.threejs.org/t/tone-mapping-overview/75204)
- [LUTPass docs](https://threejs.org/docs/pages/LUTPass.html.md)
- [Halation vs bloom vs lens flare, VSCO](https://www.vsco.co/learn/halation-vs-bloom-vs-lens-flare)
- Forma at main `ad398da`: `effects.ts`, `createFormaScene.ts`, `ControlPanel.tsx`, PR #40
