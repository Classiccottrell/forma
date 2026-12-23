import { useMemo, useState } from 'react';
import { shapeRegistry, materialRegistry, textureRegistry, environmentRegistry, effectRegistry, MATTER_DEFAULTS, ATMOSPHERE_DEFAULTS, LENS_PRESETS, fovForLens, lensForFov, type AtmosphereSettings, type Composition, type MatterSettings, type Preset } from 'forma';
import { builtInPresets } from 'forma/content';
import { DefinitionPicker } from './DefinitionPicker';
import { ParamGroup } from './ParamGroup';
import { ExportPanel } from './ExportPanel';
import { PresetGallery } from './PresetGallery';
import type { FormaScene } from 'forma';
import type { PresentationState } from './Viewport';

export interface ControlPanelProps {
  collapsed: boolean;
  composition: Composition;
  scene: FormaScene | null;
  onSlotSelect(slot: 'shapeId' | 'materialId' | 'textureId' | 'environmentId', id: string): void;
  onParamChange(slot: 'shapeParams' | 'materialParams' | 'textureParams' | 'environmentParams', key: string, value: Composition['shapeParams'][string]): void;
  onEffectStageSelect(stageIds: string[], id: string): void;
  onEffectParamChange(id: string, key: string, value: Composition['shapeParams'][string]): void;
  onApplyComposition(composition: Composition): void;
  onImportComposition(composition: Composition): void;
  presentation: PresentationState;
  onPresentationChange(patch: Partial<PresentationState>): void;
  /** `undefined` turns matter off: the object is a plain solid again. */
  onMatterChange(matter: MatterSettings | undefined): void;
  /** Editor-only stand-in for page scroll while the Scroll trigger is chosen, 0..1. */
  onScrollPreview?(progress: number): void;
  /** Auto-spin in degrees per second, for exports. */
  spin?: number;
  /** `undefined` turns atmosphere off. */
  onAtmosphereChange(atmosphere: AtmosphereSettings | undefined): void;
}

type SectionId = 'presets' | 'shape' | 'matter' | 'cursor' | 'material' | 'texture' | 'environment' | 'atmosphere' | 'effects' | 'camera' | 'export';
type ShapeFilter = 'all' | 'solid' | 'flat';

/** Collapsible sections container: Shape / Material / Environment / Effects / Export.
 * Search box filters visible definitions by label/category (roadmap §6). */
