import { defineConfig, type Plugin } from 'vite';
import type { ComposedScene } from 'forma/content';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { existsSync, readFileSync } from 'node:fs';

const formaVersion: string = JSON.parse(readFileSync(resolve(__dirname, '../package.json'), 'utf-8')).version;

/** Hosts Forma's browser bundle next to the app, so copied embed code points at a real
 * file: `embed/forma.v<version>.js` (what the snippet uses; stays put across releases)
 * and `embed/forma.js` (always the latest). Read from the library build (`npm run build`
 * at the repo root), in dev as well as in the built site. */
function hostEmbedBundle(): Plugin {
  const source = () => readFileSync(resolve(__dirname, `../dist/forma.browser.v${formaVersion}.js`));
  return {
    name: 'forma-embed-bundle',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!/\/embed\/forma(\.v[\d.]+)?\.js(\?.*)?$/.test(req.url ?? '')) return next();
        res.setHeader('Content-Type', 'text/javascript');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.end(source());
      });
    },
    generateBundle() {
      const code = source();
      this.emitFile({ type: 'asset', fileName: `embed/forma.v${formaVersion}.js`, source: code });
      this.emitFile({ type: 'asset', fileName: 'embed/forma.js', source: code });
    },
  };
}

interface ScenePage extends ComposedScene { pieceTitle: string; html: string }

/** Where linefield publishes its baked pieces. The export menu reads the same place. */
const LINEFIELD_DOWNLOADS = process.env.VITE_LINEFIELD_DOWNLOADS ?? 'https://classiccottrell.github.io/linefield/downloads/';

/** A linefield piece's baked page, as published now. linefield owns its backgrounds, so
 * the build takes them from its live downloads: change or improve a piece in linefield
 * and the next Forma build (every push, and daily: deploy-gh-pages.yml) carries it.
 * The copy in `app/linefield/` is the fallback for an offline build, or a piece that
 * has been removed or broken upstream; `npm run linefield:refresh` updates those copies.
 * FORMA_LINEFIELD=vendored skips the network. */
async function linefieldBake(piece: string, isBake: (html: string) => boolean): Promise<{ html: string; from: string }> {
  const vendored = resolve(__dirname, 'linefield', `${piece}.html`);
  if (process.env.FORMA_LINEFIELD !== 'vendored') {
    const url = new URL(`${piece}.html`, LINEFIELD_DOWNLOADS).href;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      const html = response.ok ? await response.text() : '';
      if (isBake(html)) return { html, from: url };
      console.warn(`[forma] ${url} is ${response.ok ? 'not a linefield bake' : `HTTP ${response.status}`}; using app/linefield/${piece}.html`);
    } catch (error) {
      console.warn(`[forma] could not fetch ${url} (${(error as Error).message}); using app/linefield/${piece}.html`);
    }
  }
  if (!existsSync(vendored)) throw new Error(`[forma] no linefield bake for "${piece}": not published, and no app/linefield/${piece}.html`);
  const html = readFileSync(vendored, 'utf-8');
  if (!isBake(html)) throw new Error(`[forma] app/linefield/${piece}.html needs a baked page with the shared current`);
  return { html, from: `app/linefield/${piece}.html` };
}

/** Builds the composed showcase scenes as real pages, `scenes/<id>.html`: a linefield
 * piece behind a Forma object, made with the same `composeScene` the export menu uses.
 * The homepage plays them in its hero, and each is a page to link to on its own.
 *
 * Which scenes exist, and which linefield piece and settings each uses, is
 * `composedScenes()` in src/content/composedScenes.ts: add, remove or re-point a scene
 * there and the pages and the homepage follow. The backgrounds themselves come from
 * linefield (see `linefieldBake`). The scene pages link the hosted bundle next to them,
 * so the library build must exist, as for `hostEmbedBundle`.
 *
 * `virtual:forma-scenes` shares a single set of scene data between the homepage
 * and editor. The homepage never has to import Forma or three.js, and exporting
 * the showcase does not rebuild the three recipes on every editor update. */
