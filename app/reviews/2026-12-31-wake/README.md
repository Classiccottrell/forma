# Into the Well

Open **Export → On a linefield background**. Select **Into the Well**
under **Try a finished scene**. Sweep across the rings while the stone
breaks up. The new end of the trail follows the pointer. As it fades,
the older marks drift with the field.

[Play the recorded pass](into-the-well.webp) · [Desktop](well.webp) ·
[Phone](well-phone.webp) · [Narrow phone](well-small.webp)

On the homepage, the heading used to cover the stone on tablets. The
scene now has room to turn beside the copy. On phones the playback
button stays by the artwork when the copy moves below it.

[Compare the tablet views](tablet.webp) · [Phone homepage](home-phone.webp)

![A cut green diamond in the mouth of Funnel, with a trail across the rings](well.webp)

[Compare the two cuts at the start of the loop](cut.webp). The new stone
has a higher crown and a smaller table. The Optics finish catches the
highlight on the upper facets as the dark pavilion turns. A quarter
turn takes nine seconds, the length of the break and return. The same
cut appears on the homepage poster and in Export.

The recording uses the downloaded HTML offline, with the browser clock
advanced in 180 steps of 50 ms. The camera, particles, moving rings and
trail all run in the page. The recording shows the timing of the scene.
It cannot measure playback speed on another device.

## Two ways to make the page

- **A finished scene.** Select a row to preview it in a new tab, or its
  download button to save the HTML. The scene includes its own camera,
  background and cursor. Your work in the editor stays as it was.
- **Your own edit.** Choose a shape and material, enable Matter and
  choose the Wake cursor. In Export, pick a field and use the pair of
  buttons directly under the field names. The drawing places your object
  at its focal point. Start with Funnel and then compare the same stroke
  in Flow Field. Use the left and right arrow keys to change the field,
  embed height or PNG scale while that group has keyboard focus.

![The editor with Ribbon Knot and three illustrated scenes in Export](export.webp)

[Export on a phone](phone.webp)

| Scene | Drawing | Cursor |
| --- | --- | --- |
| Riding the Current | Flow Field | Vortex |
| Thinning into Dust | Grain Field | Attract |
| Into the Well | Funnel | Wake |

## What to try

1. Download the three finished scenes. Disconnect and open Into the
   Well. Neither layer needs a server. Into the Well and Riding the
   Current use built-in lighting. Thinning into Dust includes the
   Softbox HDR. Its opening frame consists of gas particles. To see
   what the lighting changes on a solid, try the Chrome test below.
2. Press Space. The trail clears and both layers hold their positions.
   Change the window from landscape to portrait. The stone should stay
   at the mouth of the funnel. Press Space again and move the pointer.
3. Open the page with reduced motion enabled. Turn it off and watch
   both the stone and the trail. The original bug left the stone still
   while the trail came back. A deliberate pause survives a preference
   change.
4. Open the other two scenes and repeat the gesture. Check the way the
   particles respond and that neither scene draws a Wake trail.
5. With reduced motion on, visit the homepage. Select Into the Well and
   choose **Run the live scene**. The stone should break up and the rings
   should move. The trail stays off. Choose **Stop animation**. Turning
   reduced motion off should leave the poster in place.

A host can drive playback through the player on the composed element.

```js
const player = document.querySelector('[data-forma-composed]').formaPlayer
await player.ready
player.pause()
player.resume()
player.dispose()
```

If a visitor requests playback while reduced motion is on, the host can
call `player.resume({ userInitiated: true })` from that action. A change
to the system preference ends this override.

Disposal releases the Forma object, the trail and their listeners. The
Linefield drawing remains on the page.

## What the presets show

[Compare the cards](picker.webp) · [Water Study framing](camera.webp)

The earlier thumbnail camera cut into the bottom of Water Study. The
grid could trim more of the image to fit the card. The capture now uses
the suggested camera, and each card shows all 480 × 300 pixels at their
original proportions. Holographic Gas is the one closer view. At rest the
grains are still together and the full shot leaves room for their flight.

Pick Water Study in Presets. Its lens and position stay within reach as
you browse. **Use its shot** adopts the suggested camera. Choosing a
preset by itself keeps the existing one. At widths of 320, 390, 768 and
1360 px all 18 images fit in two columns. The camera button is 44 px
tall and keyboard accessible.

**Open a study** also offers **Use 50 mm shot** beside Melt. The camera
places the standing form higher, leaving room for the water to fall.
[Compare the Studio studies and shadows](../2026-12-31-studio/README.md).

