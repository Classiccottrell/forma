import * as THREE from 'three';
import type { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import {
  sampleMatter, seededRandom, createMatterUniforms, createMatterMaterial, FluidPass,
  MatterCursor, MatterFlow, MATTER_GLSL, WAKE_TRAIL_LENGTH, pixelsPerUnit,
} from 'cc-webgl/matter';
import { GLASS_TRANSMISSION } from '../scene/reflections.js';
import { DEFAULT_SUBJECT_RADIUS as FRAMED_RADIUS } from '../scene/framing.js';
import type { MatterSettings } from '../types.js';

/** Each Form as weights (Solid, Liquid, Gas). Matter eases between these, not along the
 * 0..2 Solid-Liquid-Gas axis, so Solid to Gas never passes through Liquid. */
const FORMS = { solid: [1, 0, 0], liquid: [0, 1, 0], gas: [0, 0, 1] } as const;
const DENSITY = { low: 25_000, medium: 60_000, high: 120_000 } as const;
/** Gas draws this many times the chosen count, at a finer size. */
const GAS_EXTRA = 1.6;
/** Liquid pools on this height in the shape's unit space; above the bottom of the view. */
const FLOOR = -1.1;
/** Seconds a Wake mark takes to heal. */
const TRAIL_LIFE = 1.4;
/** How each shape's inside is filled, so a broken form has body without particles
 * escaping it. Most shapes are filled by moving surface particles part-way toward the
 * centre, which stays inside any shape a straight line to the centre stays inside. Tubes
 * have no material at their centre, so they push in along the normal by at most the tube
 * radius; Ring (a hole at the centre) and Vase (a lip wider than its neck) push in a
 * little. Pushing in along the normal from near a sharp tip or edge exits through the
 * opposite face, which is why it isn't the default. */
type Fill = { mode: 'center' } | { mode: 'normal'; depth: number };
function fillFor(shapeId: string, params: Record<string, unknown>, radius: number): Fill {
  if (['torus', 'knot', 'spiral', 'spring'].includes(shapeId)) {
    const tube = typeof params.tube === 'number' ? params.tube : 0.1 * radius;
    return { mode: 'normal', depth: 0.95 * tube };
  }
  if (shapeId === 'ring' || shapeId === 'vase') return { mode: 'normal', depth: 0.1 * radius };
  return { mode: 'center' };
}

/** A flow across the viewport for dispersed matter to ride: `u`, `v` run 0..1 with `v`
 * upward; writes a direction (x right, y up, length 0..1) into `out`. */
export type FlowSampler = (u: number, v: number, out: [number, number]) => void;

const ease = (x: number) => x * x * (3 - 2 * x);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** The matter view of the current shape: particles that can hold together, shatter, melt
 * or diffuse, drawn with cc-webgl/matter. Owned by FormaRuntime; inactive (nothing drawn,
 * nothing extra in the composer) while the composition has no `matter` settings. */
export class MatterLayer {
  readonly uniforms: ReturnType<typeof createMatterUniforms> = createMatterUniforms();
  private readonly points: THREE.Points;
  private readonly spriteMaterial: THREE.ShaderMaterial;
  private readonly fluid: FluidPass | null;
  private readonly crack = {
    uBreak: { value: 0 }, uHoleMode: { value: 0 }, uBuf: { value: new THREE.Vector2(1, 1) },
    uCenter: { value: new THREE.Vector3() }, uRadiusInv: { value: 1 },
  };
  private settings: MatterSettings | null = null;
  private source: { geometry: THREE.BufferGeometry; shapeId: string; params: Record<string, unknown> } | null = null;
  private sampledFor: { geometry: THREE.BufferGeometry; density: number; version: number } | null = null;
  private geometryVersion = 0;
  private resampleAt = 0;
  private formW: number[] = [1, 0, 0];
  private lastForm: MatterSettings['form'] | null = null;
  private disperseNow = 0;
  private loopT = 0;
  private elapsed = 0;
  private triggerNow = 0;
  private scroll = 0;
  private pointer = new THREE.Vector2(9, 9);
  private pointerActive = false;
  private readonly screenCentre = new THREE.Vector3();
  private readonly trail: { x: number; y: number; born: number }[] = [];
  private readonly motionPreference = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  private readonly size = new THREE.Vector2();
  private flow: MatterFlow | null = null;
  private flowFn: FlowSampler | null = null;
  private flowGain = 0;
  private lastColor: { color: THREE.Color; palette?: readonly [string, string, string] } | null = null;
  private pagePalette: { a: THREE.Color; b: THREE.Color } | null = null;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
    private readonly renderer: THREE.WebGLRenderer,
    private readonly composer?: EffectComposer,
    private readonly ensureOutputPassLast?: () => void,
  ) {
    this.spriteMaterial = createMatterMaterial(this.uniforms);
    this.points = new THREE.Points(new THREE.BufferGeometry(), this.spriteMaterial);
    this.points.visible = false;
    this.points.scale.setScalar(FRAMED_RADIUS);
    this.points.renderOrder = 1;
    scene.add(this.points);
    this.uniforms.uFloor.value = FLOOR;
    // World sizes from the prototype, scaled to the framed radius.
    this.uniforms.uSize.value = 0.022 * FRAMED_RADIUS;
    if (composer && camera instanceof THREE.PerspectiveCamera) {
      this.fluid = new FluidPass(camera, this.uniforms);
      this.fluid.enabled = false;
      composer.insertPass(this.fluid, 1); // straight after the scene render, before effects
      ensureOutputPassLast?.();
    } else {
      this.fluid = null;
    }
  }

  get active(): boolean {
    return this.settings !== null;
  }

  /** The shape's own geometry (unframed), id and params. Call again after a hot geometry update. */
  setShape(geometry: THREE.BufferGeometry, shapeId: string, params: Record<string, unknown>): void {
    const changed = this.source?.geometry !== geometry;
    this.source = { geometry, shapeId, params };
    this.geometryVersion++;
    geometry.computeBoundingSphere();
    const bs = geometry.boundingSphere!;
    this.crack.uCenter.value.copy(bs.center);
    this.crack.uRadiusInv.value = bs.radius > 0 ? 1 / bs.radius : 1;
    // Measure the tube in the same unit sphere as its particles. Recalculate
    // when a live edit changes its thickness or the size of the whole shape.
    this.uniforms.uStrandWeight.value = typeof params.tube === 'number'
      ? 1 - THREE.MathUtils.smoothstep(params.tube * this.crack.uRadiusInv.value, 0.09, 0.27) : 0;
    // A new shape resamples now; edits to the same shape wait for the edit to settle.
    this.resampleAt = changed ? 0 : performance.now() + 150;
  }

  /** Preserve reflections on transparent glass. For each material, crack
   * away opaque patches as the solid breaks up. Scatter and Wake open
   * holes, while Push, Attract and Vortex loosen the surface locally. */
  patchMaterial(material: THREE.Material): void {
    const tagged = material as THREE.Material & { __formaMatter?: true };
    if (tagged.__formaMatter) return;
    tagged.__formaMatter = true;
    const u = this.uniforms;
    const crack = this.crack;
    const previousCompile = material.onBeforeCompile;
    // Three's default key reads the hook we replace. Custom keys can change at runtime.
    const previousKey = material.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey
      ? () => previousCompile.toString()
      : material.customProgramCacheKey.bind(material);
    material.onBeforeCompile = (shader, renderer) => {
      previousCompile.call(material, shader, renderer);
      Object.assign(shader.uniforms, crack, {
        uPointer: u.uPointer, uAspect: u.uAspect, uPush: u.uPush, uStrength: u.uStrength, uReachK: u.uReachK, uTrail: u.uTrail,
      });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMatterObj;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMatterObj = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <transmission_fragment>', GLASS_TRANSMISSION)
        .replace(/void main\(\)\s*\{/, `
uniform float uBreak, uAspect, uPush, uStrength, uReachK, uRadiusInv; uniform int uHoleMode; uniform vec2 uBuf, uPointer;
uniform vec3 uTrail[${WAKE_TRAIL_LENGTH}], uCenter; varying vec3 vMatterObj;
${MATTER_GLSL}
float matterHash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main() {
  if(uBreak>0.){ vec3 q=(vMatterObj-uCenter)*uRadiusInv; float k=snoise(q*2.3)*.5+.5+snoise(q*7.5)*.12; if(k<uBreak) discard; }
  if(uHoleMode>0){
    vec2 ndc=gl_FragCoord.xy/uBuf*2.-1.; float h=0.;
    if(uHoleMode<=4) h=reachAt(ndc,uPointer,uAspect,uReachK)*uPush*(uHoleMode==4?1.:.45);
    if(uHoleMode==5){for(int i=0;i<${WAKE_TRAIL_LENGTH};i++){h=max(h,reachAt(ndc,uTrail[i].xy,uAspect,uReachK*1.4)*uTrail[i].z);}}
    vec2 f=gl_FragCoord.xy; float wob=sin(f.x*.11+sin(f.y*.05)*2.)*sin(f.y*.13+sin(f.x*.04)*2.);
    if(h*uStrength>.24+.1*wob+.05*matterHash(f)) discard;
  }`);
    };
    material.customProgramCacheKey = () => `${previousKey()}|forma-matter`;
    material.needsUpdate = true;
  }

  /** Colours from the current mesh material, so matter matches the object it came from.
   * `palette` (bright, highlight, deep) overrides the colours derived from `color`. */
  setColor(color: THREE.Color, palette?: readonly [string, string, string]): void {
    this.lastColor = { color: color.clone(), palette };
    const white = new THREE.Color(1, 1, 1);
    if (this.pagePalette) {
      // The page's palette (see setPagePalette) wins over the material's own colours.
      const { a, b } = this.pagePalette;
      this.uniforms.uColA.value.copy(a);
      this.uniforms.uColB.value.copy(b);
      this.uniforms.uColC.value.copy(a).lerp(b, 0.5).multiplyScalar(0.5);
      this.fluid?.setPalette(a, a.clone().multiplyScalar(0.15), white.clone().multiplyScalar(0.55));
      return;
    }
    if (palette) {
      this.uniforms.uColA.value.set(palette[0]);
      this.uniforms.uColB.value.set(palette[1]);
      this.uniforms.uColC.value.set(palette[2]);
    } else {
      this.uniforms.uColA.value.copy(color).lerp(white, 0.35);
      this.uniforms.uColB.value.copy(color).lerp(white, 0.85);
      this.uniforms.uColC.value.copy(color).multiplyScalar(0.5);
    }
    const tint = palette ? new THREE.Color(palette[0]) : color;
    this.fluid?.setPalette(tint, tint.clone().multiplyScalar(0.15), white.clone().multiplyScalar(0.55));
  }

  /** What the liquid is made of, from the mesh material (metalness, transmission,
   * roughness), so each material melts into its own kind of liquid. */
  setLiquidLook(look: { metal: number; opacity: number; roughness: number }): void {
    this.fluid?.setLook(look);
  }

  /** The world the liquid reflects: a cube map (see `createReflectionCube`), its gain and
   * rotation. Null returns it to the plain gradient. */
  setLiquidEnvironment(cube: THREE.CubeTexture | null, gain = 1, rotationY = 0): void {
    this.fluid?.setEnvironment(cube, gain, rotationY);
  }

  apply(settings: MatterSettings | undefined): void {
    const wasActive = this.settings !== null;
    this.settings = settings ?? null;
    if (!this.settings) {
      this.points.visible = false;
      if (this.fluid) this.fluid.enabled = false;
      this.crack.uBreak.value = 0;
      this.crack.uHoleMode.value = 0;
      return;
    }
    if (!wasActive) this.formW = [...FORMS[this.settings.form]]; // appear in place, don't ease in from Solid
    const u = this.uniforms;
    u.uStrength.value = this.settings.strength;
    u.uReachK.value = 1 / (this.settings.radius * this.settings.radius);
  }

  /** Colours matter by two stops from the page (sRGB 0..255), overriding the material's
   * own particle colours, so it reads as the same substance as what surrounds it. Null
   * returns to the material's colours. */
  setPagePalette(palette: { a: readonly [number, number, number]; b: readonly [number, number, number] } | null): void {
    this.pagePalette = palette
      ? {
          a: new THREE.Color().setRGB(palette.a[0] / 255, palette.a[1] / 255, palette.a[2] / 255, THREE.SRGBColorSpace),
          b: new THREE.Color().setRGB(palette.b[0] / 255, palette.b[1] / 255, palette.b[2] / 255, THREE.SRGBColorSpace),
        }
      : null;
    if (this.lastColor) this.setColor(this.lastColor.color, this.lastColor.palette);
  }

  /** A flow for dispersed matter to ride (gas, and solid matter once crumbled to dust),
   * sampled every frame; `gain` is how far it carries matter, in viewport heights. Null
   * stills it. Held still under reduced motion. */
  setFlow(sampler: FlowSampler | null, gain = 0.9): void {
    this.flowFn = sampler;
    this.flowGain = sampler ? gain : 0;
  }

  /** What the form is doing right now: Disperse 0..1 and the Form it is nearest. */
  get state(): { disperse: number; form: MatterSettings['form'] } | null {
    if (!this.settings) return null;
    return { disperse: this.disperseNow, form: (['solid', 'liquid', 'gas'] as const)[this.formW.indexOf(Math.max(...this.formW))]! };
  }

  restartLoop(): void {
    this.loopT = 0;
    this.triggerNow = 0;
  }

  /** Scroll progress through the host element, 0 (just entering) .. 1 (leaving). */
  setScroll(progress: number, immediate = false): void {
    this.scroll = clamp01(Number.isFinite(progress) ? progress : 0);
    if (immediate) this.triggerNow = this.scrollTarget();
  }

  private scrollTarget(): number {
    return ease(clamp01(1 - Math.abs(this.scroll - 0.5) * 2.4));
  }

  /** 0..1: the current trigger value (Loop, Hover, Enter or Scroll), eased. */
  get trigger(): number {
    return this.triggerNow;
  }

  setPointer(ndc: { x: number; y: number } | null): void {
    if (!ndc) { this.pointerActive = false; return; }
    this.pointer.set(ndc.x, ndc.y);
    this.pointerActive = true;
    const last = this.trail[this.trail.length - 1];
    if (!last || Math.hypot(last.x - ndc.x, last.y - ndc.y) > 0.035) {
      this.trail.push({ x: ndc.x, y: ndc.y, born: this.elapsed });
      if (this.trail.length > WAKE_TRAIL_LENGTH) this.trail.shift();
    }
  }

  /** Per frame, before rendering. `dt` and `elapsed` in seconds. */
  update(dt: number, elapsed: number, useMotionPose = false): void {
    this.elapsed = elapsed;
    const s = this.settings;
    if (!s || !this.source) return;
    this.resampleIfNeeded(s);
    const u = this.uniforms;

    // The trigger, 0..1: a 9 s breathe, the pointer's distance from the object's centre on
    // screen (not the canvas centre: framing can shift it clear of a panel), the pointer
    // being over the canvas at all, or scroll progress. Reduced motion holds it at rest.
    // Read the live value. A scene opened under reduced motion can
    // resume on this same runtime without rebuilding the particle system.
    const reducedMotion = this.motionPreference?.matches && !useMotionPose;
    const triggered = s.motion !== 'manual' && !reducedMotion;
    if (!triggered) {
      this.triggerNow = 0;
    } else if (s.motion === 'loop') {
      this.loopT = (this.loopT + dt / 9) % 1;
      const p = this.loopT;
      this.triggerNow = p < 0.18 ? 0 : p < 0.45 ? ease((p - 0.18) / 0.27) : p < 0.7 ? 1 : p < 0.97 ? 1 - ease((p - 0.7) / 0.27) : 0;
    } else {
      let target = 0;
      if (s.motion === 'hover') {
        const centre = this.screenCentre.set(0, 0, 0).project(this.camera);
        target = this.pointerActive ? clamp01(1.25 - Math.hypot(this.pointer.x - centre.x, this.pointer.y - centre.y) * 1.6) : 0;
      } else if (s.motion === 'enter') {
        target = this.pointerActive ? 1 : 0;
      } else {
        // Scroll: apart in the middle of the pass, together as it enters and leaves.
        target = this.scrollTarget();
      }
      this.triggerNow += (target - this.triggerNow) * Math.min(1, dt * (s.motion === 'scroll' ? 6 : 2.2));
    }
    const drivesForm = triggered && s.drive === 'form';
    this.disperseNow = triggered && !drivesForm ? this.triggerNow : s.disperse;
    // A trigger already eases, from Solid toward the chosen Form; Form changes from the
    // panel ease here, weight by weight, so Solid to Gas never passes through Liquid.
    const t = drivesForm ? this.triggerNow : 1;
    const to = FORMS[s.form].map((e, i) => e * t + (i ? 0 : 1 - t));
    // On a still there is no later tick to ease toward a newly selected form.
    // Keep a transition already in progress where the viewer paused it.
    const changed = this.lastForm !== s.form;
    this.lastForm = drivesForm ? null : s.form;
    this.formW = drivesForm || (changed && dt === 0) ? to :
      this.formW.map((v, i) => v + (to[i]! - v) * Math.min(1, dt * 3));
    if (this.formW.every((v, i) => Math.abs(to[i]! - v) < 0.01)) this.formW = to; // arrive exactly: a sliver of Liquid would leave its surface on
    const [solid, liquid, gas] = this.formW as [number, number, number];
    const d = this.disperseNow;

    this.renderer.getSize(this.size);
    // From the projection itself, so sprites follow the camera's zoom and view offset.
    u.uScale.value = pixelsPerUnit(this.camera.projectionMatrix, this.size.y);
    u.uPixelRatio.value = this.renderer.getPixelRatio();
    u.uAspect.value = this.size.x / Math.max(this.size.y, 1);
    this.renderer.getDrawingBufferSize(this.crack.uBuf.value);
    u.uTime.value = reducedMotion ? 0 : elapsed;
    u.uForm.value.set(solid, liquid, gas, 1);
    // Gas should still read as the chosen object through the middle of a
    // transition. The particle shader's outward spread is strong enough that
    // a linear Disperse value turns every shape into the same full-frame haze
    // around 0.5. Delay only its *visual* spread; the authored value, trigger,
    // page-current state and the fully dispersed end state stay unchanged.
    // Give narrower turns more time to separate before the gas fills the gaps.
    const thin = u.uStrandWeight.value;
    u.uDisperse.value = d * (1 - gas) + d * d * gas * (1 - (1 - d) * thin);
    u.uPointer.value.copy(this.pointer);
    u.uPush.value += ((this.pointerActive && !reducedMotion ? 1 : 0) - u.uPush.value) * Math.min(1, dt * 4);
    const cursor = reducedMotion ? 'off' : s.cursor;
    u.uMode.value = MatterCursor[cursor];
    this.crack.uHoleMode.value = cursor === 'off' ? 0 : MatterCursor[cursor] + 1;
    for (let i = 0; i < WAKE_TRAIL_LENGTH; i++) {
      const mark = this.trail[this.trail.length - 1 - i];
      const life = mark && cursor === 'wake' ? clamp01(1 - (elapsed - mark.born) / TRAIL_LIFE) : 0;
      u.uTrail.value[i]!.set(mark ? mark.x : 9, mark ? mark.y : 9, ease(life));
    }

    // The page's flow, eased in and out so it never snaps.
    const wantFlow = this.flowFn && !reducedMotion ? this.flowGain : 0;
    u.uFlowGain.value += (wantFlow - u.uFlowGain.value) * Math.min(1, dt * 2);
    if (u.uFlowGain.value < 1e-3 && wantFlow === 0) u.uFlowGain.value = 0;
    if (this.flowFn && wantFlow > 0) {
      this.flow ??= new MatterFlow();
      this.flow.fill(this.flowFn);
      u.uFlow.value = this.flow.texture;
    }

    // Solid cracks away over the first third of Disperse; changing Form dissolves it too.
    this.crack.uBreak.value = Math.min(1.2, Math.max((d / 0.33) * 1.2, (1 - solid) * 1.2));

    const density = DENSITY[s.density];
    const drawn = Math.round(density * (1 + (GAS_EXTRA - 1) * gas));
    this.points.geometry.setDrawRange(0, drawn);
    // An intact surface needs no additive sprites. Fade their base
    // opacity in as the first pieces break away, including a local
    // pointer response. The newest Wake mark is the last to clear.
    const local = cursor === 'off' ? 0 : cursor === 'wake' ? u.uTrail.value[0]!.z : u.uPush.value;
    const release = Math.min(1, 12 * (1 - solid + d + local * s.strength));
    this.points.visible = release > 0.001 && (!this.fluid || liquid < 0.995);
    const gain = Math.sqrt(25_000 / drawn);
    u.uOpacity.value = gain * (0.035 * release + 0.2 * Math.max(Math.min(1, d * 2.5), gas * 0.8)) * (1 + gas * d * 0.5);
    if (this.fluid) {
      this.fluid.enabled = liquid > 0.01;
      // Match the strand while its turns are separate, then expand each
      // particle to the normal size as the liquid gathers in the pool.
      const hold = thin * (1 - THREE.MathUtils.smoothstep(d, 0.39, 0.64));
      this.fluid.liquidUniforms.uRadius.value = (0.062 - 0.037 * hold * hold) * FRAMED_RADIUS;
      this.fluid.mix = liquid;
      this.fluid.time = u.uTime.value;
      this.fluid.shimmer = liquid * Math.sin(Math.PI * d);
    }
  }

  /** The sampled particles, in the shape's unit space (test/introspection hook). */
  get particleGeometry(): THREE.BufferGeometry {
    return this.points.geometry;
  }

  /** 0..1: how far the form has gone to gas (Gas weight × Disperse; 0 while matter is off). */
  get gasAmount(): number {
    return this.settings ? this.formW[2]! * this.disperseNow : 0;
  }

  /** 0..1: how much of the solid surface is left (1 while matter is off). */
  get surfaceAmount(): number {
    return this.settings ? Math.max(0, 1 - this.crack.uBreak.value / 1.15) : 1;
  }

  get liquidAmount(): number {
    return this.settings ? this.formW[1]! : 0;
  }

  get liquidDisperse(): number { return this.uniforms.uDisperse.value; }

  get poolFloor(): number { return FLOOR * FRAMED_RADIUS; }

  /** Whether the mesh should draw at all this frame (it is fully cracked away otherwise). */
  get meshVisible(): boolean {
    return this.crack.uBreak.value < 1.15;
  }

  private resampleIfNeeded(s: MatterSettings): void {
    const src = this.source!;
    const count = Math.round(DENSITY[s.density] * GAS_EXTRA);
    const current = this.sampledFor;
    const fresh = current && current.geometry === src.geometry && current.density === count && current.version === this.geometryVersion;
    if (fresh || performance.now() < this.resampleAt) return;
    const bs = src.geometry.boundingSphere!;
    const r = bs.radius > 0 ? bs.radius : 1;
    const fill = fillFor(src.shapeId, src.params, r);
    const g = fill.mode === 'normal'
      ? sampleMatter(src.geometry, count, { seed: 1, volumeDepth: Math.max(fill.depth, 0.001) })
      : sampleMatter(src.geometry, count, { seed: 1, volumeShare: 0, volumeDepth: 0.5 * r });
    // Into unit space around the shape's centre; the Points' scale puts it back on the mesh.
    for (const name of ['position', 'aChunkC']) {
      const a = g.getAttribute(name) as THREE.BufferAttribute;
      for (let i = 0; i < a.count; i++) {
        a.setXYZ(i, (a.getX(i) - bs.center.x) / r, (a.getY(i) - bs.center.y) / r, (a.getZ(i) - bs.center.z) / r);
      }
    }
    // Optics plates are separate thin shells. Pulling samples inward bridges the gaps.
    if (fill.mode === 'center' && !src.geometry.hasAttribute('optics')) {
      // A third of the particles move part-way toward the centre (same spread as the
      // normal push: most stay near the surface).
      const pos = g.getAttribute('position') as THREE.BufferAttribute;
      const rand = seededRandom(7);
      for (let i = 0; i < pos.count; i++) {
        if (rand() >= 0.33) continue;
        const k = 1 - rand() * rand() * 0.85;
        pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k, pos.getZ(i) * k);
      }
    }
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 6);
    this.points.geometry.dispose();
    this.points.geometry = g;
    this.fluid?.setGeometry(g, FRAMED_RADIUS);
    this.sampledFor = { geometry: src.geometry, density: count, version: this.geometryVersion };
  }

  dispose(): void {
    this.scene.remove(this.points);
    this.points.geometry.dispose();
    this.spriteMaterial.dispose();
    this.flow?.dispose();
    if (this.fluid) {
      this.composer?.removePass(this.fluid);
      this.fluid.dispose();
    }
  }
}
