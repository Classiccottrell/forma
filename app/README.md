# Forma app — editor product UI

React + Vite product editor consuming the published `forma` library
(`Projects/Forma/`, one directory up) as `"forma": "file:.."`. `src/` itself stays
framework-agnostic; this app is the only React layer in the repo.

## Local development

```bash
# from Projects/Forma/ (the library root), once, before anything in app/ works:
npm install
npm run build        # tsc --emitDeclarationOnly && vite build -> dist/

cd app
npm install
npm run dev           # Vite dev server, printed localhost URL
```

Routes: `/` (homepage) and `/editor` (the editor, its own chunk). The homepage hero plays
one of the composed scenes (a different one each visit), which the build writes to
`scenes/<id>.html`. Under reduced motion a poster appears first. **Run the
live scene** starts the drawing and the object. **Stop animation** brings
back the poster. The pointer trail stays off while reduced motion is on.

**Cinematic.** Open `/editor` for the usual Chrome Soft Blob.
Choose **Cinematic** beside **Open a study** to apply a finish and camera to the
current shape. Each shape in the grid now previews its own shot. **All** keeps
the original 30 shapes first and the four Optics sculptures last. Turn Cinematic
off to keep the current look while editing, or use **Undo** to restore the previous
composition and view. Changing a finish, lighting or camera setting also ends
automatic styling. Dragging still orbits the object.

Open `/editor#cinematic=torus` to start with a particular shape. Replace `torus`
with any registered shape ID. Original sculpture links open their own camera poses
at `/editor#preset=optics-knot`, `/editor#preset=optics-wave`,
`/editor#preset=optics-iris` and `/editor#preset=optics-orbit`. Choosing a preset
through **Open a study** or **Presets** keeps your camera. Accept the
suggested view with the lens button on the canvas or **Use its shot** in
Presets. Share edits through **Export**.

[Compare the Studio lighting, water and glass](reviews/2026-12-31-studio/README.md).
Open `/editor#preset=water-study` and choose **Use 50 mm shot**. Scrub
**Melt** to follow the rim, then toggle **Camera → Floor shadow**.
In Bent Light (`#preset=optical-glass`) and Silver Knot
(`#preset=silver-knot`), use the suggested 85 mm views. Move the
camera, switch between Studio and Softbox and try the sequence again
with motion paused. The active lighting file should repaint the still
as soon as it arrives.

