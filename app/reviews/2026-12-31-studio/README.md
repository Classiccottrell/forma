# Glass, chrome and water in Studio

[Watch a nine-second melt](water-study.webp) · [Compare the old and new surface](film-edge.webp) · [See the exported edges on two backgrounds](lineage-0.webp)

![Three views of the same form, first solid and then spreading on the floor](identify.webp)

From left to right, the material is glass, chrome and water. The stripe
behind the glass bends, the metal reflects the windows and the water
spreads across the floor. The camera stays still.

## Try the three shots

Open the editor and use **Open a study**. Picking a study keeps the
current camera. Choose the button with the lens length to take the
suggested shot. Undo restores the previous view.

| Study | Direct link after release | Change one thing |
| --- | --- | --- |
| Water Study | [50 mm](https://classiccottrell.github.io/forma/editor#preset=water-study) | Scrub Melt to 72%. Toggle **Camera → Floor shadow**, then move the slider to 100%. |
| Bent Light | [85 mm](https://classiccottrell.github.io/forma/editor#preset=optical-glass) | Change thickness while the stripe crosses the ring. |
| Silver Knot | [85 mm](https://classiccottrell.github.io/forma/editor#preset=silver-knot) | Drag across the knot. Watch the two windows move over different strands. |

These public links use the installed renderer. For this revision, build
the library and the app with the [pinned renderer](https://github.com/Classiccottrell/cc-webgl/commit/82cb59ca92d324f70a3659f4b403b1d71c81f3db)
and use the same fragments on the local editor.

## One camera, two renderers

The first column in each comparison uses the [published bundle](https://github.com/Classiccottrell/forma/blob/1748d9a/app/preset-captures.json).
I verified the bundle hash against the manifest. The other columns use
this revision of the Studio lighting and the surface renderer. The
camera is 18° around and 18° above the centre, with a 50° vertical
field of view at 760 × 580. Shadow strength is 0.45, softness is 0.5
and the clock is held. These shots use Soft Blob with the default
material settings so the geometry stays the same.

[Glass](glass.webp) · [Metal](metal.webp) · [Water](pool.webp) · [Angles and lighting](light-path.webp)

![Three points in the fall alongside a pool of molten chrome](melt.webp)

1. Select Glass with Studio, then Chrome. Turn from 18° to 66° to see
   the reflection move along the body.
2. Return to the original angle. Select Softbox, Glass and Studio.
   Repeat this as a quick switch without an intervening frame. Both
   return images matched the initial glass image exactly.
3. Switch to Liquid, manual motion, with the cursor off. The ground
   shadow should broaden with the body. Check the same pose with
   Chrome. The clear rim transmits some light. The metal stays opaque.

The Softbox images in the fixed-camera series use its built-in fallback.
The editor test below separately checks the actual high-dynamic-range
lighting file.

## Hold the water while editing

![Water Study at two levels of Melt and Bent Light in glass and chrome](paused-edits.webp)

I paused Water Study at 0.351 seconds with the 50 mm camera and edited
Melt. At 72%, I switched Liquid to Gas and back, enabled reduced motion
and then disabled it. The four images of the pool matched pixel for
pixel in the 650 × 640 preview. Both shots of the ring keep the same
camera. The editor controls are hidden in these crops.

Previously, changing Melt could resume playback and turning on reduced
motion could send the water shader to time zero. A new form could also
wait for a transition that needed the clock to be running. The
[editor check](../../e2e/verify-material-studies.mjs) compares the
picture before and after these edits. It also tests the Scroll preview.
The [camera check](../../e2e/verify-optics.mjs) holds a moving shot,
switches the system preference twice, then drags the camera.

## When the light arrives late

![An editor waiting for Softbox and the first frame with the new lighting](lighting-load.webp)

A still editor could finish loading the lighting without repainting the
visible frame. I held the Softbox file until after the former 750 ms
refresh window. The old code issued 27 offscreen draws, with no visible
draw. The image only changed when I resized the viewport. The active
load now requests one visible frame, and resizing back to the same size
changes zero pixels. A file that arrives after switching back to Studio
leaves Studio alone.

The regression test holds the file in the browser and compares screenshots
of the paused editor. It also compares exported PNGs after changing
material, changing environment and toggling the shadow. Old textures and
obsolete loads have unit tests.

## Liquid surface

[Water at 65%](film-edge.webp) · [Chrome at 80%](chrome-edge.webp) · [Phone at 84%](phone-edge.webp)

For these three comparisons the Forma code and lighting match on both
sides. Only the renderer changes. The original uses `1607307`. The new
surface uses `82cb59c`. I rendered the same 34 frames with each bundle,
including a low angle, an underside, reduced resolution and an unfiltered
depth pass. Repeating the opening pool pose after a turn restored the
frame exactly. The solid glass and silver controls also matched between
builds.

To check the narrow glints I counted pixels at least 24 greyscale levels
brighter or darker than all four immediate neighbours. Across seven
views at three sizes, the count went from 602 to 480. A small highlight
can also meet that definition. Look at the reflections in motion when
judging the change.

[Compare the editor exports at 72%](editor-water.webp). With the camera
unchanged, the shadow darkened 423 pixels in the earlier 480 × 300 PNG
and 16,562 in the new one, counting a decrease of more than eight levels
of luminance. Turning the shadow off and on restored the first PNG
pixel for pixel. This comparison uses the opening camera. The 50 mm
study places the water higher in the frame.

[Compare contact at 80% and 100% melt](contact.webp). The contact follows
the same eased progress as the particles. An upright ring has a narrower
footprint than a ball. Moving the camera under the floor fades the shadow.
The footprint approximates the body and does not trace individual drops.

## Transparency and narrow shapes

[Soft Blob, Tag and Spring](lineage-0.webp) · [Card, Torus and Torus Knot](lineage-1.webp)

[First 18 shapes](liquid-shapes-1.webp) · [Other 16 shapes](liquid-shapes-2.webp)

I rendered each of the 34 shapes at 16%, 52% and 93% melt, with low
particle density, no pointer, no floor shadow and a transparent background.
All 102 images had visible bodies. Tag at 93% was the narrowest with
3,042 pixels above alpha 4. The comparison sheets place the same transparent
pixels over two solid colours. A static transparent PNG cannot refract
new content placed behind it later.

## Reproduce

Follow the [release checks](../../README.md#release-checks). From `app/`
run the following commands. The first test opens the built browser bundle
offline. The second uses the live editor at `FORMA_DEV_ORIGIN`.

```sh
node e2e/verify-liquid.mjs
FORMA_LIQUID_FRAMES=/tmp/forma-liquid node e2e/verify-liquid.mjs soft-blob torus spring
FORMA_DEV_ORIGIN=http://127.0.0.1:5183 node e2e/verify-material-studies.mjs
```

The recorded loop uses Water Study with its 50 mm shot, advanced in
180 steps of 50 ms. Each frame comes from the final composite. All browser
checks used headless Chromium with SwiftShader. These captures show framing
and motion at the chosen times. Check sustained playback, touch response
and the appearance of the highlights on a phone before publishing.
