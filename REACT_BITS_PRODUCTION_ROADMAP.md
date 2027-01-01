# Forma production roadmap from a React Bits research sample

Proposed 2026-11-26. Reviewed 2027-01-01. This extends the V2 Matter
plan in `BRIEF.md`. The current catalog includes the 30 original
shapes and four Optics sculptures. Each delivery includes visual
evidence and focused browser checks for the owner’s review.
Earlier milestones describe the catalog and renderer at that time.

## Studio review · 2026-12-31

[Compare the same camera under both sets of lights](app/reviews/2026-12-31-studio/README.md) ·
[Watch the full melt](app/reviews/2026-12-31-studio/water-study.webp) ·
[See the transparent edges over two backgrounds](app/reviews/2026-12-31-studio/lineage-0.webp)

On a phone, [turn the object and open the controls](app/reviews/2026-12-31-studio/README.md#after-an-orbit-on-a-phone)
as soon as you lift your finger. One tap should open the panel.

This pass covers the Studio lighting, glass and water, liquid contact,
and camera choices in items 1–4 below. The [renderer change](https://github.com/Classiccottrell/cc-webgl/pull/9)
keeps ripples on the surface during an orbit. The editor and paused
embeds repaint when the active lighting or texture arrives. Switching
back to Studio while Softbox is loading discards the late result.
[Pause](app/reviews/2026-12-31-studio/README.md#hold-the-water-while-editing) now holds through
edits to Melt, Form, Scroll preview and the layout as well as changes to
the system motion preference. The editor uses the scheduler's manual mode
to draw an edit at the held time. [The browser test](app/e2e/verify-material-studies.mjs)
checks that the water changes on edit, stays still between edits and
shows the arriving light before a resize.

[Floor shadow checks](app/reviews/2026-12-31-studio/README.md#contact-on-dark-floors)
cover glass, chrome and water in dark environments. Midnight and Courtyard
keep a little light under the subject, even as the camera moves.
All 14 environments remove their lights on exit. A directional lamp
in Gradient Sky used to change the highlights in the next room.
[Switching back](app/reviews/2026-12-31-studio/README.md#compare-finishes-without-losing-edits)
now recalls the settings for each room and material during a comparison.
For reduced motion the first Water Study still matches the Melt slider.
[The room check](app/e2e/verify-rooms.mjs) switches Glass → Chrome → Glass
in all 14 rooms. It compares both materials to a capture of the empty room
and restores the shadow on all 42 views. [Thick glass](app/reviews/2026-12-31-studio/README.md#a-room-a-finish-and-a-return-visit)
also picks up light passing through the far side of the object.
[Thirteen original PNGs](app/reviews/2026-12-31-studio/frames/README.md)
let a reviewer measure the lighting, glass and coils without running WebGL.

For the library check, all 34 shapes have transparent liquid captures at
16%, 52% and 93% melt. See [the first 18](app/reviews/2026-12-31-studio/liquid-shapes-1.webp)
and [the other 16](app/reviews/2026-12-31-studio/liquid-shapes-2.webp).
This measures how the silhouettes survive at low density. The art review,
device playback and post-deployment checks follow owner approval.

## Library and delivery review · 2027-01-01

Items 5 and 6 now have [twenty views at the same camera](app/reviews/2026-12-31-studio/surfaces.webp),
[the complete shape sheet](app/reviews/2026-12-31-studio/shapes.webp)
and [the 42 material and matter views](app/reviews/2026-12-31-studio/matrix.webp).
Glass and frosted glass use a visible window in Softbox. Dark metal
picks up three panels in Midnight. A solid at rest no longer carries
a layer of stray particles. [Five revised presets](app/reviews/2026-12-31-studio/presets.webp)
show the new framing. All 18 previews were captured again.

[Transparent glass](app/reviews/2026-12-31-studio/clear-glass.webp) now
carries the room into the exported image. The centre stays translucent
on dark and light pages. [Spring, Spiral and Knot](app/reviews/2026-12-31-studio/coils.webp)
melt from the bottom and retain their gaps longer in Gas. Both checks
use the original scene settings. [Eight saved scenes](app/reviews/2026-12-31-studio/saved-scenes.webp)
reopen from their original links. The editor carries signed spin through
sharing, reload and history. The [download checks](app/reviews/2026-12-31-wake/README.md#check-the-finish-offline)
compare lighting and texture files on the original site, on another local
site and with the network disabled. The [release checks](app/README.md#release-checks)
include a touch drag with a screen-sized panel and a repeatable capture
for each material sheet.

Review the shapes at full size, try the three starters on a phone and
desktop GPU, then repeat the switching and download checks after the
Pages release. Touch emulation and software rendering cover input and
appearance here. Sustained playback on hardware remains open.

## Shared scene review · 2026-12-31

[Watch Into the Well and inspect its export](app/reviews/2026-12-31-wake/README.md).
The scene pairs a diamond with Linefield's published Funnel drawing.
Move across the rings to draw a trail. Pause with Space, resize the page
and resume. A host can pause, resume or dispose of the player through
the composed element. The other two scenes keep their own cursor modes.

[Preview and Download HTML](app/reviews/2026-12-31-wake/README.md#check-the-finish-offline)
now include the scene's lighting and texture files. Copy code still uses
hosted assets. Run the [joint browser checks](app/e2e/verify-composed.mjs)
with the [new Linefield files](https://github.com/Classiccottrell/linefield/pull/47)
and again with the published files. Verify the live downloads before the
Forma release. The portfolio follows both.

## Material release plan · 2026-12-09

**Product promise.** A designer can open a finished object study, change how its material catches light or moves, and place that same look on a page. The first review is one shape in one studio. With the labels hidden, you should be able to recognize polished metal, solid glass and a settling pool of water.

**Starting point.** Main at `ba21707` includes the 30-shape audit, preset renders, Gas midpoint work, context preview, PNG sizing and the earlier Liquid pass. The owner still sees weak glass and water, lost Studio reflections and missing shadows. In the captured water frame, the horizon crosses the body almost straight and the brightest glint sits on top of it. Use that image as the visual baseline. [Published Studio water capture](app/reviews/2026-12-07-studio-water.png) · [Merged implementation](https://github.com/Classiccottrell/forma/pull/54) · [Shape and material audit](app/reviews/2026-12-05-review.md)

### Material review build

Open Bent Light, Silver Knot or Water Study from **Open a study** in the editor. Studio has its own reflection panels. The glass material exposes thickness, and the water study can be scrubbed from its standing form into a pool with a contact shadow. The editor requires the matching cc-webgl implementation. The independent physical-device review and the Pages smoke test follow the release decision. [Fixed-camera editor captures](app/reviews/2026-12-09-materials/README.md) · [Renderer dependency](https://github.com/Classiccottrell/cc-webgl/pull/5)

### Implementation queue

The order below governs the next release. The December 7 queue and F0–F7 below it retain the research, previous delivery record and longer-term scope. Each row ends in something the owner can open. Optical changes that affect multiple materials share a fixed camera and lighting setup throughout review.

| Order and dependency | Deliverable | Acceptance in the editor or export |
| --- | --- | --- |
| 1 · Studio, starts now | Give the scene a neutral ground, two broad light panels and an offset stripe behind the object. Give glass and liquid a background the renderer can sample. Align the solid and liquid reflection sources as the environment loads and rotates. Inspect `src/content/environments.ts`, `src/scene/reflections.ts` and `src/runtime/FormaRuntime.ts`. | A chrome blob carries a recognizable moving panel reflection at two orbit angles. Switch Studio → Softbox → Studio and Glass → Chrome → Glass, including a quick double switch. The object remains legible on each return. Compare the two environments and check fallback lighting with the HDR unavailable. |
| 2 · Solid glass and clear water, after 1 | Set up glass transmission, thickness and edge reflections on the same shape. Trace the authored material into Liquid. Check the final fluid pass, which currently copies the incoming scene alpha. Compare a thickness-dependent refraction and silhouette treatment against the baseline. Entry points are `src/content/materials.ts`, `MatterLayer` and the sibling cc-webgl `src/matter/FluidPass.ts`. | Three unlabeled frames read as chrome, glass and water. The stripe bends through solid glass, shifts with the water surface and disappears behind opaque metal. Composite a transparent PNG on light and dark backgrounds. The covered glass edge survives, untouched corners remain clear, and the editor and export agree at the same pose. |
| 3 · Melt and contact, after 2 | Art-direct one Soft Blob transition from a raised mass into a broad, shallow pool. Tie its footprint and shadow to the spreading fluid. Tune one surface ripple with a clear onset and decay. Compare against the current link between shadow fade and the remaining solid surface in `FormaRuntime.update` and `ContactShadow`. | Capture solid, first spread, midpoint and settled pool, from front and three-quarter views. The base widens as the center falls. Contact survives full melt. Switching Floor shadow off removes it and switching it on restores it. Replay returns to the same start. Compare clear water with molten metal in motion. |
| 4 · Three opening scenes, after 1–3 | Author a striped glass study, a chrome knot with two broad reflections, and replayable water. Give each a camera angle, an initial frame, one obvious edit and space for page copy. Put the strongest three first in the existing picker and use their actual renders. | Open each from the picker and from its scene link. Rotate the chrome, change the glass thickness, scrub the water. The visual result survives refresh and Undo. Each thumbnail predicts the scene that opens. Review desktop hero, phone crop, and reduced-motion still. |
| 5 · Existing library, after 4 | Propagate successful lighting and contact settings to the audited weak pairings. Start with Frosted Glass on Softbox, Ceramic on Studio, and dark metal. Revisit silhouettes that overlap in the picker and confirm the Gas midpoint on Torus and Spring. Refresh the preset captures after the renderer settles. | Compare against the original 30-shape and 42-frame sheets at the same size. Show every changed pairing and its export with the same pose. The frosted and clear looks remain distinguishable, and openings in Torus and Spring read through the intended transition midpoint. |
| 6 · Delivery and release, after 4–5 | Exercise scene links from before the renderer change, a fresh install, PNG, hosted embed and standalone HTML. Check rapid environment swaps, HDR load failure, repeated context loss, teardown and resource disposal. Review keyboard, touch, pause, reduced motion and startup/frame cost against the existing bundle budget. | Open one exported scene offline, one on a separate host, and the three starters on a physical phone and desktop GPU. Record device/browser, frame times, output dimensions and any visible mismatch. Ship after the owner reviews the live results, then repeat the Studio switching sequence on Pages. |

### First review and engineering handoff

- **Reproduce the report.** Use Soft Blob at 760 × 580, azimuth and elevation both 18°, reduced motion, panel closed and Floor shadow enabled. Capture Glass and Chrome as solids. For water use Glass, Liquid, manual motion, cursor off and disperse 0.30, then 0.80. Repeat in Softbox. Keep the same pose when comparing branches and wait for the intended environment to finish loading.
- **First artifact.** Pair the shipped frame with the revised one. Include three exact scene links and a short continuous recording of changing materials and environments. Keep the stripe visible behind all three. If glass and water still look alike, revisit the surface and motion before rolling the settings across presets.
- **Dependencies.** Changes to the fluid pass land in cc-webgl first, with alpha and opaque-metal regression checks. Test the exact candidate dependency in the Forma PR and rebuild the browser bundle. Evaluate [tone mapping #40](https://github.com/Classiccottrell/forma/pull/40), [HDRI #44](https://github.com/Classiccottrell/forma/pull/44) and [shadow tint #49](https://github.com/Classiccottrell/forma/pull/49) separately against the same triptych. Editor motion #47 follows scene art direction. Bundle #41 and asset #42 belong with release measurements.
- **Verification.** Run library typecheck, tests and build, then app typecheck, preset capture/check, app build and bundle check. With that app served, run its production-review and composed-scene browser checks. Keep reference frames, scene parameters and the changed behavior with each PR. A real-device pass is still outstanding on the starting build.
- **Shared release.** After the two products stand on their own, verify the existing Into the Well composition with Linefield's published `funnel` bake. Check pointer ownership, pause, foreground contrast and the offline page with both layers. A change to a Linefield piece ships there before Forma updates its vendored copy. [Linefield roadmap](https://github.com/Classiccottrell/linefield/blob/main/ROADMAP.md)

## Research scope and lessons

Source sample: [React Bits at `37f53df`](https://github.com/DavidHDev/react-bits/tree/37f53df7efb61238b0fea9ea8be74e3cce62b959),
plus the live [Background Studio](https://reactbits.dev/tools/background-studio)
and [Shape Magic](https://reactbits.dev/tools/shape-magic). The review
sample covers ten pieces in source, plus three live routes in Chromium.
In the live pass, REA CLI 7.0.0 recorded screenshots, DOM and accessibility
trees for Aurora, Shape Magic and Background Studio. See the
[live research notes](https://github.com/Classiccottrell/forma/blob/codex/shape-quality-audit/app/reviews/2026-12-05-review.md)
for the routes, observations and evidence IDs.

| Sample | Source observation | Forma lesson |
| --- | --- | --- |
| [Aurora](https://github.com/DavidHDev/react-bits/blob/37f53df7efb61238b0fea9ea8be74e3cce62b959/src/content/Backgrounds/Aurora/Aurora.jsx) | Multi-stop color, edge height, layers, intro, external time, pause, pointer, bounded DPR. Its [presets](https://github.com/DavidHDev/react-bits/blob/37f53df7efb61238b0fea9ea8be74e3cce62b959/src/demo/Backgrounds/presets/Aurora.js) alter structure and placement as well as color. | Curate composition and motion states, not only material colors. |
| [Silk](https://github.com/DavidHDev/react-bits/blob/37f53df7efb61238b0fea9ea8be74e3cce62b959/src/content/Backgrounds/Silk/Silk.jsx) | Folds, sheen, depth, cursor light, click ripple and reduced motion are separate layers. | Give a material a recognizable response and a controlled highlight, not just a shader label. |
| [Letter Glitch](https://github.com/DavidHDev/react-bits/blob/37f53df7efb61238b0fea9ea8be74e3cce62b959/src/content/Backgrounds/LetterGlitch/LetterGlitch.jsx) | Typography and glyph density define the image; cursor and click effects stay bounded. | Treat matter particles and haze as authored compositions with finite interaction state. |
| [Floating Lines](https://github.com/DavidHDev/react-bits/blob/37f53df7efb61238b0fea9ea8be74e3cce62b959/src/content/Backgrounds/FloatingLines/FloatingLines.jsx) | Separate bands and staged intro/idle/pointer/click behavior. | Specify the visual role of each layer in a composed Forma + Linefield scene. |
| [Split Text](https://github.com/DavidHDev/react-bits/blob/37f53df7efb61238b0fea9ea8be74e3cce62b959/src/content/TextAnimations/SplitText/SplitText.jsx) and [Blur Text](https://github.com/DavidHDev/react-bits/blob/37f53df7efb61238b0fea9ea8be74e3cce62b959/src/content/TextAnimations/BlurText/BlurText.jsx) | Reveal has trigger, direction, stagger, completion and reduced-motion behavior. | Give Solid→Liquid→Gas transitions a readable beginning, hold, recovery and replay. |
| [Click Spark](https://github.com/DavidHDev/react-bits/blob/37f53df7efb61238b0fea9ea8be74e3cce62b959/src/content/Animations/ClickSpark/ClickSpark.jsx) and [Magnet](https://github.com/DavidHDev/react-bits/blob/37f53df7efb61238b0fea9ea8be74e3cce62b959/src/content/Animations/Magnet/Magnet.jsx) | Short-lived interaction states, bounded counts, pointer arbitration and cleanup. | Cursor modes need measurable lifetime, ownership and graceful rest states. |
| [Spotlight Card](https://github.com/DavidHDev/react-bits/blob/37f53df7efb61238b0fea9ea8be74e3cce62b959/src/content/Components/SpotlightCard/SpotlightCard.jsx) and [Tilted Card](https://github.com/DavidHDev/react-bits/blob/37f53df7efb61238b0fea9ea8be74e3cce62b959/src/content/Components/TiltedCard/TiltedCard.jsx) | Ambient, pointer, focus, touch and settling states are composed for an actual card context. | Test Forma scenes where they will live: hero, card and mobile, with foreground content. |
| [Background Studio](https://github.com/DavidHDev/react-bits/tree/37f53df7efb61238b0fea9ea8be74e3cce62b959/src/tools/background-studio) | Per-background prop schemas, preset tiles, stage modes, pause/replay/snapshot, and code/image/video export. | Give users a clear path from starting look to tuned composition to reliable embed. |
| [Shape Magic](https://github.com/DavidHDev/react-bits/tree/37f53df7efb61238b0fea9ea8be74e3cce62b959/src/tools/shape-magic) | Curated mark/material galleries use committed rendered thumbnails; export is organized by output use. | Render true scene thumbnails and make the output choice legible. Its 2D mark engine is not a geometry reference for Forma's 3D objects. |

Forma already has a typed composition engine, 30 shapes, 21 materials, matter
states, atmosphere, ten presets, PNG/HTML/scene-link exports, reduced-motion
handling and a Linefield bridge. The weak point to address first is the
experience of *choosing and judging* a finished scene. PR #39 replaces the
`PresetGallery`'s styled swatches with actual scene captures, pending visual
review. `Into the Well` points at `funnel`, which is present in Linefield's
current 33-piece manifest and its shared-current bridge. The earlier
18-piece mismatch is resolved. F0 was verified on 2026-12-05: the public,
committed and vendored `funnel.html` files have the same SHA-256; a vendored
Forma app build succeeded; and `app/e2e/verify-composed.mjs` passed 10/10,
including an offline file with both members, flow, palette and pointer.

## Integration and review queue (2026-12-07)

[Production review #54](https://github.com/Classiccottrell/forma/pull/54)
is the combined landing branch for the reviewed features and their audit.
The separate material and editor experiments still need their own review.

| Priority | Work already proposed | Decision or remaining evidence |
| --- | --- | --- |
| 1 | [cc-webgl #4](https://github.com/Classiccottrell/cc-webgl/pull/4) and [Forma #43](https://github.com/Classiccottrell/forma/pull/43), liquid reflection and material finish | cc-webgl landed first. #54 includes the Forma changes and refreshed preset images. Check metals, glass and opaque liquid on a real GPU. |
| 2 | [#40](https://github.com/Classiccottrell/forma/pull/40) neutral tone mapping, [#44](https://github.com/Classiccottrell/forma/pull/44) HDRI choices, [#49](https://github.com/Classiccottrell/forma/pull/49) fill and shadow | Compare the same scenes at picker, card and hero sizes. Check glass transparency and shadow contact on a real GPU, then recapture preset thumbnails for any renderer changes. |
| 3 | [#47](https://github.com/Classiccottrell/forma/pull/47) editor presence | Check intro, hover, focus, touch, reduced motion and replay against the combined renderer. |
| 4 | [#41](https://github.com/Classiccottrell/forma/pull/41) per-route budgets and [#42](https://github.com/Classiccottrell/forma/pull/42) unused images | Integrate after final assets are chosen; measure each route and verify no removed image is needed by an export or linked scene. #42's PR asks for owner approval before its deletion is merged. |

**Current execution status (2026-12-07).** The combined
[production review #54](https://github.com/Classiccottrell/forma/pull/54)
brings together current preset renders, Solid/Liquid/Gas starters, the Gas
and glass improvements, the context preview and PNG snapshots, and WebGL
recovery. It includes the [PNG size and restoration fix #53](https://github.com/Classiccottrell/forma/pull/53)
and the [Liquid reflection and material pass #43](https://github.com/Classiccottrell/forma/pull/43).
F1's 30-shape and 42-frame material
audit is in [Forma #50](https://github.com/Classiccottrell/forma/pull/50).
The first F4 fix, Gas midpoint readability, is in
[#51](https://github.com/Classiccottrell/forma/pull/51). F5's landing/card/mobile
frames and editable foreground copy are in
[#52](https://github.com/Classiccottrell/forma/pull/52), including pause/replay
and a reduced-motion still and snapshot export. F2's source-hash stale-capture gate is in
[#39](https://github.com/Classiccottrell/forma/pull/39); its visual review and
principal shape/material preview coverage remain. The remaining material
and lighting pairings, lifecycle and migration work, and owner release
review remain open.

## Delivery order

| Order | Backlog item | Acceptance evidence |
| --- | --- | --- |
| F0 ✓ | **Linefield scene contract verified 2026-12-05.** `funnel` is published; its public, committed and vendored bakes match byte for byte. | Vendored app build passed. The downloaded standalone page worked offline with both layers, current flow/palette/pointer, and the `Into the Well` preview; 10/10 composed browser checks passed. |
| F1 ✓ | **Art-direction audit before more content.** [#50](https://github.com/Classiccottrell/forma/pull/50) captures all 30 shapes and 42 representative material/matter combinations, with ranked findings and reproducible browser scripts. | The reviewed sheets identify Gas shape loss, Liquid material loss, weak material/environment pairings, ambiguous picker silhouettes and inconsistent contact. Owner visual acceptance is still needed for the follow-up fixes. |
| F2 (in progress) | **Real preview assets.** [#54](https://github.com/Classiccottrell/forma/pull/54) ships eleven preset captures and the stale capture check from [#39](https://github.com/Classiccottrell/forma/pull/39). Principal shape/material previews and visual acceptance of weak cards remain. | Picker thumbnails match what opens; each remains legible at its displayed size, including dark/light surroundings and a phone viewport. A source change cannot silently leave old images. |
| F3 (in review) | **Curated scene families.** [#54](https://github.com/Classiccottrell/forma/pull/54) adds Copper Melt to cover Liquid alongside Solid and Gas, and restores the exact optional layers on scene changes. Paired scenes can still benefit from Linefield's shared preset vocabulary. | Each starter differs in silhouette, material, environment, motion and foreground balance. Presets can be edited without stranded values. |
| F4 (in progress) | **Finish pass, one visual family per PR.** [#51](https://github.com/Classiccottrell/forma/pull/51) delays Gas's visual spread through the midpoint, preserving Torus/Spring identity in a 12-frame browser capture. Other material/lighting/contact findings remain. | Side-by-side captures at hero, card and square export sizes show distinct material identity and no clipped object, dead reflection, detached shadow or unreadable gas. Owner accepts each family. |
| F5 (in review) | **Scene context preview.** [#52](https://github.com/Classiccottrell/forma/pull/52) adds landing, card and mobile frames with editable copy and tone, pause/replay, a reduced-motion still and downloadable context PNGs. Browser captures verify canvas resize, phone layout and the exported PNG. | A user can judge contrast, scale, safe space and motion around real content before export. Preview and embedded output agree at the same time/state. |
| F6 (in progress) | **Lifecycle and export reliability.** [#54](https://github.com/Classiccottrell/forma/pull/54) adds a WebGL fallback with retry and verifies context loss, high-DPI output and PNG failure recovery. Cancellation, disposal ownership and versioned composition migrations remain. | No leaked renderer/texture on repeated swaps; malformed or old compositions get a stable recovery path; PNG/standalone HTML/hosted embed survive failure and render as promised. |
| F7 | **Release review.** Run real-device desktop/phone GPU checks, accessibility and keyboard sweep, performance/size measurement, and owner review of the full scene contact sheet. | Documented release results and owner visual acceptance; then the existing V2 release gate can close. |

**After release, if demand supports it:** deterministic loop/video export and a
timeline. The current V2 brief deliberately defers a timeline. A controllable
clock and reproducible frames should precede any video exporter.

## Positioning

React Bits is a broad library of installable React components and creative
tools. Forma should be a focused, self-hostable 3D matter composer for a
finished interactive scene: one object, material, atmosphere and behavior,
with an exact scene link or standalone embed. The shared current with
Linefield is a concrete differentiator when it works in published scenes.
Compete on the quality of each authored scene and the reliability of delivery,
not on component count.