function composedScenePages(): Plugin {
  const VIRTUAL = 'virtual:forma-scenes';
  let pages: Promise<ScenePage[]> | null = null;
  // Serve the exact pages used by the showcase as a same-origin export
  // fallback. Keep them out of the editor and homepage JavaScript.
  const backgrounds = new Map<string, string>();
  const build = async (): Promise<ScenePage[]> => {
    const dist = (file: string) => import(/* @vite-ignore */ pathToFileURL(resolve(__dirname, '../dist', file)).href);
    const content = await dist('content/index.js');
    const { composeScene, isLinefieldBake, bakeJoinsCurrent } = await dist('runtime/compose.js');
    content.registerAllContent();
    await Promise.all(Object.keys(content.LINEFIELD_PIECES).map(async (slug) => {
      const bake = await linefieldBake(slug, (html) => isLinefieldBake(html) && bakeJoinsCurrent(html));
      console.log(`[forma] ${slug} from ${bake.from}`);
      backgrounds.set(slug, bake.html);
    }));
    return content.composedScenes().map((scene: ComposedScene) => {
      const html = composeScene(backgrounds.get(scene.piece)!, scene.composition, {
        libraryUrl: `../embed/forma.v${formaVersion}.js`,
        assetBase: '../',
        view: scene.view,
        linefield: scene.linefield,
        flowGain: scene.flowGain,
        title: `${scene.name} · Forma`,
      });
      // Without its own icon a scene page asks the site root for one, which 404s on a project site.
      const page = html.replace('</head>', '<link rel="icon" type="image/svg+xml" href="../favicon.svg">\n</head>');
      return { ...scene, pieceTitle: content.LINEFIELD_PIECES[scene.piece].title, html: page };
    });
  };
  const get = () => (pages ??= build());
  return {
    name: 'forma-composed-scenes',
    resolveId(id) {
      return id === VIRTUAL ? `\0${VIRTUAL}` : null;
    },
    async load(id) {
      if (id !== `\0${VIRTUAL}`) return null;
      const meta = (await get()).map(({ html: _html, ...scene }) => scene);
      return `export const scenes = ${JSON.stringify(meta)};`;
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const background = /\/linefield\/([a-z0-9-]+)\.html(\?.*)?$/.exec(req.url ?? '');
        if (background) {
          await get();
          const html = backgrounds.get(background[1]!);
          if (!html) return next();
          res.setHeader('Content-Type', 'text/html');
          return res.end(html);
        }
        const match = /\/scenes\/([a-z0-9-]+)\.html(\?.*)?$/.exec(req.url ?? '');
        const page = match && (await get()).find((scene) => scene.id === match[1]);
        if (!page) return next();
        res.setHeader('Content-Type', 'text/html');
        res.end(page.html);
      });
    },
    async generateBundle() {
      for (const page of await get()) this.emitFile({ type: 'asset', fileName: `scenes/${page.id}.html`, source: page.html });
      for (const [slug, source] of backgrounds) this.emitFile({ type: 'asset', fileName: `linefield/${slug}.html`, source });
    },
  };
}

