# Handoff to Claude — Forma and Linefield production pass

Updated 2026-12-05. Read the current repository state and the two canonical
roadmaps before implementation. The user wants both tools polished and a
credible production path, using a bounded React Bits research sample and the
REA reverse-engineering method. The source sample covers ten pieces and two
tools, not the full React Bits site; details and links are in
`REACT_BITS_PRODUCTION_ROADMAP.md`.

## Where the products stand

- **Linefield `main` is now a 33-piece catalog** with a monochrome house look,
  named collections, stills, catalogue, and the shared page current. `funnel`
  is published; `relay` replaced the old `synapse` name and concept. Start
  from its current `ROADMAP.md` and `CONTRIBUTING.md`, using a separate
  worktree and one named chunk per PR. The old 18-piece roadmap PR #30 and
  Synapse PR #31 are superseded. Lacuna PR #29 contains a real art-direction
  proposal but must be compared to current main before adaptation.
- **Forma `main` is still pre-integration.** The live liquid look depends on
  `cc-webgl` PR #4 landing before Forma PR #43. Forma PRs #39–#49 propose
  captures, materials, lighting, scene-link, presence and performance work;
  none should be treated as owner-accepted merely because its checks pass.
  The refreshed Forma roadmap lists their review order and acceptance gates.
- **Forma's F0 issue changed.** `Into the Well` uses published Linefield
  `funnel`; verify the vendored bake, remote source and offline composed
  export instead of replacing the scene based on the old 18-piece manifest.

## Next reviewable deliveries

1. Make the 30-shape neutral Forma contact sheet and a representative
   material × matter-state × environment sheet. Score silhouette, material
   identity, reflections, contact, transition and card-size recognition.
   Use those findings to judge #39, #40, #44, #46, #48 and #49 together.
2. Integrate cc-webgl #4 before Forma #43. Run typecheck, library tests,
   app build, the composed-page browser flow and a real-GPU visual pass.
   Confirm cold scene links after #45. Re-capture preset stills after the
   accepted render look is fixed, then add F2's stale-capture hash gate.
3. For Linefield, capture the 33 default cards and review the weakest five
   named in its production queue. Preserve the house look and originality
   rule; implement one selected piece fix at a time, regenerate outputs and
   run its gates. Phase 4.3's original masking study follows that review.
4. Build Forma's scene-context frames and reliability work, then run both
   products through phone, keyboard, reduced-motion, offline-export and
   performance review. The owner chooses the final visual looks and release.

## Research and constraints

React Bits snapshot:
`DavidHDev/react-bits@37f53df7efb61238b0fea9ea8be74e3cce62b959`.
The inspected pieces were Aurora, Silk, Letter Glitch, Floating Lines,
Split Text, Blur Text, Click Spark, Magnet, Spotlight Card and Tilted Card,
plus Background Studio and Shape Magic. The REA skill is at
<https://github.com/morluto/rea>. The earlier CLI run failed on a Node
version requirement, so the comparison used direct source inspection; rerun
the skill if extending the sample. Match craft and interaction clarity while
keeping Linefield's own names, compositions, code, copy and stills.
