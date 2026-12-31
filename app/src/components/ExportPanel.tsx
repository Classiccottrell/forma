import { useRef, useState } from 'react';
import { bakeJoinsCurrent, isLinefieldBake, composeScene, deserializeComposition, environmentRegistry, textureRegistry, exportPNG, generateEmbedCode, generateStandaloneHtml, serializeComposition, type Composition, type EmbedOptions, type FormaScene } from 'forma';
import { scenes } from 'virtual:forma-scenes';
import { LINEFIELD_PIECES, type ComposedScene, type LinefieldPiece } from 'forma/content';
import type { PresentationState } from './Viewport';
import { currentView, sceneLink } from '../sceneLink';
import { BASE_URL, EDITOR_PATH } from '../base';
import { download } from '../download';

export interface ExportPanelProps {
  scene: FormaScene | null;
  composition: Composition;
  presentation: PresentationState;
  /** Auto-spin as degrees per second (0 off). */
  spin: number;
  onImportComposition(composition: Composition): void;
}

const MAX_IMPORT_BYTES = 1024 * 1024;
const HEIGHTS = [['480px', '480 px'], ['640px', '640 px'], ['100vh', 'Full screen']] as const;
const SCALES = [[1, '1×'], [2, '2×'], [4, '4×']] as const;
/** The editor's Gradient backdrop, reproduced behind a transparent embed. */
const GRADIENT_BACKDROP = 'linear-gradient(180deg,#202634,#7b7088 58%,#d49a7f)';

/** Where the hosted bundle and assets live: next to this app, wherever it is deployed. */
function hosted(): Pick<EmbedOptions, 'libraryUrl' | 'assetBase'> {
  return {
    libraryUrl: new URL(`embed/forma.v${__FORMA_VERSION__}.js`, document.baseURI).href,
    assetBase: new URL('./', document.baseURI).href,
  };
}

/** Where linefield's baked pieces are published. A composed scene is built on one. */
const LINEFIELD_DOWNLOADS = (import.meta.env.VITE_LINEFIELD_DOWNLOADS as string | undefined) ?? 'https://classiccottrell.github.io/linefield/downloads/';
const PIECES = Object.entries(LINEFIELD_PIECES).map(([key, info]) => [key as LinefieldPiece, info.title] as const);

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

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function ExportChoices<T extends string | number>({ label, options, value, select }: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T;
  select(value: NoInfer<T>): void;
}) {
  return (
    <div className="filter-tabs" role="radiogroup" aria-label={label}>
      {options.map(([id, text]) => (
        <label key={id}>
          <input type="radio" name={label} value={id} checked={id === value} onChange={() => select(id)} />
          {text}
        </label>
      ))}
    </div>
  );
}

/** Export: embed code (hosted bundle), a standalone HTML page (bundle inlined), PNG at
 * 1×/2×/4×, a link to the exact scene, and composition JSON in and out. */
