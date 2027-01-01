# Glass, chrome and water in Studio

[Watch a nine-second melt](water-study.webp) · [Compare the old and new surface](film-edge.webp) · [See the exported edges on two backgrounds](lineage-0.webp)

![Three views of the same form, first solid and then spreading on the floor](identify.webp)

From left to right, the material is glass, chrome and water. The stripe
behind the glass bends, the metal reflects the windows and the water
spreads across the floor. The camera stays still.

[Compare the surface finishes](#surface-finishes) · [Review the library and saved scenes](#the-rest-of-the-library)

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
the library and the app with the [pinned renderer](https://github.com/Classiccottrell/cc-webgl/commit/bef63999527d30f48ec44ea13c9b8e32b3b50fa1)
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

## A room, a finish and a return visit

[Compare the published lights with these changes](lighting.webp) · [See all 14 environments](rooms.webp) · [Check the light through three curved shapes](light-curves.webp)

Studio already had a diagonal edge. Follow that edge through the base
of the glass. The stripe bends, the white windows stay visible in the
metal and the contact spreads under the water. In Gradient Sky and Warm
Paper the light behind the sphere used to be nearly uniform. A bright
outline could surround a flat disc.

The [glass shader](../../../src/scene/reflections.ts) keeps the local
background sample and estimates where a ray exits the far side of a
curved body. It samples the room in that direction. Thickness, tint,
roughness and viewing angle all matter. The far surface is an estimate.
A card and a thick lens can give quite different results.

I held the camera, material and clock fixed. The numbers below are the
difference in brightness between the 2nd and 98th percentiles inside
a 72 px radius, leaving the silhouette out. The first pass already had
the revised reflection panels in Studio. The [lighting comparison](lighting.webp)
shows the earlier public version on the left.

| Room | Published | First Studio pass | Revised glass |
| --- | ---: | ---: | ---: |
| Warm Paper | 8.1 | 8.1 | 48.7 |
| Gradient Sky | 25.0 | 25.0 | 70.5 |
| Neon Room | 11.9 | 11.9 | 51.6 |
| Softbox | 2.1 | 23.9 | 29.1 |
| Studio | 82.9 | 92.9 | 91.3 |

For [the room test](../../e2e/verify-rooms.mjs) I used one player to
switch between Glass, Chrome and Glass again in all 14 rooms. In each of
the four rooms with an HDR file, I waited for the light map to arrive. Both returns to glass, with and without a shadow, matched the first
frames exactly in each room. With the shadow off I also hid the object.
The empty room stayed the same. In Studio over 20,000 pixels changed
for each comparison with the empty room, and 22,294 changed between
the two materials. The same check works on the [original PNGs](frames/README.md).

## Compare finishes without losing edits

![Bent Light after returning to Glass with the old reset on the left and the remembered settings on the right](switch-back.webp)

Bent Light uses cool glass at thickness 2.8 and full transmission. Choose
Chrome and switch to Softbox. Return to Glass and then Studio. The old
editor substituted white glass at 1.45 and 90% transmission. The new
editor returns the original PNG byte for byte at a fixed camera and time.
The comparison uses the same renderer for both sides. I held the scene,
camera and light fixed, then applied the two sets of parameters. The right
image matches the PNG exported after the round trip.

Change **Material → Settings → Thickness** to 0.6. Return to the Library
and try another material. Glass still reads 0.6 when you come back.
Environment settings work the same way. A lamp you add in Gradient Sky
stays there and comes back when you return.

Loading a different scene starts a new set of choices. Undo restores
the choices from the scene you left. Links, reloads and exports include
only the active material and room.

## Hold the water while editing

![Water Study at two levels of Melt and Bent Light in glass and chrome](paused-edits.webp)

With reduced motion enabled before the page opens, the first still of
Water Study should already show the pool at 62% Melt. The editor now
chooses whether to start playback before the first tick. The browser test
compares this export with a manual return to 62%.

I paused Water Study at 0.250 seconds with the 50 mm camera and edited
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

## After an orbit on a phone

Turn the object with a quick sweep, lift and tap the panel button.
The first tap should open the controls. Previously the browser could
use that tap to stop an inertial scroll even with the camera on a
fixed canvas. The [mobile check](../../e2e/verify-m3.mjs) sends one
finger across the canvas, checks the orbit distance and page position,
then checks that the panel reaches the left edge after a single tap.
The handler covers single-finger movement over the canvas only.

## When the light arrives late

![An editor waiting for Softbox and the first frame with the new lighting](lighting-load.webp)

This comparison shows the lighting delay during development, before
the final Softbox backdrop change. A still editor could finish loading the lighting without repainting the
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

Gradient Sky also left a directional light in the scene after switching
rooms. The [lighting test](../../../tests/environment-params.test.ts)
turns on the directional lamp and checks that every light leaves the
scene when you switch away from any of the 14 environments. To check
the effect in the editor, save a Studio PNG, choose Gradient Sky, switch
Lighting Mode to directional and set a strong red light. Return to
Studio. The exported PNG should match the first one.

## Contact on dark floors

[Compare chrome and water in four dark environments](dark-floors.webp)

In Courtyard the floor shadow used to cast a red glow. The shadow took
its hue from the key light when the room was too dark. White has zero
saturation, so giving its nominal hue a fixed saturation produced red.
The tint also had a fixed brightness higher than the floor.

The new shadow fades to black in low light and keeps its opacity on
transparent exports. Midnight and Courtyard have a broad, low light on
the floor, independent of the shadow switch. Midnight also has new reflection
panels. Compare both rooms with **Camera → Floor shadow** on
and off, then return to Studio.

[Compare two ways to place the floor light](floor-framing.webp). In
the first prototype the light stayed in the bottom third of the frame.
When I placed the ring in the upper third, its shadow landed on an
unlit floor. The new version places the light under the object using
the camera at draw time, including the temporary crop for a PNG.
In the 400 × 300 ring view the shadow now darkens 1,829 pixels by
more than eight levels. The fixed light gave zero at that threshold.

With the camera fixed, I turned Floor shadow on, off and back on in
14 environments. The 480 × 300 frames showed glass, chrome and water
at 72% Melt. Each of the 42 views returned to its first frame exactly.
The table counts pixels whose luminance changed by more than eight
levels when enabling a 45% shadow. The earlier numbers come from
the first pass on the dark floors.

| Environment | Material | Brighter before | Brighter now | Darker now |
| --- | --- | ---: | ---: | ---: |
| Courtyard | Chrome | 6,478 | 0 | 8,391 |
| Courtyard | Water | 8,906 | 0 | 10,279 |
| Midnight | Chrome | 7,758 | 0 | 7,155 |
| Midnight | Water | 10,787 | 0 | 8,461 |
| Deep Space | Chrome | 7,792 | 0 | 3,922 |
| Deep Space | Water | 9,521 | 0 | 169 |
| Forest Night | Chrome | 2,672 | 0 | 9,048 |
| Forest Night | Water | 5,704 | 0 | 16,782 |

The empty space behind the stars is close to black. At this angle the
water shadow in Deep Space is faint. In brighter environments, light
through the water can still brighten the edge of the contact.

The [editor check](../../e2e/verify-material-studies.mjs) waits for the real
Courtyard HDR before it toggles the shadow. The [render check](../../e2e/verify-liquid.mjs)
also covers the fallback lighting, Deep Space, Midnight and Forest Night.

## Surface finishes

[Compare the same twenty views](surfaces.webp) · [Inspect the finished frames](finishes.webp) · [See five revised presets](presets.webp)

Read each pair from left to right. The first sheet holds the shape,
camera and material settings fixed. The left side uses the published
player from `1748d9a`. Both sides use the actual Softbox light file.
The camera in the 480 px frames is 24° around and 8° above the centre.
All twenty revised hosted frames also matched the corresponding
standalone files opened offline.

- **Clear and frosted glass.** Follow the window behind the torus.
  Softbox gives the transparent surface a bright edge to refract.
  The thicker frosted material spreads the light and colours the edge.
- **Dark metal.** Turn the knot in Midnight. A wide panel lights the
  front while narrow strips pick out the opposite edge.
- **Ceramic.** Look along the notch of the card. A solid at rest used
  to have a layer of faint additive particles over the glaze. They now
  appear as the surface breaks apart or a pointer disturbs it. The
  [particle check](../../../tests/matter.test.ts) also covers the end
  of the trail.

The preset sheet changes the shot as well as the lighting. Look for the
rim of Chrome Coin from below, the edge of Frosted Notched Card and
the silhouette of Obsidian Gem. Ceramic UI Card turns to show the side
of the slab. Chrome Blob takes up more of the opening frame.

## Glass on a transparent page

[Compare the original and revised exports on two pages](clear-glass.webp)

The earlier Studio pass rendered the middle of this [saved glass scene](../2026-12-09-materials/README.md)
as a flat white shape with partial opacity. Three supplies half-transparent
white where a ray through the object finds no background. The new shader
uses the room for that ray and carries highlights and edge coverage into
the PNG. An opaque backdrop still supplies the nearby detail.

Try placing the PNG on a dark page and then a light page. The room should
show up in both reflections. An exported PNG can let a page show through.
It cannot refract something placed behind it later.

The [saved scene test](../../e2e/verify-saved-scenes.mjs) checks the
80 × 60 centre of the 480 × 300 export, away from the edge and floor.
On the earlier pass the span between the 2nd and 98th percentiles of
brightness was zero on both pages. In this build it was 116 levels on
the dark page and 81 on the light page. Of the 4,800 pixels in that
sample, 4,794 had alpha between 16 and 240.

## Coils in liquid and gas

[Follow the lower turns into the pool](coils.webp)

Set Spring to Liquid, hold the view and scrub Melt from 16% to 46%.
The earlier surface filled the gaps almost immediately. The revised
renderer lets the bottom turns reach the floor before the top. It starts
with a smaller particle radius and grows it as the pool forms. The ratio
of the tube radius to the whole shape controls the effect. Change the
tube width or switch to a sphere to see the difference.

The [liquid test](../../e2e/verify-liquid.mjs) looks for open space
between turns in a front view of water. A column qualifies if it
crosses at least three bands of liquid, each at least three pixels
thick and separated by at least three transparent pixels. The shadow
is off and the frame is 390 × 320.

| Melt | Earlier surface | Revised surface |
| --- | ---: | ---: |
| 16% | 4 | 100 |
| 30% | 8 | 102 |
| 46% | 4 | 44 |
| 100% | 0 | 0 |

For the other comparison I held the camera at 24° around and 8° above
the subject. I rendered ten steps of Melt and three of Gas for Spring,
Spiral, Knot, Torus, Sphere and a second Spring at low density. At full
Melt all six finished on the same pixels as before. The standard torus
and sphere matched throughout. At 55% Gas look through the coils. The
thinner the tube, the longer the gas stays close to that shape.

## The rest of the library

[All 34 shapes](shapes.webp) · [Seven shapes in six settings](matrix.webp) · [Eight saved scenes](saved-scenes.webp)

The [original shape sheet](../2026-12-05-shapes/contact-sheet.png)
predates the four Optics sculptures. The [original matrix](../2026-12-05-matrix/contact-sheet.png)
called the frosted material Glass. The new labels name the material
actually used. In the two rightmost columns, check the openings in the
ring and spring at 30% Melt and 55% Gas. The particles can overlap
through the opening as they drift. The frames use the same manual
settings throughout each column.

The [link test](../../e2e/verify-saved-scenes.mjs) opens the eight
published scene links from the [earlier material review](../2026-12-09-materials/README.md).
It also turns Auto-spin in both directions and follows a second scene
in the same tab. Try Undo, Redo, Back, Forward and refresh. A stationary
scene must stay still when opened after a rotating one. While paused or
using reduced motion, the camera holds its angle.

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

[Measure the thirteen original PNGs](frames/README.md) to check the object against
an empty room, reflection contrast, gaps in the spring and the direction of the change in shadow
brightness. These examples need no browser.

Follow the [release checks](../../README.md#release-checks). From `app/`
run the following commands. The room and liquid tests open the built
browser bundle offline. The last check uses the editor at `FORMA_DEV_ORIGIN`.

```sh
FORMA_ROOM_FRAMES=/tmp/forma-rooms node e2e/verify-rooms.mjs
node e2e/verify-liquid.mjs
FORMA_LIQUID_FRAMES=/tmp/forma-liquid node e2e/verify-liquid.mjs soft-blob torus spring
FORMA_DEV_ORIGIN=http://127.0.0.1:5183 node e2e/verify-material-studies.mjs
```

The recorded loop uses Water Study with its 50 mm shot, advanced in
180 steps of 50 ms. Each frame comes from the final composite. All browser
checks used headless Chromium with SwiftShader. These captures show framing
and motion at the chosen times. Check sustained playback, touch response
and the appearance of the highlights on a phone before publishing.