export function ControlPanel(props: ControlPanelProps) {
  const { collapsed, composition, scene, presentation, onPresentationChange, onSlotSelect, onParamChange, onEffectStageSelect, onEffectParamChange, onApplyComposition, onImportComposition, onMatterChange, onAtmosphereChange, onScrollPreview, spin = 0 } = props;
  const [open, setOpen] = useState<Record<SectionId, boolean>>({
    presets: false,
    shape: true,
    matter: true,
    cursor: false,
    material: true,
    texture: false,
    environment: false,
    atmosphere: false,
    effects: false,
    camera: false,
    export: false,
  });
  const [search, setSearch] = useState('');
  const [offered, setOffered] = useState<Preset | null>(null);
  const [shapeFilter, setShapeFilter] = useState<ShapeFilter>('all');
  const [materialTab, setMaterialTab] = useState<'library' | 'settings'>('library');
  const presets = useMemo(() => builtInPresets(), []);

  function toggle(id: SectionId) {
    setOpen((o) => ({ ...o, [id]: !o[id] }));
  }

  const shapeDef = shapeRegistry.require(composition.shapeId);
  const materialDef = materialRegistry.require(composition.materialId);
  const textureDef = textureRegistry.require(composition.textureId ?? 'none');
  const shapeEntries = shapeRegistry.list().filter((entry) => {
    if (shapeFilter === 'solid') return ['primitive', 'organic', 'faceted', 'parametric', 'lathe'].includes(entry.category);
    if (shapeFilter === 'flat') return ['ui', 'extruded', 'symbol', 'emoji symbol'].includes(entry.category);
    return true;
  });

  // While searching, force-open any section with a match instead of mutating `open`
  // (keeps the user's manual collapse/expand choices intact once search clears).
  const q = search.trim().toLowerCase();
  function matches(entries: { label: string; category: string }[]): boolean {
    return entries.some((e) => e.label.toLowerCase().includes(q) || e.category.toLowerCase().includes(q));
  }
  const isOpen = (id: SectionId, entries?: { label: string; category: string }[]) =>
    open[id] || (q.length > 0 && !!entries && matches(entries));

  const effectEntries = effectRegistry.list().map((d) => ({ label: d.label, category: 'effect' }));

  return (
    <aside id="forma-control-panel" tabIndex={-1} aria-label="Editor controls" className={`control-panel${collapsed ? ' collapsed' : ''}`} data-testid="control-panel" {...(collapsed ? { inert: '' } : {})} aria-hidden={collapsed || undefined}>
      <input
        className="search-input"
        type="search"
        aria-label="Search shapes, materials, textures, environments, and effects"
        placeholder="Search shapes, materials…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        style={{ width: '100%', marginBottom: 14 }}
        data-testid="search-input"
      />

      <Section id="presets" title="Presets" open={open.presets} onToggle={toggle}>
        <PresetGallery presets={presets} onSelect={(p) => { onApplyComposition(p.composition); setOffered(p.shot ? p : null); }} />
        {offered?.shot && <ShotOffer preset={offered} onUse={(patch) => { onPresentationChange(patch); setOffered(null); }} />}
      </Section>

      <Section id="texture" title="Texture" open={isOpen('texture', textureRegistry.list())} onToggle={toggle}>
        <DefinitionPicker entries={textureRegistry.list()} selectedId={composition.textureId ?? 'none'} onSelect={(id) => onSlotSelect('textureId', id)} filter={search} kind="texture" />
        <div style={{ marginTop: 10 }}>
          <ParamGroup schema={textureDef.parameterSchema} values={composition.textureParams ?? {}} onChange={(k, v) => onParamChange('textureParams', k, v)} />
        </div>
      </Section>

      <Section id="shape" title="Shape" open={isOpen('shape', shapeRegistry.list())} onToggle={toggle}>
        <div className="filter-tabs" role="tablist" aria-label="Shape categories">
          {(['all', 'solid', 'flat'] as ShapeFilter[]).map((filter) => (
            <button key={filter} type="button" role="tab" aria-selected={shapeFilter === filter} className={shapeFilter === filter ? 'active' : ''} onClick={() => setShapeFilter(filter)}>
              {filter[0].toUpperCase() + filter.slice(1)}
            </button>
          ))}
        </div>
        <div className="shape-settings">
          <div className="selected-definition">{shapeDef.label}<span>Selected shape</span></div>
          <ParamGroup schema={shapeDef.parameterSchema} values={composition.shapeParams} onChange={(k, v) => onParamChange('shapeParams', k, v)} />
        </div>
        <DefinitionPicker
          entries={shapeEntries}
          selectedId={composition.shapeId}
          onSelect={(id) => onSlotSelect('shapeId', id)}
          filter={search}
          kind="shape"
        />
      </Section>

      <Section id="matter" title="Matter" open={open.matter} onToggle={toggle}>
        <MatterControls value={composition.matter} onChange={onMatterChange} onScrollPreview={onScrollPreview} />
      </Section>

      <Section id="cursor" title="Cursor" open={open.cursor} onToggle={toggle}>
        <CursorControls value={composition.matter} onChange={onMatterChange} />
      </Section>

      <Section id="material" title="Material" open={isOpen('material', materialRegistry.list())} onToggle={toggle}>
        <div className="filter-tabs material-tabs" role="tablist" aria-label="Material views">
          {(['library', 'settings'] as const).map((tab) => (
            <button key={tab} type="button" role="tab" aria-selected={materialTab === tab} className={materialTab === tab ? 'active' : ''} onClick={() => setMaterialTab(tab)}>
              {tab[0].toUpperCase() + tab.slice(1)}
            </button>
          ))}
        </div>
        {materialTab === 'library' ? (
          <DefinitionPicker entries={materialRegistry.list()} selectedId={composition.materialId} onSelect={(id) => onSlotSelect('materialId', id)} filter={search} kind="material" />
        ) : (
          <div className="material-settings">
            <div className="selected-definition">{materialDef.label}<span>{materialDef.category}</span></div>
            <SurfacePresets selectedId={composition.textureId ?? 'none'} onSelect={(id) => onSlotSelect('textureId', id)} />
            <ParamGroup schema={materialDef.parameterSchema} values={composition.materialParams} onChange={(k, v) => onParamChange('materialParams', k, v)} />
          </div>
        )}
      </Section>

      <Section id="environment" title="Environment" open={isOpen('environment', environmentRegistry.list())} onToggle={toggle}>
        <DefinitionPicker
          entries={environmentRegistry.list()}
          selectedId={composition.environmentId}
          onSelect={(id) => onSlotSelect('environmentId', id)}
          filter={search}
          kind="environment"
        />
        <div style={{ marginTop: 10 }}>
          <ParamGroup
            schema={environmentRegistry.require(composition.environmentId).parameterSchema}
            values={{ ...environmentRegistry.require(composition.environmentId).defaultParameters, ...composition.environmentParams }}
            onChange={(key, value) => onParamChange('environmentParams', key, value)}
          />
          {String(composition.environmentParams.lightingMode ?? 'environment') === 'directional' && (
            <DirectionalPad
              x={Number(composition.environmentParams.lightX ?? 0.45)}
              y={Number(composition.environmentParams.lightY ?? 0.65)}
              onChange={(key, value) => onParamChange('environmentParams', key, value)}
            />
          )}
        </div>
      </Section>

      <Section id="atmosphere" title="Atmosphere" open={open.atmosphere} onToggle={toggle}>
        <AtmosphereControls value={composition.atmosphere} onChange={onAtmosphereChange} />
      </Section>

      <Section id="effects" title="Effects" open={isOpen('effects', effectEntries)} onToggle={toggle}>
        <EffectPipeline composition={composition} search={search} onSelect={onEffectStageSelect} onParamChange={onEffectParamChange} />
      </Section>

      <Section id="camera" title="Presentation" open={open.camera} onToggle={toggle}>
        <PresentationControls value={presentation} onChange={onPresentationChange} />
        <CameraControls value={presentation} onChange={onPresentationChange} />
      </Section>

      <Section id="export" title="Export" open={open.export} onToggle={toggle}>
        <ExportPanel scene={scene} composition={composition} presentation={presentation} spin={spin} onImportComposition={onImportComposition} />
      </Section>
    </aside>
  );
}