While comparing finishes and environments, switch back to recover the
settings you left. Try [changing Thickness in Bent Light](reviews/2026-12-31-studio/README.md#compare-finishes-without-losing-edits).
Starting a different scene clears those alternatives. Undo restores
them. A shared link or refresh restores only the active choices.

Choose **Pause motion** to [hold a frame while editing](reviews/2026-12-31-studio/README.md#hold-the-water-while-editing).
Try changing Melt, choosing Gas and returning to Liquid. The same ripples
should return. With **Motion → Scroll**, move **Scroll preview** to see
a different point in the transition. **Resume motion** continues from
the held time. **Replay motion** starts at the beginning.

**Surprise me** changes the composition and camera together. **Undo** and
**Redo** restore both in a single step.

The four Optics sculptures sway gently in the editor, hosted embeds and standalone
HTML. Reduced motion keeps them still and allows dragging. PNG exports capture
the resting pose from the chosen camera angle.

## Pair a drawing with a Forma object

Open **Export → On a linefield background**. Pick Flow Field, Grain Field
or Funnel, then choose **Preview** or **Download HTML**. These buttons use
the object in the editor. Turn on Matter and choose the Wake cursor to draw
a trail that follows the field. Press Space in the resulting page to pause
or resume the object and drawing together. In Export, Tab moves between
option groups and the arrow keys change the choice within a group.

The three rows under **Try a finished scene** each have their own preview
and download. They use the object, motion and camera in that scene and
leave the editor alone. [See the desktop and phone review](reviews/2026-12-31-wake/README.md).

- The homepage and finished scenes share `composedScenes()` in
  [the library](../src/content/composedScenes.ts). Add a new entry to
  `LINEFIELD_PIECES` for each participating drawing. This describes where
  to place the object and how strongly the field carries its particles.
- The build uses Linefield's published HTML downloads. It checks that
  the file is a drawing with a shared current and falls back to the copy
  in `app/linefield/` if it can't use the published file. After building
  the library, run `npm run linefield:refresh -- --check` in `app/` to
  compare the three files without writing to disk. Omit `--check` to
  refresh them. A missing or invalid drawing leaves all three untouched.
  Append `--from /path/to/linefield/downloads` after the npm separator
  to compare or refresh from a local build. Use `FORMA_LINEFIELD=vendored`
  to build with the checked-in copies alone.
- Export tries the published drawing first. After four seconds, or if the
  response is unusable, it tries the background packaged with the site
  and identifies that copy in the status message.
- **Download HTML** and **Preview** share [one page builder](src/scenePage.ts).
  They include the player, the drawing if selected, and the lighting and
  texture files for that scene. This makes the saved page portable. A
  Softbox file is larger because it carries the HDR. If a required
  file is unavailable, retry once the connection returns. **Copy code**
  keeps the player and assets hosted for use on a website.
- The posters and three-states images live in `public/home/`. Run
  `node scripts/capture-home-stills.mjs` with the dev server up after
  changing a scene. Pass `--scene=into-the-well` for just that poster.
  Scene posters use the reduced motion frame at rest.

**Preset previews.** The editor uses 480 × 300 scene captures from
`public/presets/` and keeps each full frame visible. The cards show a
preset's suggested camera, with a closer shot for Holographic Gas
before its grains spread. After changing `src/content/presets.ts` or its rendering, build
the library, run the app dev server on port 5183, then run
`npm run presets:capture` in `app/`. This captures each preset with headless Chrome
on SwiftShader and writes `/tmp/forma-preset-sheet.png` for visual review.
Use `npm run presets:capture -- --only <preset-id>` for a focused recapture.
That mode is for review only: it leaves `preset-captures.json` stale. A full
capture writes the source, browser-bundle and per-image SHA-256 manifest;
commit it with the PNGs. `npm run presets:check` runs automatically before an
app build and fails if a render source, asset, bundle or captured PNG changes
without a full recapture.

**Why `npm run build` first, even for `npm run dev`.** `app/package.json`
declares `"forma": "file:.."` — a real npm dependency resolved through the
library's `package.json` `exports` map, which points at `./dist/index.js` and
`./dist/content/index.js`. If `dist/` doesn't exist yet (fresh clone, or after
`git pull`/`npm ci` in the library), `app/`'s Vite dev server and every build
step will fail to resolve `forma`/`forma/content` — this has been hit multiple
times during development.

`app/vite.config.ts` *does* alias `forma`/`forma/content` straight to `../src/`
in dev mode (`NODE_ENV === 'development'`) as an ergonomics shortcut — so once
`dist/` exists at least once, subsequent `npm run dev` sessions pick up live
edits to the library's `src/` without a rebuild each time. But that alias is
dev-only; it does not remove the one-time requirement to have run the library's
`npm run build` at least once (its `.d.ts` output is still needed for
`tsc --noEmit`, and `npm run build` in `app/` always resolves through `dist/`,
never the dev alias).

**Rule of thumb:** if `app/`'s dev server or build fails with a "Cannot find
module 'forma'" or similar resolution error, `cd .. && npm run build` first.

## Production build

```bash
cd app
npm run build   # tsc --noEmit && vite build -> app/dist/ (static assets)
```

Requires the library's own `npm run build` to have already produced `../dist/`
(see above — the production build path always resolves through `dist/`, never
the dev alias). Output is a fully static site: `app/dist/index.html` + hashed
`assets/*.js`/`*.css`. No server-side code, no API routes — copy `app/dist/` to
any static host.

`npm run preview` serves the built `app/dist/` locally for a final check before
deploying.

Texture review uses the checked-in 1K packs under `app/public/textures/`. The app
passes the Vite base URL explicitly to Forma, so project-site builds resolve packs
under the configured `FORMA_BASE`; failed loads retain procedural fallbacks.
Book Pattern and Fine Grained Wood are active local PBR texture options; their
authored material colors remain visible while normal and roughness maps load.

## Release checks

Run from `app/` after the library has been built:

```bash
npm run build
npm run check:bundle
npm run typecheck
cd .. && npm test && npm run typecheck && npm run typecheck:harness && npm run build
```

For browser checks, serve the production app with
`npm run preview -- --host 127.0.0.1 --port 5183 --strictPort`, then run
`node e2e/verify-home.mjs`, `node e2e/verify-m3.mjs` and
`node e2e/verify-optics.mjs` from `app/`.
To test the material studies, run
`FORMA_DEV_ORIGIN=http://127.0.0.1:5183 node e2e/verify-material-studies.mjs`.
It delays Softbox until the editor is still, then checks the preview,
PNG transparency, reflections, shadows and phone controls. The offline
test `node e2e/verify-liquid.mjs` uses the browser bundle directly.
Set `FORMA_LIQUID_FRAMES` to save the images at three melt positions.
You can limit the silhouette checks to selected shapes by passing their IDs.
The test also toggles chrome and water shadows in four dark environments
and checks which way the pixel brightness changes.

Run `node e2e/verify-rooms.mjs` for the offline comparison in every room.
It switches from Glass to Chrome and back, hides the subject to check
the empty room, toggles the floor shadow and checks water at 72% Melt.
Pass space-separated room IDs to check a subset. For example, run
`FORMA_ROOM_FRAMES=/tmp/forma-rooms node e2e/verify-rooms.mjs studio paper-warm`
to save the PNGs and measurements for two rooms.
[Compare the lighting and try the measurements on saved frames](reviews/2026-12-31-studio/README.md#a-room-a-finish-and-a-return-visit).

To check saved scenes and repeat the [surface comparisons](reviews/2026-12-31-studio/README.md#surface-finishes),
keep the same preview server running. Use a separate output directory
for each sheet. With no `FORMA_AUDIT_OUT`, the script creates a new
temporary directory and prints the sheet location.

```sh
export FORMA_DEV_ORIGIN=http://127.0.0.1:5183
node e2e/verify-saved-scenes.mjs
node scripts/capture-shape-audit.mjs --finishes
node scripts/capture-shape-audit.mjs --matrix
node scripts/capture-shape-audit.mjs
```

These checks use headless Chromium with SwiftShader. The capture scripts
check the served player against the current bundle. For a studio with
a lighting file, they wait until the scene uses the decoded texture.
The finish sheet compares the hosted result with a second page loaded
from disk with the network disabled.

Run `node e2e/verify-composed.mjs` after building. It serves `dist/` on a
temporary port and exercises real preview and download buttons, offline
playback, lighting and texture uploads, retry, reduced motion and teardown.
It also opens a hosted scene on a second local site and compares its frame
with the offline download. Set `FORMA_BASE=/forma/` for an
app built with that base. The fixture uses `app/linefield/` by default.
To test another published bake, set `LINEFIELD_DOWNLOADS_DIR` to the
directory containing `funnel.html`.

For a release candidate, run `node e2e/verify-linefield-refresh.mjs` to
check that a stale, missing or swapped file leaves the offline copies
untouched. Use `FORMA_LINEFIELD=vendored npm run build` to test those
copies before Linefield publishes them. The composed scene check opens
Riding the Current from disk twice with reduced motion on and compares
the actual Flow Field strokes. After both releases, repeat with the
standard build to verify the published drawings.

`check:bundle` measures the homepage, editor and the optional context snapshot
and HTML export chunks. Each has its own size limit. Together they must fit
within 975,000 JavaScript bytes and 270,000 summed gzip bytes.

Production builds use Terser, compact whitespace in static Three.js shaders and
strip full-line comments from marked Matter shader strings.
After a Three.js upgrade, check the production preview for contact shadows,
Matter transitions and Optics shading. These features match shader text at runtime.

| Target | Status | Caveat |
| --- | --- | --- |
| Chrome / Edge / Firefox / Safari | Supported | Recent WebGL2-enabled versions |
| GitHub Pages project site | Supported | Build with `FORMA_BASE=/<repo>/` |
| Cloudflare Pages | Supported | Root directory must include library and app |
| Vercel | Supported | Root directory must include library and app |
| Browser QA | In progress | Headless Chrome on SwiftShader passed editor, composed export, and homepage smoke checks on 2026-11-23; real-device/GPU and full accessibility sweep remain |

## Browser bundle example

The library build emits ../dist/forma.browser.v<package-version>.js. Build the
library, then serve ../examples/embed/ with any static server to review the
versioned browser bundle contract and embed path locally.

## Deployment

`app/vite.config.ts` sets `base: process.env.FORMA_BASE ?? '/'`. Most hosts
serve from the domain root and need no change. GitHub Pages *project* sites
(`https://<user>.github.io/<repo>/`) are the exception — set `FORMA_BASE` to
`/<repo>/` at build time or asset URLs will 404.

### GitHub Pages

```bash
cd Projects/Forma && npm run build
cd app && FORMA_BASE=/forma/ npm run build   # replace 'forma' with the actual repo name
mkdir -p dist/editor && cp dist/index.html dist/editor/index.html   # no SPA fallback on Pages: serve the shell at /forma/editor/ (HTTP 200)
```

Then publish `app/dist/` as the Pages source — either:

- **Manual:** push `app/dist/`'s contents to a `gh-pages` branch (e.g. via the
  `gh-pages` npm package or `git subtree push`), and set the repo's Pages source
  to that branch in Settings -> Pages.
- **Actions:** this repo ships `.github/workflows/deploy-gh-pages.yml`, which
  builds and deploys `app/dist/` on push to `main` using
  `actions/deploy-pages`. It checks out `cc-webgl` as a sibling of `forma/`
  (the `file:../cc-webgl` dependency) and builds it before the library and
  app. Setup: set Settings -> Pages -> Source = "GitHub Actions", and while
  `Classiccottrell/cc-webgl` is private add a `CC_WEBGL_TOKEN` repo secret
  (fine-grained PAT, read-only Contents on that repo); once cc-webgl is public
  the workflow falls back to the default token. Editor routing and homepage
  links derive from Vite's `import.meta.env.BASE_URL` (`src/base.ts`), and the
  workflow copies the shell to `editor/index.html` because Pages has no SPA
  fallback (Pages 301s `/<repo>/editor` to `/<repo>/editor/` and serves that
  index with HTTP 200; `src/main.tsx` strips the trailing slash). The
  base-path build, homepage load and `/<repo>/editor` route were verified
  locally (vite preview + headless Chromium, and a Pages-style static server
  with directory 301s and no SPA fallback); the **Actions run itself is
  unverified** — check the first run's logs.

If served from a *user/org* Pages site (`https://<user>.github.io/`, repo named
`<user>.github.io`) rather than a project site, use `FORMA_BASE=/` (the
default) instead.

### Cloudflare Pages

- Framework preset: None / Vite.
- Build command: `cd .. && npm run build && cd app && npm run build`
  (or split into two Cloudflare "build steps" if the dashboard supports it —
  the library must build before the app).
- Build output directory: `app/dist`
- Root directory: `/` (repo root) — Cloudflare needs to see both `Projects/Forma`'s
  library and `app/` in the same checkout; do not set root to `app/` alone or
  the `file:..` dependency won't resolve during `npm install`.
- `FORMA_BASE` env var: leave unset (defaults to `/`) — Cloudflare Pages serves
  from the domain/subdomain root.

### Vercel

Configured by `vercel.json` at the repo root; import the repo with **Root
Directory left at the repo root** and no dashboard overrides.

- Install: Vercel clones only this repo, but the library depends on `cc-webgl`
  as a sibling folder (`file:../cc-webgl`), so the install step clones and builds
  it next to the checkout first, the same way the GitHub Pages workflow does.
  Then it installs the library and the app.
- Build: the library (`npm run build`), then the app.
- Output: `app/dist`.
- Routing: the site is one page that picks the homepage or the editor from the
  URL, so `/editor` is rewritten to `index.html`.
- `FORMA_BASE`: leave unset (Vercel serves from the domain root).

## Testing this app

`app/` has no separate unit-test suite — parameter-schema/registry logic is
covered by the library's own `npm test` (root `Projects/Forma/`, vitest,
happy-dom). UI behavior is verified with real headless-browser scripts, not
mocked DOM tests, because WebGL/OrbitControls/PNG-export/clipboard behavior
does not exist under happy-dom:

```bash
npm run dev -- --port 5183 --strictPort   # shell 1, from app/
node e2e/verify-m3.mjs                     # shell 2, from app/
```

See the root README's "Editor UX (M3)" section for what `verify-m3.mjs`
actually checks (in a live Playwright/chromium session). For
texture review, inspect `/textures/<stable-id>/` requests after selecting each
local PBR entry.

## Browser support

Requires WebGL2 (`three` is pinned to `^0.185.1`, which targets WebGL2 —
`src/scene/createFormaScene.ts` constructs a plain `THREE.WebGLRenderer`, no
WebGL1 fallback path exists or is planned). Any evergreen desktop or mobile
browser with WebGL2 enabled works — Chrome/Edge/Firefox/Safari (recent
versions). Mobile touch support (orbit/zoom via OrbitControls' built-in touch
handling, responsive collapsed panel under 640px) verified in M3 — see root
README.

## Current H3 roadmap status

The editor includes 34 shapes, 22 materials, 8 textures, 14 environments, 9 effects and
18 presets. H3 includes the Material Library and Settings, Physical Studio,
directional lighting, Texture → Colour → Finish stages, presentation backdrops,
floor shadows and undo/redo. See the [roadmap](../BRIEF.md) for remaining work.

## Known limitations

- SVG upload was dropped (2026-11-09); every shape is now covered by the
  library's automated leak-check and content-smoke tests.
- The homepage, editor, snapshot and HTML export each have a size budget. See
  [Release checks](#release-checks) for the combined limit.
