# Gas form readability review

The [contact sheet](contact-sheet.png) is 12 live browser captures from the
current Forma embed, rendered with Chrome SwiftShader at a fixed camera. The
three rows are Soft Blob, Torus, and Spring. Columns are authored Disperse
values 0.25, 0.55, 0.85, and 1. Recreate it with `npm run build` at the repo
root, an app dev server on port 5185, then
`node scripts/capture-gas-review.mjs` from `app/`.

The 0.55 column retains the Torus opening and Spring coil. In the previous
linear mapping, the [baseline matrix](https://github.com/Classiccottrell/forma/pull/50)
showed each of these shapes becoming the same frame-filling haze at 0.55.
The 0.85 and 1 columns still intentionally move toward full dispersion. The
change adjusts only the visual particle spread for Gas; serialized Disperse,
automation timing, and the 0 and 1 endpoints are unchanged.

This verifies these three silhouettes under one camera, material, environment,
and software renderer. Other shape and lighting combinations remain for owner
visual review before merge.