// One effect may be active per stage, so stages are what decide which effects
// can be combined. Bloom gets its own rather than joining Finish: bloom plus a
// vignette is the combination that reads premium, and sharing a stage would
// make them mutually exclusive.
const EFFECT_STAGES = [
  { label: 'Texture', ids: ['none'] },
  { label: 'Colour', ids: ['duotone', 'grayscale', 'invert', 'color-grade'] },
  { label: 'Glow', ids: ['bloom'] },
  { label: 'Finish', ids: ['vignette', 'chromatic-aberration', 'film-grain'] },
] as const;

/** Sorts effect ids into stage order, which is the order the runtime creates
 * their passes in. Without this, `effectIds` kept the order effects happened to
 * be picked in: choose a Finish effect, then Bloom, and Bloom would process the
 * already-finished image — while the panel above claimed the reverse. The
 * displayed pipeline has to be the rendered one. Ids outside every stage keep
 * their relative order at the end (the sort is stable). */
export function orderByStage(effectIds: readonly string[]): string[] {
  const rank = (id: string): number => {
    const index = EFFECT_STAGES.findIndex((stage) => (stage.ids as readonly string[]).includes(id));
    return index === -1 ? EFFECT_STAGES.length : index;
  };
  return [...effectIds].sort((a, b) => rank(a) - rank(b));
}

