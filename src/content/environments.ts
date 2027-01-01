import * as THREE from 'three';
import { seededRandom } from 'cc-webgl/matter';
import { defineEnvironment, environmentRegistry } from '../registry/instances.js';
import type { EnvironmentCreateContext, EnvironmentHandle } from '../types.js';

// Each environment configures the background and lights. Softbox also uses
// a local HDR map for reflections.

interface LightHandle extends EnvironmentHandle {
  lights: THREE.Light[];
  baseIntensities: number[];
  baseColors: THREE.Color[];
}

const LIGHTING_SCHEMA = {
  lightingMode: { kind: 'enum', options: ['environment', 'directional'] as const, default: 'environment', rebuild: false },
  environmentStrength: { kind: 'number', min: 0, max: 2, step: 0.01, default: 1, rebuild: false },
  environmentRotation: { kind: 'number', min: -180, max: 180, step: 1, default: 0, rebuild: false },
  lightIntensity: { kind: 'number', min: 0, max: 2, step: 0.01, default: 1, rebuild: false },
  lightColor: { kind: 'color', default: '#ffffff', rebuild: false },
  lightX: { kind: 'number', min: -1, max: 1, step: 0.01, default: 0.45, rebuild: false },
  lightY: { kind: 'number', min: 0, max: 1, step: 0.01, default: 0.65, rebuild: false },
} as const;

const DEFAULT_LIGHTING = { lightingMode: 'environment', environmentStrength: 1, environmentRotation: 0, lightIntensity: 1, lightColor: '#ffffff', lightX: 0.45, lightY: 0.65 } as const;

/** Scales and tints each light from the values it was created with, before
 * applying the first set of parameters. Tinting
 * multiplies rather than replaces, so a theme's coloured lights keep their hue
 * under the default white `lightColor`. The last light is the optional
 * directional lamp — every environment ends its list with `createDirectional`. */
function updateLighting(handle: EnvironmentHandle, params: typeof DEFAULT_LIGHTING): void {
  const lights = handle as LightHandle;
  const tint = new THREE.Color(params.lightColor);
  lights.lights.forEach((light, index) => {
    light.intensity = lights.baseIntensities[index]! * params.lightIntensity;
    light.color.copy(lights.baseColors[index]!).multiply(tint);
  });
  const directional = lights.lights[lights.lights.length - 1];
  if (directional instanceof THREE.DirectionalLight) {
    directional.visible = String(params.lightingMode) === 'directional';
    directional.position.set(params.lightX * 2, params.lightY * 2, 2.4);
  }
}

const LIGHTING = {
  parameterSchema: LIGHTING_SCHEMA,
  defaultParameters: DEFAULT_LIGHTING,
  update: updateLighting,
};

function createDirectional(ctx: EnvironmentCreateContext, params: typeof DEFAULT_LIGHTING): THREE.DirectionalLight {
  // White here; `updateLighting` applies the `lightColor` tint.
  const light = new THREE.DirectionalLight(0xffffff, 1.25);
  light.visible = String(params.lightingMode) === 'directional';
  light.position.set(params.lightX * 2, params.lightY * 2, 2.4);
  ctx.scene.add(light);
  return light;
}

// Use one list for edits and teardown so optional lamps cannot leak into
// the next room, even if a user switches away while a lamp is enabled.
function lightRig(ctx: EnvironmentCreateContext, lights: THREE.Light[], floor?: EnvironmentHandle['floor']): LightHandle {
  let disposed = false;
  return {
    lights,
    floor,
    baseIntensities: lights.map(light => light.intensity),
    baseColors: lights.map(light => light.color.clone()),
    dispose() {
      if (disposed) return;
      disposed = true;
      ctx.scene.remove(...lights);
      ctx.scene.background = null;
    },
  };
}

