# Camera and framing spec

Dec 21, 2026 · Research and handoff spec. No code has changed.

Forma’s lens is much wider than it looks. The default 50° is a vertical field of view, which is about a 26 mm lens on a full-frame camera, and the Lens slider stops at 25°, about 54 mm. So there’s no portrait or long lens at all, which is a big part of the product-shot feel. This spec adds lens presets in millimetres, off-centre framing with guides, four slow camera moves, and stores all of it on the scene so a preset becomes a shot.

## Where it stands

- **Lens:** `PresentationState.fov` defaults to 50° vertical, slider 25 to 80° (`Viewport.tsx`, `ControlPanel.tsx`). Embeds default to 50 too (`embedPlayer.ts`). Camera near and far planes are 0.1 and 100 (`createFormaScene.ts`; far is 1000 since Dec 23).
- **Framing:** `framing.ts` sets the camera distance so the object fills half the visible area and centres it. It already supports an anchor point, but only the composed linefield scenes use it.
- **Angle:** azimuth 0, elevation 14°, so every scene is a slightly raised front view.
- **Motion:** OrbitControls with damping and auto-spin, plus Presence (#47) in the editor only: an intro ease and a hover tilt.
- **Storage:** scene links carry the view (lens, angle, zoom, backdrop, shadow) in `sceneLink.ts`. Presets carry no camera.

## Lens presets

Vertical field of view = 2 × atan(12 ÷ focal length), for a 36 × 24 mm frame. three’s own `setFocalLength` measures the film on the frame’s longer side, so the angle changes with the canvas shape; Forma should convert with a fixed 24 mm height instead, so the same lens looks the same in a card and a hero.

| Lens | Vertical angle | What it does | Use for |
| --- | --- | --- | --- |
| 24 mm | 53.1° | Strong perspective, close and dramatic | Gas inside a lot of space, wide atmosphere |
| 35 mm | 37.8° | Natural wide | Composed scenes with linework |
| 50 mm | 27.0° | Neutral | Context previews with copy |
| 85 mm | 16.1° | Flattering, gentle compression | The default hero object |
| 135 mm | 10.2° | Flat and graphic, background pulled close | Silhouettes, rim-lit Ink shots |

Framing already moves the camera back as the lens gets longer, so the object stays the same size and only the perspective changes. At 135 mm the camera sits about five times further away than at today’s default. Checked in Chrome on Dec 23: haze holds up, dust thinned out, and Wide fill on a phone put the object past the far plane of 100. The dust field now stretches with the lens and the far plane is 1000.

## Composition

- **Anchors:** centre, left third, right third, lower third, and the two golden points (0.382 and 0.618 across). Leave the open side of the frame where the object faces or drifts, and where page copy goes in the context preview.
- **Fill:** close (0.65 of the visible area), medium (0.45) and wide (0.25). Wide is what Gas and atmosphere need to read as space.
- **Angle presets:** eye level (2°), low hero (minus 6°, looking slightly up) and high (30°). A low angle shows the contact shadow almost edge-on. On longer lenses it also puts the camera under the floor, so the shadow draws from both sides. It fades out further down, where it would cover more of the object.
- **Guides:** a toggle in the editor for a thirds grid, golden lines and a safe area at 90%. Guides never appear in PNGs, embeds or captures.

## Camera moves

Four slow moves, each a loop that ends exactly where it started so it can repeat in an embed without a jump. They sit on top of the user’s own camera pose: dragging pauses the move, and it resumes from the new pose. Off under reduced motion. PNG export always renders the resting pose, the same way Presence already does.

| Move | What it does | Starting values |
| --- | --- | --- |
| Drift | A slow side-to-side sway | 6 to 10° of azimuth, 12 s, sine |
| Push in | Eases closer, then back | Fill plus 10%, 10 s, ease in and out |
| Arc | Travels part way round the object | 30 to 45°, 16 s, ease in and out |
| Rise | Lifts the camera with a small push | Elevation plus 8°, 12 s |

Rack focus belongs with depth of field and comes later.

## Data shape

```ts
interface Shot {
  lensMm: number;          // 24, 35, 50, 85, 135 or any value 14 to 200
  azimuth: number;
  elevation: number;
  anchor: { x: number; y: number }; // 0..1, y down, as framing.ts already uses
  fill: number;            // share of the visible area
  move: 'none' | 'drift' | 'push' | 'arc' | 'rise';
  moveSeconds: number;
  moveAmount: number;      // 0..1 of the move's full range
}
```

Presets gain an optional `shot`. Scene links keep their current view fields and add lens, anchor, fill and move. An old link’s `fov` converts to the matching lens, so it opens exactly as before.

## Build phases

1. **C1 Lens presets.**
   - Files: `app/src/components/Viewport.tsx`, `app/src/components/ControlPanel.tsx`, `src/scene/framing.ts`, `src/scene/createFormaScene.ts`, `src/runtime/embedPlayer.ts`, `app/src/sceneLink.ts`, `src/export/exportPNG.ts`.
   - Accept when: at every preset lens the object’s screen height matches within 3%; nothing clips at 135 mm and haze and dust still surround the object; old scene links with `fov` open pixel-close to before; PNG export matches the editor.
2. **C2 Anchors, fill and guides.**
   - Files: `src/scene/framing.ts`, `app/src/components/Viewport.tsx`, `app/src/contextSnapshot.ts`, `app/src/components/ControlPanel.tsx`.
   - Accept when: the object’s centre lands within 2% of the chosen point at desktop, card and phone sizes, with the panel open and closed; guides never reach an export; the context preview puts copy on the open side.
3. **C3 Shots on presets and links.**
   - Files: `src/types.ts`, `src/content/presets.ts`, `src/runtime/serialize.ts`, `app/src/sceneLink.ts`, `app/scripts/preset-capture-manifest.mjs`.
   - Accept when: each preset opens at its shot from the picker, a link and an embed; thumbnails are recaptured with the shot and the stale-capture check passes.
4. **C4 Camera moves.**
   - Files: new `src/scene/cameraMoves.ts`; `app/src/components/Viewport.tsx`; `src/runtime/embedPlayer.ts`; `src/runtime/compose.ts`.
   - Accept when: the pose at the end of a loop matches the start within 0.01°; a drag interrupts and the move resumes cleanly; reduced motion is still; frame time doesn’t change; PNG export is at rest.

## Calls for Matt

- [ ] Default lens: 85 mm for objects and 35 mm for composed scenes?
- [ ] Should a preset apply its shot, or only suggest one the user can turn on?
- [ ] Moves on by default in embeds, or off until chosen?
- [ ] Allow a small camera roll (Dutch angle), or leave it out?
