import { useEffect, useRef, useState } from 'react';
import { optionTabIndex, useOptionKeys } from './optionKeys';
import * as THREE from 'three';
import { applyFraming, computeFraming, DEFAULT_SUBJECT_RADIUS, fovForLens, materialRegistry, shapeRegistry } from 'forma';
import { cinematicStudy } from 'forma/content';
import type { ShapeCreateContext } from 'forma';
import type { DefinitionPickerEntry } from './DefinitionPicker';

interface ShapePreviewGridProps {
  entries: DefinitionPickerEntry[];
  selectedId: string;
  cinematic?: boolean;
  onSelect(id: string): void;
}

/** One renderer serves every visible cell; failed captures leave the CSS preview in place. */
export function ShapePreviewGrid({ entries, selectedId, onSelect, cinematic }: ShapePreviewGridProps) {
  const [previews, setPreviews] = useState<Record<string, string>>({});

  useEffect(() => {
    let disposed = false;
    const next: Record<string, string> = {};
    let renderer: THREE.WebGLRenderer | undefined;

    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
        powerPreference: 'low-power',
      });
      const side = cinematic ? 96 : 64;
      renderer.setSize(side, side, false);
      renderer.setPixelRatio(1);
      renderer.setClearColor(cinematic ? 0x05060c : 0x000000, cinematic ? 1 : 0);
      renderer.outputColorSpace = THREE.SRGBColorSpace;

      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xf4f0e8, 0x7b756b, 1.8));
      const key = new THREE.DirectionalLight(0xffffff, 2.4);
      key.position.set(3, 4, 5);
      scene.add(key);
      const fill = new THREE.DirectionalLight(0xd9d4ca, 1.2);
      fill.position.set(-4, 1, 2);
      scene.add(fill);
      const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 100);
      const finish = cinematic ? materialRegistry.require('optics') : undefined;
      const resources: { dispose(): void }[] = [];
      const registry = { track: (resource: THREE.Material | THREE.BufferGeometry) => resources.push(resource) } as unknown as ShapeCreateContext['registry'];
      const material = finish
        ? finish.create(finish.defaultParameters, { registry })
        : new THREE.MeshStandardMaterial({ color: 0xe6e0d6, roughness: 0.48, metalness: 0.02 });
      const sharedCount = resources.length;

      for (const entry of entries) {
        let mesh: THREE.Mesh | undefined;
        try {
          const definition = shapeRegistry.require(entry.id);
          const study = cinematic ? cinematicStudy(entry.id) : undefined;
          const geometry = definition.create(study?.composition.shapeParams ?? definition.defaultParameters, { registry });
          geometry.computeBoundingSphere();
          const sphere = geometry.boundingSphere;
          if (!sphere || !Number.isFinite(sphere.radius) || sphere.radius <= 0) throw new Error('invalid preview bounds');
          mesh = new THREE.Mesh(geometry, material);
          scene.add(mesh);
          if (study?.shot && finish) {
            const shot = study.shot;
            finish.update?.(material, study.composition.materialParams);
            mesh.scale.setScalar(DEFAULT_SUBJECT_RADIUS / sphere.radius);
            camera.fov = fovForLens(shot.lensMm);
            camera.position.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - shot.elevation), THREE.MathUtils.degToRad(shot.azimuth));
            applyFraming(camera, scene.position, side, side, computeFraming(camera.fov, side, side, shot));
          } else {
            const front = definition.category === 'optics';
            const distance = Math.max(sphere.radius * (front ? 4.4 : 2.7), 0.5);
            if (front) camera.position.set(0, 0, distance);
            else camera.position.set(distance * 0.72, distance * 0.48, distance);
            camera.near = Math.max(0.01, distance - sphere.radius * 2);
            camera.far = distance + sphere.radius * 2;
            camera.updateProjectionMatrix();
          }
          mesh.position.copy(sphere.center).multiplyScalar(-mesh.scale.x);
          camera.lookAt(0, 0, 0);
          renderer.render(scene, camera);
          next[entry.id] = renderer.domElement.toDataURL('image/png');
        } catch {
          // CSS thumbnail remains the safe fallback for unsupported/custom shapes.
        } finally {
          if (mesh) scene.remove(mesh);
          for (const geometry of resources.splice(sharedCount)) geometry.dispose();
        }
      }
      if (!finish) material.dispose();
      for (const resource of resources) resource.dispose();
    } catch {
      // WebGL can be unavailable in Safari privacy mode, tests, or low-power embeds.
    } finally {
      renderer?.dispose();
      renderer?.forceContextLoss();
    }

    if (!disposed) setPreviews(next);
    return () => { disposed = true; };
  }, [cinematic, entries.map((entry) => entry.id).join('|')]);

  const gridRef = useRef<HTMLDivElement>(null);
  const onKeyDown = useOptionKeys(gridRef);
  const ids = entries.map((entry) => entry.id);
  return (
    <div className="picker-grid" role="listbox" aria-label="shape options" ref={gridRef} onKeyDown={onKeyDown}>
      {entries.length === 0 && <div className="empty-state">No shape options match this search.</div>}
      {entries.map((entry, index) => (
        <button
          key={entry.id}
          type="button"
          tabIndex={optionTabIndex(index, entry.id, selectedId, ids)}
          className={`picker-cell${entry.id === selectedId ? ' selected' : ''}`}
          onClick={() => onSelect(entry.id)}
          title={entry.category}
          role="option"
          aria-selected={entry.id === selectedId}
          aria-label={`${entry.label}, ${entry.category}${entry.id === selectedId ? ', selected' : ''}`}
        >
          {previews[entry.id] ? (
            <img className="picker-thumb shape-preview" src={previews[entry.id]} alt="" aria-hidden="true" />
          ) : (
            <span className="picker-thumb" data-kind="shape" data-id={entry.id} aria-hidden="true" />
          )}
          <span className="picker-name">{entry.label}</span>
          <span className="picker-category">{entry.category}</span>
        </button>
      ))}
    </div>
  );
}
