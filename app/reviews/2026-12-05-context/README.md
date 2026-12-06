# Context preview review

The [desktop contact sheet](contact-sheet.png) shows the same live Forma scene
as an object, landing page, card and simulated mobile page at a 1440×900
browser viewport. [Phone capture](phone.png) checks the editor's 390×844
layout. Both were captured with Chrome SwiftShader by
`node scripts/verify-context-preview.mjs` with the app dev server on port 5186.

The context selector changes the actual WebGL canvas size, so the object is
reframed for each aspect ratio. The foreground text is editable, and its light
or dark tone can be switched to inspect contrast and safe space. It is sample
page content for the editor only; the exported Forma object remains separate.

The toolbelt can pause and replay the scene motion. Editing the composition or
changing context resumes motion so the new state can be inspected. When the
system requests reduced motion, the preview stays still and replay is disabled;
the [reduced-motion capture](reduced-motion.png) records this phone state. The
browser verifier checks these transitions and that the phone toolbelt stays
below the preview frame. Context snapshot export remains in the F5 roadmap.
Owner visual review should check several object sizes and backdrops on a real
GPU and phone.
