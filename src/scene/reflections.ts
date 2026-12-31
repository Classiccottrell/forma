import * as THREE from 'three';

/** Builds a prefiltered environment map from an environment's own look, so reflective
 * materials (chrome, glass, gold) have a world to reflect in every environment, not
 * only those that load an HDR. Both solid and liquid sample the same backdrop
 * and lighting panels.
 *
 * Returns null where it can't be built (a headless renderer without WebGL), so callers
 * simply keep the environment's lights as the only lighting. */
function buildReflectionWorld(
  background: THREE.Color | THREE.Texture | null,
  keyColor: THREE.Color,
  backdropLuminance: number,
): { scene: THREE.Scene; disposables: { dispose(): void }[] } {
  const scene = new THREE.Scene();
  const disposables: { dispose(): void }[] = [];
  // The Softbox backdrop can be visible while its HDR is in flight
  // or offline. A uniform white sky would hide silver against it.
  const bright = background instanceof THREE.Color && backdropLuminance > 0.75;
  {
    const skyMaterial = new THREE.MeshBasicMaterial({ side: THREE.BackSide, toneMapped: false });
    if (background instanceof THREE.Texture) skyMaterial.map = background;
    else skyMaterial.color.copy(background ?? new THREE.Color(0x3a3d48));
    if (bright) skyMaterial.color.multiplyScalar(0.18);
    const skyGeometry = new THREE.SphereGeometry(10, 48, 24);
    disposables.push(skyMaterial, skyGeometry);
    scene.add(new THREE.Mesh(skyGeometry, skyMaterial));

    // Soft boxes: values above 1 survive into the half-float map, so they read as light
    // sources in reflections rather than as a pale patch of the background.
    const panelGeometry = new THREE.PlaneGeometry(1, 1);
    disposables.push(panelGeometry);
    const panel = (color: THREE.Color, w: number, h: number, pos: [number, number, number]) => {
      const material = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, toneMapped: false });
      disposables.push(material);
      const mesh = new THREE.Mesh(panelGeometry, material);
      mesh.scale.set(w, h, 1);
      mesh.position.set(...pos);
      mesh.lookAt(0, 0, 0);
      scene.add(mesh);
    };
    const key = keyColor.clone().lerp(new THREE.Color(1, 1, 1), 0.5);
    if (bright || (background instanceof THREE.Texture && background.userData.studioSweep)) {
      // A broad window, rim strip and low bounce. The dark cards either
      // side of the strip keep the edge of the glass visible against the
      // sweep and give the shallow pool a horizon to reflect.
      panel(key.multiply(new THREE.Color(6.1, 6, 5.85)), 3.72, 6, [-5, 3, 4]);
      panel(new THREE.Color(4.3, 4.9, 5.4), 1.05, 7, [6, 0, -4]);
      panel(new THREE.Color(0.035, 0.05, 0.064), 9, 1.5, [0.55, 0, -6]);
      panel(new THREE.Color(4.1, 4.75, 5.1), 6, 0.85, [-0.8, 1.85, -6]);
      panel(new THREE.Color(1.7, 1.72, 1.86), 5, 0.95, [0, -4, 4]);
      panel(new THREE.Color(0.04, 0.044, 0.052), 1.45, 6.8, [5, 0, 2.48]);
    } else {
      panel(key.multiplyScalar(2.4), 5, 3.5, [-5, 5, 5]);
      panel(new THREE.Color(0.75, 0.82, 1).multiplyScalar(1.3), 2, 6, [6, 1, -5]);
    }

    const darkness = Math.min(1, Math.max(0, 1 - backdropLuminance / 0.3));
    if (darkness > 0) {
      const glow = keyColor.clone().lerp(new THREE.Color(1, 1, 1), 0.4);
      const bandMaterial = new THREE.MeshBasicMaterial({ color: glow.clone().multiplyScalar(0.55 * darkness), side: THREE.BackSide, toneMapped: false });
      const bandGeometry = new THREE.CylinderGeometry(9, 9, 1.6, 48, 1, true);
      const floorMaterial = new THREE.MeshBasicMaterial({ color: glow.clone().multiplyScalar(0.18 * darkness), side: THREE.DoubleSide, toneMapped: false });
      const floorGeometry = new THREE.CircleGeometry(8, 48);
      disposables.push(bandMaterial, bandGeometry, floorMaterial, floorGeometry);
      const band = new THREE.Mesh(bandGeometry, bandMaterial);
      band.position.y = -0.4;
      const floor = new THREE.Mesh(floorGeometry, floorMaterial);
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -4;
      scene.add(band, floor);
    }
  }
  return { scene, disposables };
}

export function createReflectionMap(
  renderer: THREE.WebGLRenderer,
  background: THREE.Color | THREE.Texture | null,
  keyColor: THREE.Color,
  /** 0..1 lightness of the backdrop. Dark backdrops get a horizon band and floor glow,
   * or a mirror finish reflects nothing and the object's body disappears. */
  backdropLuminance = 0.5,
): THREE.WebGLRenderTarget | null {
  let world: ReturnType<typeof buildReflectionWorld> | null = null;
  try {
    world = buildReflectionWorld(background, keyColor, backdropLuminance);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const target = pmrem.fromScene(world.scene, 0.03);
    pmrem.dispose();
    return target;
  } catch {
    return null;
  } finally {
    for (const d of world?.disposables ?? []) d.dispose();
  }
}

/** The same world as a mip-mapped cube map, for the liquid: it reflects this directly
 * (sharp for a mirror, blurred for rough or painted liquid, and its blurriest level
 * stands in for ambient light). Returns null where it can't be built. */
export function createReflectionCube(
  renderer: THREE.WebGLRenderer,
  background: THREE.Color | THREE.Texture | null,
  keyColor: THREE.Color,
  backdropLuminance = 0.5,
  size = 128,
): THREE.WebGLCubeRenderTarget | null {
  let world: ReturnType<typeof buildReflectionWorld> | null = null;
  try {
    world = buildReflectionWorld(background, keyColor, backdropLuminance);
    const target = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    new THREE.CubeCamera(0.1, 50, target).update(renderer, world.scene);
    return target;
  } catch {
    return null;
  } finally {
    for (const d of world?.disposables ?? []) d.dispose();
  }
}