function EffectPipeline({ composition, search, onSelect, onParamChange }: { composition: Composition; search: string; onSelect(stageIds: string[], id: string): void; onParamChange(id: string, key: string, value: Composition['shapeParams'][string]): void }) {
  return <div className="effect-pipeline">
    {EFFECT_STAGES.map((stage, stageIndex) => {
      const entries = stage.ids.map((id) => effectRegistry.require(id)).filter((def) => !search || def.label.toLowerCase().includes(search.toLowerCase()));
      const selectedId = stage.ids.find((id) => composition.effectIds.includes(id)) ?? 'none';
      const selected = selectedId === 'none' ? null : effectRegistry.require(selectedId);
      return <div className="effect-stage" key={stage.label}>
        <div className="effect-stage-heading"><span>{stage.label}</span><span>{String(stageIndex + 1).padStart(2, '0')} / {EFFECT_STAGES.length}</span></div>
        <select aria-label={`${stage.label} effect`} value={selectedId} onChange={(event) => onSelect([...stage.ids], event.target.value)}>
          <option value="none">None</option>
          {entries.filter((def) => def.id !== 'none').map((def) => <option key={def.id} value={def.id}>{def.label}</option>)}
        </select>
        {selected && <ParamGroup schema={selected.parameterSchema} values={composition.effectParams[selected.id] ?? selected.defaultParameters} onChange={(key, value) => onParamChange(selected.id, key, value)} />}
      </div>;
    })}
  </div>;
}

function SurfacePresets({ selectedId, onSelect }: { selectedId: string; onSelect(id: string): void }) {
  const ids = ['none', 'linen-blue', 'book-pattern', 'fine-grained-wood', 'brushed-metal', 'mineral-matte'];
  return <div className="surface-presets" aria-label="Surface presets">
    <div className="param-label"><span>Surface</span><span className="value">{textureRegistry.require(selectedId).label}</span></div>
    <div className="surface-preset-grid" role="listbox" aria-label="Surface preset options">
      {ids.map((id) => {
        const texture = textureRegistry.get(id);
        if (!texture) return null;
        return <button key={id} type="button" className={`surface-preset${id === selectedId ? ' selected' : ''}`} onClick={() => onSelect(id)} role="option" aria-selected={id === selectedId}>
          <span className="surface-swatch" data-surface={id} aria-hidden="true" />
          <span>{texture.label.replace(/\s+(Normal|Roughness)$/i, '')}</span>
        </button>;
      })}
    </div>
  </div>;
}

/** One row of mutually exclusive choices, styled like the other filter tabs. */
function Choice<T extends string>({ label, options, value, onChange }: { label: string; options: readonly (readonly [T, string])[]; value: T; onChange(v: T): void }) {
  return <div className="filter-tabs" role="radiogroup" aria-label={label}>
    {options.map(([v, text]) => (
      <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'active' : ''} onClick={() => onChange(v)}>{text}</button>
    ))}
  </div>;
}

const FORM_OPTIONS = [['off', 'Off'], ['solid', 'Solid'], ['liquid', 'Liquid'], ['gas', 'Gas']] as const;
const MOTION_OPTIONS = [['manual', 'Manual'], ['loop', 'Loop'], ['hover', 'Near'], ['enter', 'Over'], ['scroll', 'Scroll']] as const;
const MOTION_HELP: Record<MatterSettings['motion'], string> = {
  manual: 'Drag Disperse to take it apart.',
  loop: 'Breathes apart and back together.',
  hover: 'Changes as the pointer nears the object.',
  enter: 'Changes while the pointer is over it, and settles back when it leaves.',
  scroll: 'Follows the page: whole as it scrolls in, changed mid-screen, whole again as it leaves.',
};

