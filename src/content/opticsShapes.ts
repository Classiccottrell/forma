import * as THREE from 'three';
import { defineShape } from '../registry/instances.js';
import type { NumberParamSchema, ShapeCreateContext } from '../types.js';

const { PI, sin, cos } = Math;
const tau = 2 * PI;

// Imported compositions can bypass slider limits. Bound the plate count before
// allocating buffers, and keep the inner bevel clear of the outer one.
function controls<S extends Record<string, NumberParamSchema>>(schema: S, params: Record<string, number>) {
  const values = {} as Record<keyof S, number>;
  for (const key in schema) {
    const spec = schema[key];
    const value = Number.isFinite(params[key]) ? THREE.MathUtils.clamp(params[key], spec.min, spec.max) : spec.default;
    values[key] = spec.step === 1 ? Math.round(value) : value;
  }
  return values;
}

function signedPower(x: number, exponent: number): number {
  return Math.sign(x) * Math.pow(Math.abs(x), exponent);
}

// Optics studio.js: sweep a bevel profile around a superellipse. Closed plates
// use two cap fans, open frames continue around the inside of the aperture.
function sculpture(
  ctx: ShapeCreateContext, count: number, segments: number, exponent: number,
  [x, y, z]: [number, number, number], hollow = true,
) {
  const stride = hollow ? 10 : 6;
  const vertices = count * (segments * stride + (hollow ? 0 : 2));
  const position = new THREE.BufferAttribute(new Float32Array(vertices * 3), 3);
  const normal = new THREE.BufferAttribute(new Float32Array(vertices * 3), 3);
  const uv = new THREE.BufferAttribute(new Float32Array(vertices * 2), 2);
  const optics = new THREE.BufferAttribute(new Float32Array(vertices * 4), 4);
  const indices = new Uint16Array(count * segments * stride * 6);
  const contour = Array.from({ length: segments }, (_, j) => {
    const t = tau * j / segments;
    return [signedPower(cos(t), exponent), signedPower(sin(t), exponent),
      signedPower(cos(t), 2 - exponent), signedPower(sin(t), 2 - exponent)];
  });
  let vertex = 0, index = 0;
  const edge = new THREE.Vector3(), outward = new THREE.Vector3(), point = new THREE.Vector3();

  function face(a: number, b: number, c: number) {
    indices[index++] = a;
    indices[index++] = b;
    indices[index++] = c;
  }

  function solid(
    center: THREE.Vector3, u: THREE.Vector3, v: THREE.Vector3, w: THREE.Vector3,
    rx: number, ry: number, depth: number, phase: number, ao: number, inner = 0,
    blockers: THREE.Vector3[] = [],
  ) {
    const rim = Math.min(0.14, depth * 0.35 / Math.min(rx, ry));
    // Radius, axial position, radial normal, axial normal.
    const rings = [
      [1 - rim, -1, 0, -1], [1 - rim * 0.24, -0.92, 0.68, -0.72], [1, -0.69, 1, 0],
      [1, 0.69, 1, 0], [1 - rim * 0.24, 0.92, 0.68, 0.72], [1 - rim, 1, 0, 1],
    ];
    if (hollow) rings.push([inner + rim, 1, 0, 1], [inner, 0.7, -1, 0], [inner, -0.7, -1, 0], [inner + rim, -1, 0, -1]);
    const start = vertex;
    const cap = start + segments * stride;
    for (let j = 0; j < segments; j++) {
      const [px, py, nx, ny] = contour[j];
      edge.copy(u).multiplyScalar(px * rx).addScaledVector(v, py * ry);
      outward.copy(u).multiplyScalar(nx / rx).addScaledVector(v, ny / ry).normalize();
      let ambient = ao;
      point.addVectors(center, edge);
      for (const c of blockers) {
        const dx = c.x - point.x, dy = c.y - point.y, dz = c.z - point.z;
        const d = dx * dx + dy * dy + dz * dz;
        const facing = dx * outward.x + dy * outward.y + dz * outward.z;
        if (d < 3.5) ambient *= 1 - 0.13 * Math.max(0, facing) * (1 - d / 3.5) / (0.22 + d);
      }
      for (const [r, d, b, a] of rings) {
        point.copy(center).addScaledVector(edge, r).addScaledVector(w, d * depth);
        position.setXYZ(vertex, point.x, point.y, point.z);
        normal.setXYZ(vertex, outward.x * b + w.x * a, outward.y * b + w.y * a, outward.z * b + w.z * a);
        optics.setXYZW(vertex, r, phase, ambient, b);
        // Offset the side walls slightly in UV space so their triangles have area.
        const radius = (r + d * rim * 0.1) / (1 + rim * 0.1);
        uv.setXY(vertex++, 0.5 + px * radius * 0.5, 0.5 + py * radius * 0.5);
      }
      const left = start + j * stride, right = start + (j + 1) % segments * stride;
      for (let k = 0; k < (hollow ? stride : stride - 1); k++) {
        const next = (k + 1) % stride;
        face(left + k, right + k, left + next);
        face(left + next, right + k, right + next);
      }
      if (!hollow) {
        face(cap, right, left);
        face(cap + 1, left + stride - 1, right + stride - 1);
      }
    }
    if (!hollow) for (const side of [-1, 1]) {
      point.copy(center).addScaledVector(w, side * depth);
      position.setXYZ(vertex, point.x, point.y, point.z);
      normal.setXYZ(vertex, w.x * side, w.y * side, w.z * side);
      optics.setXYZW(vertex, 0, phase, ao, 0);
      uv.setXY(vertex++, 0.5, 0.5);
    }
  }

  function finish() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', position);
    geometry.setAttribute('normal', normal);
    geometry.setAttribute('uv', uv);
    geometry.setAttribute('optics', optics);
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    // The studio's turn() applies Z, X, then the inverse Y rotation.
    geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x, -y, z, 'YXZ')));
    ctx.registry.track(geometry);
    return geometry;
  }
  return { solid, finish };
}

