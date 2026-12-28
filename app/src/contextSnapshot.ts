import type { FormaScene } from 'forma';
import type { PresentationState } from './components/Viewport';

/** Capture the WebGL buffer before yielding to the browser, which can clear it
 * after compositing. Scene.render keeps the current camera and motion state. */
export async function contextSnapshot(
  scene: FormaScene,
  host: HTMLElement,
  backdrop: PresentationState['backdrop'],
): Promise<Blob> {
  if (scene.contextLost) throw new Error('The preview renderer is recovering.');
  const source = scene.renderer.domElement;
  const frame = host.getBoundingClientRect();
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext('2d');
  if (!ctx || !frame.width || !frame.height) throw new Error('The preview has no image to save.');

  // Draw the editable copy in CSS pixels using the browser's actual line breaks.
  ctx.scale(canvas.width / frame.width, canvas.height / frame.height);
  const foreground = host.nextElementSibling;
  for (const block of foreground?.children ?? []) {
    if (!(block instanceof HTMLElement) || !block.getClientRects().length) continue;
    drawBlock(ctx, frame, block);
  }

  ctx.globalCompositeOperation = 'destination-over';
  // At rest, like PNG export: no camera move or presence motion in the saved preview.
  const atRest = (scene.scene.userData.formaAtRest as (<T>(fn: () => T) => T) | undefined) ?? ((fn) => fn());
  atRest(() => {
    scene.render();
    ctx.drawImage(source, 0, 0, frame.width, frame.height);
  });
  scene.render(); // the live pose again, before the browser can show the resting one
  await drawBackdrop(ctx, host, backdrop, frame.width, frame.height);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('The preview could not be encoded.'));
    }, 'image/png');
  });
}

function drawBlock(ctx: CanvasRenderingContext2D, frame: DOMRect, block: HTMLElement): void {
  const style = getComputedStyle(block);
  ctx.fillStyle = style.color;
  ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  ctx.textBaseline = 'alphabetic';
  if ('letterSpacing' in ctx) ctx.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
  const border = parseFloat(style.borderTopWidth);
  if (border > 0) {
    const bounds = block.getBoundingClientRect();
    ctx.fillStyle = style.borderTopColor;
    ctx.fillRect(bounds.left - frame.left, bounds.top - frame.top, bounds.width, border);
    ctx.fillStyle = style.color;
  }

  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const ascent = ctx.measureText('Mg').fontBoundingBoxAscent;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    let offset = 0;
    let line = '';
    let bounds: DOMRect | undefined;
    function paintLine() {
      if (!bounds) return;
      const value = style.textTransform === 'uppercase' ? line.toLocaleUpperCase() : line;
      ctx.fillText(value, bounds.left - frame.left, bounds.top - frame.top + ascent);
    }
    for (const char of node.textContent ?? '') {
      range.setStart(node, offset);
      offset += char.length;
      range.setEnd(node, offset);
      const rect = range.getBoundingClientRect();
      if (!rect.height) continue;
      if (bounds && Math.abs(rect.top - bounds.top) > 1) {
        paintLine();
        bounds = undefined;
        line = '';
      }
      bounds ??= rect;
      line += char;
    }
    paintLine();
  }
}

async function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  host: HTMLElement,
  backdrop: PresentationState['backdrop'],
  width: number,
  height: number,
): Promise<void> {
  // The checkerboard represents transparency and is kept out of the saved PNG.
  if (backdrop === 'transparent') return;
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  if (backdrop === 'gradient') {
    gradient.addColorStop(0, '#202634');
    gradient.addColorStop(0.58, '#7b7088');
    gradient.addColorStop(1, '#d49a7f');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    return;
  }

  const style = getComputedStyle(host);
  gradient.addColorStop(0, 'rgba(8, 10, 24, 0.2)');
  gradient.addColorStop(1, 'rgba(8, 7, 16, 0.62)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  const url = style.getPropertyValue('--forma-sky-url').trim().match(/^url\(["']?(.*?)["']?\)$/)?.[1];
  if (url) {
    const sky = new Image();
    sky.src = url;
    try {
      await sky.decode();
      const scale = Math.max(width / sky.width, height / sky.height);
      const w = sky.width * scale;
      const h = sky.height * scale;
      ctx.drawImage(sky, (width - w) / 2, (height - h) / 2, w, h);
    } catch { /* Match the editor's solid fallback when the sky image is unavailable. */ }
  }
  ctx.fillStyle = style.backgroundColor;
  ctx.fillRect(0, 0, width, height);
}
