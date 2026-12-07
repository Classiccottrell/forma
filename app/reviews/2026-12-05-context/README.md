# Context preview review

The [desktop contact sheet](contact-sheet.png) shows the same live Forma scene
as an object, landing page, card and simulated mobile page at a 1440×900
browser viewport. [Phone capture](phone.png) checks the editor's 390×844
layout. Both were captured with Chrome SwiftShader by
`node scripts/verify-context-preview.mjs` with the app dev server on port 5188.

The context selector changes the actual WebGL canvas size, so the object is
reframed for each aspect ratio. Landing keeps the object to the right of the
copy at desktop widths. Cards and mobile previews put it above the copy.
The foreground text is editable, and its light
or dark tone can be switched to inspect contrast and safe space. It is sample
page content for the editor only; the exported Forma object remains separate.

The toolbelt can pause and replay the scene motion. Editing the composition or
changing context resumes motion so the new state can be inspected. When the
system requests reduced motion, the preview stays still and replay is disabled;
resizing redraws the still at the new aspect ratio.
the [reduced-motion capture](reduced-motion.png) records this phone state. The
browser verifier checks these transitions and that the phone toolbelt stays
below the preview frame. **Save preview** downloads the live view with the
sample copy as a PNG at the canvas resolution. The
[downloaded mobile preview](snapshot-mobile.png) shows the edited headline
and dark text. A transparent backdrop exports as alpha, while the editor
shows the checkerboard. The layout and canvas are captured together. Text
shadows and the frame's decorative border remain editor styling.

Owner visual review should check several object sizes and backdrops on a real
GPU and phone.