function makeThemeGradient(top: [number, number, number], bottom: [number, number, number]): THREE.DataTexture {
  const height = 32;
  const data = new Uint8Array(height * 4);
  for (let y = 0; y < height; y++) {
    const t = y / (height - 1);
    const i = y * 4;
    data[i] = Math.round(top[0] + (bottom[0] - top[0]) * t);
    data[i + 1] = Math.round(top[1] + (bottom[1] - top[1]) * t);
    data[i + 2] = Math.round(top[2] + (bottom[2] - top[2]) * t);
    data[i + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, 1, height, THREE.RGBAFormat);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.userData.themeGradient = true;
  texture.needsUpdate = true;
  return texture;
}

function createTheme(ctx: EnvironmentCreateContext, params: typeof DEFAULT_LIGHTING, background: THREE.Color | THREE.DataTexture, ambientColor: number, keyColor: number): LightHandle {
  if (background instanceof THREE.DataTexture) ctx.registry.track(background);
  ctx.scene.background = background;
  const ambient = new THREE.AmbientLight(ambientColor, 0.45);
  const key = new THREE.DirectionalLight(keyColor, 1.1);
  key.position.set(0.5, 0.7, 1);
  const directional = createDirectional(ctx, params);
  ctx.scene.add(ambient, key);
  return lightRig(ctx, [ambient, key, directional]);
}

// Glass needs an edge behind it to bend. Studio has a slanted flag, Softbox
// a broad lit window and a dark return above a seamless floor.
function lightSweep(ctx: EnvironmentCreateContext, softbox = false): void {
  const haze = (x: number) => Math.exp(-x * x);
  const rise = (x: number) => 1 / (1 + Math.exp(-x));
  const width = 512, height = 256;
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = x / width, v = y / height;
      if (softbox) {
        const window = 99 * rise((0.43 - u) * 98) + 60 * rise((u - 0.676) * 38);
        const wall = window - 41 - 41 * haze((u - 0.58) / 0.155);
        const level = 145 + 52 * haze((v - 0.3) / 0.26) + 19 * haze((u - 0.45) / 0.45)
          + rise((v - 0.42) * 35) * wall;
        const i = 4 * (y * width + x);
        pixels[i] = level * 0.956;
        pixels[i + 1] = level * 0.998;
        pixels[i + 2] = Math.min(255, level * 1.057);
        pixels[i + 3] = 255;
        continue;
      }
      const pool = Math.exp(-3.5 * ((u - 0.58) ** 2 + (v - 0.36) ** 2));
      const ground = Math.exp(-((v - 0.29) ** 2) / 0.036);
      const offset = u - 0.472 - (v - 0.5) * 0.35;
      const falloff = Math.exp(-(((v - 0.48) / 0.36) ** 4));
      const flag = Math.exp(-((offset / 0.016) ** 4))
        + 0.45 * Math.exp(-(((offset + 0.048) / 0.006) ** 4));
      const feather = Math.exp(-(((offset - 0.07) / 0.11) ** 2));
      const sweep = 48 + 112 * pool + 47 * ground - 60 * flag * falloff + 23 * feather;
      // A neutral floor with a cooler return at the top of the sweep.
      const cool = Math.min(1, 0.45 + v * 0.6);
      const i = 4 * (y * width + x);
      pixels[i] = sweep * (1.025 - 0.095 * cool);
      pixels[i + 1] = sweep * (1.01 - 0.014 * cool);
      pixels[i + 2] = sweep * (0.982 + 0.105 * cool);
      pixels[i + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(pixels, width, height);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  texture.userData.studioSweep = true;
  ctx.registry.track(texture);
  ctx.scene.background = texture;
}

const studio = defineEnvironment({
  id: 'studio',
  label: 'Studio',
  category: 'lighting',

  ...LIGHTING,
  create(params, ctx) {
    lightSweep(ctx);
    const ambient = new THREE.AmbientLight(0xffffff, 0.5);
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.1);
    keyLight.position.set(0.4, 0.6, 1);
    const fillLight = new THREE.DirectionalLight(0xffffff, 0.4);
    fillLight.position.set(-0.6, 0.2, -0.4);
    const directional = createDirectional(ctx, params);
    ctx.scene.add(ambient, keyLight, fillLight);
    return lightRig(ctx, [ambient, keyLight, fillLight, directional]);
  },
});

const gradientSky = defineEnvironment({
  id: 'gradient-sky',
  label: 'Gradient Sky',
  category: 'backdrop',
  ...LIGHTING,
  create(params, ctx) {
    const texture = makeThemeGradient([0x1c, 0x1f, 0x2b], [0x6a, 0x63, 0xff]);
    ctx.registry.track(texture);
    ctx.scene.background = texture;
    const ambient = new THREE.AmbientLight(0xffffff, 0.8);
    const directional = createDirectional(ctx, params);
    ctx.scene.add(ambient);
    return lightRig(ctx, [ambient, directional]);
  },
});

const neonRoom = defineEnvironment({
  id: 'neon-room',
  label: 'Neon Room',
  category: 'backdrop',
  ...LIGHTING,
  create(params, ctx) {
    const texture = makeThemeGradient([0xff, 0x2a, 0xc8], [0x1a, 0xe8, 0xff]);
    ctx.registry.track(texture);
    ctx.scene.background = texture;
    const ambient = new THREE.AmbientLight(0xffffff, 0.25);
    const magenta = new THREE.PointLight(0xff2ac8, 6, 8);
    magenta.position.set(-1.2, 0.6, 1.2);
    const cyan = new THREE.PointLight(0x1ae8ff, 6, 8);
    cyan.position.set(1.2, -0.4, 1.4);
    const directional = createDirectional(ctx, params);
    ctx.scene.add(ambient, magenta, cyan);
    return lightRig(ctx, [ambient, magenta, cyan, directional]);
  },
});

const sunset = defineEnvironment({
  id: 'sunset',
  label: 'Sunset',
  category: 'backdrop',
  ...LIGHTING,
  create(params, ctx) {
    const texture = makeThemeGradient([0x2b, 0x1a, 0x3f], [0xff, 0x8a, 0x3d]);
    ctx.registry.track(texture);
    ctx.scene.background = texture;
    const ambient = new THREE.AmbientLight(0xffffff, 0.5);
    const key = new THREE.DirectionalLight(0xffb066, 1.3);
    key.position.set(0.6, 0.3, 0.8);
    const directional = createDirectional(ctx, params);
    ctx.scene.add(ambient, key);
    return lightRig(ctx, [ambient, key, directional]);
  },
});

// A black shadow has no contrast on a black backdrop. Light a broad
// patch around the ground contact, independent of the shadow switch.
// Half floats keep the slow gradient smooth at very low light levels.
function lightFloor(ctx: EnvironmentCreateContext, room: THREE.Color, floor: number) {
  const w = 256, h = 160;
  const pixels = new Uint16Array(w * h * 4);
  const base = room.clone().convertLinearToSRGB();
  const lit = new THREE.Color(floor).convertLinearToSRGB();
  const pixel = new THREE.Color();
  const half = THREE.DataUtils.toHalfFloat;
  for (let y = 0; y < h; y++) {
    const rise = (2 * y / h - 0.95) / 0.22;
    for (let x = 0; x < w; x++) {
      const across = 2 * x / w - 1;
      const light = Math.exp(-3.8 * across * across - rise * rise);
      pixel.lerpColors(base, lit, light).convertSRGBToLinear();
      const i = 4 * (y * w + x);
      pixels[i] = half(pixel.r);
      pixels[i + 1] = half(pixel.g);
      pixels[i + 2] = half(pixel.b);
      pixels[i + 3] = half(1);
    }
  }
  const texture = new THREE.DataTexture(pixels, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  texture.repeat.set(0.5, 0.5);
  texture.offset.set(0.25, 0.25);
  ctx.registry.track(texture);
  return { texture, room };
}

const midnight = defineEnvironment({
  id: 'midnight',
  label: 'Midnight',
  category: 'lighting',
  ...LIGHTING,
  create(params, ctx) {
    const room = new THREE.Color(0x05060c);
    const floor = lightFloor(ctx, room, 0x3b4457);
    ctx.scene.background = floor.texture;
    const ambient = new THREE.AmbientLight(0x3040ff, 0.25);
    const rim = new THREE.DirectionalLight(0x6f8bff, 1.1);
    rim.position.set(-0.4, 0.5, -0.6);
    const fill = new THREE.DirectionalLight(0xffffff, 0.3);
    fill.position.set(0.5, 0.3, 0.7);
    const directional = createDirectional(ctx, params);
    ctx.scene.add(ambient, rim, fill);
    return lightRig(ctx, [ambient, rim, fill, directional], floor);
  },
});

const softbox = defineEnvironment({
  id: 'softbox',
  label: 'Softbox',
  category: 'lighting',
  hdrPath: 'studio-small-01.hdr',
  ...LIGHTING,
  create(params, ctx) {
    lightSweep(ctx, true);
    const ambient = new THREE.AmbientLight(0xffffff, 0.9);
    const top = new THREE.DirectionalLight(0xffffff, 0.6);
    top.position.set(0, 1, 0.2);
    const front = new THREE.DirectionalLight(0xffffff, 0.4);
    front.position.set(0.2, 0.1, 1);
    const directional = createDirectional(ctx, params);
    ctx.scene.add(ambient, top, front);
    return lightRig(ctx, [ambient, top, front, directional]);
  },
});

const duskRose = defineEnvironment({
  id: 'dusk-rose',
  label: 'Dusk Rose',
  category: 'backdrop',
  ...LIGHTING,
  create(params, ctx) {
    return createTheme(ctx, params, makeThemeGradient([0x1b, 0x1b, 0x32], [0xd9, 0x7d, 0x80]), 0xbbb8ff, 0xffb0a0);
  },
});

const paperWarm = defineEnvironment({
  id: 'paper-warm',
  label: 'Warm Paper',
  category: 'backdrop',
  ...LIGHTING,
  create(params, ctx) {
    return createTheme(ctx, params, makeThemeGradient([0xf5, 0xf0, 0xe6], [0xb7, 0xa9, 0x98]), 0xfff8e9, 0xfff0d0);
  },
});

const forestNight = defineEnvironment({
  id: 'forest-night',
  label: 'Forest Night',
  category: 'backdrop',
  ...LIGHTING,
  create(params, ctx) {
    return createTheme(ctx, params, makeThemeGradient([0x08, 0x16, 0x1b], [0x2f, 0x5e, 0x4e]), 0x9bd7c0, 0xb5ffd9);
  },
});

function makeAuroraBackgroundTexture(): THREE.DataTexture {
  const width = 64;
  const height = 32;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const t = y / (height - 1);
    for (let x = 0; x < width; x++) {
      const wave = Math.sin(x * 0.25 + y * 0.18) * 0.5 + 0.5;
      const i = (y * width + x) * 4;
      data[i] = Math.round(10 + 36 * wave + 22 * (1 - t));
      data[i + 1] = Math.round(18 + 105 * wave + 30 * (1 - t));
      data[i + 2] = Math.round(48 + 130 * (1 - t) + 34 * wave);
      data[i + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const aurora = defineEnvironment({
  id: 'aurora-atmosphere',
  label: 'Aurora Atmosphere',
  category: 'backdrop',
  ...LIGHTING,
  create(params, ctx) {
    const texture = makeAuroraBackgroundTexture();
    ctx.registry.track(texture);
    ctx.scene.background = texture;
    const ambient = new THREE.AmbientLight(0x8fd8ff, 0.45);
    const green = new THREE.PointLight(0x62ffca, 5, 7);
    green.position.set(-1.4, 1.2, 1.2);
    const violet = new THREE.DirectionalLight(0x8b7dff, 1.2);
    violet.position.set(0.8, 0.6, -0.6);
    ctx.scene.add(ambient, green, violet);
    const directional = createDirectional(ctx, params);
    return lightRig(ctx, [ambient, green, violet, directional]);
  },
});

/** Deep blue-black space: a vertical gradient, two faint nebula clouds (violet and
 * teal) from layered value noise, and a sparse star field. Generated once, the same
 * every time (seeded), at a size that keeps stars crisp as a fullscreen backdrop and
 * still works wrapped onto the reflection sphere. Row 0 is the bottom of the screen. */
export function makeDeepSpaceTexture(width = 512, height = 256): THREE.DataTexture {
  const rand = seededRandom(1977);
  const gw = 17, gh = 9;
  const grid = (): Float32Array => Float32Array.from({ length: gw * gh }, () => rand());
  const layers = [grid(), grid(), grid(), grid()];
  const smooth = (v: number) => v * v * (3 - 2 * v);
  const noise = (g: Float32Array, x: number, y: number): number => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = smooth(x - xi), fy = smooth(y - yi);
    const at = (i: number, j: number) => g[(((j % gh) + gh) % gh) * gw + (((i % gw) + gw) % gw)]!;
    const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * fx;
    const b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * fx;
    return a + (b - a) * fy;
  };
  const fbm = (u: number, v: number, seed: number): number => {
    let sum = 0, amp = 0.5, f = 1;
    for (let o = 0; o < 4; o++) { sum += amp * noise(layers[o]!, u * 4 * f + seed, v * 2 * f + seed * 0.7); amp *= 0.5; f *= 2; }
    return sum;
  };
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const v = y / (height - 1);
    for (let x = 0; x < width; x++) {
      const u = x / width;
      // Keep the top dark. The lower sky needs enough blue to show a shadow.
      const blue = (1 - v) ** 2;
      let r = 3 + 22 * blue, g = 4 + 34 * blue, b = 12 + 59 * blue;
      // Nebulae: thresholded noise so they come in clouds with dark lanes between.
      const n1 = Math.max(0, fbm(u, v, 0) - 0.48) * 2.2;
      const n2 = Math.max(0, fbm(u, v, 5.3) - 0.5) * 2.2;
      r += n1 * 42 + n2 * 5; g += n1 * 13 + n2 * 28; b += n1 * 58 + n2 * 40;
      const i = (y * width + x) * 4;
      data[i] = Math.min(255, r); data[i + 1] = Math.min(255, g); data[i + 2] = Math.min(255, b); data[i + 3] = 255;
    }
  }
  // Stars: mostly faint single texels, a few brighter ones with a soft cross.
  for (let s = 0; s < 450; s++) {
    const x = Math.floor(rand() * width), y = Math.floor(rand() * height);
    const bright = rand() < 0.05;
    const level = bright ? 220 : 40 + rand() * 90;
    const tint = rand();
    const put = (px: number, py: number, k: number) => {
      if (px < 0 || py < 0 || px >= width || py >= height) return;
      const i = (py * width + px) * 4;
      data[i] = Math.min(255, data[i]! + level * k * (tint < 0.3 ? 0.8 : 1));
      data[i + 1] = Math.min(255, data[i + 1]! + level * k * 0.92);
      data[i + 2] = Math.min(255, data[i + 2]! + level * k * (tint > 0.7 ? 0.8 : 1));
    };
    put(x, y, 1);
    if (bright) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) put(x + dx, y + dy, 0.35);
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const deepSpace = defineEnvironment({
  id: 'deep-space',
  label: 'Deep Space',
  category: 'backdrop',
  ...LIGHTING,
  create(params, ctx) {
    const texture = makeDeepSpaceTexture();
    ctx.registry.track(texture);
    ctx.scene.background = texture;
    const ambient = new THREE.AmbientLight(0x4a5aa8, 0.3);
    // A cool white key, like starlight, and a violet rim picked up from the nebula.
    const key = new THREE.DirectionalLight(0xdfe6ff, 1.15);
    key.position.set(0.6, 0.7, 0.8);
    const rim = new THREE.DirectionalLight(0x9a6bff, 1.0);
    rim.position.set(-0.7, 0.3, -0.7);
    ctx.scene.add(ambient, key, rim);
    const directional = createDirectional(ctx, params);
    return lightRig(ctx, [ambient, key, rim, directional]);
  },
});

/** An environment whose reflections come from a real photographed HDRI (Poly Haven, CC0), so
 * metal and glass have something detailed to reflect: a flat gradient gives chrome a
 * flat, dark face. The backdrop is separate from what is
 * reflected, and the HDRI loads only when the environment is chosen. */
function hdriEnvironment(opts: { id: string; label: string; hdrPath: string; background: number; floor?: number; ambient: number; key: number }) {
  return defineEnvironment({
    id: opts.id,
    label: opts.label,
    category: 'lighting',
    hdrPath: opts.hdrPath,
    ...LIGHTING,
    create(params, ctx) {
      const room = new THREE.Color(opts.background);
      const floor = opts.floor === undefined ? undefined : lightFloor(ctx, room, opts.floor);
      ctx.scene.background = floor?.texture ?? room;
      const ambient = new THREE.AmbientLight(0xffffff, opts.ambient);
      const key = new THREE.DirectionalLight(0xffffff, opts.key);
      key.position.set(0.4, 0.8, 0.6);
      const directional = createDirectional(ctx, params);
      ctx.scene.add(ambient, key);
      return lightRig(ctx, [ambient, key, directional], floor);
    },
  });
}

// Royal Esplanade, Venice Sunset and Photo Studio Loft Hall by Greg Zaal, polyhaven.com, CC0 (1K originals averaged to 512x256: indistinguishable on chrome, a quarter of the download).
const courtyard = hdriEnvironment({ id: 'courtyard', label: 'Courtyard', hdrPath: 'royal_esplanade_512.hdr', background: 0x15171f, floor: 0x4b4c50, ambient: 0.3, key: 0.6 });
const canalDusk = hdriEnvironment({ id: 'canal-dusk', label: 'Canal dusk', hdrPath: 'venice_sunset_512.hdr', background: 0xc9cdea, ambient: 0.3, key: 0.6 });
const loftHall = hdriEnvironment({ id: 'loft-hall', label: 'Loft hall', hdrPath: 'photo_studio_loft_hall_512.hdr', background: 0xe6e2dc, ambient: 0.3, key: 0.6 });

export function registerEnvironments(): void {
  for (const def of [studio, gradientSky, neonRoom, sunset, midnight, softbox, aurora, duskRose, paperWarm, forestNight, deepSpace, courtyard, canalDusk, loftHall]) {
    if (!environmentRegistry.get(def.id)) environmentRegistry.register(def);
  }
}
