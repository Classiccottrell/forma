# Camera review in Chrome (Dec 23)

Branch `fix/camera-review`. The checks that the C1, C2, C4 and Surprise me notes left open "in Chrome", run on a Mac's GPU against a production build.

![Before and after: dust at 50 and 135 mm, and a phone-shaped embed at 135 mm with Wide fill](before-after.png)

## Results

| From | Check | Result |
| --- | --- | --- |
| C1 | Haze and dust still surround the object at 24, 85 and 135 mm | Haze did, by eye. Dust thinned from 365 specks at 24 mm to 39 at 135 mm. Fixed: about 340 from 35 mm up |
| C1 | A PNG at 135 mm matches the editor | Yes. The object fills 41.4% of the PNG's height and 41.3% of the editor's view |
| C2 | Guides line up at each placement, panel open and closed | Yes, within 3 px at all six |
| C2 | A low angle shows the contact shadow almost edge-on | Only on wide lenses. Longer ones put the camera below the floor (from 50 mm with the opening Soft Blob), and the shadow vanished. Fixed: it shows on every lens |
| C4 | A drag pauses a move and it resumes cleanly | Yes, but Push in and Rise ignored scroll zoom, and a Rise from 80° ended almost 8° lower. Fixed |
| C4 | Frame time doesn't change | A move adds at most 0.1 ms of script a frame |
| C4 | A PNG and a saved preview mid-move show the resting pose | Yes |
| C4 | An embed with `move`, with and without `spin` | Follows the formula to within 0.001° for 16 s |
| Surprise me | Rolls land off-centre or turned, and low only at 135 mm | 12 of 12 |
| Surprise me | Moves stay off under reduced motion | Yes, all four |
| Surprise me | The object stands out from its backdrop | In 374 of 400 rolls. Of the 26 that failed, 24 were glass, frosted glass or ice. Fixed for most: in 180 rolls of those three, 80 failed before and 17 do now |

Also found, and fixed on the same branch:

- Auto-spin ran at half speed at 30 Hz and double at 120 Hz.
- After a drag, Turn and Tilt reset each other, and pressing Low a second time did nothing.
- Reset view left placement, fill and the camera move as they were.
- A tall embed at 135 mm with Wide fill was empty, because the object sat past the far plane.
- Undoing a Surprise me shot could leave Tilt reading 90° with the camera at 80°.
- Save preview left the resting picture on screen while a move was paused.

![Before and after: the floor shadow in two low shots at 135 mm, and the first six clear rolls from Surprise me](low-angle-and-clear.png)

## How visibility was scored

Each roll was drawn with and without its object, using the same random seeds on both builds. The score is how far the colours inside the object's outline moved (CIE Lab distance, 90th percentile). Under 8 looked barely there by eye, so that counts as a fail.

- Of the 17 clear rolls that still fail, 6 are Courtyard with Invert, which turns its dark backdrop nearly white.
- Studio uses procedural reflections. Of the three backdrops, only Courtyard loads an HDR photo for reflections after the scene appears. Without it, 31 of the 180 fail, and 16 of those are plain glass on Courtyard.

## Still open

- C3: each preset's shot by eye, and tuning the values.
- Step 0: the Solid to Gas frames.
