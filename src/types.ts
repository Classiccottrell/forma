import type { CameraMove } from './scene/cameraMoves.js';
import type * as THREE from 'three';
import type { ResourceRegistry } from 'cc-webgl';
import type { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import type { Pass } from 'three/examples/jsm/postprocessing/Pass.js';

// --- Composition: single source of truth (blueprint §0) -------------------

export type ParamValue = number | string | boolean;

export interface Composition {
  shapeId: string;
  shapeParams: Record<string, ParamValue>;
  materialId: string;
  materialParams: Record<string, ParamValue>;
  textureId?: string;
  textureParams?: Record<string, ParamValue>;
  environmentId: string;
  environmentParams: Record<string, ParamValue>;
  effectIds: string[]; // ordered; empty array is valid (no effects)
  effectParams: Record<string, Record<string, ParamValue>>; // keyed by effectId
  /** V2 matter: the form as particles that can hold together, shatter, melt or diffuse.
   * Absent means a plain solid object, exactly as before matter existed. */
  matter?: MatterSettings;
  /** Space around the object: a soft haze it sits inside and a far dust field. Absent
   * means none, as before atmosphere existed. */
  atmosphere?: AtmosphereSettings;
}

export interface AtmosphereSettings {
  /** 0..1: soft glowing haze around the object, tinted by the environment. */
  haze: number;
  /** 0..1: a far field of fine dust points around the scene. */
  dust: number;
}

export type MatterForm = 'solid' | 'liquid' | 'gas';
/** What moves the form: 'manual' (the Disperse slider), 'loop' (a 9 s breathe), 'hover'
 * (pointer distance from the object), 'enter' (pointer over the canvas at all), 'scroll'
 * (the page's scroll progress through the element, supplied by the host). */
export type MatterMotion = 'manual' | 'loop' | 'hover' | 'enter' | 'scroll';
/** What a trigger drives: how far apart the form is, or the form itself (from Solid to
 * the chosen Form). */
export type MatterDrive = 'disperse' | 'form';
export type MatterCursorName = 'push' | 'attract' | 'vortex' | 'scatter' | 'wake' | 'off';
export type MatterDensity = 'low' | 'medium' | 'high';

export interface MatterSettings {
  form: MatterForm;
  /** 0 held together, 1 fully apart. Used when `motion` is 'manual'. */
  disperse: number;
  /** 'loop' breathes apart and back; 'hover' comes apart as the pointer nears. */
  motion: MatterMotion;
  /** What `motion` drives when it is a trigger (anything but 'manual'). */
  drive: MatterDrive;
  cursor: MatterCursorName;
  /** Cursor strength, 0..1.5. */
  strength: number;
  /** Cursor reach, as a share of the viewport height, 0.08..0.5. */
  radius: number;
  density: MatterDensity;
}

// --- Parameter schema (blueprint §1.1) --------------------------------------

export interface NumberParamSchema {
  kind: 'number';
  min: number;
  max: number;
  step: number;
  default: number;
  rebuild: boolean;
}

export interface EnumParamSchema<T extends string = string> {
  kind: 'enum';
  options: readonly T[];
  default: T;
  rebuild: boolean;
}

export interface BooleanParamSchema {
  kind: 'boolean';
  default: boolean;
  rebuild: boolean;
}

export interface ColorParamSchema {
  kind: 'color'; // hex string, e.g. '#7f78ff'
  default: string;
  rebuild: boolean;
}

export interface StringParamSchema {
  kind: 'string'; // free-text, e.g. raw SVG markup (M2 addition — roadmap §4)
  default: string;
  rebuild: boolean;
  multiline?: boolean;
}

export type ParamSchema = NumberParamSchema | EnumParamSchema | BooleanParamSchema | ColorParamSchema | StringParamSchema;

export type ParamSchemaMap = Record<string, ParamSchema>;

export type ParamsOf<S extends ParamSchemaMap> = { [K in keyof S]: S[K]['default'] extends infer D ? D : never };

// --- Definition interfaces (blueprint §1.2) ---------------------------------

export interface RegistryEntryBase<S extends ParamSchemaMap> {
  id: string;
  label: string;
  category: string;
  parameterSchema: S;
  defaultParameters: ParamsOf<S>;
}

export interface ShapeCreateContext {
  registry: ResourceRegistry;
}

export interface MaterialCreateContext {
  registry: ResourceRegistry;
}

export interface TextureCreateContext {
  registry: ResourceRegistry;
}

export interface EnvironmentCreateContext {
  registry: ResourceRegistry;
  scene: THREE.Scene;
}

export interface EffectCreateContext {
  registry: ResourceRegistry;
  scene: THREE.Scene;
  camera: THREE.Camera;
  renderer: THREE.WebGLRenderer;
  /** Shared post-processing composer (M1 addition — roadmap §2 item 5/§3). Optional:
   * a headless/test runtime without a real GL context omits it, and effects that
   * don't need a screen-space pass (e.g. the `none` stub) never touch it. A real
   * pass-based effect MUST call `composer.addPass(pass)` itself in `create()` and
   * `composer.removePass(pass)` in the returned handle's `dispose()` — this keeps the
   * composer's pass list authoritative on the composer, not duplicated in Forma. */
  composer?: EffectComposer;
}

export interface EnvironmentHandle {
  /** A visible floor light and the room colour used for reflections behind it. */
  readonly floor?: { texture: THREE.DataTexture; room: THREE.Color };
  dispose(): void;
}

export interface EffectHandle {
  dispose(): void;
  /** Optional per-frame update, driven by the host's existing render clock. Seconds. */
  updateFrame?(dt: number, elapsed: number): void;
  /** The composer pass this effect added, if any (M1 addition) — exposed so the
   * runtime/export path can confirm a pass-based effect is actually wired into the
   * shared composer rather than silently doing nothing. Not required to be read by
   * anything today; documents the contract for future effects. */
  pass?: Pass;
}

export interface ShapeDefinition<S extends ParamSchemaMap = ParamSchemaMap> extends RegistryEntryBase<S> {
  /** Builds geometry only — no material, no scene insertion. MUST track the returned
   * geometry (and any intermediate buffers) via ctx.registry.track(...) itself. */
  create(params: ParamsOf<S>, ctx: ShapeCreateContext): THREE.BufferGeometry;
  update?(geometry: THREE.BufferGeometry, params: ParamsOf<S>): void;
}

export interface MaterialDefinition<S extends ParamSchemaMap = ParamSchemaMap> extends RegistryEntryBase<S> {
  /** MUST track the returned material and any owned textures individually via
   * ctx.registry.track(...) — texture disposal is not inferred by the registry here. */
  create(params: ParamsOf<S>, ctx: MaterialCreateContext): THREE.Material;
  update?(material: THREE.Material, params: ParamsOf<S>): void;
  /** Colours matter particles take from this material: bright, highlight, deep. Omit to
   * derive them from the material's `color`. Set it where the look doesn't live in
   * `color` (Holographic's colour comes from iridescence, so its base colour is pale). */
  particleColors?: readonly [string, string, string];
}

export interface TextureHandle {
  texture: THREE.Texture | null;
  apply(material: THREE.Material): void;
  applyPack?(material: THREE.Material, maps: TextureMapSet, intensity: number, scale: number): void;
  dispose(): void;
}

export type TexturePackMap = 'color' | 'normal' | 'roughness';

export interface TexturePackManifest {
  id: string;
  source: string;
  license: string;
  use: string;
  color?: string;
  normal?: string;
  roughness?: string;
  defaultIntensity: number;
}

export type TextureMapSet = Pick<Partial<{
  color: THREE.Texture;
  normal: THREE.Texture;
  roughness: THREE.Texture;
}>, TexturePackMap>;

export interface TextureDefinition<S extends ParamSchemaMap = ParamSchemaMap> extends RegistryEntryBase<S> {
  pack?: TexturePackManifest;
  create(params: ParamsOf<S>, ctx: TextureCreateContext): TextureHandle;
  update?(handle: TextureHandle, params: ParamsOf<S>): void;
}

export interface EnvironmentDefinition<S extends ParamSchemaMap = ParamSchemaMap> extends RegistryEntryBase<S> {
  /** Optional app-hosted equirectangular HDR used for image-based lighting. */
  hdrPath?: string;
  create(params: ParamsOf<S>, ctx: EnvironmentCreateContext): EnvironmentHandle;
  update?(handle: EnvironmentHandle, params: ParamsOf<S>): void;
}

export interface EffectDefinition<S extends ParamSchemaMap = ParamSchemaMap> extends RegistryEntryBase<S> {
  create(params: ParamsOf<S>, ctx: EffectCreateContext): EffectHandle;
  update?(handle: EffectHandle, params: ParamsOf<S>): void;
}

// --- Preset (M2 addition — roadmap §5) --------------------------------------

/** A named, versioned, serialized `Composition`. No new serialization mechanism —
 * wraps `Composition` one layer up via `serializeComposition`/`deserializeComposition`
 * (`runtime/serialize.ts`). `version` lets the app show a clear "preset needs
 * migration" message instead of a raw error if a future `Composition` shape change
 * makes an old preset's keys no longer match a registry's `parameterSchema`. */
/** A camera a preset suggests: lens, angle, placement and move. Offered in the editor,
 * never applied on its own, so picking a preset keeps the camera you have. */
export interface Shot {
  /** Focal length, mm, on a 36 × 24 mm frame (see `fovForLens`). */
  lensMm: number;
  /** Turn and tilt, degrees. */
  azimuth: number;
  elevation: number;
  /** Where the object sits in the visible area, 0..1 across and down. */
  anchor: { x: number; y: number };
  /** Share of the visible area it fills (see `Framing.fill`). */
  fill: number;
  move: CameraMove;
}

export interface Preset {
  version: number;
  id: string;
  name: string;
  composition: Composition;
  tags?: string[];
  /** A suggested camera for this preset. */
  shot?: Shot;
}