export function ExportPanel({ scene, composition, presentation, spin, onImportComposition }: ExportPanelProps) {
  const [height, setHeight] = useState<(typeof HEIGHTS)[number][0]>('480px');
  const [width, setWidth] = useState(1024);
  const [pngHeight, setPngHeight] = useState(1024);
  const [scale, setScale] = useState<(typeof SCALES)[number][0]>(2);
  const [transparent, setTransparent] = useState(true);
  const [status, setStatus] = useState<{ text: string; error?: boolean; paired?: boolean } | null>(null);
  const [output, setOutput] = useState('');
  const [piece, setPiece] = useState<LinefieldPiece>('flow-field');
  const importInputRef = useRef<HTMLInputElement>(null);
  const maxSide = scene?.renderer.capabilities.maxTextureSize ?? 4096;

  const embedOptions = (): EmbedOptions => ({
    ...hosted(),
    view: currentView(scene, presentation, spin),
    height,
  });
  const background = presentation.backdrop === 'gradient' ? GRADIENT_BACKDROP : undefined;
  const embedCode = () => {
    const code = generateEmbedCode(composition, embedOptions());
    return background ? code.replace('height:', `background:${GRADIENT_BACKDROP};height:`) : code;
  };

  /** Build the page once for preview or download. A pairing uses either
   * the current work on the selected field, or a complete showcase scene. */
  async function exportPage(action: 'Preview' | 'Download', pair?: 'editor' | ComposedScene) {
    const notify = (text: string, error = false) => setStatus({ text, error, paired: !!pair });
    // Must happen inside the click, before any fetch, to avoid popup blockers.
    const tab = action === 'Preview' ? window.open('', '_blank') : null;
    if (!tab && action === 'Preview') {
      notify('Allow pop-ups to preview, or use Download HTML.', true);
      return;
    }
    notify('Building the page…');
    try {
      const show = pair === 'editor' ? undefined : pair;
      const slug = show?.piece ?? piece;
      const spot = LINEFIELD_PIECES[slug];
      const options = embedOptions();
      // A fully inlined page should be portable between hosts. Keep a base
      // only for the files the runtime can still ask the server to supply.
      const object = show?.composition ?? composition;
      if (!environmentRegistry.require(object.environmentId).hdrPath && !textureRegistry.require(object.textureId ?? 'none').pack) {
        delete options.assetBase;
      }
      const [bake, inlineLibrary] = await Promise.all([
        pair && loadBackground(slug),
        fetch(options.libraryUrl!).then((r) => {
          if (!r.ok) throw new Error(`Could not load the embed bundle (${r.status}).`);
          return r.text();
        }),
      ]);
      let html;
      if (bake) {
        html = composeScene(bake.html, object, {
          ...options, inlineLibrary,
          view: show?.view ?? { ...options.view, anchor: spot.anchor, fill: spot.fill },
          linefield: show?.linefield,
          flowGain: show?.flowGain ?? spot.flowGain,
          title: show?.name ?? `Forma on ${spot.title}`,
        });
      } else {
        html = generateStandaloneHtml(composition, { ...options, inlineLibrary, height: '100vh', title: 'Forma scene' });
        if (background) html = html.replace('height:100vh', `background:${background};height:100vh`);
      }
      const blob = new Blob([html], { type: 'text/html' });
      const note = bake?.snapshot ? ' Used the drawing saved with this version of Forma.' : '';
      if (tab) {
        const url = URL.createObjectURL(blob);
        tab.location.href = url;
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        notify('Preview opened in a new tab.' + note);
      } else {
        const name = (show?.id ?? (bake ? `forma-on-${slug}` : 'forma-scene')) + '.html';
        download(blob, name);
        notify(`Downloaded ${name}.${bake ? ' Both layers are in one file.' : ''}${note}`);
      }
    } catch (err) {
      tab?.close();
      notify(`${action} failed. ${(err as Error).message}`, true);
    }
  }

  async function handleCopyCode() {
    const code = embedCode();
    setOutput(code);
    setStatus({ text: (await copy(code)) ? 'Embed code copied. Paste it into any page.' : 'Embed code below. Select it and copy.' });
  }

  async function handleCopyLink() {
    const editorUrl = new URL(EDITOR_PATH, window.location.origin).href;
    const link = sceneLink(editorUrl, composition, currentView(scene, presentation, spin));
    setOutput(link);
    setStatus({ text: (await copy(link)) ? 'Scene link copied. It opens this exact scene in the editor.' : 'Scene link below. Select it and copy.' });
  }

  async function handleExportPNG() {
    if (!scene) return;
    const w = Math.min(maxSide, Math.round(width * scale));
    const h = Math.min(maxSide, Math.round(pngHeight * scale));
    setStatus({ text: 'Rendering…' });
    try {
      // The live getter resolves framing after the exporter removes the camera move.
      const blob = await exportPNG(scene, { width: w, height: h, transparentBackground: transparent });
      download(blob, `forma-${w}x${h}.png`);
      setStatus({ text: `Exported a ${w}×${h} PNG${w < width * scale || h < pngHeight * scale ? ` (capped at ${maxSide} px, this device's limit)` : ''}.` });
    } catch (err) {
      setStatus({ text: `Export failed: ${(err as Error).message}`, error: true });
    } finally {
      // Resizing the drawing buffer clears it. A paused editor still needs
      // one frame after export to show its restored preview.
      scene.render();
    }
  }

  async function handleImportChange(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      setStatus({ text: 'Import failed: the file must be 1 MB or smaller.', error: true });
      return;
    }
    try {
      onImportComposition(deserializeComposition(await file.text()));
      setStatus({ text: `Imported ${file.name}.` });
    } catch (err) {
      setStatus({ text: `Import failed: ${(err as Error).message}`, error: true });
    }
  }

  const message = status && <div className={`status-message ${status.error ? '' : 'success'}`} data-kind={status.error ? 'error' : 'success'} role={status.error ? 'alert' : 'status'} aria-live="polite">{status.text}</div>;
  return (
    <div className="export-panel">
      <div className="export-group" role="group" aria-labelledby="export-embed-title">
        <div className="export-group-title" id="export-embed-title">Embed on a site</div>
        <ExportChoices label="Embed height" options={HEIGHTS} value={height} select={setHeight} />
        <div className="export-buttons">
          <button type="button" className="btn primary" onClick={handleCopyCode} data-testid="copy-code-btn">Copy code</button>
          <button type="button" className="btn" onClick={() => exportPage('Download')} data-testid="download-html-btn">Download HTML</button>
          <button type="button" className="btn" onClick={() => exportPage('Preview')} data-testid="preview-embed-btn">Preview</button>
        </div>
        <p className="field-help">Keeps the camera, backdrop, spin and shadow. Playback pauses offscreen.</p>
      </div>

      <div className="export-group" role="group" aria-labelledby="export-composed-title">
        <div className="export-group-title" id="export-composed-title">On a linefield background</div>
        <ExportChoices label="linefield piece" options={PIECES} value={piece} select={setPiece} />
        <div className="export-buttons">
          <button type="button" className="btn primary" onClick={() => exportPage('Download', 'editor')} data-testid="composed-download-btn">Download HTML</button>
          <button type="button" className="btn" onClick={() => exportPage('Preview', 'editor')} data-testid="composed-preview-btn">Preview</button>
        </div>
        <p className="field-help">With Matter on, particles follow the drawing. Choose Wake to leave a trail. Space pauses both layers.</p>
        <div className="export-group-title" id="showcase-title">Try a finished scene</div>
        <div className="paired-scenes" role="group" aria-labelledby="showcase-title">
          {scenes.map((s) => (
            <div key={s.id} className="paired-scene">
              <button type="button" className="paired-preview" title={s.blurb} onClick={() => exportPage('Preview', s)} data-testid={`composed-scene-${s.id}`}>
                <img src={`${BASE_URL}home/scene-${s.id}.jpg`} width="64" height="46" loading="lazy" alt="" />
                <span>{s.name}<small>{s.pieceTitle} · {s.composition.matter?.cursor}</small><span className="sr-only">Preview in a new tab</span></span>
              </button>
              <button type="button" className="paired-save" aria-label={`Download ${s.name} HTML`} title="Download HTML" data-testid={`save-scene-${s.id}`} onClick={() => exportPage('Download', s)}>
                <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" />
                </svg>
              </button>
            </div>
          ))}
        </div>
        {status?.paired && message}
      </div>

      <div className="export-group" role="group" aria-labelledby="export-image-title">
        <div className="export-group-title" id="export-image-title">Image</div>
        <div className="export-row">
          <label className="sr-only" htmlFor="export-width">Export width</label>
          <input id="export-width" type="number" aria-label="Export width" value={width} min={64} max={4096} onChange={(e) => setWidth(Number(e.target.value))} data-testid="export-width" />
          <span className="export-by" aria-hidden="true">by</span>
          <label className="sr-only" htmlFor="export-height">Export height</label>
          <input id="export-height" type="number" aria-label="Export height" value={pngHeight} min={64} max={4096} onChange={(e) => setPngHeight(Number(e.target.value))} data-testid="export-height" />
        </div>
        <ExportChoices label="PNG scale" options={SCALES} value={scale} select={setScale} />
        <label className="export-check">
          <input type="checkbox" checked={transparent} onChange={(e) => setTransparent(e.target.checked)} /> Transparent background
        </label>
        <button type="button" className="btn primary" onClick={handleExportPNG} disabled={!scene} data-testid="export-png-btn">
          Export PNG · {Math.min(maxSide, width * scale)}×{Math.min(maxSide, pngHeight * scale)}
        </button>
      </div>

      <div className="export-group" role="group" aria-labelledby="export-share-title">
        <div className="export-group-title" id="export-share-title">Share and save</div>
        <div className="export-buttons">
          <button type="button" className="btn" onClick={handleCopyLink} data-testid="copy-link-btn">Copy scene link</button>
          <button type="button" className="btn" onClick={() => download(new Blob([JSON.stringify(JSON.parse(serializeComposition(composition)), null, 2)], { type: 'application/json' }), 'forma-scene.json')} data-testid="save-json-btn">Save JSON</button>
          <button type="button" className="btn" onClick={() => importInputRef.current?.click()}>Import JSON</button>
        </div>
        <input id="import-composition" ref={importInputRef} hidden type="file" accept="application/json,.json" onChange={handleImportChange} data-testid="import-composition" />
      </div>

      {!status?.paired && message}
      {output && <textarea className="copy-output" readOnly value={output} aria-label="Export output" data-testid="embed-output" onFocus={(e) => e.currentTarget.select()} />}
    </div>
  );
}