function MatterControls({ value, onChange, onScrollPreview }: { value: MatterSettings | undefined; onChange(m: MatterSettings | undefined): void; onScrollPreview?(progress: number): void }) {
  const set = (patch: Partial<MatterSettings>) => onChange({ ...(value ?? MATTER_DEFAULTS), ...patch });
  const [scrollPreview, setScrollPreview] = useState(0.5);
  const previewScroll = (progress: number) => { setScrollPreview(progress); onScrollPreview?.(progress); };
  return <div className="matter-controls">
    <Choice label="Form" options={FORM_OPTIONS} value={value?.form ?? 'off'} onChange={(v) => (v === 'off' ? onChange(undefined) : set({ form: v }))} />
    {!value && <p className="control-help">Turn the object into matter that can shatter, melt or drift apart.</p>}
    {value && <>
      <label className="param-row">
        <span className="param-label"><span>Disperse</span><span className="value">{value.disperse.toFixed(2)}</span></span>
        <input type="range" min="0" max="1" step="0.01" value={value.disperse} aria-label="Disperse" disabled={value.motion !== 'manual' && value.drive === 'disperse'} onChange={(event) => set({ disperse: Number(event.target.value) })} />
      </label>
      <Choice label="Motion" options={MOTION_OPTIONS} value={value.motion} onChange={(motion) => { set({ motion }); if (motion === 'scroll') onScrollPreview?.(scrollPreview); }} />
      <p className="control-help">{MOTION_HELP[value.motion]}</p>
      {value.motion !== 'manual' && <>
        <Choice label="Drives" options={[['disperse', 'Disperse'], ['form', 'Form']] as const} value={value.drive} onChange={(drive) => set({ drive })} />
        <p className="control-help">{value.drive === 'disperse' ? 'The trigger takes the form apart.' : value.form === 'solid' ? 'Choose Liquid or Gas: the trigger melts the solid into it.' : `The trigger turns the solid into ${value.form === 'gas' ? 'gas' : 'liquid'}.`}</p>
      </>}
      {value.motion === 'scroll' && <label className="param-row">
        <span className="param-label"><span>Scroll preview</span><span className="value">{Math.round(scrollPreview * 100)}%</span></span>
        <input type="range" min="0" max="1" step="0.01" value={scrollPreview} aria-label="Scroll preview" onChange={(event) => previewScroll(Number(event.target.value))} />
      </label>}
      <Choice label="Particles" options={[['low', 'Low'], ['medium', 'Medium'], ['high', 'High']] as const} value={value.density} onChange={(density) => set({ density })} />
    </>}
  </div>;
}

const CURSOR_OPTIONS = [['push', 'Push'], ['attract', 'Attract'], ['vortex', 'Vortex'], ['scatter', 'Scatter'], ['wake', 'Wake'], ['off', 'Off']] as const;
const CURSOR_HELP: Record<MatterSettings['cursor'], string> = {
  push: 'Moves particles out of the way.',
  attract: 'Gathers particles toward the pointer.',
  vortex: 'Swirls particles around the pointer.',
  scatter: 'Breaks the form apart under the pointer.',
  wake: 'Leaves a trail where the form comes apart, then heals.',
  off: 'The pointer leaves the form alone.',
};

function CursorControls({ value, onChange }: { value: MatterSettings | undefined; onChange(m: MatterSettings): void }) {
  if (!value) return <p className="control-help">Turn on Matter to choose how the pointer plays with the form.</p>;
  const set = (patch: Partial<MatterSettings>) => onChange({ ...value, ...patch });
  return <div className="matter-controls">
    <Choice label="Cursor" options={CURSOR_OPTIONS} value={value.cursor} onChange={(cursor) => set({ cursor })} />
    <p className="control-help">{CURSOR_HELP[value.cursor]}</p>
    {value.cursor !== 'off' && <>
      <label className="param-row">
        <span className="param-label"><span>Strength</span><span className="value">{value.strength.toFixed(2)}</span></span>
        <input type="range" min="0" max="1.5" step="0.01" value={value.strength} aria-label="Cursor strength" onChange={(event) => set({ strength: Number(event.target.value) })} />
      </label>
      <label className="param-row">
        <span className="param-label"><span>Radius</span><span className="value">{value.radius.toFixed(2)}</span></span>
        <input type="range" min="0.08" max="0.5" step="0.01" value={value.radius} aria-label="Cursor radius" onChange={(event) => set({ radius: Number(event.target.value) })} />
      </label>
    </>}
  </div>;
}