function knotPath(t: number) {
  return new THREE.Vector3(0.81 * sin(t) + 1.42 * sin(2 * t), 0.81 * cos(t) - 1.42 * cos(2 * t), 0.93 * sin(3 * t));
}

const ribbonKnot = defineShape({
  id: 'ribbon-knot', label: 'Ribbon Knot', category: 'optics',
  parameterSchema: {
    plates: { kind: 'number', min: 48, max: 224, step: 1, default: 196, rebuild: true },
    twists: { kind: 'number', min: 0, max: 5, step: 1, default: 2, rebuild: true },
    width: { kind: 'number', min: 0.5, max: 1.3, step: 0.01, default: 1, rebuild: true },
  },
  defaultParameters: { plates: 196, twists: 2, width: 1 },
  create(params, ctx) {
    const { plates, twists, width } = controls(this.parameterSchema, params);
    const { solid, finish } = sculpture(ctx, plates, 48, 0.46, [-0.16, -0.46, 0.43], false);
    const blockers = Array.from({ length: 78 }, (_, i) => knotPath(i * tau / 78));
    const up = new THREE.Vector3(0, 0, 1);
    for (let i = 0; i < plates; i++) {
      const t = i * tau / plates;
      const w = knotPath(t + 0.001).sub(knotPath(t - 0.001));
      const depth = w.length() * tau / plates * 180;
      w.normalize();
      const twist = t * twists + 0.35 * sin(3 * t);
      const u = new THREE.Vector3().crossVectors(w, up).normalize().applyAxisAngle(w, twist);
      const v = new THREE.Vector3().crossVectors(w, u);
      solid(knotPath(t), u, v, w, width * (0.63 + 0.12 * cos(3 * t)), width * (0.43 + 0.07 * sin(3 * t)),
        depth, t, 0.85 + 0.15 * cos(3 * t), 0, blockers);
    }
    return finish();
  },
});