function compactShader(source: string): string {
  // ContactShadow patches the depth fragment shader by matching its output verbatim.
  if (source.includes('fragCoordZ') || !source.includes('\n') || /\/\*|\\\r?\n/.test(source)) return source;
  if (!/(?:^\s*#|\b(?:void|float|vec[234]|mat[234]|gl_\w+)\b)/m.test(source)) return source;
  const lines = source.split('\n').map((line) => {
    if (line.includes('//')) return line;
    if (line.trimStart().startsWith('#')) return line.trimStart();
    return line.trim().replace(/[ \t]+/g, (space, i, s) => {
      const pair = s[i - 1] + s[i + space.length];
      return /^[\w.]{2}$|^[+*/=!<>%&|^-]{2}$/.test(pair) ? ' ' : '';
    });
  });
  // Keep comments and preprocessor directives on their own lines.
  return lines.reduce((out, line, i) => {
    const previous = lines[i - 1];
    const join = line.length > 0 && /[;{}]$/.test(previous) && ![line, previous].some(s => s.startsWith('#') || s.includes('//'));
    return out + (join ? '' : '\n') + line;
  });
}

function compactShaders(): Plugin {
  return {
    name: 'forma:compact-shaders',
    apply: 'build',
    transform(code, id) {
      // Apply the same whitespace rules to CC WebGL's tagged GLSL. The
      // expressions inside these literals supply other chunks or a number.
      // Keep each include and preprocessor directive on its own line.
      if (/\/dist\/matter\/(?:glsl|materials|FluidPass)\.js$/.test(id)) {
        return code.replace(/(\/\*\s*glsl\s*\*\/\s*`)([^`]*)`/g, (_, tag, glsl: string) =>
          tag + compactShader(glsl.replace(/^[ \t]*\/\/ [^\r\n]*\r?\n/gm, '')) + '`');
      }
      const local = /\/dist\/(?:content\/(?:effects|opticsMaterial)|scene\/(?:ContactShadow|reflections))\.js$/.test(id);
      if (!local && !/\/three\/(?:build\/three\.(?:module|core)|examples\/jsm\/(?:shaders|postprocessing)\/[^/]+)\.js$/.test(id)) return;
      // Three ships shader chunks as string constants and complete shaders as static templates.
      if (id.includes('/three/build/')) {
        for (const node of this.parse(code).body.reverse()) {
          if (node.type !== 'VariableDeclaration') continue;
          for (const { init } of node.declarations.reverse()) {
            if (init?.type !== 'Literal' || typeof init.value !== 'string') continue;
            const text = compactShader(init.value);
            if (text === init.value) continue;
            const { start, end } = init as typeof init & { start: number; end: number };
            code = code.slice(0, start) + JSON.stringify(text) + code.slice(end);
          }
        }
      }
      // Local chunks also include static GLSL assignments and tagged
      // strings. Skip any with substitutions or escape sequences.
      const shader = local
        ? /((?:(?:vertexShader|fragmentShader)\s*:|\/\*\s*glsl\s*\*\/|=)\s*)`([^`\\$]*)`/g
        : /(\b(?:vertexShader|fragmentShader)\s*:\s*(?:\/\*\s*glsl\s*\*\/\s*)?)`([^`\\$]*)`/g;
      return code.replace(shader, (_, key, source) => key + JSON.stringify(compactShader(source)));
    },
  };
}

// Product editor app. Consumes `forma` as a published dependent (file:.. in
// package.json — resolves to ../dist at runtime through the real exports map),
// but dev mode aliases straight to ../src so edits to Forma's content/library
// during this same milestone are visible without a rebuild step each time
// (advisor guidance — file:.. still keeps tests/embed.test.ts's published-consumer
// contract meaningful; this alias is dev-only ergonomics, not a substitute for it).
export default defineConfig({
  // GitHub Pages project sites are served from https://<user>.github.io/<repo>/,
  // so asset URLs need a `/<repo>/` base — Cloudflare Pages/Vercel serve from the
  // domain root and want '/' (the default). Set FORMA_BASE at build time; see
  // app/README.md's deployment section for exact per-host commands.
  base: process.env.FORMA_BASE ?? '/',
  plugins: [hostEmbedBundle(), composedScenePages(), compactShaders()],
  build: {
    minify: 'terser',
    terserOptions: { compress: { passes: 3, inline: false } },
  },
  define: { __FORMA_VERSION__: JSON.stringify(formaVersion) },
  resolve: {
    dedupe: ['three'],
    alias:
      process.env.NODE_ENV === 'development'
        ? [
            { find: 'forma/content', replacement: resolve(__dirname, '../src/content/index.ts') },
            { find: 'forma', replacement: resolve(__dirname, '../src/index.ts') },
          ]
        : [],
  },
  server: {
    fs: {
      allow: [resolve(__dirname, '..')],
    },
  },
});
