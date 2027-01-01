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
  // A smooth colour gradient needs contrast in the reflected light.
  // Keep its colour on the page and use a darker room behind the panels.
  const theme = background instanceof THREE.Texture && background.userData.themeGradient;
  const bright = background instanceof THREE.Color && backdropLuminance > 0.75;
  {
    const skyMaterial = new THREE.MeshBasicMaterial({ side: THREE.BackSide, toneMapped: false });
    if (background instanceof THREE.Texture) skyMaterial.map = background;
    else skyMaterial.color.copy(background ?? new THREE.Color(0x3a3d48));
    if (bright || theme) skyMaterial.color.multiplyScalar(bright ? 0.18 : 0.32);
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
    if (bright || theme || (background instanceof THREE.Texture && background.userData.studioSweep)) {
      // A broad window, rim strip and low bounce. The dark cards either
      // side of the strip keep the edge of the glass visible against the
      // sweep and give the shallow pool a horizon to reflect.
      panel(key.multiply(new THREE.Color(6.1, 6, 5.85)), 3.72, 6, [-5, 3, 4]);
      panel(new THREE.Color(4.3, 4.9, 5.4), 1.05, 7, [6, 0, -4]);
      panel(new THREE.Color(0.035, 0.05, 0.064), 9, 1.5, [0.55, 0, -6]);
      panel(new THREE.Color(4.1, 4.75, 5.1), theme ? 3.9 : 6, 0.85, theme ? [-3.25, 0.7, -6] : [-0.8, 1.85, -6]);
      panel(new THREE.Color(1.7, 1.72, 1.86), 5, 0.95, theme ? [2.6, -4, 2] : [0, -4, 4]);
      panel(new THREE.Color(0.04, 0.044, 0.052), 1.45, 6.8, [5, 0, 2.48]);
    } else {
      panel(key.multiplyScalar(2.4), 5, 3.5, [-5, 5, 5]);
      panel(new THREE.Color(0.75, 0.82, 1).multiplyScalar(1.3), 2, 6, [6, 1, -5]);
    }

    const darkness = Math.min(1, Math.max(0, 1 - backdropLuminance / 0.3));
    if (darkness > 0) {
      if (background instanceof THREE.Color) {
        // Keep dark metal legible from the front and catch the back of
        // glass with a narrow strip in a room without a skyline.
        panel(new THREE.Color(8, 7.65, 7.5), 5, 5, [-4, 2, 3]);
        panel(new THREE.Color(11, 12, 13), 1, 7, [4.5, 1, -4]);
        panel(new THREE.Color(2.2, 2.6, 3), 6, 0.7, [1, -1, 5]);
      }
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

/**
 * Combine screen refraction with the light behind the object. Three
 * projects a point one thickness into the glass onto the background.
 * On a smooth gradient much of the face can end up the same colour.
 * Estimate the outgoing direction with two symmetric bends through a
 * round body. Let more of the room through at the rim, less through
 * thin or frosted surfaces. A second window is visible even when it
 * falls outside the screen.
 *
 * Empty space in the transmission buffer is half-alpha white. On a
 * transparent canvas replace that contribution with scattered light.
 * Keep enough opacity for the edges and glints to survive compositing.
 */
export const GLASS_TRANSMISSION = `#include <transmission_fragment>
#ifdef USE_TRANSMISSION
{
  vec3 light = vec3(.1 * material.roughness + .74 * (transmitted.a - .5));
  #ifdef ENVMAP_TYPE_CUBE_UV
  vec3 ray = refract(-v, n, 1. / material.ior);
  float bend = material.thickness / (material.thickness + .4);
  vec3 exitDir = normalize(mix(-v, reflect(v, ray), bend));
  vec3 room = textureCubeUV(envMap, envMapRotation * exitDir, material.roughness).rgb * envMapIntensity;
  light += min(vec3(.46), room * .13);
  if (transmitted.a >= .999) {
    vec3 tint = material.diffuseContribution * volumeAttenuation(material.thickness, material.attenuationColor, material.attenuationDistance);
    float weight = (.86 - .66 * abs(dot(n, v))) * bend * (1. - material.roughness) * min(1., envMapIntensity);
    totalDiffuse += (min(vec3(1.3), room * .63) * tint - transmitted.rgb) * weight * material.transmission;
  }
  #endif
  if (transmitted.a < .999) {
    totalDiffuse -= (1. - light) * transmitted.rgb * material.transmission;
    float coverage = 1. - (1. - material.transmissionAlpha) * (.23 + 1.24 * abs(dot(n, v)));
    float glint = 1.1 * sqrt(max(0., max3(totalSpecular + totalDiffuse)));
    material.transmissionAlpha = saturate(max(coverage, glint));
  }
}
#endif
`;