const waveFrames = defineShape({
  id: 'wave-frames', label: 'Wave Frames', category: 'optics',
  parameterSchema: {
    frames: { kind: 'number', min: 12, max: 100, step: 1, default: 81, rebuild: true },
    twist: { kind: 'number', min: -2.5, max: 2.5, step: 0.01, default: 1.35, rebuild: true },
    wave: { kind: 'number', min: 0, max: 2, step: 0.01, default: 1, rebuild: true },
  },
  defaultParameters: { frames: 81, twist: 1.35, wave: 1 },
  create(params, ctx) {
    const { frames, twist, wave } = controls(this.parameterSchema, params);
    const { solid, finish } = sculpture(ctx, frames, 64, 0.65, [-0.28, -0.27, -0.57]);
    const w = new THREE.Vector3(1, 0, 0);
    for (let i = 0; i < frames; i++) {
      const s = i / (frames - 1), a = PI * (s * twist - 0.55);
      const u = new THREE.Vector3(0, cos(a), sin(a));
      const center = new THREE.Vector3((s - 0.5) * 4.28, wave * 0.51 * sin(tau * s), wave * 0.48 * cos(tau * s));
      solid(center, u, new THREE.Vector3().crossVectors(w, u), w, 1.76, 0.69, 0.016, tau * s, 0.9, 0.91);
    }
    return finish();
  },
});

const irisStack = defineShape({
  id: 'iris-stack', label: 'Iris Stack', category: 'optics',
  parameterSchema: {
    plates: { kind: 'number', min: 7, max: 45, step: 1, default: 33, rebuild: true },
    twist: { kind: 'number', min: -1.5, max: 1.5, step: 0.01, default: 0.21, rebuild: true },
    opening: { kind: 'number', min: 0.12, max: 0.86, step: 0.01, default: 0.49, rebuild: true },
  },
  defaultParameters: { plates: 33, twist: 0.21, opening: 0.49 },
  create(params, ctx) {
    const { plates, twist, opening } = controls(this.parameterSchema, params);
    const { solid, finish } = sculpture(ctx, plates, 76, 0.24, [0.616, 0.505, 2.347]);
    const w = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < plates; i++) {
      const s = i / (plates - 1), a = PI * twist * (s - 0.5);
      const u = new THREE.Vector3(cos(a), 0, sin(a));
      const center = new THREE.Vector3(0, (s - 0.5) * 3.12, 0);
      solid(center, u, new THREE.Vector3().crossVectors(w, u), w, 1.48, 1.48, 0.033, s * tau, 0.93, opening);
    }
    return finish();
  },
});

const orbitRings = defineShape({
  id: 'orbit-rings', label: 'Orbit Rings', category: 'optics',
  parameterSchema: {
    rings: { kind: 'number', min: 3, max: 21, step: 1, default: 19, rebuild: true },
    twist: { kind: 'number', min: -3, max: 3, step: 0.01, default: 1.24, rebuild: true },
    width: { kind: 'number', min: 0.05, max: 0.095, step: 0.001, default: 0.079, rebuild: true },
  },
  defaultParameters: { rings: 19, twist: 1.24, width: 0.079 },
  create(params, ctx) {
    const { rings, twist, width } = controls(this.parameterSchema, params);
    const { solid, finish } = sculpture(ctx, rings, 160, 1, [-0.838, 1.342, 3.12]);
    const center = new THREE.Vector3(), v = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < rings; i++) {
      const s = i / (rings - 1), a = PI * twist * s, r = 2.41 - 1.95 * s;
      const u = new THREE.Vector3(cos(a), 0, sin(a));
      solid(center, u, v, new THREE.Vector3().crossVectors(u, v), r, r, 0.069, tau * s, 0.95, 1 - width / r);
    }
    return finish();
  },
});

export const opticsShapes = [ribbonKnot, waveFrames, irisStack, orbitRings];