## Implementation and checks

The object and drawing are the two participants in the shared page
current. Forma publishes one body and cursor. Linefield supplies the
field and palette. A [passive trail](../../../src/bridge/current-wake.js)
uses that cursor on the existing frame loop. It keeps up to 42 positions
for 0.78 seconds, caps drift at 72 CSS pixels per second and limits the
overlay to three million pixels. The canvas lets pointer events pass
through. A paused page releases it.

[Linefield #49](https://github.com/Classiccottrell/linefield/pull/49)
uses the same renderer. [The bridge test](../../../tests/bridge.test.ts)
pins its bytes separately from the existing current contract. The offline
copies of Funnel, Grain Field and Flow Field come from the combined
[Linefield export changes](https://github.com/Classiccottrell/linefield/pull/47)
and [repeatable openings](https://github.com/Classiccottrell/linefield/pull/51).
The three files total 107,362 bytes. They keep the same starting values
and remember an explicit pause across system motion changes. Open a
saved **Riding the Current** twice with reduced motion on. The same
Flow Field strokes should meet the object on both visits.

To reproduce this set, use Linefield tree `365b46e394a6b34e36c7701c6a76484d070707d5`
from the five reviews (#47 through #51). From `app/`, after building the
Forma library, check the files without changing them.

```sh
npm run linefield:refresh -- --check --from /path/to/linefield/downloads
node e2e/verify-linefield-refresh.mjs
```

After the drawings go live, `npm run linefield:refresh -- --check`
compares the three published downloads to the files here.

| File | SHA-256 |
| --- | --- |
| [current-wake.js](../../../src/bridge/current-wake.js) | `6f33b8b841e9e01a5b3ba2c9fd87103dbf8d4286d42d16bb7c266f4983ca5a84` |
| [Flow Field](../../linefield/flow-field.html) | `7e896f50e41235e81a82ba8fe9df8f5074fed1c7a4777c95a82479fc24cd4e54` |
| [Funnel](../../linefield/funnel.html) | `5836432bf393f91434a83118731d933fcd1e958f49c9851ad470e969f6f9aef3` |
| [Grain Field](../../linefield/grain-field.html) | `855286dcf00b8fae207dc8514ab5e7549253b84011b656339829d3e7d8c1cc6a` |

Follow the [release checks](../../README.md#release-checks). To test the
reviewed backgrounds before the drawings go live, build the app with
`FORMA_LINEFIELD=vendored npm run build`. Then run `node e2e/verify-composed.mjs` from `app/`. It starts the
production preview on an available port. The published drawing response
is controlled to exercise current, older and unavailable versions.
The browser opens previews and saves actual HTML files. The test compares
paused composite frames, checks the moving object's dispersion and
reads the trail pixels separately. It also opens all three hosted pages.

## Check the finish offline

Use **Chrome** as the material, **Brushed Metal** as the texture and **Softbox**
as the environment. Compare **Preview** with **Download HTML** opened
from disk. The player and all four files are inside the download.
**Copy code** keeps them on the server. The test blocks one texture,
checks that the editor identifies it and retries the download. With
network access disabled, it checks the embedded bytes against the source
files and observes WebGL upload the lighting, normal and roughness maps.
Brushed Metal keeps the colour of the material.

[Compare five downloaded scenes with the hosted versions](portable-materials.webp).
Each pair uses the same chrome sphere in a 584 × 380 frame, with the
same view and reduced motion enabled. I opened each **Copy code**
embed on both the app origin and a second local site, then used
**Download HTML** with network access disabled during playback. All
five sets of three canvases matched pixel for pixel. The browser test
also compares the brushed metal version at 640 × 440. This covers four HDR files and Studio's generated
reflection map. A reflective surface makes a missing light visible. The
opening particles of Thinning into Dust looked the same without the HDR,
so I also checked that file's bytes and the requests during playback.

## Homepage checks

I checked the homepage posters at nine widths from 320 to 1440 pixels.
The contrast check hid only the letter fills and measured the backgrounds
under 443 text rectangles across 27 stills. All cleared 4.5 to 1 for
regular text or 3 to 1 for large type. This check covers the resting
posters. The lines can move under the copy during playback.

The browser checks use headless Chromium with SwiftShader and emulated
phone dimensions. Review touch feel and sustained frame rate on hardware
before a release. The preset manifest comes from a full 18-image capture.