function AtmosphereControls({ value, onChange }: { value: AtmosphereSettings | undefined; onChange(a: AtmosphereSettings | undefined): void }) {
  const set = (patch: Partial<AtmosphereSettings>) => onChange({ ...(value ?? ATMOSPHERE_DEFAULTS), ...patch });
  return <div className="matter-controls">
    <Choice label="Atmosphere" options={[['off', 'Off'], ['on', 'On']] as const} value={value ? 'on' : 'off'} onChange={(v) => (v === 'off' ? onChange(undefined) : set({}))} />
    {!value && <p className="control-help">Surround the object with soft haze and far dust, so it sits in space.</p>}
    {value && <>
      <label className="param-row">
        <span className="param-label"><span>Haze</span><span className="value">{value.haze.toFixed(2)}</span></span>
        <input type="range" min="0" max="1" step="0.01" value={value.haze} aria-label="Haze" onChange={(event) => set({ haze: Number(event.target.value) })} />
      </label>
      <label className="param-row">
        <span className="param-label"><span>Dust</span><span className="value">{value.dust.toFixed(2)}</span></span>
        <input type="range" min="0" max="1" step="0.01" value={value.dust} aria-label="Dust" onChange={(event) => set({ dust: Number(event.target.value) })} />
      </label>
    </>}
  </div>;
}

/** Placement in the visible area: centre, thirds, and the two golden points. */
const PLACEMENTS = [['centre', 'Centre', 0.5, 0.5], ['left', 'Left third', 1 / 3, 0.5], ['right', 'Right third', 2 / 3, 0.5], ['low', 'Lower third', 0.5, 2 / 3], ['gl', 'Golden left', 0.382, 0.5], ['gr', 'Golden right', 0.618, 0.5]] as const;
const FILLS = [['0.65', 'Close'], ['0.5', 'Medium'], ['0.25', 'Wide']] as const;
const ANGLES = [['2', 'Eye level'], ['-6', 'Low'], ['30', 'High']] as const;
const MOVES = [['none', 'Still'], ['drift', 'Drift'], ['push', 'Push in'], ['arc', 'Arc'], ['rise', 'Rise']] as const;

/** A preset's suggested camera, offered after it is picked; the camera stays as it was
 * until Use its shot is pressed. */
function ShotOffer({ preset, onUse }: { preset: Preset; onUse(patch: Partial<PresentationState>): void }) {
  const shot = preset.shot!;
  const place = PLACEMENTS.find(([, , x, y]) => x === shot.anchor.x && y === shot.anchor.y)?.[1].toLowerCase() ?? 'custom placement';
  const move = shot.move === 'none' ? 'still' : MOVES.find(([id]) => id === shot.move)![1].toLowerCase();
  return <div className="shot-offer" data-testid="shot-offer">
    <p className="control-help">{preset.name} suggests {shot.lensMm} mm, {place}, {move}.</p>
    <button type="button" className="btn" onClick={() => onUse({ fov: fovForLens(shot.lensMm), azimuth: shot.azimuth, elevation: shot.elevation, anchorX: shot.anchor.x, anchorY: shot.anchor.y, fill: shot.fill, move: shot.move })}>Use its shot</button>
  </div>;
}

function CameraControls({ value, onChange }: { value: PresentationState; onChange(patch: Partial<PresentationState>): void }) {
  const controls = [
    ['azimuth', 'Turn', -180, 180, 1, '°'],
    ['elevation', 'Tilt', -80, 80, 1, '°'],
    ['zoom', 'Zoom', 0.75, 1.5, 0.01, '×'],
  ] as const;
  // Lens in millimetres (stored as a vertical angle, so older scenes open unchanged).
  const mm = Math.round(lensForFov(value.fov));
  const setLens = (lens: number) => onChange({ fov: fovForLens(lens) });
  return <div className="camera-controls">
    <label className="param-row">
      <span className="param-label"><span>Lens</span><span className="value">{mm} mm</span></span>
      <input type="range" min="14" max="200" step="1" value={mm} aria-label="Lens" onChange={(event) => setLens(Number(event.target.value))} />
    </label>
    <Choice label="Lens presets" options={LENS_PRESETS.map((lens) => [String(lens), `${lens}`] as const)} value={String(mm)} onChange={(lens) => setLens(Number(lens))} />
    <Choice label="Placement" options={PLACEMENTS.map(([id, text]) => [id, text] as const)} value={PLACEMENTS.find(([, , x, y]) => x === value.anchorX && y === value.anchorY)?.[0] ?? ''} onChange={(id) => { const [, , anchorX, anchorY] = PLACEMENTS.find(([p]) => p === id)!; onChange({ anchorX, anchorY }); }} />
    <Choice label="Fill" options={FILLS} value={String(value.fill)} onChange={(fill) => onChange({ fill: Number(fill) })} />
    <Choice label="Angle" options={ANGLES} value={String(value.elevation)} onChange={(elevation) => onChange({ elevation: Number(elevation) })} />
    <Choice label="Camera move" options={MOVES} value={value.move} onChange={(move) => onChange({ move })} />
    {controls.map(([key, label, min, max, step, suffix]) => (
      <label className="param-row" key={key}>
        <span className="param-label"><span>{label}</span><span className="value">{value[key]}{suffix}</span></span>
        <input type="range" min={min} max={max} step={step} value={value[key]} aria-label={label} onChange={(event) => onChange({ [key]: Number(event.target.value) })} />
      </label>
    ))}
    <p className="control-help">Lens and view direction shape the presentation without changing the object.</p>
  </div>;
}

