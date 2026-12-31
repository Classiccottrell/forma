import { bakeJoinsCurrent, composeScene, environmentRegistry, generateStandaloneHtml, isLinefieldBake, textureRegistry, type Composition, type EmbedOptions } from 'forma';
import { LINEFIELD_PIECES, type ComposedScene, type LinefieldPiece } from 'forma/content';
import { BASE_URL } from './base';

/** Where linefield's baked pieces are published. A composed scene is built on one. */
const LINEFIELD_DOWNLOADS = (import.meta.env.VITE_LINEFIELD_DOWNLOADS as string | undefined) ?? 'https://classiccottrell.github.io/linefield/downloads/';

// Prefer the published drawing. If it is unavailable, use the exact
// background that was packaged with the live showcase on this site.
async function loadBackground(slug: LinefieldPiece) {
  const load = async (url: URL, signal?: AbortSignal) => {
    const response = await fetch(url, { signal });
    const html = response.ok ? await response.text() : '';
    if (!isLinefieldBake(html) || !bakeJoinsCurrent(html)) throw new Error(`Could not load ${LINEFIELD_PIECES[slug].title}. Try again later.`);
    return html;
  };
  try {
    return { html: await load(new URL(`${slug}.html`, LINEFIELD_DOWNLOADS), AbortSignal.timeout(4000)), snapshot: false };
  } catch {
    const url = new URL(`${BASE_URL}linefield/${slug}.html`, document.baseURI);
    return { html: await load(url), snapshot: true };
  }
}

async function readAsset(path: string, base: string) {
  const failed = new Error(`Could not load ${path}. Try again.`);
  let blob: Blob;
  try {
    const response = await fetch(new URL(path, base), { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw failed;
    blob = await response.blob();
  } catch {
    throw failed;
  }
  // Static hosts may serve their HTML shell with HTTP 200 for a missing file.
  const hdr = path.endsWith('.hdr');
  const bytes = new Uint8Array(await blob.slice(0, 10).arrayBuffer());
  const valid = hdr ? new TextDecoder().decode(bytes).startsWith('#?RADIANCE') : bytes[0] === 255 && bytes[1] === 216;
  if (!valid) throw failed;
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(failed);
    reader.readAsDataURL(blob.slice(0, blob.size, hdr ? 'application/octet-stream' : 'image/jpeg'));
  });
}

// Import only the files registered for this look. An ordinary Studio
// composition has no external assets to include.
async function sceneAssets(object: Composition, base: string) {
  const { hdrPath } = environmentRegistry.require(object.environmentId);
  const { pack } = textureRegistry.require(object.textureId ?? 'none');
  const paths = hdrPath ? [`environments/${hdrPath}`] : [];
  if (pack) {
    for (const map of [pack.color, pack.normal, pack.roughness]) {
      if (map) paths.push(`textures/${map}`);
    }
  }
  if (!paths.length) return;
  return Object.fromEntries(await Promise.all(paths.map(async (path) => [path, await readAsset(path, base)] as const)));
}

async function loadLibrary(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  const source = await response.text();
  if (!response.ok || !source.trim() || /^\s*</.test(source)) throw new Error('Could not load the Forma player. Try again.');
  return source;
}

type PageEmbed = Required<Pick<EmbedOptions, 'assetBase' | 'libraryUrl'>> & Pick<EmbedOptions, 'view'>;

export async function buildPage(
  composition: Composition, embed: PageEmbed, piece: LinefieldPiece,
  background?: string, pair?: 'editor' | ComposedScene,
) {
  const show = pair === 'editor' ? undefined : pair;
  const slug = show?.piece ?? piece;
  const spot = LINEFIELD_PIECES[slug];
  const object = show?.composition ?? composition;
  const [bake, inlineLibrary, inlineAssets] = await Promise.all([
    pair && loadBackground(slug),
    loadLibrary(embed.libraryUrl),
    sceneAssets(object, embed.assetBase),
  ]);
  const options = { inlineLibrary, inlineAssets, view: embed.view };
  if (bake) {
    const html = composeScene(bake.html, object, {
      ...options,
      view: show?.view ?? { ...embed.view, anchor: spot.anchor, fill: spot.fill },
      linefield: show?.linefield,
      flowGain: show?.flowGain ?? spot.flowGain,
      title: show?.name ?? `Forma on ${spot.title}`,
    });
    return { html, name: `${show?.id ?? `forma-on-${slug}`}.html`, snapshot: bake.snapshot };
  }
  let html = generateStandaloneHtml(object, { ...options, title: 'Forma scene' });
  if (background) html = html.replace('height:100vh', `background:${background};height:100vh`);
  return { html, name: 'forma-scene.html', snapshot: false };
}
