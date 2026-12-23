# C3 shots on presets, offered

Branch `cinematic/c3-preset-shots`, stacked on C4. Spec: [camera-framing.md](../../../docs/cinematic/camera-framing.md), phase C3, with your Dec 22 call: a preset offers its shot and never applies it on its own.

## What changed

- `Preset.shot` (new `Shot` type): lens in mm, turn, tilt, anchor, fill and move.
- Every built-in preset has a suggested shot, from the spec's target look: mostly 85 mm, off-centre, level or slightly low, with a slow move. Holographic Gas goes wide (35 mm, fill 0.25, Rise); Ice Blob and Obsidian Gem use 135 mm from a low angle; Water Study and Copper Melt stay centred and still. These are starting values to tune by eye.
- Picking a preset applies the composition only. Under the gallery, a line names the shot ("Silver Knot suggests 85 mm, left third, arc.") with a Use its shot button that sets the lens, angle, placement, fill and move.
- Preset thumbnails don't change, because picking a preset doesn't change the camera.

## Checks

- Library typecheck, harness typecheck, 193/193 tests, library build, app typecheck: pass.
- New test: every built-in preset has a valid shot inside the ranges scene links accept, and the composition carries no camera.
- Editor route bundle 267,049 / 270,000 gzip; JavaScript 970,427 / 975,000, so about 4.5 KB of raw JavaScript is left.

## Still to check in Chrome

- Each preset's shot by eye after pressing Use its shot, and tune the values.