function PresentationControls({ value, onChange }: { value: PresentationState; onChange(patch: Partial<PresentationState>): void }) {
  return <div className="presentation-controls">
    <label className="param-row"><span className="param-label"><span>Backdrop</span></span><select aria-label="Backdrop" value={value.backdrop} onChange={(event) => onChange({ backdrop: event.target.value as PresentationState['backdrop'] })}><option value="environment">Environment</option><option value="gradient">Gradient</option><option value="transparent">Transparent</option></select></label>
    <label className="param-label" style={{ cursor: 'pointer' }}><span>Floor shadow</span><input type="checkbox" checked={value.floorShadow} onChange={(event) => onChange({ floorShadow: event.target.checked })} /></label>
    {value.floorShadow && <>
      <label className="param-row"><span className="param-label"><span>Shadow strength</span><span className="value">{value.shadowStrength.toFixed(2)}</span></span><input type="range" min="0" max="1" step="0.01" value={value.shadowStrength} aria-label="Shadow strength" onChange={(event) => onChange({ shadowStrength: Number(event.target.value) })} /></label>
      <label className="param-row"><span className="param-label"><span>Shadow softness</span><span className="value">{value.shadowSoftness.toFixed(2)}</span></span><input type="range" min="0" max="1" step="0.01" value={value.shadowSoftness} aria-label="Shadow softness" onChange={(event) => onChange({ shadowSoftness: Number(event.target.value) })} /></label>
    </>}
  </div>;
}

function DirectionalPad({ x, y, onChange }: { x: number; y: number; onChange(key: string, value: number): void }) {
  function update(event: React.PointerEvent<HTMLDivElement>): void {
    const rect = event.currentTarget.getBoundingClientRect();
    const nextX = Math.round((Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) * 2 - 1) * 100) / 100;
    const nextY = Math.round((1 - Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height))) * 100) / 100;
    onChange('lightX', nextX);
    onChange('lightY', nextY);
  }
  return (
    <div className="directional-pad-wrap">
      <div className="directional-pad-label">Directional position</div>
      <div
        className="directional-pad"
        role="img"
        aria-label={`Directional light position: horizontal ${x.toFixed(2)}, vertical ${y.toFixed(2)}`}
        onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); update(event); }}
        onPointerMove={(event) => { if (event.buttons === 1) update(event); }}
      >
        <span className="directional-pad-orb" style={{ left: `${((x + 1) / 2) * 100}%`, top: `${(1 - y) * 100}%` }} aria-hidden="true" />
      </div>
      <p className="control-help">Drag the lamp across the pad. Sliders above remain keyboard accessible.</p>
    </div>
  );
}

function Section({
  id,
  title,
  open,
  onToggle,
  children,
}: {
  id: SectionId;
  title: string;
  open: boolean;
  onToggle(id: SectionId): void;
  children: React.ReactNode;
}) {
  return (
    <div className="section">
      <button
        type="button"
        className="section-header"
        onClick={() => onToggle(id)}
        aria-expanded={open}
        aria-controls={`section-body-${id}`}
        data-testid={`section-header-${id}`}
      >
        <span>{title}</span>
        <span className="section-icon" aria-hidden="true">{open ? '−' : '+'}</span>
      </button>
      {open && <div className="section-body" id={`section-body-${id}`}>{children}</div>}
    </div>
  );
}
