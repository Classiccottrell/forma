# BRIEF — Forma (ShapeLab)

## Goal
Forma is a free, open-source, browser-based/self-hostable 3D shape playground — an
original implementation of the "pick a shape, apply material + lighting, export a
transparent PNG or self-contained embed snippet" concept (SVG upload was dropped 2026-11-09).
MIT licensed, no signup, runs client-side. Built on a typed
shape/material/environment/effect composition engine (`src/`, already proven via a
dev harness) now growing a real product UI and content library on top of that proven
core.

**Direction from 2026-11-08 (V2 — Matter):** Forma is for making ambiguous, abstract
3D forms for interactive websites. A shape is not only a solid: it can hold its form,
run like liquid, or come apart like gas, inside plenty of space, haze and particles.
The reference for *finish* — how objects are framed, lit, shadowed and reflected — is
the Vanta 3D Shape Generator (vanta.supply/tools/3d-shape-generator). Its feature list
and visual identity are not the target. Forma should also meet linefield (the
generative line-art backgrounds project) on the page, so the two can share a scene.

## Non-Goals (explicit Phase 5 deferrals)
- GLTF/model export — later.
- Animation timeline — later.
- ~~Advanced post-processing beyond the MVP effect set — later.~~ Superseded by V2:
  haze, glow and particle atmosphere are now core to the product.
