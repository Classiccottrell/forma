# C2 anchors, fill and guides

Branch `cinematic/c2-anchors-guides`, stacked on C1. Spec: [camera-framing.md](../../../docs/cinematic/camera-framing.md), phase C2.

## What changed

- **Placement:** Centre, Left third, Right third, Lower third, Golden left (0.382) and Golden right (0.618), in the Camera section. Stored on the presentation as `anchorX` and `anchorY`, carried by scene links as `anchor`, which the embed player already reads.
- **Fill:** Close (0.65), Medium (0.5) and Wide (0.25). Medium is today's 0.5, not the spec's 0.45, so nothing changes until someone picks one.
- **Angle:** Eye level (2°), Low (-6°) and High (30°) set the tilt.
- **Guides:** a toolbelt toggle draws a thirds grid, dashed golden lines and a 90% safe area over the visible area, clear of the panel. DOM only, so they can't reach a PNG, embed or capture, and they sit before the canvas host so the context snapshot never reads them.
- **Anchor maths:** `Framing.anchor` is now a fraction of the visible area (the canvas less the panel and top bar), not of the whole canvas. With no insets the two are the same, so composed scenes and embeds are unchanged. `FormaScene.setFramingPlacement` sets fill and anchor.

## Checks

- Library typecheck, harness typecheck, 188/188 tests, library build, app typecheck: pass.
- New framing tests: at desktop with the panel open and closed, card and phone, the object's centre lands within 2% of each anchor; with no insets the result matches the old maths.
- Editor route bundle 265,889 / 270,000 gzip.

## Not done

- The context preview's copy still sits on the left in Landing and below in Card and Phone. Moving it to the open side when the object is placed off-centre is left for the review.
- Still to check in Chrome: guides line up with the object at each placement, panel open and closed; a low angle shows the contact shadow almost edge-on.
