// A passive reader for the page current. Give it the exact cursor object
// the host publishes. It never joins, publishes, listens or runs a clock.
// The body and the field remain the two participants in a composed scene.
export function createCurrentWake({ host, current, cursor }) {
  const doc = host.ownerDocument;
  const view = doc.defaultView;
  const motion = view.matchMedia('(prefers-reduced-motion: reduce)');
  const knots = [];
  const flow = [0, 0];
  const life = 0.78;
  let canvas, ctx, ratio, width = 0, height = 0;
  let last = null, disposed = false;

  function clear() {
    if (ctx) ctx.clearRect(0, 0, width, height);
    knots.length = 0;
    last = null;
  }

  function release() {
    if (!canvas) return;
    clear();
    canvas.remove();
    canvas = ctx = null;
    width = height = 0;
  }

  // Positions and sampling distances stay in viewport pixels. Only the
  // transparent drawing surface uses device pixels, capped at three MP.
  function prepare(rect) {
    if (!canvas) {
      canvas = doc.createElement('canvas');
      canvas.dataset.lfWake = 'current';
      canvas.setAttribute('aria-hidden', 'true');
      Object.assign(canvas.style, {
        position: 'absolute', inset: '0', width: '100%', height: '100%',
        zIndex: '2', pointerEvents: 'none',
      });
      ctx = canvas.getContext('2d');
      if (!ctx) { canvas = null; return false; }
      host.append(canvas);
    }
    const scale = Math.min(view.devicePixelRatio || 1, 2, Math.sqrt(3000000 / (rect.width * rect.height)));
    if (rect.width !== width || rect.height !== height || ratio !== scale) {
      clear();
      width = rect.width;
      height = rect.height;
      ratio = scale;
      canvas.width = Math.max(1, Math.floor(width * scale));
      canvas.height = Math.max(1, Math.floor(height * scale));
      ctx.scale(canvas.width / width, canvas.height / height);
      ctx.lineCap = 'round';
    }
    return true;
  }

  function seed(x, y, reach) {
    const dx = last ? x - last.x : 0, dy = last ? y - last.y : 0;
    const d = Math.hypot(dx, dy);
    if (last && d < 2.5) return;
    // Never draw a joining line across a page after leaving or jumping.
    if (!last || d > Math.max(120, reach * 1.5)) knots.length = 0;
    const nx = -dy / (d || 1), ny = dx / (d || 1);
    if (knots.length === 1) Object.assign(knots[0], { nx, ny });
    knots.push({ x, y, nx, ny, age: 0 });
    if (knots.length > 42) knots.shift();
    last = { x, y };
  }

  // Advect the existing marks, leaving the fresh tip under the pointer.
  // Even an outsize flow sample travels at most 72 CSS px in one second.
  function drift(dt, rect, reach, amount) {
    const t = current.now();
    const gain = Math.min(72, reach * 0.55 * amount) * dt;
    for (const k of knots) {
      k.age += dt;
      flow[0] = flow[1] = 0;
      current.field.sample(k.x + rect.left, k.y + rect.top, t, flow);
      const n = Math.hypot(flow[0], flow[1]);
      if (!Number.isFinite(n)) continue;
      const d = gain / Math.max(n, 1);
      k.x += flow[0] * d;
      k.y += flow[1] * d;
    }
  }

  function draw(reach, amount) {
    ctx.clearRect(0, 0, width, height);
    const palette = current.palette;
    const dark = palette?.dark !== false;
    // Echo a coloured palette. On monochrome paper a mint rim keeps the
    // wake separate from the white lines it crosses.
    const colour = stop => {
      if (!stop || Math.max(...stop) - Math.min(...stop) < 18) return dark ? '#91e6be' : '#175541';
      return 'rgb(' + stop.map(v => Math.round(0.28 * (dark ? 255 : 0) + 0.72 * v)).join(',') + ')';
    };
    const near = colour(palette?.a), far = colour(palette?.b);
    const tail = knots[knots.length - 1];
    if (!tail) return;
    // Separate the sides of each swept line as it ages. The centre fades
    // first, then the pair of narrow crests peel away into the field.
    const spread = Math.min(23, reach * 0.12) * Math.sqrt(amount);
    for (const side of [-1, 0, 1]) {
      const ink = side ? side > 0 ? far : near : dark ? '#effff7' : '#082519';
      let a, b, x, y;
      for (let i = 0; i < knots.length; i++) {
        const k = knots[i], u = k.age / life;
        const offset = side * spread * Math.sin(u * 1.75);
        const px = k.x + k.nx * offset, py = k.y + k.ny * offset;
        if (i) {
          const alpha = Math.min(1, amount * (side ? 1.25 : 1.5)) * (1 - u) ** (side ? 1.1 : 1.55);
          const weight = (0.85 + amount * (side ? 0.9 : 1.4)) * (1 - u * 0.45);
          ctx.beginPath();
          ctx.moveTo(a, b);
          a = i === knots.length - 1 ? px : (x + px) / 2;
          b = i === knots.length - 1 ? py : (y + py) / 2;
          ctx.quadraticCurveTo(x, y, a, b);
          ctx.globalAlpha = alpha * 0.6;
          ctx.lineWidth = weight + 2;
          ctx.strokeStyle = dark ? '#0a1412' : '#fcfbf6';
          ctx.stroke();
          ctx.globalAlpha = alpha;
          ctx.lineWidth = weight;
          ctx.strokeStyle = ink;
          ctx.stroke();
        } else { a = px; b = py; }
        x = px; y = py;
      }
    }
    if (knots.length === 1 || tail.age > 0.1) {
      const fade = 1 - tail.age / life;
      ctx.strokeStyle = far;
      ctx.lineWidth = 1;
      ctx.globalAlpha = Math.min(1, amount * 0.6) * fade * fade;
      ctx.beginPath();
      ctx.arc(tail.x, tail.y, 2 + spread * (1 - fade), 0, 2 * Math.PI);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  return {
    step(seconds) {
      if (disposed) return;
      if (current.version !== 1 || current.cursor !== cursor || cursor?.mode !== 'wake' ||
          !current.body || !current.field || !(cursor.strength > 0) || !(cursor.reach > 0) ||
          motion.matches || doc.hidden) {
        release();
        return;
      }
      const p = current.pointer;
      if (!p.active && !knots.length) { last = null; return; }
      const rect = host.getBoundingClientRect();
      if (!rect.width || !rect.height) { release(); return; }
      const x = p.x - rect.left, y = p.y - rect.top;
      const inside = p.active && x >= 0 && x < rect.width && y >= 0 && y < rect.height;
      if (!inside) last = null;
      if (!knots.length && (!inside || (last && Math.hypot(last.x - x, last.y - y) < 2.5))) return;
      if (!prepare(rect)) return;
      const dt = Math.max(0, Math.min(0.1, seconds || 0));
      const reach = Math.min(220, cursor.reach), amount = Math.min(1.5, cursor.strength);
      while (knots.length && knots[0].age + dt >= life) knots.shift();
      if (knots.length) drift(dt, rect, reach, amount);
      if (inside) seed(x, y, reach);
      draw(reach, amount);
    },
    reset: release,
    destroy() { disposed = true; release(); },
  };
}
