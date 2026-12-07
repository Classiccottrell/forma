# Forma production roadmap from a React Bits research sample

Proposed 2026-11-26; reconciled 2026-12-05. This extends the V2 Matter plan in `BRIEF.md`; it does not
replace the owner's visual acceptance gate or the decision to keep the shape
catalog at 30. Each numbered item is a reviewable delivery, with its own
before/after images and focused browser checks. Review the open implementation
PRs against these items before starting overlapping work.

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

## Current integration and review queue (2026-12-05)

The newer Forma PRs are proposed work, not shipped main. Merge order and
visual acceptance matter more than the PR number. Track each against the
acceptance evidence below.

| Priority | Work already proposed | Decision or remaining evidence |
| --- | --- | --- |
| 1 | [cc-webgl #4](https://github.com/Classiccottrell/cc-webgl/pull/4) and [Forma #43](https://github.com/Classiccottrell/forma/pull/43), liquid reflection/material finish | Review the material frames and land cc-webgl first; #43 calls its new FluidPass API. Re-run Forma's build and composed export on the resulting integration branch. |
| 2 | [#39](https://github.com/Classiccottrell/forma/pull/39) real preset captures; [#40](https://github.com/Classiccottrell/forma/pull/40) neutral tone mapping; [#44](https://github.com/Classiccottrell/forma/pull/44) HDRI choices; [#46](https://github.com/Classiccottrell/forma/pull/46) glass; [#48](https://github.com/Classiccottrell/forma/pull/48) Soft Blob; [#49](https://github.com/Classiccottrell/forma/pull/49) fill and shadow | Compare the same scenes at picker, card and hero sizes after combining changes. Choose environments by eye, check glass transparency and shadow contact on a real GPU, and recapture thumbnails only after the accepted look stabilizes. These branches can conflict visually even when Git reports a clean merge. |
| 3 | [#45](https://github.com/Classiccottrell/forma/pull/45) scene links and [#47](https://github.com/Classiccottrell/forma/pull/47) editor presence | Test deep links from a cold load and back/forward navigation. Check intro, hover, focus, touch, reduced motion and replay against the final scene renderer. |
| 4 | [#41](https://github.com/Classiccottrell/forma/pull/41) per-route budgets and [#42](https://github.com/Classiccottrell/forma/pull/42) unused images | Integrate after final assets are chosen; measure each route and verify no removed image is needed by an export or linked scene. #42's PR asks for owner approval before its deletion is merged. |

**Current execution status (2026-12-07).** The combined
[production review #54](https://github.com/Classiccottrell/forma/pull/54)
brings together current preset renders, Solid/Liquid/Gas starters, the Gas
and glass improvements, the context preview and PNG snapshots, and WebGL
recovery. It includes the [PNG size and restoration fix #53](https://github.com/Classiccottrell/forma/pull/53).
F1's 30-shape and 42-frame material
audit is in [Forma #50](https://github.com/Classiccottrell/forma/pull/50).
The first F4 fix, Gas midpoint readability, is in
[#51](https://github.com/Classiccottrell/forma/pull/51). F5's landing/card/mobile
frames and editable foreground copy are in
[#52](https://github.com/Classiccottrell/forma/pull/52), including pause/replay
and a reduced-motion still and snapshot export. These are draft,
unmerged slices. F2's source-hash stale-capture gate is now in
[#39](https://github.com/Classiccottrell/forma/pull/39); its visual review and
principal shape/material preview coverage remain. The remaining material
and lighting pairings, lifecycle and migration work, and owner release
review remain open.

## Delivery order

| Order | Backlog item | Acceptance evidence |
| --- | --- | --- |
| F0 ✓ | **Linefield scene contract verified 2026-12-05.** `funnel` is published; its public, committed and vendored bakes match byte for byte. | Vendored app build passed. The downloaded standalone page worked offline with both layers, current flow/palette/pointer, and the `Into the Well` preview; 10/10 composed browser checks passed. |
| F1 ✓ | **Art-direction audit before more content.** [#50](https://github.com/Classiccottrell/forma/pull/50) captures all 30 shapes and 42 representative material/matter combinations, with ranked findings and reproducible browser scripts. | The reviewed sheets identify Gas shape loss, Liquid material loss, weak material/environment pairings, ambiguous picker silhouettes and inconsistent contact. Owner visual acceptance is still needed for the follow-up fixes. |
| F2 (in progress) | **Real preview assets.** [#39](https://github.com/Classiccottrell/forma/pull/39) has ten actual preset captures, a source/bundle/PNG hash manifest, and a failing build gate for stale images. Principal shape/material previews and visual acceptance of weak cards remain. | Picker thumbnails match what opens; each remains legible at its displayed size, including dark/light surroundings and a phone viewport. A source change cannot silently leave old images. |
| F3 (in review) | **Curated scene families.** [#54](https://github.com/Classiccottrell/forma/pull/54) adds Copper Melt to cover Liquid alongside Solid and Gas, and restores the exact optional layers on scene changes. Paired scenes can still benefit from Linefield's shared preset vocabulary. | Each starter differs in silhouette, material, environment, motion and foreground balance. Presets can be edited without stranded values. |
| F4 (in progress) | **Finish pass, one visual family per PR.** [#51](https://github.com/Classiccottrell/forma/pull/51) delays Gas's visual spread through the midpoint, preserving Torus/Spring identity in a 12-frame browser capture. Other material/lighting/contact findings remain. | Side-by-side captures at hero, card and square export sizes show distinct material identity and no clipped object, dead reflection, detached shadow or unreadable gas. Owner accepts each family. |
| F5 (in review) | **Scene context preview.** [#52](https://github.com/Classiccottrell/forma/pull/52) adds landing, card and mobile frames with editable copy and tone, pause/replay, a reduced-motion still and downloadable context PNGs. Browser captures verify canvas resize, phone layout and the exported PNG. | A user can judge contrast, scale, safe space and motion around real content before export. Preview and embedded output agree at the same time/state. |
| F6 | **Lifecycle and export reliability.** Finish the open `BRIEF.md` H2/H3 work: cancellation and disposal ownership, versioned composition migrations, context-loss and repeated-mount browser tests, and high-DPI/export failure checks. Add a user-facing WebGL fallback state. | No leaked renderer/texture on repeated swaps; malformed or old compositions get a stable recovery path; PNG/standalone HTML/hosted embed survive failure and render as promised. |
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