- Community preset sharing (server-backed) — later; local/curated presets only for now.
- A React *adapter subpath shipped inside the `forma` package itself* — still
  deferred. (Distinct from: the product's own editor app, which IS built in React,
  as a separate app layer consuming `forma`'s public API — see `app/` roadmap.)
- IBL/HDRI environment lighting is now used by Studio/Softbox for reflective
  materials; the restrained dusk-sky CSS backdrop remains visually separate from `scene.environment`.

## Constraints
- `src/` (the published library) stays framework-agnostic — no React/UI framework
  dependency inside `src/`. The `app/` directory is a separate consumer.
- Scene bootstrap is owned by Forma (`src/scene/createFormaScene.ts`), not
  `cc-webgl`'s `SceneManager` — `cc-webgl` contributes `ResourceRegistry` only.
  (Revises the prior constraint that claimed full `cc-webgl` scene-lifecycle
  consumption — that claim did not match implementation and is corrected here, not
  carried forward.) Confirmed as of M0: `createFormaScene` is the single bootstrap
  used by both `harness/main.ts` and `mountForma` (`src/index.ts`) — no duplicated
  scene/camera/renderer construction remains anywhere in the repo.
- Content (shape/material/environment/effect definitions) lives in `src/content/**`,
  published as part of the package via `package.json`'s `./content` export — not in
  `harness/`, which remains the disposable architecture-validation rig only.
- Parameter schema stays a small typed discriminated union (no zod/yup) — unchanged
  from pre-work phase.
- `three` version pinned to match across `src/`, `app/`, and any future subpaths.
- MIT license — `LICENSE` file present at repo root; `"license": "MIT"` in
  `package.json`.

## Stack
- TypeScript, Vite, Vitest (`src/` — unchanged).
- React + Vite (`app/` — M1, present).
- `cc-webgl` (`ResourceRegistry` only), `three` (incl. `three/examples/jsm`
  `EffectComposer`/`RenderPass`/`ShaderPass`/`OrbitControls`, M1).

## Milestones & Acceptance Criteria

### M0 — Close out pre-work (DONE)
- [x] Live headless-browser verification of the harness (shape/material switching,
      JSON round-trip, embed-code copy, PNG export + alpha readout, leak-check HUD).
      Run via Playwright (chromium, `--use-gl=angle --enable-unsafe-swiftshader`)
      against the real `npm run dev` server — same pattern as
      `Perspective/vitest.browser.config.ts`. All five items confirmed working:
      switching (no page errors), JSON round-trip (valid JSON in/out), embed-code
      copy (generates real `mountForma`/`registerAllContent` code, no broken
      `forma/harness-content` import), PNG export (alpha-readout line rendered;
      `false` for the default opaque-background `studio` composition — expected,
      not a bug, since `studio` sets `scene.background` to a solid color), and
      leak-check HUD (`PASS`, 50 cycles). Full 32-combination manual click-through
      was not exhaustively repeated by hand; the automated leak-check button already
      exercises every shape×material×environment combination programmatically and
      reports PASS/FAIL, which is stronger evidence than a manual subset.
| 2026-09-17 | M4 executed (docs-only, per `.expansion-roadmap.md` M4 + this task's
      brief): `app/README.md` (new) — local dev, the `file:..`/`dist` resolve gotcha,
      production build, deployment walkthroughs for GitHub Pages/Cloudflare
      Pages/Vercel, browser support, known limitations. `CONTRIBUTING.md` (new) —
      annotated `sphere`/`matte` registry-entry walkthrough, registration mechanism,
      `generateEmbedCode()`/`embed.ts` explainer, testing philosophy (real
      headless-browser verification required for UI/render claims), PR expectations.
      Root `README.md` extended (not duplicated) with Deployment/Browser
      support & performance/Contributing sections and a pointer from deviation #7 to
      `CONTRIBUTING.md`'s embed-code walkthrough. Config change: `app/vite.config.ts`
      gained `base: process.env.FORMA_BASE ?? '/'` — no `base` config existed
      before, and a GitHub Pages project-site deploy would have 404'd on asset
      URLs without it; verified by building with `FORMA_BASE=/forma/` and
      confirming `dist/index.html` emitted `/forma/assets/...` paths, then
      rebuilt with the default before committing. `.github/workflows/deploy-gh-pages.yml`
      added — originally built library then app and published `app/dist/` via
      `actions/deploy-pages`, validated for YAML syntax only (`npx js-yaml`).
      Since revised (branch `forma-pages-deploy`): it now checks out `cc-webgl`
      as a sibling of `forma/` (`CC_WEBGL_TOKEN` secret while cc-webgl is
      private), builds it, then the library and app, copies the shell to
      `editor/index.html` (Pages has no SPA fallback; it 301s `/forma/editor`
      to `/forma/editor/` and serves that index with 200), and uploads
      `forma/app/dist`. Editor routing/links now honour Vite's `BASE_URL`.
      Base-path build, homepage and `/forma/editor` route verified locally
      (vite preview + headless Chromium, plus a Pages-style static server);
      the Actions run itself is still not executed — no live runner available. Confirmed both `npm run build`
      (library, `Projects/Forma/`) and `npm run build` (app) still pass after the
      `vite.config.ts` change (812.08 kB / 219.20 kB gzip single JS chunk, same
      pre-existing >500KB warning — documented in README as an explicit non-goal,
      not new regression). No other source changes.
- [x] Fixed the broken "Copy Code" export: `embed.ts` previously imported
      `forma/harness-content`, a subpath absent from `package.json`'s `exports` map.
      Content relocated from `harness/*.ts` to `src/content/**` (published, `./content`
      export added); `embed.ts` now emits an explicit `registerAllContent()` call
      (not a bare side-effect import, which `"sideEffects": false` would let a
      bundler drop) before `mountForma()` runs. Regression test added:
      `tests/embed.test.ts` asserts every import specifier in the generated snippet
      has a real `exports` entry, and that entry's build target exists on disk.
- [x] Consolidated the two divergent raw-three scene bootstraps
      (`harness/main.ts`, `src/index.ts`'s `mountForma`) into one owned
      `src/scene/createFormaScene.ts`, used by both call sites. `cc-webgl`'s
      contribution to Forma stays narrowed to `ResourceRegistry` only.
- [x] Add `LICENSE` (MIT) + `"license"` field to `package.json`.

### M1 — Editor MVP (DONE)
- [x] React `app/` scaffolded: `ControlPanel`, `ParamControl` (generic, schema-driven),
      `Viewport` with orbit/zoom/auto-spin, `prefers-reduced-motion` respected.
- [x] Content library at MVP scale: 10 shapes, 8 materials, 3 environments, 2 effects
      (1 stub + `duotone`), per the expansion roadmap's §3 list.
- [x] `exportPNG` accepts a target size param; effects route through an
      `EffectComposer` so PNG export reflects active effects.
- [x] `npm run build`/`typecheck`/`test` pass in both `src/` and `app/`.

### M2 — Full content + SVG extrusion (COMPLETE)
- [x] Content expanded toward target scale (58 shapes / 63 materials / 18
      environments / 11 effects) — incremental, not required all-at-once. Landed:
      22 shapes / 20 materials / 7 environments / 6 effects.
- [x] `svg-extrude` shape definition (registry entry, not a special case) per roadmap
      §4; drag-and-drop upload (+ file-input fallback) in `app/`.
- [x] Preset system (`Preset` wrapper type, versioned) + curated preset gallery.
      `src/types.ts` (`Preset`), `src/content/presets.ts` (8 curated presets built
      from live registry defaults), `app/src/components/PresetGallery.tsx`.
- [x] "Surprise me" coherent-random-combo button. `src/content/surpriseMe.ts`
      (material/environment compatibility rules, not uniform-random),
      `app/src/components/SurpriseMeButton.tsx`.

### M3 — Polish/UX
- [x] Searchable `ControlPanel`, keyboard shortcuts, full mobile touch support.
- [x] Onboarding flow for first-time users.

### M4 — Self-hosting docs (COMPLETE)
- [x] Deployment guide (static hosting — Vite build is fully client-side).
- [x] Contribution docs: "how to add a shape/material/environment/effect" (points at
      `src/content/**`'s registry-entry pattern).
- [x] Browser support notes.

## Status
**M0–M4 complete; live at https://classiccottrell.github.io/forma/. Current milestone:
V2 — Matter (below), which absorbs the R1 review findings. The owner set the
30-shape baseline on 2026-11-08. Bevelled Box and SVG Import were removed on 2026-11-09.**

Four Optics sculptures join the original 30 shapes. The editor has
34 shapes, 22 materials, 8 textures, 14 environments, 9 effects
and 18 presets. C3 offers a camera shot with each preset. The separate Cinematic
control applies a matching look and shot while browsing shapes.

## V2 — Matter (current)

The [React Bits production roadmap](REACT_BITS_PRODUCTION_ROADMAP.md) is a
proposed, evidence-based quality and release backlog for both the current V2
work and its next pass. It preserves this brief's owner acceptance gate and
30-shape catalog decision.

Six phases, in order. Each phase ships as its own PR(s) and ends with a live-site
review in headless Chrome on SwiftShader (never the owner's Chrome on the iMac — see
the GPU note in the agent memory) plus the owner's own look. A phase is done when the
owner accepts it, not when its checks pass.

**Catalog:** 30 shapes. Kept all 32 on 2026-11-08; on 2026-11-09 the owner dropped SVG Import
(uploaded artwork; saved files open on Card) and removed Bevelled
Box and had the other near-duplicates made distinct (see Phase 1 progress).

### Phase 0 — Prototype the matter feel (DONE, accepted 2026-11-08)
`prototypes/matter/index.html` (standalone, three.js from a CDN, no Forma imports) is the
reference implementation for Phase 2: when the product code and the prototype disagree
on how something should *look*, the prototype wins until the owner says otherwise.
Iterated with the owner over six rounds; what it settled:

- **Model.** *Form* is what kind of matter it is; *Disperse* (0–1) is how far it has
  come apart. Every Form is the same particle set (surface samples plus about a third
  through the volume), so changing Form is a continuous crossfade, never a swap.
- **Solid** — the surface stays opaque and *cracks away* in ragged noise patches over
  Disperse 0–0.33 (a fading surface showed a see-through shell with the particle form
  inside it, rejected). Underneath it shatters into **irregular mixed-size fragments**
  (power-diagram cells from a weighted seed scatter: ~5 large, ~16 medium, ~60 small,
  noise-warped edges, 12% loose specks; small pieces fly further and spin faster — a
  regular grid read as puzzle pieces, rejected), then **crumbles**: each particle has its
  own detach point, earlier near a fragment's edge, and drifts off as grit on the Gas
  currents. Full Disperse is mostly dust with a few survivors.
- **Liquid** — **screen-space fluid rendering**: particles drawn as spheres into a float
  depth target, an edge-aware blur merges them into one surface (dense taps, several
  rounds), and a composite shades it: refraction of the scene behind, Fresnel
  reflection, highlights faded at the silhouette, and a thickness pass for
  palette-tinted absorption (thick reads dense, thin edges and drops stay clear). The
  body slumps, runs into drips and pools; ~6% of particles fall as real drops that
  rejoin the pool. From Disperse 0.6 it *settles*: motion stops, it flattens into a
  puddle, drops stop, and the puddle shimmers. Cursor reach is ~0.6× in Liquid.
  (Rejected along the way: bubble/ring sprites, a deforming transmissive mesh — surface
  pattern, and it popped when changing to Gas.)
- **Gas** — 1.6× the particle count at a finer size, outward diffusion plus a second,
  finer turbulence layer for wisps, rising and thinning, with haze growing as it goes.
  Accepted as is.
- **Cursor** — six modes, all kept: Push, Attract, Vortex (move particles; on a solid they
  also loosen it locally at 0.45 strength), **Scatter** (local Disperse in the current
  Form, with a ragged hole in the surface), **Wake** (a 16-point trail that comes apart
  and heals over 1.4 s — the owner's favourite), Off. Strength and Radius controls.
- **Motion** — Manual, Loop (9 s breathe apart and back), Hover (comes apart as the
  cursor nears). Reduced motion: everything still, slider only.
- **Atmosphere** — haze sprites, a far dust field (round sprites, kept well clear of the
  camera), bloom with a high threshold, CSS grain, linefield-named palettes (Whisper,
  Ink, Neon, Drift). Additive brightness is scaled by √(25 000 / particle count).
- **Lessons to carry over:** guard every normalize against zero vectors and drop
  non-finite colours (one NaN pixel blacked out the frame through bloom); use float
  depth (half float terraced into stripes); make Form easing *arrive* exactly (a sliver
  of a previous Form left its surface on).

### Phase 1 — Object finish (the reference's lesson) — DONE, awaiting owner review (2026-11-09)
The current treatment is what makes the shapes look unfinished. Fix the stage first.
- Frame the object in the visible area, left of the panel, with room around it; square
  PNG exports keep the whole object (R1 P1 framing).
- Soft contact shadow, real reflections on metal and glass, a default scene that looks
  good (not the flat lavender sphere — R1 P2).
- Geometry quality: smooth sphere outline at default detail; fix the washed-out front
  faces on Heart, Plus, Arrow, Sparkle; make Soft Blob actually soft; give the
  near-duplicate pairs (Icosahedron/Faceted Gem, Box/Bevelled Box, the rounded slabs)
  distinct proportions or detail so each earns its tile.
- Uniform picker thumbnails rendered from the real shapes.

**Progress (2026-11-08):** framing done. `createFormaScene({ framing })` sets the camera
distance from the canvas size and lens so the object's bounding radius takes 0.42 of the
visible area's shorter half-extent, and shifts the projection (`setViewOffset`) to centre
it clear of the top bar and the open panel (a panel that would leave under 40% of the
width, i.e. the phone's full-width one, is ignored). Reset view and lens changes reframe;
the user's zoom is untouched. PNG export frames for its own size with no panel offset, so
a square export keeps the whole object centred. Hover motion measures from the object's
screen centre, and the CSS floor shadow follows the object. Embeds keep a fixed camera
until Phase 4. Closes the Phase 2 framing gap: Gas stays mostly in view and the liquid
puddle fits and reads smoother.

**Progress (2026-11-09):** geometry fixes. Heart, Plus, Arrow, Sparkle and SVG Import
were flipped upright with a negative scale, which reversed their winding: the outward
faces were culled and you saw the inside, the "washed-out front". They now turn over with
a half-turn instead (a test checks every one has positive signed volume). Soft Blob is
welded before displacement (smooth shading instead of flat facets), on a finer icosphere,
with quintic-faded noise at half the frequency: a few broad lobes, no lattice creases.
Sphere uses 16 × 12 segments per detail step. Still open in Phase 1: the default scene,
contact shadow and reflections, distinct near-duplicates (owner's call on how), and
uniform thumbnails.

**Progress (2026-11-09):** near-duplicates made distinct, per the owner's picks. Faceted Gem
(the same geometry as Icosahedron) is now **Quartz Crystal**, a double-pointed hexagonal
prism; Pill has true stadium ends; Badge is now **Coin** (a turned disc with a raised rim);
Tab is now **Tag** (a label with a cut point and a punched hole); Spiral tapers into a cone
while Spring stays an even coil; Plus is soft and pillowy while Cross stays crisp. **Bevelled
Box removed**; saved files fall back to Box. Ids are unchanged, and files saved with Gem's or
Badge's old parameters open as the new shape at its defaults.

**Progress (2026-11-09):** real reflections everywhere. Only Studio and Softbox loaded an
HDR, so chrome, glass and gold were a black ball with a pinprick highlight in the other
eight environments. Every environment now gets a procedural reflection map
(`src/scene/reflections.ts`): its own background on a sphere plus a key soft-box in the key
light's colour and a cool rim panel, prefiltered with PMREM. Strength and Rotation drive it
like the HDR, and an HDR replaces it when it loads. Matte gains gentle ambient fill without
washing out.

**Progress (2026-11-09):** opening scene and contact shadow; Phase 1 complete pending the
owner's review. The editor opens on a chrome Soft Blob on Gradient Sky (owner's pick), with
Holographic Gas as a preset; materials can give matter their own palette (`particleColors`).
The floor shadow is now a real contact shadow (`src/scene/ContactShadow.ts`): the object's
footprint rendered from below, blurred, on a ground plane in world space, so it matches each
shape, holds still while orbiting, appears in PNG exports, and fades as matter cracks the
surface away; Presentation's Floor shadow / Strength / Softness drive it. Picker thumbnails
were checked: all 31 are real renders in one material, light and angle.

### Phase 2 — Matter
Build the Phase 0 behaviour into the product for all 32 shapes. Split by ownership:

**`cc-webgl/matter` — new optional subpath in cc-webgl** (shape-agnostic, reusable by
linefield-style consumers; core cc-webgl stays as it is):
- `sampleMatter(geometry, count, opts)` → particle buffers: surface and volume samples,
  normals, seeds, and the fragment assignment (weighted seed scatter + speck share).
- `createMatterMaterial()` / `createMatterDepthMaterial()` — the shared vertex program
  for every Form, Disperse, cursor modes and the Wake trail, with sprite and sphere
  variants.
- `FluidPass` — the screen-space liquid (depth, blur, thickness, composite, shimmer)
  as an EffectComposer pass.
- GLSL chunks: simplex noise, the flow field, rotation helpers.
- Quality tiers wired to the existing `QualityManager` (particle count, liquid
  resolution, blur rounds); the frame clock through the existing `FrameScheduler`;
  pointer through `InputManager`.

**Forma** (product):
- A `matter` slot on `Composition`: `form`, `disperse`, `cursor` mode, `strength`,
  `radius`, `motion`. Older compositions without it load as today's solid object.
- Runtime: the matter layer alongside the mesh; the Solid crack-away on Forma's own
  materials; Form and Disperse hot-updatable without a rebuild.
- Editor: a Matter section (Form, Disperse, Motion) and a Cursor section, matching the
  prototype.
- Per-shape fit: thin shapes (Torus Knot, Spring, Ring) take a thinner volume fill;
  flat extrusions need checking against the liquid settle and the solid fragments.
- Tests: deterministic sampling for a seed, finite positions at every Form and Disperse,
  serialization of the new slot, and a headless render check per Form.

**Progress (2026-11-08):** `cc-webgl/matter` merged (cc-webgl #1). Forma side built:
`Composition.matter` (absent = plain solid, exactly as before; validated on import, with
defaults for missing keys), `MatterLayer` in the runtime (particles sampled per shape in
unit space, the FluidPass straight after the scene render, the Solid crack-away and
cursor holes patched onto every material, motion and Wake trail ticked by the app's
FrameScheduler), and Matter + Cursor sections in the editor. Per-shape fit: most shapes
fill their inside toward the centre; tubes push in by their `tube` radius; Ring and Vase
push in a little — checked by a test that every shape's particles stay inside its bounds.
**Known gap, owned by Phase 1:** the editor camera frames the object to fill the view, so
dispersed matter (Gas, the puddle) overflows it and the liquid looks lumpier than the
prototype (its blur is a fixed pixel width; the object is ~3× bigger on screen). Phase 1's
"room around the object" fixes both.

### Phase 3 — Atmosphere — DONE, awaiting owner review (2026-11-09)
Space around the object instead of a backdrop behind it.
- Depth haze and glow that the particles sit inside; a far dust/star field; film grain
  tuned to sit behind text.
- Backdrops: transparent (for site embedding), deep space, soft gradient.
- Effects reviewed against the new look; Surprise Me guarded against unreadable scenes
  (R1 P2).

**Landed:** `Composition.atmosphere {haze, dust}` (`src/scene/AtmosphereLayer.ts`): haze
tinted from the environment and weaker on dark backdrops so it reads as light, not fog;
thicker as matter turns to gas. Deep Space environment (seeded nebula and stars, also in
the reflection map). Dark backdrops add a horizon band and floor glow to the reflection
map so chrome keeps its body. Film grain scales with brightness, so dark areas (where
text sits) stay clean. Bloom defaults softened (strength 0.5, radius 0.35). Surprise Me
`isLegible`: no dark material on a dark backdrop, no bloom on Softbox / Warm Paper; it adds
atmosphere on dark backdrops half the time. Transparent and soft-gradient backdrops
already exist as the editor's Presentation → Backdrop; carrying Transparent into the
composition so embeds get it is Phase 4's embed work.

### Phase 4 — Interactive web delivery — DONE, awaiting owner review (2026-11-12)
What a site actually embeds.
- Self-contained embed that works when pasted anywhere — bundle hosted or inlined (R1 P1).
- Triggers: scroll position, hover, pointer distance, time loop, each mapped to Disperse
  or State. Reduced-motion and visibility pause respected.
- Export menu: embed code, PNG at 1×/2×/4×, a link to the exact scene.

**Landed:** `MatterSettings.motion` adds Over (`enter`) and Scroll to Manual / Loop / Near
(`hover`), and `drive` maps any trigger to Disperse or the Form itself (Solid to the chosen
Liquid or Gas); reduced motion holds triggers at rest. `embedForma()` / `Forma.embed()`
(`src/runtime/embedPlayer.ts`): lazy mount near the viewport, its own frame loop that
pauses off-screen and in background tabs without a clock jump, pointer and scroll wiring,
the editor's view (live camera angle, lens, zoom, spin, transparent backdrop, shadow),
pixel ratio capped at 2, a `data-forma-error` mark when WebGL is missing. The app build
hosts the browser bundle at `embed/forma.v<version>.js` (and `embed/forma.js`); Vercel
sends CORS for it and for textures/HDRs (GitHub Pages already does). Export menu: embed
code at 480 / 640 px or full screen, Download HTML (bundle inlined, opens from disk; a
scroll scene gets room to scroll), Preview, PNG at 1×/2×/4× capped at the device's
texture limit with a transparency toggle, a scene link (`/editor#scene=…`, composition and
view in the hash), Save and Import JSON. Opening scene now has atmosphere on (Phase 3
answer). The collapsed panel is inert. Known: the editor bundle is 255 KB gzip against
the 250 KB budget (Phase 6's call).

### Phase 5 — linefield bridge
linefield stays Canvas 2D with zero dependencies (its brief rules out WebGL), so the
two meet on the page rather than in one codebase.
- A tiny shared contract: pointer, time, a noise/flow field, and palette, published by
  whichever is present and read by the other, so lines and particles move in the same
  current.
- Shared vocabulary: linefield's presets (Whisper, Ink, Neon, Drift, Dense) and cursor
  modes (Attract, Vortex, Wake) mean the same thing in both.
- Composed scenes as the showcase: a shape thinning into gas inside Grain Field's dust; a
  dispersing form drawn into Event Horizon's well; particles riding Flow Field's current.
- A composed-scene export: linefield background + Forma object as one embed.

**Progress (2026-11-13):** built, awaiting the owner's look.
- **The contract** is `src/bridge/current.js`, "the page current": one dependency-free
  file shipped byte for byte by both projects (linefield's `shared/current.js`), pinned
  by SHA-256 in a test on each side. It keeps one object on the page that each side
  joins: the pointer, the cursor (mode, strength, reach), the body (where the object is,
  how far apart, which Form), the palette (two stops) and the field (a flow sampler).
  Alone on a page it adds no listeners and does nothing.
- **Forma's side** is `joinPageCurrent` (`src/bridge/pageBridge.ts`), on by default in the
  embed player. It publishes the body and cursor, and takes the page pointer, the flow
  and the palette. The flow reaches the particles through `cc-webgl/matter`'s new
  `MatterFlow` (cc-webgl #3): gas and crumbled dust travel along it.
- **linefield's side** (linefield PR): Flow Field opens its void around the object and
  closes it as the object disperses; Grain Field parts its dust around the object's
  edge; Funnel puts its mouth under the object and draws its dust down the throat.
  A piece alone is byte-identical to before.
- **Vocabulary.** Whisper, Ink, Neon, Drift, Dense are the contract's preset names, and
  Push, Attract, Vortex, Scatter, Wake, Off its cursor modes. Push, Attract and Vortex
  now move linefield's marks as they move Forma's particles. Not done: linefield's Wake
  does not yet answer Forma's Wake mode, and Forma has no preset picker of its own for
  the five names (it follows whatever palette the page publishes).
- **Composed scenes** (`src/content/composedScenes.ts`): Riding the Current (Flow Field),
  Thinning into Dust (Grain Field), Into the Well (Funnel).
- **Composed export** (`composeScene`, and Export → "On a linefield background"): one
  HTML file, a baked linefield piece as the background and the object over it,
  full-viewport and click-through, the bundle pasted in. `EmbedView.anchor` places the
  object where each piece keeps its focus.
- **Depends on, in order:** cc-webgl #2 and #3, the linefield PR (its Pages site serves
  the baked pieces the export fetches), then this. Until linefield's is live the export
  still works, with a note that the two won't react yet.
- Also here: matter sprites now size from the projection matrix (`pixelsPerUnit`), so
  they follow camera zoom; before, only the mesh did.

### Phase 6 — Finish and release

**Progress (2026-11-14): homepage rewritten, awaiting the owner's look.** The homepage is
the composed scenes, running: the hero plays `scenes/<id>.html` (built at build time by
`composedScenePages` in `app/vite.config.ts` with the same `composeScene` the export menu
uses, from linefield bakes vendored in `app/linefield/`) in a frame, and three scene cards
switch it; the hero opens on a different scene each visit. Under it: the three states
(metal; stills from `app/scripts/capture-home-stills.mjs`) and the three ways out. The
scene backgrounds are taken from linefield's live downloads at build time, with the
vendored copies as a fallback, and the deploy also runs daily, so changing, removing or
improving a linefield piece reaches the homepage without a Forma change (app/README.md). The frame is unloaded while the hero is off screen, and under
reduced motion a still stands in until asked. The editor is now its own chunk
(`main.tsx`): the homepage loads 49 KB gzip of script instead of the editor's 259 KB.
Removed with the old homepage: the `?variant=gallery` page, the homepage's viewer
toolbar and live-control card, and Creator mode (it only saved homepage presets to
localStorage for the old homepage to read).

**2026-11-23 release pass:** Film Grain now uses the host frame clock, so it pauses
with hidden tabs. The combined homepage/editor bundle passes a deliberately updated
975 KB / 265 KB gzip gate (actual 945,650 / 258,943). Library typecheck, build, and
173 tests pass. Production editor QA: 15/15; composed HTML export and preview:
10/10; homepage desktop/phone smoke, including the live hero and scene switch:
pass. Share metadata and a matching favicon are in the static shell. These checks
ran in headless Chrome with SwiftShader; a real-device/GPU pass,
the broader R1 import/export and accessibility sweep, owner visual review, and a
v1.0 tag remain before declaring a release.
- [x] Phone editor and homepage layouts, keyboard flow, labels, contrast,
  landmarks, and favicon (the remaining R1 user interface findings).
- [x] Homepage rewritten around the matter idea, built from composed scenes.
- [x] Bundle budget passes.
- [ ] Complete full release QA, owner review, and v1.0 tag.

## R1 findings (2026-10-10) — folded into V2

These stay as the record of the review; each is now owned by a V2 phase: framing,
default scene, Surprise Me → Phases 1 and 3; embed → Phase 4; phone, gallery layout,
keyboard, labels, contrast, landmarks, favicon → Phase 6.

### R1 — Review → polish → release (superseded by V2)

Polish follows a review instead of happening ad hoc, so fixes are ordered by what a
visitor actually hits. Three steps, in order:

1. **Review (done 2026-10-10).** Live site, headless Chrome on SwiftShader, desktop
   1440×900 and phone 390×844: homepage, gallery, editor (every section, Surprise Me ×3,
   PNG export, Copy Code), keyboard tab order, axe-core WCAG 2 A/AA scan. Findings below.
   Not covered: real devices and GPUs (SwiftShader timings are not representative),
   JSON/SVG import flows, Creator mode, undo/redo beyond the M3 checks.
2. **Polish.** Owner review of this list first — add, cut, re-rank — then fix P1 → P2 →
   P3, one PR per group. Each fix gets a regression check where one is practical.
3. **Release (v1.0).** Bundle budget passing, favicon, a full QA re-run against this
   list, then tag. H2 hardening follows v1.0 unless the review surfaced it.

### Review findings — 2026-10-10

**P1 — broken; blocks a core task**
- [x] **Copied embed code doesn't work from the live site.** Fixed in Phase 4: the
  published site hosts the versioned browser bundle and copied snippets use its URL. It used to load
  `./forma.browser.v0.1.0.js`, which the site doesn't serve (404), so a pasted snippet
  renders nothing. Publish the bundle with Pages and point `libraryUrl` at its absolute URL.
- [x] **Phone editor is unusable.** Fixed 2026-11-13: the top bar is one row that scrolls sideways, the panel starts under it, and the viewer's own buttons step aside while the panel is open. The top bar wraps to three rows over the panel and hides
  the search box; the open panel covers the whole viewport, so changes can't be seen; the
  hint and Reset view float over the picker grid.
- [x] **Gallery page: the 3D object covers the content.** Fixed 2026-11-14: the gallery variant is gone; the homepage's scene cards replace it (see Phase 6). On desktop the card mesh sits on
  top of the Curated Presets list and the intro copy (names cut off); on phone it renders
  as a white glare band across the text.
- [x] **Object framing.** Fixed in Phase 1 with room for dispersed matter and editor panel insets. Shapes used to fill the full
  canvas, which runs under the editor panel — so the panel cuts the object off, and PNG
  exports (square) crop it.

**P2 — clearly wrong; hurts the experience**
- [x] **Surprise Me can produce unreadable results:** Phase 3 added the legibility guard. One of three review runs was a near-black
  object on a near-black environment; another paired Bloom with a bright sky and blew
  the object out to white. Needs a legibility guard (luminance contrast, bloom vs bright
  environments).
- [x] **Homepage legibility.** Fixed 2026-11-14 by the homepage rewrite: copy sits on a darkened side clear of the object; axe clean. (Editor: fixed 2026-11-13, axe now clean. Homepage and gallery still to do.) Headline italic, eyebrow, body copy, nav links and callout
  labels sit over the moving object at low contrast. axe: toggle text 2.33:1, small
  labels 3.03:1 (homepage, gallery); effect param labels 4.39:1 (editor). AA needs 4.5:1.
- [x] **Homepage on phone:** Fixed 2026-11-14: the scene is its own block on top, the copy under it on solid ground. "Open editor" wraps and clips at the right edge; a callout
  card sits off-screen; the viewer toolbar overlaps the "Forma / 2026" footer (which the
  Auto-spin button also covers on desktop).
- [x] **Unlabelled form fields (axe critical):** the composition-import file input and the
  SVG textarea.
- [x] **Editor top bar overlaps panel content** as the panel scrolls.
- [x] **Weak first impression in the editor:** Phase 1 changed the opening scene to a chrome Soft Blob on Gradient Sky. The old default was a flat lavender matte sphere
  with a visibly faceted outline at default detail; the Matte swatch (violet) doesn't
  match the render.
- [x] **Keyboard flow.** Fixed 2026-11-13 in the editor: a skip link to the controls, the top bar before the viewer's controls in tab order, and each shape or material grid is one tab stop with arrow keys (Home and End too). Tab stops from load to the Matter section went from 55 to 26. The rewritten homepage has a skip link and no viewer controls; the gallery route was removed. Viewer controls (Auto-spin/Speed/Reset view) used to come first in tab
  order on every page, before the nav and the main call to action; no skip link; ~50 tabs
  to get past the shape grid in the editor. Consider dropping viewer controls from the
  marketing pages entirely.

**P3 — polish**
- [x] Effect stage pickers and color inputs now use the dark panel styles and compact swatches.
- [x] The gallery route and its dark preset thumbnails were replaced by scene cards with authored stills.
- [x] Editor content isn't in landmarks (axe `region` ×22). Fixed 2026-11-13: header, preview region, controls as an aside.
- [x] No favicon (404 on every page). Fixed 2026-11-13: an SVG favicon.
- [x] Console warning ×2 (not seen on the editor page in the 2026-11-13 run, including warnings; the Faceted Gem path itself was not re-checked): `toNonIndexed()` called on already non-indexed geometry (Faceted Gem).
- [x] Shape parameters now sit above the shape grid, next to the selected shape name.

**Carried from earlier sections:** bundle budget (H4) and Film Grain RAF loop (H1) closed in the 2026-11-23 release pass.

## Product hardening roadmap

### H1 — Lifecycle and delivery correctness (complete)

- [x] Make every public mount disposable, including renderer and resize-observer ownership.
- [x] Remove duplicate context-loss wiring and define one recovery owner.
- [x] Make FALLBACK a real remount boundary; never leave a live WebGL scene mislabeled FALLBACK.
- [x] Use the shared `cc-webgl` `FrameScheduler` in the product app for visibility pause and delta clamping.
- [x] Keep OrbitControls and Film Grain updates inside the host frame scheduler; no
  second product RAF loop. Film Grain now receives the runtime's elapsed time.
- [x] Make generated embed output browser-runnable through a published browser bundle, not bare package imports.

### H2 — Resource and export safety

- Finish AssetLoader cancellation with request identity and underlying-load cancellation where supported.
- Dispose complete GLTF ownership graphs, including material textures and shared-resource policy.
- [x] Restore renderer pixel ratio, composer size, camera state, and background on every export failure path.
- Add browser tests for repeated mount/unmount, export failure cleanup, context loss, and high-DPI output.

### H3 — Product completeness

- **Polish slice (in progress):** prioritize a small set of visibly distinct shapes,
  environments, materials, presets, and browser thumbnails before broad library expansion.
  A 2026-12-05 [30-shape and 42-look baseline](app/reviews/2026-12-05-review.md)
  found that Gas loses shape identity, Liquid loses material identity, and
  several material/environment pairs wash out depth. Fix these in focused
  reviewable changes before declaring the visual catalog ready.
- Add visual-reference cards to every picker so selection communicates appearance, not only labels.
- [x] Normalize shape framing automatically so geometry changes stay legible in one viewport.
- [x] Expand toward the source plan: 30–40 shapes, 20+ materials, 6–8 environments, 5–6 effects.
- Use cc-webgl lifecycle/quality/reduced-motion contracts directly, or explicitly split Forma into a separate renderer package.
- Add real empty-state/import UX, accessible controls, preset thumbnails, and mobile export verification.
- [x] Add validated composition JSON import through the Export section with a 1 MB guard.
- Define composition/preset migrations and validate malformed user JSON at the input boundary.
  Malformed-JSON validation is done; migrations exist case by case (empty environment
  params, the old vase keys, retired apparel shape ids) but there is no versioned scheme yet.
- **Texture-layer slice (COMPLETE):** one optional first-class DataTexture slot between
  material and post-processing; `none`, `checker-normal`, and `weave-roughness` are
  registry-native definitions. No external loader, fetched asset, or multi-layer stack.
- **Texture pack replacement (COMPLETE — see the 2026-09-18 implementation slice):** retire the procedural checker/weave visuals as
  primary content. Curate a small CC0 PBR pack from Poly Haven at 1K review size:
  `rough_linen` for clean textile detail, `metal_plate_02` for worn industrial contrast,
  and `granular_concrete` for mineral matte breakup. Each pack entry should own a
  color/normal/roughness bundle, use OpenGL normal maps, expose UV scale + intensity,
  and load through one cancellable asset loader with an explicit `textureBaseUrl` for
  both the editor and generated embeds. Keep procedural DataTextures as offline/test
  fallbacks. Do not add a multi-layer stack until these three materials read well.
- **UI texture selection rule:** prefer quiet, low-frequency surfaces that survive text
  and controls over photoreal detail. First catalog should be `paper-fiber` (light
  grain), `linen-blue` (cool woven accent), `glass-noise` (very subtle translucency),
  and `brushed-metal` (one high-contrast accent). Reject busy concrete, rusty metal,
  and obvious tiling for default UI backgrounds; reserve them for hero art or cards.
- **Modular delivery rule:** ship texture metadata and no bytes in the core bundle.
  A `TexturePackManifest` maps stable IDs to optional color/normal/roughness URLs,
  license/source, recommended use, and default intensity. `loadTexturePack(id, baseUrl)`
  lazy-loads only the selected pack, caches it per URL, aborts unused requests, and
  keeps `none`/procedural fallbacks for offline tests. The embed API receives the same
  `baseUrl` explicitly so website hosts control CDN/static asset placement.

### Reference-driven roadmap additions (2026-09-21)

Use the Vanta 3D Shape Generator as a workflow reference, not a feature-count
target. Add in this order:

- **Control taxonomy:** Shape filters (`All`, `Solid`, `Flat`, `Yours`) plus
  stronger category labels and searchable visual cards.
- **Material studio:** split material `Library` from `Settings`; add a small
  surface preset row and advanced physical controls for color, roughness,
  metalness, clearcoat, transmission, thickness, IOR, sheen, and iridescence.
- **Lighting rig:** environment gallery, environment strength/blur/rotation,
  light color/intensity, and an optional directional-light placement pad.
- **Effect pipeline:** ordered `Texture → Colour → Finish` stages with one
  selectable effect per stage while preserving the registry-native effect model.
- **Backdrop and presentation:** solid/gradient/transparent backdrop modes,
  floor shadow toggle, shadow strength/softness, and camera controls for lens,
  zoom, turn, tilt, and auto-spin.
- **History and delivery:** undo/redo for composition changes, one reset-all
  action, and an export menu covering PNG, JSON, and generated embed code.

First slice: add the control taxonomy and camera/presentation state without
expanding the content catalog. Validate the interaction model before adding
advanced material parameters or a directional-light rig.

**Implementation slice (2026-09-22):** environment controls now expose strength,
rotation, light intensity, and light colour through the existing registry-native parameter path;
HDR environment intensity/rotation and synchronous light intensity update live.
Legacy empty environment parameter objects remain readable.

Material controls now split into Library and Settings views, keeping the existing
registry-native physical parameters in one focused panel.

Added `Physical Studio`, a registry-native MeshPhysicalMaterial exposing color,
roughness, metalness, clearcoat, transmission, thickness, IOR, sheen, and iridescence.

Effects now present as ordered Texture, Colour, and Finish stages with one selected
effect per stage; registry IDs and composer ordering remain unchanged.

Presentation now supports environment, gradient, and transparent backdrops, floor
shadow strength/softness, and composition undo/redo controls.

Added three curated environments: Dusk Rose, Warm Paper, and Forest Night.

Directional lighting now has an Environment/Directional mode and pointer pad;
horizontal and vertical placement remain available through keyboard-operable sliders.

  **Implementation slice (2026-09-18):** `TexturePackManifest` and the staged
  `texturePackCatalog` now live in the published library. `TexturePackLoader` uses
  `ImageLoader`, loads only declared maps from an explicit base URL, caches by
  resolved URL, supports caller abort signals where practical, and exposes pack
  disposal plus cache clearing. The app now ships local 1K color/normal/roughness
  packs for `linen-blue`, `brushed-metal`, and `mineral-matte`, with OpenGL
  normal-map assignments and procedural fallback on failure. `paper-fiber` and
  `glass-noise` remain metadata-only. Local review is documented in the root and
  app READMEs; pack attribution points to the Poly Haven source URLs. No CDN bytes
  are bundled.

  **Texture quality decision (2026-09-19):** Pack color maps are material-aware:
  Linen Blue may tint authored color, while Brushed Metal and Mineral Matte supply
  only normal/roughness detail. Runtime shape creation fills missing UVs with stable
  spherical coordinates without replacing authored UV attributes; pack scale defaults
  to 2 for broader, quieter coverage.

### Parked future ideas

- Transparent PNG hero art for landing pages and product headers.
- Responsive embeddable canvas for interactive website hero sections.
- Lightweight 3D UI decoration for cards, empty states, and navigation moments.
- Theme hooks for site tokens, color modes, motion preferences, and brand palettes.

### H4 — Release readiness

- [x] Add browser support matrix and tested deployment targets.
- [x] Publish versioned browser bundles and embeddable examples.
- [x] Add executable performance budgets, bundle-size policy, and release checklist.
- Re-run full browser QA before marking the project shipped.
- [x] Rebaseline `app/npm run check:bundle` for the Phase 6 two-route app. Both
  JavaScript assets total 945,650 bytes / 258,943 gzip; budgets are now
  975,000 / 265,000, leaving limited headroom for future growth.
- [x] First successful GitHub Pages deploy (2026-10-06).

`npm run typecheck` / `typecheck:harness` / `test` (17/17) / `build` all pass. Embed
code generation confirmed genuinely working end-to-end (resolves through the real
`exports` map from an external `node_modules/forma` symlink, syntactically valid as
a standalone ES module, registers content and mounts without runtime errors). Scene
bootstrap consolidated to a single owned path.

| Date       | Update |
|------------|--------|
| 2026-12-23 | Reviewed cinematic C1, C2, C4 and the Surprise me shots in Chrome on a real GPU, and fixed what it found ([results](app/reviews/2026-12-23-camera-review/README.md)). Scroll zoom works during Push in and Rise, Rise stays under 80°, and angle, turn and tilt controls keep the rest of your orbit. Reset view also restores placement, fill and move. Auto-spin runs at the same speed on every screen. Long lenses keep their dust, and their object in tall embeds. Low keeps its floor shadow on every lens. Surprise me picks better backdrops for glass, frosted glass and ice. Tilt reads right after undoing a Surprise me shot, and Save preview leaves a paused view on screen. Still to do: each preset's shot by eye (C3) and the Solid to Gas frames (step 0). 237/237 tests (11 new) and 5 new camera checks in `verify-m3`. Editor route 266,734 / 270,000 gzip. |
| 2026-12-23 | Cinematic Studio adds opt-in lighting and camera shots to the original 30 shapes and four Optics sculptures. Surprise me restores the composition and camera together on undo and redo. [Review all 34 renders](app/reviews/2026-12-23-cinematic-studio/contact-sheet.png). |
| 2026-12-22 | Cinematic C3, stacked on C4: each built-in preset suggests a shot (lens, angle, placement, fill, move) that the editor offers with Use its shot; picking a preset never moves the camera (owner's call). 193/193 tests (1 new). Editor route 267,049 / 270,000 gzip, JavaScript 970,427 / 975,000 ([review](app/reviews/2026-12-22-c3-shots/README.md)). |
| 2026-12-22 | Cinematic C4, stacked on C2: Drift, Push in, Arc and Rise camera moves in the editor and embeds, looping back to the start, held by a drag, and taken off for exports, previews and saved angles. 192/192 tests (4 new). Editor route 266,558 / 270,000 gzip ([review](app/reviews/2026-12-22-c4-moves/README.md)). |
| 2026-12-22 | Cinematic C2, stacked on C1: Placement (centre, thirds, golden points), Fill (close, medium, wide) and Angle presets in the Camera section, plus framing guides in the toolbelt. `Framing.anchor` is now relative to the visible area. 188/188 tests (2 new). Editor route 265,889 / 270,000 gzip ([review](app/reviews/2026-12-22-c2-anchors/README.md)). |
| 2026-12-22 | Cinematic C1, on a branch stacked on step 0: the Lens control is in millimetres (14 to 200 mm) with 24, 35, 50, 85 and 135 mm presets; scenes still store the vertical angle, so nothing old changes. 186/186 tests (2 new). Editor route 265,134 gzip; its gzip budget is raised from 265,000 to 270,000 (owner's call). Captures at the long lenses still to do ([review](app/reviews/2026-12-22-c1-lens/README.md)). |
| 2026-12-22 | Cinematic roadmap step 0, on a branch: Forma's deploys (Pages and Vercel) build cc-webgl at the commit in `package.json`'s `ccWebgl.ref`, not the tip of its `main`. Matter now eases Form as Solid, Liquid and Gas weights through cc-webgl's new `uForm`, so Solid to Gas, from the panel or a Form trigger, no longer switches Liquid on part-way. Liquid itself is unchanged. 184/184 tests (3 new). Editor route 264,987 / 265,000 gzip (+9 bytes). Preset captures and the Solid to Gas before/after sheet need Chrome and are still to do ([review](app/reviews/2026-12-22-step-0/README.md)). |
| 2026-11-13 | Phase 5 linefield bridge built: the page current contract (shared verbatim with linefield, hash-pinned), Forma's bridge in the embed player, matter riding a published flow (cc-webgl `MatterFlow`), three composed scenes, and a composed-scene export in the editor. Liquid shading skew under the off-centre lens fixed in cc-webgl (#2). 174/174 tests (10 new), M3 browser checks 15/15, composed-export end-to-end 10/10 from a file on disk, all on headless Chrome with SwiftShader. Editor bundle 258 KB gzip against the 250 KB budget. |
| 2026-11-09 | SVG upload dropped (owner's call after the Phase 1 review): the SVG Import shape, its upload box, the "Yours" filter and the SVG parser are gone; saved files with an uploaded SVG open on Card. 30 shapes. App bundle −22 KB, now inside the gzip budget (248.7 KB / 250 KB); raw JS still over (917.8 KB / 900 KB). |
| 2026-11-09 | Phase 1 complete, awaiting owner review: framing (#20), inside-out shapes fixed and Sphere/Soft Blob smoothed (#22), near-duplicates made distinct and Bevelled Box removed (#23, 31 shapes), reflections in every environment (#24), chrome Soft Blob opening scene and Holographic Gas preset (#25), real contact shadow. |
| 2026-11-08 | Phase 1 framing: the editor fits the object to the area left of the panel with room around it; square PNG exports keep the whole object; floor shadow follows it. 137/137 tests (5 new), M3 browser checks 15/15 (now pinned to headless Chrome on SwiftShader with a renderer interlock), screenshots checked on desktop, panel closed, Gas, Liquid puddle, phone and a 1024² export. |
| 2026-11-08 | Phase 2 matter in the product: `Composition.matter`, runtime `MatterLayer` on `cc-webgl/matter`, Matter and Cursor editor sections, per-shape inside fill. 132/132 tests (43 new, incl. every shape's particles staying inside it), M3 browser checks 15/15, editor checked headless on SwiftShader with 0 errors. App bundle +34 KB; now over the gzip budget too (256 KB / 250 KB). Framing gap handed to Phase 1. |
| 2026-11-08 | Phase 0 matter prototype accepted by the owner after six rounds (`prototypes/matter/`, PR #18). Settled: Form + Disperse on one particle set; Solid cracks away then shatters into mixed fragments that crumble to dust; Liquid as screen-space fluid that settles into a shimmering puddle; Gas fine and wispy; six cursor modes with Wake as the favourite. Phase 2 spec written: shared pieces go into a new `cc-webgl/matter` subpath. |
| 2026-11-08 | New direction: V2 — Matter. Forma becomes a tool for abstract, ambiguous 3D forms for interactive websites; shapes can be solid, liquid or gas, inside haze and particles, and meet linefield on the page. Vanta's generator is the finish reference for how objects are treated. Catalog fixed at the current 32 shapes. R1 findings folded into V2 phases. |
| 2026-10-10 | R1 review of the live site (desktop + phone, headless SwiftShader, axe-core): 4 P1, 7 P2, 6 P3 findings recorded under R1. Export PNG (1024² RGBA) and Copy Code work mechanically; the copied snippet points at an unhosted bundle. |
| 2026-10-06 | Site live at https://classiccottrell.github.io/forma/: Pages enabled (source: GitHub Actions) and cc-webgl made public (history checked for secrets first), so the deploy no longer needs `CC_WEBGL_TOKEN`. First successful deploy; homepage and `/editor` verified rendering. |
| 2026-10-06 | PR #9 review follow-up. #9 was merged five minutes before its automated review arrived, so its 11 findings were checked against `main`. Already fixed since: effect stage order (normalised at the app's apply boundary) and NaN lighting from empty environment params (#11). Fixed now: generated embed code escapes the inline composition JSON, so an imported SVG string containing `</script>` can no longer inject script; environment edits keep the other environment values; lens/zoom/backdrop/shadow changes no longer snap a manually orbited camera back; an HDR that finishes loading applies the current strength/rotation; saved light intensity/colour apply on first render; Aurora's violet rim light is no longer treated as the movable lamp (Aurora gets its own); two mounts sharing a texture pack no longer overwrite each other's tiling (the loader hands each caller its own textures over the shared image); homepage presets naming any missing content fall back instead of crashing; exact-value number fields keep a decimal point while typing. Also fixed: the light-colour control replaced every light's colour, so themed rigs (Neon Room, Aurora, …) went white on first edit; it now tints. 89/89 tests (new ones confirmed failing on the old code), 15/15 M3 browser checks plus targeted checks on headless SwiftShader. |
| 2026-10-06 | Pages deploy: every run from #6 to #13 failed at the cc-webgl checkout — cc-webgl is private and `CC_WEBGL_TOKEN` was never added; Pages is also not yet enabled on the repo. #14 makes the workflow say so. |
| 2026-10-01 | #13: removed the hoodie, polo and cap after visual review. Compositions saved with them (file import, homepage presets, embeds) now open on the default sphere instead of failing with `unknown id`. 32 shapes. |
| 2026-09-27 | #12 added hoodie, polo and cap apparel shapes (removed again in #13) and the hand-built shape geometry sweep test (closed, consistently wound, outward-facing). #11: older compositions with empty environment params no longer blank the viewport. #10: Pages workflow builds cc-webgl as a sibling and serves the `/editor` route. |
| 2026-09-26 | #6 Cinematic effect tier: Bloom, Colour Grade, Film Grain. #7 colour management: the composer chain now ends in an `OutputPass`, so tone mapping and sRGB conversion happen once, at the end. #8 designed shapes: a real brilliant-cut Diamond; Bevelled Box and Vase rebuilt as closed solids. |
| 2026-09-25 | #9 studio roadmap slices: lighting controls and directional placement pad, three new environments, Physical Studio material, ordered Texture/Colour/Finish effect stages, backdrops, floor shadow, camera presentation, undo/redo. |
| 2026-09-23 | Reference-driven material slice: split Material into accessible Library/Settings views and added registry-backed surface presets for None, Linen Blue, Book Pattern, Fine Grained Wood, Brushed Metal, and Mineral Matte. App typecheck/build and browser selection review pass. |
| 2026-09-21 | Reference review: added staged roadmap for control taxonomy, material settings, lighting rig, ordered effects, backdrop/camera presentation, and history/export workflow. First slice is taxonomy plus camera/presentation state; no catalog expansion yet. |
| 2026-09-21 | Reference-driven UI slice: added accessible Shape filters (`All`, `Solid`, `Flat`, `Yours`) and a Presentation section with live lens, turn, tilt, and zoom controls routed through the existing OrbitControls scene. App typecheck/build and browser review pass. |
| 2026-09-20 | H1 lifecycle slice: Forma scene bootstrap now owns WebGL context-loss listeners, pauses its scheduler while lost, shows an accessible recovery fallback, and remounts the scene after restoration so recovered canvases never reuse stale GPU resources. Library and app builds pass. |
| 2026-09-20 | H3 catalog slice: corrected the registry-native Heart to use the supplied Three.js path and kept it as a beveled solid extrusion. Removed the toilet and Smiley candidates after review rather than shipping weak silhouettes. Content total is now 31 shapes / 20 materials / 7 environments / 6 effects. |
| 2026-09-19 | H3 UI-shape slice: added registry-native Badge and Tab rounded panels plus a centered Notched Card ExtrudeGeometry path with typed rebuild parameters, safe radius/notch/bevel clamping, focused finite-geometry smoke coverage, and truthful CSS picker thumbnails. Content total is now 27 shapes / 20 materials / 7 environments / 6 effects. |
| 2026-09-19 | H3 shape slice: added registry-native Pill and Card rounded panels with typed rebuild parameters, radius clamping, focused finite-geometry smoke coverage, and truthful CSS picker thumbnails. Content total is now 24 shapes / 20 materials / 7 environments / 6 effects. |
| 2026-09-19 | H3 material slice: added registry-native Rubber and Pearl materials with in-place parameter updates, native Three physical shading, compatibility-aware Surprise Me biasing, and CSS picker thumbnails. Content total is now 22 shapes / 20 materials / 7 environments / 6 effects. |
| 2026-09-18 | Reflective lighting slice: added Poly Haven's CC0 Studio Small 01 tonemapped image as the app-owned Studio/Softbox backdrop plus its staged 1K HDR. FormaRuntime now loads PMREM IBL through an explicit app `environmentBaseUrl`, with stale-load/disposal guards and headless light fallback. |
| 2026-09-18 | Texture audit: current procedural checker/weave set is a placeholder, not a convincing material library. Selected Poly Haven's CC0 `rough_linen`, `metal_plate_02`, and `granular_concrete` as the first real PBR pack; replacement requires a cancellable loader and explicit asset base URL for embeds. |
| 2026-09-18 | H3 texture polish: added instant CSS reference thumbnails for `none`, `checker-normal`, and `weave-roughness` so the texture layer reads visually in the shared picker without preview scenes or asset loading. App typecheck/build and bundle budget pass. |
| 2026-09-18 | Texture-layer slice complete: added legacy-normalized `textureId`/`textureParams`, typed texture definitions/handles, isolated runtime texture lifecycle with hot/cold diffing and material-rebuild reapply, procedural DataTexture content (`none`, `checker-normal`, `weave-roughness`), serialization validation, app Texture picker/params, focused registry/serialization/isolation/leak coverage. Website/hero ideas remain parked. |
| 2026-09-18 | H4 browser distribution slice: versioned the IIFE output as `dist/forma.browser.v<package-version>.js`, aligned generated embed code, added `examples/embed/index.html`, and documented the local review path. Library/app typecheck, tests (45/45), builds, bundle budget, and localhost static smoke check pass. |
| 2026-09-17 | H4 release-readiness slice: added Node-stdlib-only `app/npm run check:bundle`, enforcing 900,000 JavaScript-byte and 250,000 summed-gzip-byte budgets against an existing build; documented release checks, deployment/browser matrix, and current browser-QA caveat. Current baseline: 823,283 JavaScript bytes / 221,807 summed gzip bytes. |
| 2026-09-17 | H3 hardening: `deserializeComposition()` now validates the JSON object and required field/container types at the input boundary, prefixes parse/shape errors with `deserializeComposition:`, preserves registry and schema-key validation, and adds focused malformed-input coverage. Library/app verification passes. |
| 2026-09-17 | H3 content expansion: added four registry-native shapes (`pyramid`, `bevelled-box`, `spring`, `vase`), three materials (`plastic`, `ceramic`, `holographic`), procedural `aurora-atmosphere` DataTexture environment, lightweight `chromatic-aberration` ShaderPass, three curated presets, and picker rules. Registry smoke coverage now creates/disposes every environment and effect from defaults; content totals are 22 shapes / 18 materials / 7 environments / 6 effects. |
| 2026-09-17 | H2/H3 review slice: Studio now leaves the published scene background transparent so the app's default view can show `app/public/backgrounds/dusk-sky.png` as a restrained cover backdrop while alternate environments remain scene-owned. Hardened `exportPNG()` restoration for renderer pixel ratio/size, composer size, camera state, and scene background across success and encoding failure; added focused Vitest coverage. Library tests/typecheck/build and app typecheck/build pass. |
| 2026-09-17 | H1 lifecycle slice: made `FormaRuntime.dispose()` idempotent, ensured external scene cleanup runs once, and removed duplicate `formaScene.dispose()` from the React hook cleanup. Added a regression test for repeated disposal; library tests (31/31), typecheck, builds, and app typecheck/build pass. |
| 2026-09-16 | Architecture blueprint written; pre-work implementation complete (registries, Composition, disposal, 4-shape/4-material/2-env harness, 75-cycle leak check). |
| 2026-09-17 | Expansion roadmap written (`.expansion-roadmap.md`) reconciling pre-work architecture against the full-product vision. BRIEF rewritten for multi-milestone tracking. |
| 2026-09-17 | M0 executed: fixed broken embed-code export (content relocated to `src/content/**`, `./content` export added, `embed.ts` emits explicit `registerAllContent()` call, regression test added); consolidated the two divergent raw-three scene bootstraps into `src/scene/createFormaScene.ts`; added MIT `LICENSE` + `package.json` license field; ran live headless-browser (Playwright/chromium) verification of switching, JSON round-trip, embed-code copy, PNG export+alpha readout, and the 50-cycle leak-check HUD — all confirmed passing. `typecheck`/`typecheck:harness`/`test` (17/17)/`build` all green. |
| 2026-09-17 | M2 completed: preset system (`Preset` wrapper type in `src/types.ts`, versioned/additive, wrapping `Composition` — no new serialization mechanism, round-trips through existing `serializeComposition`/`deserializeComposition`) + 12 curated built-in presets (`src/content/presets.ts`, built from each definition's live `defaultParameters` so a preset stays valid as schemas evolve) + `PresetGallery.tsx` picker wired into `ControlPanel`. "Surprise me" (`src/content/surpriseMe.ts`) generates a coherent random `Composition` via compatibility rules, not uniform-random across all axes — reflective materials (chrome/gold/copper/metal/obsidian) biased toward lighting-style environments, glass/dark materials toward moody environments, stylized materials toward saturated ones, `wireframe` re-rolled off already-sparse organic shapes, `svg-extrude` excluded (no default SVG content to extrude); `SurpriseMeButton.tsx` in the app topbar. Fixed a pre-existing topbar overlap bug surfaced by the new button (`panel-collapse-btn`'s stray `position:absolute` was floating over flex-laid-out siblings). `typecheck`/`test`(28/28)/`build` green in `src/`; `typecheck`/`build` green in `app/`. Verified genuinely working via headless Playwright against the real `app` dev server: clicking Surprise-me repeatedly changes the selected shape/material each time with zero console errors; selecting "Ice Blob at Sunset" from the preset gallery applies Soft Blob + Ice + Sunset exactly. |
| 2026-09-17 | M2 partial: added `StringParamSchema` (`kind: 'string'`, additive to `ParamSchema`) for SVG source params; `svg-extrude` registered as an ordinary `ShapeDefinition` (`SVGLoader().parse()` → `path.toShapes()` → `ExtrudeGeometry`, then bounding-box-normalized scale + Y-flip + `center()` + recomputed normals; wrapped in try/catch, falls back to a built-in glyph default so bad user SVG never white-screens). `ParamControl` given an explicit return type + `never`-exhaustiveness default branch before adding the `string`/`textarea` case (guards against the kind silently rendering nothing). New `app/src/components/SvgImport.tsx` (drop zone + `<input type=file>`, 100KB cap, wired into `App.tsx`/`ControlPanel.tsx` alongside the existing Shape picker — additive, not a replacement). Content expanded: shapes 10→18 (`cone`, `cylinder`, `octahedron`, `dodecahedron`, `tetrahedron`, `ring`/`cross` via the `star`-style `ExtrudeGeometry` path, `svg-extrude`), materials 8→15 (`velvet`, `gold`, `copper`, `clay`, `neon-plastic`, `wireframe`, `obsidian`), environments 3→6 (`sunset`, `midnight`, `softbox`), effects 2→5 (`grayscale`, `vignette`, `invert`, alpha passed through unmodified on all three per the `duotone` precedent). `tests/leak-check.test.ts` switched from a full 240-combo cartesian product to a bounded 360-combo stratified sample (18×15×6 cartesian would be 1620, too slow to cycle 40-75x) — `svg-extrude` excluded from the leak-check/smoke-test shape lists because happy-dom's `DOMParser` doesn't support `image/svg+xml` (returns a null `documentElement`), same class of gap already documented for `CanvasTexture` in `materials.ts`/`environments.ts`; covered instead by real headless-browser Playwright checks. New `tests/content-smoke.test.ts` (registry-wide guard: every shape/material creates cleanly from its own defaults with finite, non-empty geometry) — the guard that would have caught an empty/NaN SVG default before it reached the picker UI. `typecheck`/`typecheck:harness`/`test` (19/19)/`build` green in `src/`; `typecheck`/`build` green in `app/`. Verified genuinely working via headless Playwright (`playwright-cli`) against the real `app` dev server: the `svg-extrude` shape's built-in default glyph renders (distinct from `sphere`); uploading a real external heart-shaped `.svg` file via the file-input control replaces it with a correctly oriented (right-side-up, Y-flip confirmed), non-degenerate 3D mesh, pixel-distinct from both the sphere and the default glyph; switching the Material picker (`Metal`) on the imported SVG mesh visibly re-shades it, confirming the import path is a real registry entry participating normally in the composition, not a special-cased one-off; all four picker grids (18 shapes / 15 materials / 6 environments / 5 effects) render and remain clickable at the new scale. Preset system and "Surprise me" (also listed under M2 in this BRIEF) were **not** part of this pass — left open, M2 marked partial rather than complete. |
| 2026-09-17 | M3 executed (polish only, no new product features): Effects section's picker was the one grid not wired to `search` — fixed; sections with a search match now auto-expand without mutating the user's manual open/closed state. Added a `H` keyboard shortcut (no modifiers, inert while any input/textarea/select/contenteditable has focus) toggling the control panel, discoverable via the toggle button's title. Added explicit "↺ Reset" (topbar, restores default sphere/matte/studio composition via the already-exported `defaultComposition()`) and "⌂ Reset view" (viewport toolbelt, restores default camera orbit) actions — the latter required directly zeroing `OrbitControls`' private `_sphericalDelta`/`_panOffset` fields, since `reset()` alone snaps position but leaves residual damping momentum that drags the camera away again over the next frames (documented in `Viewport.tsx`). Added `@media (max-width: 640px)` rules to `global.css` (panel full-width, topbar wraps, panel defaults collapsed under 640px on mount) — OrbitControls' own touch handling needed no changes. `prefers-reduced-motion` wiring (`useReducedMotion` + disabled spin toggle) was already real, confirmed rather than rebuilt. Added a dismissible `OnboardingHint` ("drag to orbit · scroll to zoom · try Surprise Me"), shown once via `localStorage`. `typecheck`/`build` green in both `src/` and `app/`. Verified genuinely working via a new headless-Playwright script (`app/e2e/verify-m3.mjs`, 12 checks, 12/12 passing): search reveals an Environment-section match while narrowing the Shape grid; `H` toggles the panel and is provably inert while the search input has focus; a drag-then-reset-camera sequence confirms the camera returns to within 0.01 units of the exact default position (not just "some reset happened"); a shape-change-then-reset-composition sequence confirms the Sphere selection returns; a 390px-viewport context confirms the panel starts collapsed, opens full-width within the viewport, and that a pointer drag orbits the camera (position provably changes); a `reducedMotion:'reduce'` context confirms the spin toggle is disabled while a `'no-preference'` context confirms enabling spin actually moves the camera over time (paired test, not a vacuous no-preference-absent check); a fresh context confirms the onboarding hint appears once and stays dismissed across reload. |
| 2026-09-17 | M1 executed: `createFormaScene()` now owns a shared `EffectComposer` (`RenderPass` base pass); `FormaRuntime`/`EffectCreateContext` carry it through so pass-based effects can wire themselves in; `exportPNG()` rewritten to a `(target, opts)` signature — target size param, renders through the same composer as the live loop, nulls `scene.background` for transparent capture by default. Content expanded to MVP scale: shapes 4→10 (`soft-blob` deterministic value-noise displacement, `capsule`, `gem` via `toNonIndexed()` faceting, `knot`, `spiral` via a hand-rolled `THREE.Curve` helix + `TubeGeometry`, `star` via hand-authored `THREE.Shape` + `ExtrudeGeometry`), materials 4→8 (`chrome`, `frosted-glass`, `ice` with `MeshPhysicalMaterial.iridescence`, `carbon` with a procedural `DataTexture` normal map), environments 2→3 (`neon-room`), effects 1→2 (`duotone`, a `ShaderPass` luminance-remap that passes alpha through unmodified). Scaffolded `app/` — React+Vite product editor consuming `forma` as a `file:..` dependency (dev-aliased to `src/` for iteration speed), with `ControlPanel`/`ParamControl`(generic, schema-driven, typed against `ParamSchema`/`ParamValue` not `ParamsOf<S>`)/`DefinitionPicker`/`Viewport`(OrbitControls + auto-spin, `prefers-reduced-motion`-aware)/`ExportPanel`(PNG size param + Copy Code)/`useFormaRuntime`/`useReducedMotion`. `src/` typecheck/harness-typecheck/test(17/17, leak-check now covers 240 combos)/build all green; `app/` typecheck/build both green. Verified genuinely working end-to-end via headless Playwright (chromium, `--use-gl=angle --enable-unsafe-swiftshader`) against the real `app` dev server: shape/material/environment switching via the picker UI (screenshots confirm live 3D re-render), a radius slider provably changes rendered pixels, `duotone` visibly recolors the scene and survives PNG export (decoded: 1024×1024, alpha channel present), Copy Code produces a real runnable snippet, and the harness leak-check passes 50 cycles over the full 240-combo content set with zero failures and zero page errors. |
