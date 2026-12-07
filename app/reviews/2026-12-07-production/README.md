# Forma production review

Review the editor on `codex/production-review`. The branch combines
the live context preview, real preset images, Gas readability, scene link
loading, the glass material and Soft Blob passes, and the PNG export fix.
Copper Melt is a Liquid starter alongside Holographic Gas and the Solid
scenes. Selecting, importing or restoring a full scene also restores its
optional layers.

## Try the editor

1. Open Presets and switch from Copper Melt to Chrome Blob. Undo and redo
   the change. The Matter panel should follow each scene.
2. Switch View as to Card or Mobile page, edit the copy, pause and save
   the preview. The downloaded PNG includes the visible object and copy.
3. In Export, choose a PNG size and scale. Check that the downloaded
   file's pixel dimensions match the button label.

The [preset contact sheet](presets.png) contains the 11 captures used
by the gallery, with the stale-capture gate enabled. The
[context review](../2026-12-05-context/README.md) shows the desktop,
phone, reduced-motion and saved PNG output for the context feature.

## Verification

- Library and app production builds passed, including the preset image
  freshness check. All 173 library tests passed.
- Chrome SwiftShader at device pixel ratio 2 downloaded PNGs at the
  requested 1×, 2× and 4× sizes. The live canvas recovered from an injected
  encoding failure.
- The browser verified full scene replacement, undo and redo. Simulated
  WebGL loss restored a single canvas twice, and the Retry preview action
  recovered from an unavailable renderer.
- All ten offline composition checks passed on the production build. The
  Forma object and Linefield background joined the shared current from a
  downloaded file and published the object, flow, palette and pointer.

The combined branch includes the Liquid reflections from
[Forma #43](https://github.com/Classiccottrell/forma/pull/43) with
[cc-webgl #4](https://github.com/Classiccottrell/cc-webgl/pull/4).
Try Copper Melt, then switch its material between Chrome, Glass and Ceramic.
Change the environment and Disperse to check that reflections, transmission
and the opaque body remain distinct while it melts. Ceramic UI Card, Frosted
Notched Card and Obsidian Gem still need visual review. Real GPU and phone
acceptance remain open.
