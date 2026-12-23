# Forma cinematic roadmap

Dec 20, 2026

Start here for the build: [Build loop and hand-off](build-loop.md) has the ordered phases, the loop each agent runs, the target look and your open calls. This tab keeps the assessment and the reasoning behind it.

Dropping liquid is the right call, and the fastest way to a more cinematic Forma is a palette and finish pass, not more renderer work. Every piece for that pass already exists in the code. It’s just switched off almost everywhere.

- **Liquid:** it stays as it is through the work, and you decide at the end whether to hide it (decided Dec 21). One fix goes in either way: a hidden path where Solid turns into Gas by way of Liquid.
- **First phase:** curated palettes plus a default finish (grade, soft bloom, grain, vignette), so every scene opens with a deliberate look.
- **Then:** camera and composition, then depth and blur, then lighting, with Surprise Me rebuilt to roll whole shots instead of random material and backdrop pairs.

Update, Dec 21: going JPG only isn’t needed for real depth of field. The blocker was a blur shader that wiped transparency, and a pass that blurs colour and alpha together fixes it. So keep PNG, add JPG, put the blur in cc-webgl and build the lighting rig in Forma. Details are in the four sections before Surprise Me.

I read the repo at main (#56, Dec 12), the brief, both roadmaps, the Dec 5 to 9 reviews and the committed captures. The aesthetics assessment below was then checked against the live site in Chrome on your Mac on Dec 21, so its look notes come from real renders.

## Aesthetics assessment, Dec 21

Forma has two visual worlds that don’t match yet. The editor chrome, the type and the linefield scenes are monochrome and editorial, and they’re good. The objects open on saturated lavender and flat studio white under even, untuned light, and they read as stock 3D renders next to that.

This is judged from fresh captures of the live site, taken in Chrome on your Mac on Dec 21 with a real GPU: all 14 presets, Solid and Gas at two Disperse levels, and the homepage. They’re saved in the project folder under forma/captures-2026-12-21. The older sheets in the repo were rendered in software (Dec 5 to 12); where the two disagree, the live site wins, and the changes are noted below.

| Rank | What holds the look back | Where you see it live | Fixed by |
| --- | --- | --- | --- |
| 1 | Two colour worlds. The UI and the homepage hero are monochrome on near-black, matching linefield. The editor still opens on saturated lavender (Gradient Sky), and the homepage’s matter stills sit on a blue starfield, a third look | Editor default, Chrome Blob, Chrome Coin, Toon Star, homepage | Palettes, phase 1, with Ink as the default |
| 2 | Matter drops the material. Solid shards and Gas render as white points whatever the material, so on Softbox’s near-white Gold Torus Gas almost vanishes and Solid turns to pale smudges. On Studio grey the same modes look good | Gold Torus and Silver Knot in Solid and Gas | Gas look spec (tint and lit side from the material and rig) and dark palettes |
| 3 | Flat, untuned light. Gold Torus goes black and yellow on Softbox, Copper Melt’s highlights clip to white speckle, and the default blob’s highlights are hard white shapes | Gold Torus in Softbox, Copper Melt, editor default | Lighting rig spec, L1 and L2 |
| 4 | Same composition every time. Every preset is centred, and four are seen square-on so they read as flat cut-outs. Chrome Coin is edge-on and reads as a thin ring | Soft Clay Pill, Ceramic UI Card, Frosted Notched Card, Toon Star, Chrome Coin | Camera, phase 2 |
| 5 | No depth. Everything is sharp, and Holographic Gas fills the whole frame with magenta and teal speckle and no object | Holographic Gas, every preset | Depth and blur, phase 3, and the Gas look spec |
| 6 | No finish. Grade, grain and vignette are off, so stills look like raw renders | All presets but Obsidian Gem | Palettes and finish, phase 1 |
| 7 | Liquid is still live. Water Study opens as a liquid puddle, the Matter section offers Liquid, and the homepage shows a Liquid card | Water Study, Matter section, homepage | Your call at the end on hiding it |
| 8 | The catalogue reads as an icon set. Heart, plus, arrow, star and card read as UI glyphs, while the brief asks for abstract forms | Toon Star, Ceramic UI Card | Point presets and opening shots at Soft Blob, Knot, Vase, Spring and Diamond |
| 9 | No fallback without WebGL 2. The homepage hero shows lines and dust with no object, and the editor shows a text card | Cloud browser and a Linux Chrome | A still poster frame per scene, alongside phase 0 |
| 10 | Small UI rough edges. The “for” of the wordmark disappears on light backdrops. The Speed slider uses the browser’s default blue. Top-bar buttons carry equal weight. A colour token named `--violet` holds the green | Softbox and Copper Melt scenes, `global.css` | A small UI pass alongside the lighting controls (L3) |

**Every preset, live on Dec 21:**

- **Strongest:** Bent Light and Silver Knot. The Studio stripe makes glass and chrome read as real materials, and the grey keeps the object in the middle of the tonal range. Ice Blob at Sunset still has the best colour, a warm backdrop against a cool object. Obsidian Gem is clean and readable.
- **Fine but generic:** Chrome Blob and Chrome Coin (lavender on lavender), Soft Clay Pill and Ceramic UI Card (seen square-on, so they read as flat shapes).
- **Weak:** Water Study opens as a liquid puddle with bubbly edges; Holographic Gas is speckle across the whole frame with no object; Copper Melt is a lumpy brown torus with clipped white speckle; Frosted Notched Card is flat pale blue with no frost; Toon Star is a flat brown star; Gold Torus in Softbox goes black and yellow.
- **Changed from the saved sheets:** Water Study drops from strongest to weak, because live it opens in Liquid. Holographic Gas now fills the frame instead of reading as a grey mesh.

**Matter modes:** on Studio grey, Solid at Disperse 0.35 breaks Silver Knot into chunky dotted shards that read well, and Gas at 0.35 is a soft ghost of the knot, the best matter frame in this set. Both lose the material, so chrome becomes white points. On Softbox’s near-white, Gas almost disappears. Liquid still shows in the Matter section and in Water Study.

**Homepage and linefield scenes:** on a real GPU the hero holds up. Riding the Current draws the object as a white point cloud inside the flow lines, monochrome like linefield, and it’s the strongest frame on the site. The three scene cards match it, apart from the pale blue gem in Into the Well. “One shape, three states” breaks the look with a blue starfield, a lavender chrome blob and a Liquid card. Without WebGL 2 the hero shows lines and dust but no object.

**What’s already strong:**

- Instrument Serif with IBM Plex Mono. The context preview’s “Shape the feeling of a page” looks like an editorial site, not a tool.
- Clean, distinct geometry across all 30 shapes, and a contact shadow that grounds every one.
- The Dec 9 Studio optics, the closest Forma has come to a photographic look.
- The review tooling: capture scripts, contact sheets and the stale-capture check make before and after comparisons cheap, which every phase in this plan depends on.

## Where the look falls short now

Forma renders like a product shot: one object, dead centre, evenly lit, everything sharp, on a flat backdrop. The reflections and contact shadows got much better in December, but nothing yet makes a frame feel like a shot from a film.

| Area | What it does now | Why it reads as “demo” |
| --- | --- | --- |
| Framing | `framing.ts` puts every object in the exact middle at half the frame, 50° lens, 14° tilt. Presets carry no camera at all. | No off-centre placement, no low or high angle, no long lens. Only the composed scenes use an off-centre anchor, and Thinning into Dust is the most cinematic still in the repo because of it. |
| Depth | No depth of field. It was tried and pulled because three’s BokehPass wiped the transparent canvas and shifted colour (`effects.ts`). Haze and dust are flat additive sprites. | Everything is in focus, so there’s no foreground, subject and background. That’s the biggest single tell of a CG render. |
| Light | Environments are mostly a backdrop colour plus broad fill. The HDRIs and Studio panels were added for reflections, not mood. | No key light with real falloff, no rim to separate the object, no dark side. |
| Colour | Each environment brings its own hue. The default Gradient Sky is a saturated lavender. The Whisper, Ink, Neon and Drift palettes from the prototype never got a picker. | No shared palette ties backdrop, light, matter and grade together, so scenes look assembled rather than graded. |
| Finish | Bloom, Colour Grade, Film Grain and Vignette all exist. The opening scene uses none, and only 1 of 14 presets uses any (Obsidian Gem, vignette). Grain and vignette share one slot, so you can’t have both. | The cinematic tier is built and switched off. |
| Motion | Loop breathes, Presence (#47) adds an intro and hover tilt in the editor only. The camera never moves. | No slow drift or push-in, which is most of what makes a still feel alive. |
| Gas | Holds its shape through the midpoint since #51. From Disperse 0.85 it fills the whole frame with even speckle. | Reads as noise rather than volume. It needs a dense core, size variation and soft out-of-focus particles. |
| Liquid | Six prototype rounds, then #37, #43, #56 and cc-webgl #4 and #5. In the stills it still reads as a dark glossy lump or a thin flat pool. | Screen-space fluid is the most expensive part of the renderer and the least convincing. |

## Liquid: decided at the end

Decided Dec 21: liquid stays as it is through the work, and you decide at the end whether to hide it. The notes and table below are what that call would involve.

Hiding liquid is a small change and breaks nothing that’s already out there. Removing it outright saves GPU cost and code, but it breaks old scene links and live embeds unless you add a migration, so it’s better as a later cleanup.

| What uses liquid | Hide (recommended now) | Remove (later) |
| --- | --- | --- |
| Editor | Drop Liquid from the Form picker, the Melt scrub (`App.tsx`) and the “melts” help text. | Same. |
| Presets | Retire Water Study and Copper Melt from the picker. Open a study drops to Bent Light and Silver Knot, so it needs a third study. | Delete both. |
| Homepage | Replace the Liquid card in the three-states row (`form-liquid.jpg`) and the “They melt” line. Solid and Gas leave a two-up, or add a third card for a palette or scene. | Same. |
| Scene links, saved JSON, embeds | Nothing breaks. Liquid still renders if a link asks for it. | `parseMatterSettings` would reject `liquid`, so old links fail. Needs a migration (liquid opens as Solid). Live embeds on the unversioned `forma.js` would change look. |
| Solid to Gas | **Fix needed either way.** Form is one axis, Solid 0, Liquid 1, Gas 2. Switching Solid to Gas, or a trigger with drive set to Form, passes through Liquid and switches the fluid pass on mid-way. Read from `MatterLayer.ts`; I didn’t render it. | Same fix, in cc-webgl’s form weights or Forma’s mapping. |
| Tests | Update `presets.test.ts` (expects all three forms) and the two e2e checks that open Water Study and Copper Melt. Keep the liquid unit test. | Also drop `matter.test.ts`’s liquid case and `e2e/liquid-sheet.mjs`. |
| linefield contract | Leave `current.js` alone. It’s byte-identical with linefield and hash-pinned, and Liquid is only named in a comment. | Still leave it, or change it in both repos together. |
| cc-webgl | Leave FluidPass in place. | Stop inserting it, and decide whether cc-webgl keeps it for anyone else. |
| Surprise Me | Nothing to change. It never sets matter at all, so it has never rolled liquid, or gas either. | Same. |

## Roadmap

Palettes and finish come first because they change every frame for the least work and carry no renderer risk. Camera comes second for the same reason. Blur is the big visual payoff, but the mesh part is the one piece that failed before, so it comes after the cheap wins and starts with the alpha-safe particle blur.

*Diagram: Palettes and camera give the most look for the least work (phases by impact on the look and effort)*

Do first\
Plan for\
Quick fill-ins\
Later\
1 Palettes and finish\
2 Camera and composition\
3 Particle bokeh\
3 Mesh depth of field\
4 Lighting rigs\
5 Surprise Me rolls shots\
0 Pin cc-webgl, fix Solid to Gas\
6 Liquid call, release\
Less effort to more effort\
Impact on the look

The impact and effort chart from the doc isn't copied here; the list below carries the same placements. Placement is my judgement from the code, not a measurement.

0. **Pin and fix** (effort: small). Pin cc-webgl in Forma’s deploy and fix the Solid to Gas path. Liquid stays as it is. Can ship alongside phase 1.
1. **Palettes and finish** (impact: high, effort: small). Recommended first.
   - Five or six curated palettes. Each one sets the backdrop, key and rim light colours, matter colours, haze tint and a grade (lift, gamma, gain, temperature, saturation).
   - Name them to match linefield (Whisper, Ink, Neon, Drift, Dense). The page current already carries a two-stop palette, so composed scenes would share colour for free.
   - Split the Finish slot so grain and vignette can run together. Turn on a default finish: the palette’s grade, soft bloom with a high threshold, light grain and a soft vignette.
   - Retire the lavender Gradient Sky as the opening backdrop, and recapture the preset stills (the stale-capture check will flag them anyway).
   - Done when the same six scenes, before and after, read as graded at card and hero size, and you’ve picked the palettes.
2. **Camera and composition** (impact: high, effort: small to medium).
   - A lens set: 35, 50, 85 and 135 mm equivalents. Long lenses flatten the object and make it feel heroic.
   - Low and high angles, and framing anchors on the thirds with room for page copy. `framing.ts` already supports an anchor; the editor just never uses it.
   - Presets and scene links carry the camera, so a preset becomes a shot, not just a material on a shape.
   - Slow camera moves: drift, push-in, a short orbit arc. Off under reduced motion, and carried into embeds.
3. **Depth and blur** (impact: high, effort: medium to large). In this order:
   - **Particle bokeh.** In the matter and dust shaders, each particle grows softer and dimmer the further it sits from a focus plane. No full-screen pass, so transparent PNGs and embeds are unaffected. This is also the fix for Gas turning to even speckle at high Disperse, together with keeping a denser core.
   - **Atmosphere depth.** Haze thicker with distance, and a few large out-of-focus motes in front of the object.
   - **Gas streaks.** Stretch particles along their motion, in the shader. Cheap motion blur where it shows most. Full-frame motion blur isn’t worth the cost.
   - **Mesh depth of field.** A blur pass that keeps transparency, plus a full lens render for stills, with focus, aperture and bokeh controls (see Depth of field as a control). This is the step that failed before, so it’s gated on transparent PNGs over light and dark pages matching the editor.
4. **Lighting** (impact: medium to high, effort: medium).
   - One light list per rig that builds both the lights and the matching reflections, with five presets tied to the palettes (see Lighting rig).
   - Back-lit gas: particles brighten when the light is behind them, which gives Gas a glowing edge.
   - Shadow and ground tinted by the palette (#49 already tints the shadow by backdrop).
5. **Surprise Me rolls shots** (impact: medium, effort: small, after 1 and 2). Details in the next section.
6. **Cleanup and release** (effort: medium). Decide whether to hide liquid, using the table in the liquid section as the checklist, then check the bundle budget, and do the real GPU and phone pass that’s still open from the last release.

The Dec 9 material release queue in the production roadmap overlaps this. Its glass and Studio work still stands. Its melt and contact step waits on your liquid call at the end, and its three opening scenes become three opening shots built from phases 1 and 2.

## Keep PNG, add JPG

PNG isn’t what blocks depth of field. Transparency is, and it’s fixable. The old attempt failed because three’s bokeh shader writes alpha as 1 on every pixel (`BokehShader.js`, `gl_FragColor.a = 1.0`), which turned the transparent canvas into a solid rectangle. A pass that blurs colour and alpha together keeps transparent edges soft and correct, so you can have real blur and keep PNG.

Dropping transparency would cost more than it frees:

- **Composed scenes:** all three linefield scenes, the homepage hero that plays them, and Export → On a linefield background force a transparent Forma canvas over the lines (`compose.ts`). Without alpha, the object sits in a box on top of the linework. That’s the part of Forma nothing else does.
- **Embeds and backdrops:** the Transparent backdrop, and the editor’s Gradient backdrop (a CSS gradient behind a clear canvas), would both turn opaque. Scene links saved with a transparent backdrop would open on a solid one.
- **Exports:** the PNG panel’s Transparent background box is on by default, and the homepage lists “A transparent PNG” as one of the three ways out.

What dropping it would free up is small: you could use three’s stock BokehPass as it is, and drop the workaround that keeps bloom from flattening the alpha. Blurring the backdrop itself barely matters, since most backdrops are soft gradients far behind the object.

The pick is to keep PNG with transparency and add JPG as an extra export for opaque shots. JPG makes smaller files for hero images but can band on smooth gradients, so it suits finished, graded frames better than cut-outs.

## Depth of field as a control

Depth of field works best in Forma as layers that share one focus setting (phases D1 particle blur, D2 the blur pass and D3 the lens render for stills, in the hand-off order): a fast blur for the live editor, and a true lens render for stills. Both keep transparency.

- **The object:** a blur pass that reads depth from the main scene render, works out how far each pixel is from focus, and blurs colour and alpha together. The old BokehPass rendered the whole scene a second time to get depth, which also replaced the particle shaders.
- **Particles, haze and dust:** these don’t write depth (`depthWrite: false` in cc-webgl’s matter materials and in `AtmosphereLayer`), so any depth-based blur sees straight through them. Each sprite has to blur itself in its own shader: bigger, softer and dimmer the further it is from focus, using the same focus values. That’s the particle bokeh from phase 3.
- **Stills:** for PNG and JPG exports, render the frame 32 to 64 times with the camera nudged across the lens opening, and average them. That’s how real lenses blur, so mesh, particles, glow and transparent edges all come out right. cc-webgl’s new manual frame step and capture (cc-webgl #7, merged Dec 20) are what this needs.

The controls, in camera terms:

| Control | What it does | Default |
| --- | --- | --- |
| Focus | Locks to the object’s centre, with an offset slider and click-to-focus in the viewport | On the object |
| Aperture | An f-stop dial from f/1.4 (very soft background) to f/16 (all sharp). Works with the lens set, so 85 and 135 mm get shallow focus at the same setting | f/8, gentle |
| Bokeh | Round or six-sided blur shape, and how much bright points bloom into discs (tied to the bloom threshold) | Round, low |
| Focus pull | A motion option that racks focus from foreground haze to the object | Off, and off under reduced motion |
| Quality | Live preview blur, or the full lens render on export | Preview live, full on export |

## Lighting rig

The light that shades the object and the light it reflects should come from one description, so they always agree. Right now they don’t.

What’s there today (`environments.ts`, `reflections.ts`):

- Each environment hand-builds its own lights, mostly a strong flat ambient (0.25 to 0.9) plus one or two fixed directional lights. Dusk Rose, Warm Paper and Forest Night share one template with the key fixed above, right and in front. The Directional mode adds a single lamp the user can move.
- The reflection map has its own key panel at the upper left and a cool rim panel behind and to the right, the same for every environment. So on chrome the brightest highlight can sit on a different side from where the shading says the light is.
- Only Midnight and Deep Space light a rim. Everywhere else nothing separates the object’s edge from a dark backdrop, and the strong ambient flattens the shadow side.
- Shadows are the contact shadow only. No shadow maps are on.

The proposed rig is one list of lights, each with a role (key, fill, rim, kicker), an angle around and above the object, a size for softness, a colour and a strength. From that one list Forma builds:

- the real lights (soft area lights where the material supports them, directional otherwise, a sky-and-ground fill),
- the matching panels in the reflection map, at the same angles,
- the contact shadow’s offset and softness from the key’s angle and size,
- back-light for Gas, so particles glow when the rim is behind them.

Three.js area lights give the softest studio look but only work on the physical materials and can’t cast shadows, which is fine here since the contact shadow does that job.

| Rig preset | Look | Fits palettes like |
| --- | --- | --- |
| Three-point | Soft key at 45°, low fill, cool rim. Clean and even | Whisper, Drift |
| Rembrandt | Key high and to the side, almost no fill, deep shadow side | Ink |
| Rim only | Backdrop near black, two rims outline the shape | Ink, Dense |
| Window | One large soft source from the side, like daylight | Whisper |
| Neon split | Two coloured rims from opposite sides | Neon |

Each palette picks a default rig and supplies its colours and its contrast (how much brighter the key is than the fill). The user gets four dials: rig preset, key angle (one turn around the object), contrast and rim strength. The rig can stay fixed to the camera, so turning the object keeps the lighting, or stay fixed to the world, so the light moves across it as it spins.

The full research, rig model, presets, costs and build phases for Codex and Claude Code are in the [Lighting rig spec](lighting-rig.md). Where the two differ, the spec tab is newer.

## What belongs in cc-webgl

Build depth of field in cc-webgl, and build the lighting rig in Forma first. Both can live in cc-webgl; only the blur should start there.

| Piece | Where | Why |
| --- | --- | --- |
| Particle blur | cc-webgl, inside `matter` | The particle shader already lives there, so this can’t go anywhere else. |
| Alpha-safe blur pass and the lens render for stills | cc-webgl, a new optional `lens` subpath | Nothing in it is about Forma. It builds on the frame step and capture from cc-webgl #7, and the other projects cc-webgl names (Perspective/Shotforge, Fictional Architecture) are camera-heavy and could use it. |
| Lighting rig | Forma for now | It’s tied up with Forma’s environments, reflection map, palettes and contact shadow. Move the generic part (one light list that builds both lights and matching reflections) to cc-webgl when a second project wants it. |
| Palettes, rig presets, controls | Forma | Product content and editor UI. |

Three things to know before more goes into cc-webgl:

- **Its brief rules this out.** cc-webgl says it’s not a post-processing or effects library, with one exception you made on Nov 8 for `matter`. A `lens` subpath needs the same call from you.
- **Every change is two PRs.** cc-webgl lands first, then Forma tests against it.
- **Forma’s live site follows cc-webgl’s main branch.** The Pages deploy checks out cc-webgl with no version pinned and runs every day at 09:17 UTC, so a cc-webgl merge reaches the live Forma site the next morning without any Forma change. Pinning it to a tag or commit before adding more is worth doing either way.

## Surprise Me and the legibility test

Surprise Me should roll a whole shot, and the legibility test should look at the rendered frame instead of a lookup table.

Today Surprise Me picks a random shape, material and backdrop, and adds one effect half the time. It never sets matter, camera or palette, so it can’t produce the scenes Forma is now about. The legibility check is two rules (no dark material on a dark backdrop, no bloom on a bright one), and the test runs 20 and 50 rolls against those rules.

- **Roll from parts that already fit.** Pick a palette, then a form (Solid or Gas), a shape and a material that suit it, then a lens, angle and anchor from the shot list. The palette brings its own grade and finish, so every roll is graded.
- **Measure each roll.** Render it small in the test and check the object against the backdrop for luminance contrast, the share of clipped white, and for Gas that the silhouette still shows at the Disperse it was rolled at. Reroll anything that fails.
- **Run a few hundred rolls.** Raise the test from 50 to around 400 seeded rolls once it renders, so a bad palette or lens shows up as a failure rate rather than a one-off.
- **Keep the same check for presets.** Every preset and every opening shot passes the same measurement, so a renderer change that washes something out fails the build.

## Open questions

- [x] Hide liquid now and remove it later, or remove it now and add the migration?

  Decided Dec 21: neither for now. Liquid stays as it is, and you decide at the end whether to hide it.
- [ ] Should the palettes share linefield’s names (Whisper, Ink, Neon, Drift, Dense), or have their own?
- [ ] Keep PNG with transparency and add JPG, rather than going JPG only? The linefield scenes need transparency.
- [ ] Which three shots open the editor and the homepage once Water Study and Copper Melt are retired?
- [ ] Is a real GPU review on the iMac or a phone possible before phase 3? Every capture so far is from software rendering, which undersells bloom and blur.
- [ ] Allow a `lens` subpath in cc-webgl, the way you allowed `matter`?
- [ ] Pin Forma’s deploy to a cc-webgl version before more goes into cc-webgl?
