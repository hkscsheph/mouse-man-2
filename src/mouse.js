import * as THREE from 'three';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';

const PATCH_KEYS = ['leftEye', 'rightEye', 'nose', 'mouth'];
const CURVED_PATCHES = new Set(PATCH_KEYS);
const SCALED_PATCHES = new Set(['leftEye', 'rightEye', 'mouth']);
const EYE_PATCHES = new Set(['leftEye', 'rightEye']);

export const UNIFORM_COLORS = Object.freeze([0x171719, 0xe9e9e3, 0x66764f, 0x651e30, 0x3e376d]);

const HEAD_SURFACE = { centerX: 0, centerY: 0, centerZ: 0, x: 0.46 * 1.02, y: 0.46 * 0.98, z: 0.46 * 0.96 };
const FACE_SURFACE_OFFSET = 0.004;
const shared = {
  ready: false,
};

/** Global scale for projected eyes and mouth. */
let featureScale = 1;

export function getFeatureScale() {
  return featureScale;
}

export function setFeatureScale(value) {
  featureScale = THREE.MathUtils.clamp(Number(value) || 1, 2, 3.6);
}

let eyePosition = 0;

export function getEyePosition() {
  return eyePosition;
}

export function setEyePosition(value) {
  eyePosition = THREE.MathUtils.clamp(Number(value) || 0, -0.15, 0.15);
}

let nostrilScale = 2.4;

export function getNostrilScale() {
  return nostrilScale;
}

export function setNostrilScale(value) {
  nostrilScale = THREE.MathUtils.clamp(Number(value) || 1, 2, 3.6);
}

function boundedFaceSetting(value, min, max) {
  if (value == null) return undefined;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? THREE.MathUtils.clamp(numeric, min, max) : undefined;
}

export const DEFAULT_PART_TUNING = Object.freeze({
  chestPositionX: 0,
  chestPositionY: 0,
  chestPositionZ: -0.1,
  chestTilt: (30 * Math.PI) / 180,
  earPosition: 0.1,
  earTilt: (-25 * Math.PI) / 180,
});

export function applyMousePartTuning(mouse, tuning = DEFAULT_PART_TUNING) {
  const settings = { ...DEFAULT_PART_TUNING, ...tuning };
  const { chest, body, ears } = mouse.userData.tuneParts;
  chest.position.set(
    chest.userData.tuneBaseX + settings.chestPositionX * body.scale.x,
    chest.userData.tuneBaseY + settings.chestPositionY * body.scale.y,
    chest.userData.tuneBaseZ + settings.chestPositionZ * body.scale.z,
  );
  chest.rotation.x = chest.userData.tuneBaseRotationX + settings.chestTilt;
  for (const ear of ears) {
    ear.position.z = ear.userData.tuneBaseZ + settings.earPosition;
    ear.rotation.x = ear.userData.tuneBaseRotationX + settings.earTilt;
  }
  mouse.userData.partTuning = settings;
}

function feltNormal() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const a = Math.sin(x * 0.65) * Math.cos(y * 0.5);
      const b = Math.sin(x * 1.25 + y * 0.45) * Math.cos(y * 1.05);
      height[y * size + x] = a * 0.65 + b * 0.35;
    }
  }
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = y * size + x;
      const left = height[y * size + ((x - 1 + size) % size)];
      const right = height[y * size + ((x + 1) % size)];
      const down = height[((y - 1 + size) % size) * size + x];
      const up = height[((y + 1) % size) * size + x];
      image.data[i * 4] = 128 + (right - left) * 22;
      image.data[i * 4 + 1] = 128 + (up - down) * 22;
      image.data[i * 4 + 2] = 255;
      image.data[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.5, 3.5);
  return tex;
}

function fabricNormal() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = (y * size + x) * 4;
      image.data[i] = 128 + 16 * Math.cos(x * Math.PI / 2);
      image.data[i + 1] = 128 + 16 * Math.cos(y * Math.PI / 2);
      image.data[i + 2] = 252;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3);
  return texture;
}

function uniformBadgeMaterial() {
  if (!shared.uniformBadgeMaterial) {
    const texture = new THREE.TextureLoader().load(
      new URL('./school-badge.png', import.meta.url).href,
      (loadedTexture) => loadedTexture.dispatchEvent({ type: 'load' }),
      undefined,
      (error) => console.error('Could not load the school badge texture', error),
    );
    texture.colorSpace = THREE.SRGBColorSpace;
    shared.uniformBadgeMaterial = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
  }
  return shared.uniformBadgeMaterial;
}

function taperedTube(curve, segments, radiusAt, radial) {
  const frames = curve.computeFrenetFrames(segments, false);
  const points = curve.getSpacedPoints(segments);
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const radius = typeof radiusAt === 'function'
      ? radiusAt(t)
      : radiusAt[0] + (radiusAt[1] - radiusAt[0]) * t;
    const center = points[i];
    const normal = frames.normals[i];
    const binormal = frames.binormals[i];
    for (let j = 0; j <= radial; j += 1) {
      const angle = (j / radial) * Math.PI * 2;
      const x = Math.cos(angle);
      const y = Math.sin(angle);
      positions.push(
        center.x + (normal.x * x + binormal.x * y) * radius,
        center.y + (normal.y * x + binormal.y * y) * radius,
        center.z + (normal.z * x + binormal.z * y) * radius,
      );
      uvs.push(j / radial, t);
    }
  }
  for (let i = 0; i < segments; i += 1) {
    for (let j = 0; j < radial; j += 1) {
      const a = i * (radial + 1) + j;
      const b = a + radial + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Soft mid-limb swell without a separate joint mesh. */
function limbRadius(start, end, bulgeT, bulge) {
  return (t) => {
    const base = start + (end - start) * t;
    const swell = Math.exp(-((t - bulgeT) ** 2) / (2 * 0.035));
    return base + bulge * swell;
  };
}

function buildShared() {
  if (shared.ready) return shared;
  const normalMap = feltNormal();
  const uniformNormalMap = fabricNormal();
  shared.fur = new THREE.MeshStandardMaterial({
    color: 0xe3944a,
    roughness: 0.78,
    metalness: 0,
    normalMap,
    normalScale: new THREE.Vector2(0.14, 0.14),
  });
  shared.belly = new THREE.MeshStandardMaterial({
    color: 0xf3d2b8,
    roughness: 0.62,
    metalness: 0,
  });
  shared.uniformShirt = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0,
    normalMap: uniformNormalMap,
    normalScale: new THREE.Vector2(0.35, 0.35),
  });
  shared.uniformPants = new THREE.MeshStandardMaterial({
    color: 0x25272a,
    roughness: 0.88,
    metalness: 0,
    normalMap: uniformNormalMap,
    normalScale: new THREE.Vector2(0.25, 0.25),
  });
  shared.ear = new THREE.MeshStandardMaterial({
    color: 0xf0b0c0,
    roughness: 0.58,
    metalness: 0,
  });
  shared.nose = new THREE.MeshStandardMaterial({
    color: 0x7a5a9a,
    roughness: 0.45,
    metalness: 0.02,
  });
  shared.whisker = new THREE.MeshStandardMaterial({
    color: 0x4a3428,
    roughness: 0.48,
  });
  shared.accent = new THREE.MeshStandardMaterial({
    color: 0xd45a6a,
    roughness: 0.55,
    metalness: 0.04,
  });
  shared.metal = new THREE.MeshStandardMaterial({
    color: 0xc9b48a,
    roughness: 0.32,
    metalness: 0.62,
  });
  shared.lens = new THREE.MeshStandardMaterial({
    color: 0x1a1410,
    roughness: 0.2,
    metalness: 0.15,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
  });
  shared.shadow = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.1,
    depthWrite: false,
  });
  shared.decorBall = new THREE.SphereGeometry(0.08, 14, 12);
  shared.decorDisc = new THREE.SphereGeometry(0.1, 16, 12);
  shared.decorRing = new THREE.TorusGeometry(0.22, 0.032, 10, 28);
  shared.decorThinRing = new THREE.TorusGeometry(0.1, 0.012, 8, 24);
  shared.decorBox = new THREE.BoxGeometry(1, 1, 1);
  shared.decorCap = new THREE.SphereGeometry(0.28, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55);
  shared.decorCylinder = new THREE.CylinderGeometry(0.22, 0.24, 0.2, 20);
  shared.head = new THREE.SphereGeometry(0.46, 40, 28);
  // Pear from the turnaround: wide base, soft shoulder shelf, tapering to the neck.
  shared.body = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.02, 0.0),
      new THREE.Vector2(0.32, 0.03),
      new THREE.Vector2(0.46, 0.14),
      new THREE.Vector2(0.52, 0.34),
      new THREE.Vector2(0.5, 0.55),
      new THREE.Vector2(0.44, 0.78),
      new THREE.Vector2(0.4, 0.95),
      new THREE.Vector2(0.36, 1.08),
      new THREE.Vector2(0.24, 1.18),
      new THREE.Vector2(0.1, 1.24),
      new THREE.Vector2(0.02, 1.26),
    ],
    36,
  );
  shared.uniformShirtGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.525, 0.3),
      new THREE.Vector2(0.535, 0.36),
      new THREE.Vector2(0.54, 0.46),
      new THREE.Vector2(0.525, 0.5),
      new THREE.Vector2(0.515, 0.55),
      new THREE.Vector2(0.45, 0.78),
      new THREE.Vector2(0.41, 0.95),
      new THREE.Vector2(0.37, 1.08),
      new THREE.Vector2(0.255, 1.18),
      new THREE.Vector2(0.115, 1.24),
    ],
    36,
  );
  shared.uniformHemGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.529, 0.3),
      new THREE.Vector2(0.536, 0.33),
    ],
    36,
  );
  shared.uniformCollarGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.26, 1.18),
      new THREE.Vector2(0.158, 1.225),
    ],
    36,
  );
  shared.uniformPantsGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.02, 0),
      new THREE.Vector2(0.33, 0.03),
      new THREE.Vector2(0.47, 0.14),
      new THREE.Vector2(0.53, 0.34),
      new THREE.Vector2(0.53, 0.46),
      new THREE.Vector2(0.51, 0.5),
    ],
    36,
  );
  // Flat belly patch — sits on the pear face instead of a sphere that escapes the silhouette.
  shared.bellyGeo = new THREE.SphereGeometry(0.33, 28, 18);
  shared.snout = new THREE.SphereGeometry(0.2, 28, 20);
  shared.earGeo = Object.create(null); // sides → ear geometry cache
  shared.noseGeo = new THREE.SphereGeometry(0.055, 16, 12);
  shared.palm = new THREE.SphereGeometry(0.085, 16, 12);
  shared.finger = new THREE.CapsuleGeometry(0.016, 0.07, 4, 8);
  shared.foot = new THREE.SphereGeometry(0.135, 16, 12);
  shared.toe = new THREE.CapsuleGeometry(0.022, 0.08, 4, 8);
  // Arms bend around the pear, with a soft elbow and a tapered wrist.
  const armRadius = limbRadius(0.112, 0.062, 0.38, 0.018);
  const armCurves = [
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.08, 0.02, 0.0),
      new THREE.Vector3(-0.025, -0.08, 0.035),
      new THREE.Vector3(-0.11, -0.19, 0.065),
      new THREE.Vector3(-0.085, -0.31, 0.095),
      new THREE.Vector3(-0.035, -0.46, 0.11),
    ]),
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.08, 0.02, 0.0),
      new THREE.Vector3(0.025, -0.08, 0.035),
      new THREE.Vector3(0.11, -0.19, 0.065),
      new THREE.Vector3(0.085, -0.31, 0.095),
      new THREE.Vector3(0.035, -0.46, 0.11),
    ]),
  ];
  [shared.armL, shared.armR] = armCurves.map((curve) => taperedTube(curve, 20, armRadius, 12));
  [shared.sleeveL, shared.sleeveR] = armCurves.map((curve) => {
    const sleeve = taperedTube(curve, 20, (t) => armRadius(t) + 0.012, 12);
    sleeve.setDrawRange(0, 11 * 12 * 6);
    return sleeve;
  });
  [shared.cuffL, shared.cuffR] = armCurves.map((curve) => {
    const cuff = taperedTube(curve, 20, (t) => armRadius(t) + 0.014, 12);
    cuff.setDrawRange(10 * 12 * 6, 12 * 6);
    return cuff;
  });
  const badgeSleeve = new THREE.Mesh(shared.sleeveR);
  shared.uniformBadgeGeo = new DecalGeometry(
    badgeSleeve,
    new THREE.Vector3(0.145, -0.1, 0.13),
    new THREE.Euler(0, Math.PI / 4, 0),
    new THREE.Vector3(0.105, 0.105, 0.08),
  );
  // Short legs that emerge from the pear base rather than propping it up.
  const legRadius = limbRadius(0.13, 0.07, 0.4, 0.01);
  shared.legL = taperedTube(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.05, 0.12, 0.02),
      new THREE.Vector3(0.03, 0.02, 0.03),
      new THREE.Vector3(0.02, -0.1, 0.04),
      new THREE.Vector3(0.01, -0.2, 0.04),
      new THREE.Vector3(0, -0.28, 0.05),
    ]),
    14,
    legRadius,
    12,
  );
  shared.legR = taperedTube(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.05, 0.12, 0.02),
      new THREE.Vector3(-0.03, 0.02, 0.03),
      new THREE.Vector3(-0.02, -0.1, 0.04),
      new THREE.Vector3(-0.01, -0.2, 0.04),
      new THREE.Vector3(0, -0.28, 0.05),
    ]),
    14,
    legRadius,
    12,
  );
  shared.whiskerGeo = new THREE.CylinderGeometry(0.008, 0.003, 0.4, 5);
  shared.plane = new THREE.PlaneGeometry(1, 1, 16, 12);
  shared.tail = taperedTube(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.02, 0.48, -0.32),
      new THREE.Vector3(0.18, 0.32, -0.55),
      new THREE.Vector3(0.45, 0.3, -0.82),
      new THREE.Vector3(0.38, 0.55, -1.0),
      new THREE.Vector3(0.08, 0.78, -0.86),
      new THREE.Vector3(0.0, 0.64, -0.7),
    ]),
    28,
    [0.055, 0.018],
    8,
  );
  shared.ready = true;
  return shared;
}

// Only the darkest crease is lifted, and only a little. The iris and sclera stay
// put so the eyeball remains visible instead of blending into the lid.
const EYE_SHADE_MIN = 28;
const EYE_SHADE_MAX = 72;
const EYE_SHADE_TARGET = 96;
const EYE_SHADE_STRENGTH = 0.35;

const EYE_CONTRAST_MID = 118;
let eyeDisplayContrast = 1;
let eyeShadeEnabled = true;

export function contrastEyePixels(data, contrast) {
  const gain = Number(contrast) || 1;
  if (gain === 1) return;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 8) continue;
    for (let channel = 0; channel < 3; channel += 1) {
      const stretched = (data[i + channel] - EYE_CONTRAST_MID) * gain + EYE_CONTRAST_MID;
      data[i + channel] = Math.min(255, Math.max(0, stretched));
    }
  }
}

export function liftEyeShadePixels(data, width, height) {
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 8) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (luma <= EYE_SHADE_MIN || luma >= EYE_SHADE_MAX) continue;
    const lifted = luma + (EYE_SHADE_TARGET - luma) * EYE_SHADE_STRENGTH;
    const scale = lifted / luma;
    data[i] = Math.min(255, r * scale);
    data[i + 1] = Math.min(255, g * scale);
    data[i + 2] = Math.min(255, b * scale);
  }
  if (width > 0 && height > 0) bleedEyeFringe(data, width, height);
}

// Filtered transparent texels are black. Spread the eye color into that fringe
// so the 3D sample does not pick up a dark rim.
function bleedEyeFringe(data, width, height) {
  const src = new Uint8ClampedArray(data);
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let pass = 0; pass < 8; pass += 1) {
    src.set(data);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        if (src[i + 3] >= 230) continue;
        let best = -1;
        let bestA = src[i + 3];
        for (const [dx, dy] of dirs) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const j = (ny * width + nx) * 4;
          if (src[j + 3] > bestA) {
            bestA = src[j + 3];
            best = j;
          }
        }
        if (best >= 0) {
          data[i] = src[best];
          data[i + 1] = src[best + 1];
          data[i + 2] = src[best + 2];
        }
      }
    }
  }
}

function eyeLuma(r, g, b) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contrast and lift chosen from this eye photo so the iris stays between the crease and the lid. */
export function eyeAutotune(data) {
  const samples = [];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 8) continue;
    samples.push(eyeLuma(data[i], data[i + 1], data[i + 2]));
  }
  if (samples.length < 8) return { gain: 1, pivot: 118, lift: 0 };
  samples.sort((a, b) => a - b);
  const at = (portion) => samples[Math.min(samples.length - 1, Math.floor(samples.length * portion))];
  const shadow = at(0.1);
  const iris = at(0.5);
  const lid = at(0.9);
  const spread = Math.max(12, lid - shadow);
  // A modest spread keeps the eyeball readable on the small face plane.
  const gain = Math.min(1.12, Math.max(0.7, 84 / spread));
  const lift = iris < 96 ? (96 - iris) * 0.45 : 0;
  return { gain, pivot: iris, lift };
}

export function autotuneEyePixels(data, width, height) {
  const { gain, pivot, lift } = eyeAutotune(data);
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 8) continue;
    const luma = eyeLuma(data[i], data[i + 1], data[i + 2]);
    const shade = luma < pivot && lift > 0 ? lift * (1 - luma / Math.max(pivot, 1)) : 0;
    for (let channel = 0; channel < 3; channel += 1) {
      const stretched = (data[i + channel] - pivot) * gain + pivot + shade;
      data[i + channel] = Math.min(255, Math.max(0, stretched));
    }
  }
  if (width > 0 && height > 0) bleedEyeFringe(data, width, height);
}

function paintEyeShade(source, canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx?.drawImage || !ctx.getImageData || !ctx.putImageData) return false;
  if (canvas.width !== (source.width || canvas.width)) canvas.width = source.width || canvas.width;
  if (canvas.height !== (source.height || canvas.height)) canvas.height = source.height || canvas.height;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  let image;
  try {
    image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  } catch {
    return false;
  }
  autotuneEyePixels(image.data, canvas.width, canvas.height);
  ctx.putImageData(image, 0, 0);
  canvas.aspect = source.aspect;
  return true;
}

function eyeShadeCanvas(source) {
  const canvas = document.createElement('canvas');
  canvas.width = source.width || 192;
  canvas.height = source.height || 192;
  canvas.aspect = source.aspect;
  return paintEyeShade(source, canvas) ? canvas : source;
}

function textureForFace(canvas, key) {
  const shaded = eyeShadeEnabled && EYE_PATCHES.has(key) ? eyeShadeCanvas(canvas) : canvas;
  const tex = new THREE.CanvasTexture(shaded);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  if (shaded !== canvas) {
    tex.userData.eyeSource = canvas;
    tex.userData.eyeDisplay = shaded;
  }
  return tex;
}

function faceMaterial(canvas, key) {
  const material = new THREE.MeshBasicMaterial({
    map: textureForFace(canvas, key),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  if (eyeShadeEnabled && EYE_PATCHES.has(key)) material.toneMapped = false;
  return material;
}

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function bodyY(traits, referenceY) {
  return 0.08 + (referenceY - 0.08) * traits.bodyTall;
}

function hsl(h, s, l) {
  return new THREE.Color().setHSL(((h % 360) + 360) % 360 / 360, s, l);
}

/** Ear outline: 3–8 = regular polygon, 0 = circle. */
const EAR_SIDE_CHOICES = [3, 4, 5, 6, 7, 8, 0];

/** Regular n-gon with soft quadratic corners (still reads as that polygon). */
function roundedRegularPolygonShape(sides, radius, roundness = 0.5) {
  const shape = new THREE.Shape();
  const verts = [];
  for (let i = 0; i < sides; i += 1) {
    const a = (i / sides) * Math.PI * 2 - Math.PI / 2;
    verts.push({ x: Math.cos(a) * radius, y: Math.sin(a) * radius });
  }
  const maxR = radius * Math.sin(Math.PI / sides) * 0.9;
  // Fewer sides → larger fillets so triangles/squares stay plump, not pointy.
  const r = Math.min(maxR, radius * roundness * (0.62 + (8 - sides) * 0.05));

  for (let i = 0; i < sides; i += 1) {
    const prev = verts[(i + sides - 1) % sides];
    const curr = verts[i];
    const next = verts[(i + 1) % sides];
    const toPrev = { x: prev.x - curr.x, y: prev.y - curr.y };
    const toNext = { x: next.x - curr.x, y: next.y - curr.y };
    const lenPrev = Math.hypot(toPrev.x, toPrev.y) || 1;
    const lenNext = Math.hypot(toNext.x, toNext.y) || 1;
    const p1 = {
      x: curr.x + (toPrev.x / lenPrev) * r,
      y: curr.y + (toPrev.y / lenPrev) * r,
    };
    const p2 = {
      x: curr.x + (toNext.x / lenNext) * r,
      y: curr.y + (toNext.y / lenNext) * r,
    };
    if (i === 0) shape.moveTo(p1.x, p1.y);
    else shape.lineTo(p1.x, p1.y);
    shape.quadraticCurveTo(curr.x, curr.y, p2.x, p2.y);
  }
  shape.closePath();
  return shape;
}

/** Lens / pillow solid: fat at center, tapering to a thin rim.
 *  Center bulge is biased forward (+Z) so the ear reads fronter. */
function pillowFromContour(contour, halfThick = 0.16, rings = 7) {
  const n = contour.length;
  const positions = [];
  const indices = [];

  const push = (x, y, z) => {
    positions.push(x, y, z);
    return positions.length / 3 - 1;
  };

  // thickness profile: ~1 at center → ~rim at edge (cosine ease)
  const thickAt = (t) => {
    const rim = 0.06;
    return halfThick * (rim + (1 - rim) * Math.cos(t * Math.PI * 0.5) ** 1.35);
  };
  // Slide the plump center forward; rim stays put.
  const forwardAt = (t) => halfThick * 0.42 * Math.cos(t * Math.PI * 0.5) ** 1.6;

  const zPair = (t) => {
    const bulge = thickAt(t);
    const pushFwd = forwardAt(t);
    // Keep the front dome while thinning the back for a flatter side profile.
    return {
      front: pushFwd + bulge * 1.2,
      back: pushFwd + bulge * 0.8,
    };
  };

  const front = [];
  const back = [];
  const c0 = zPair(0);
  front.push(push(0, 0, c0.front));
  back.push(push(0, 0, c0.back));

  for (let r = 1; r <= rings; r += 1) {
    const t = r / rings;
    const s = t;
    const { front: zF, back: zB } = zPair(t);
    const fRing = [];
    const bRing = [];
    for (let i = 0; i < n; i += 1) {
      const p = contour[i];
      fRing.push(push(p.x * s, p.y * s, zF));
      bRing.push(push(p.x * s, p.y * s, zB));
    }
    front.push(fRing);
    back.push(bRing);
  }

  // Fan from center to first ring
  for (let i = 0; i < n; i += 1) {
    const i1 = (i + 1) % n;
    indices.push(front[0], front[1][i], front[1][i1]);
    indices.push(back[0], back[1][i1], back[1][i]);
  }

  // Quads between rings
  for (let r = 1; r < rings; r += 1) {
    const a = front[r];
    const b = front[r + 1];
    const c = back[r];
    const d = back[r + 1];
    for (let i = 0; i < n; i += 1) {
      const i1 = (i + 1) % n;
      indices.push(a[i], b[i], b[i1], a[i], b[i1], a[i1]);
      indices.push(c[i], d[i1], d[i], c[i], c[i1], d[i1]);
    }
  }

  // Stitch thin rim (front outer ↔ back outer)
  const fo = front[rings];
  const bo = back[rings];
  for (let i = 0; i < n; i += 1) {
    const i1 = (i + 1) % n;
    indices.push(fo[i], bo[i], bo[i1], fo[i], bo[i1], fo[i1]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function earGeometry(sides) {
  const nSides = sides >= 3 && sides <= 8 ? sides : 0;
  const key = `fwd:${nSides}`;
  if (shared.earGeo[key]) return shared.earGeo[key];
  const radius = 0.3;
  let shape;
  let divisions;
  if (nSides === 0) {
    shape = new THREE.Shape();
    shape.absarc(0, 0, radius, 0, Math.PI * 2, false);
    divisions = 48;
  } else {
    shape = roundedRegularPolygonShape(nSides, radius, 0.52);
    divisions = Math.max(36, nSides * 10);
  }
  const contour = shape.getPoints(divisions);
  if (contour.length > 2) {
    const a = contour[0];
    const b = contour[contour.length - 1];
    if (Math.hypot(a.x - b.x, a.y - b.y) < 1e-6) contour.pop();
  }
  if (contour.length < 3) {
    const fallback = [];
    for (let i = 0; i < 48; i += 1) {
      const a = (i / 48) * Math.PI * 2;
      fallback.push({ x: Math.cos(a) * radius, y: Math.sin(a) * radius });
    }
    const geo = pillowFromContour(fallback, 0.17, 8);
    shared.earGeo[key] = geo;
    return geo;
  }
  const geo = pillowFromContour(contour, 0.17, 8);
  shared.earGeo[key] = geo;
  return geo;
}

const NECK_ACCESSORIES = ['none', 'bowtie', 'tie', 'scarf', 'necklace'];
const HEAD_ACCESSORIES = ['none', 'hat', 'cap'];
const EYE_ACCESSORIES = ['none', 'glasses', 'sunglasses'];

function pickWeighted(options) {
  const total = options.reduce((sum, [, w]) => sum + w, 0);
  let roll = Math.random() * total;
  for (const [value, weight] of options) {
    roll -= weight;
    if (roll <= 0) return value;
  }
  return options[options.length - 1][0];
}

function pickAccessories() {
  const picks = {
    accessoryNeck: pickWeighted([
      ['none', 0.82],
      ['bowtie', 0.05],
      ['tie', 0.04],
      ['scarf', 0.05],
      ['necklace', 0.04],
    ]),
    accessoryHead: pickWeighted([
      ['none', 0.84],
      ['hat', 0.08],
      ['cap', 0.08],
    ]),
    accessoryEyes: pickWeighted([
      ['none', 0.84],
      ['glasses', 0.09],
      ['sunglasses', 0.07],
    ]),
    accessoryEarrings: Math.random() < 0.1,
  };
  // Usually keep a single statement piece so rare hits read clearly.
  const worn = [];
  if (picks.accessoryNeck !== 'none') worn.push('neck');
  if (picks.accessoryHead !== 'none') worn.push('head');
  if (picks.accessoryEyes !== 'none') worn.push('eyes');
  if (picks.accessoryEarrings) worn.push('earrings');
  if (worn.length > 1) {
    const keep = worn[Math.floor(Math.random() * worn.length)];
    if (keep !== 'neck') picks.accessoryNeck = 'none';
    if (keep !== 'head') picks.accessoryHead = 'none';
    if (keep !== 'eyes') picks.accessoryEyes = 'none';
    if (keep !== 'earrings') picks.accessoryEarrings = false;
  }
  return picks;
}

/** One-off look for each visitor mouse. */
export function createMouseTraits() {
  const fitness = rand(0, 1);
  const accessories = pickAccessories();
  return {
    fur: hsl(rand(16, 42), rand(0.1, 0.9), rand(0.2, 0.4)),
    belly: hsl(rand(22, 48), rand(0.22, 0.48), rand(0.7, 0.88)),
    earInner: hsl(rand(340, 380), rand(0.28, 0.55), rand(0.62, 0.8)),
    nose: hsl(rand(265, 320), rand(0.22, 0.58), rand(0.32, 0.58)),
    whisker: hsl(rand(15, 40), rand(0.15, 0.4), rand(0.12, 0.28)),
    // Punchy accessory colors so rare items pop against fur.
    accent: hsl(rand(0, 360), rand(0.72, 0.95), rand(0.42, 0.58)),
    metal: hsl(rand(38, 52), rand(0.45, 0.7), rand(0.58, 0.78)),
    earSides: EAR_SIDE_CHOICES[Math.floor(Math.random() * EAR_SIDE_CHOICES.length)],
    earSize: rand(0.78, 1.32),
    earWide: rand(1.2, 1.3),
    earThick: rand(0.75, 1.25),
    earFlare: rand(0.75, 1.28),
    earTilt: rand(-0.18, 0.22),
    noseRound: rand(0.72, 1.4),
    noseFlat: rand(0.7, 1.25),
    noseSize: rand(0.85, 1.3),
    fitness,
    headScale: THREE.MathUtils.lerp(0.94, 1.14, 0.35 + fitness * 0.65),
    bodyWide: THREE.MathUtils.lerp(0.84, 1.1, fitness),
    bodyTall: THREE.MathUtils.lerp(1.02, 0.9, fitness),
    bodyDeep: THREE.MathUtils.lerp(0.86, 1.06, fitness),
    bellySize: THREE.MathUtils.lerp(0.82, 1.04, fitness),
    snoutLen: rand(0.88, 1.22),
    snoutRound: rand(0.85, 1),
    whiskerCount: Math.random() < 0.3 ? 4 : 3,
    whiskerLen: rand(0.9, 1.3),
    whiskerSpread: rand(0.45, 0.65),
    whiskerLift: rand(-0.5, -0.35),
    whiskerCurl: rand(-0.45, 0),
    ...accessories,
  };
}

function asColor(value) {
  return value?.isColor ? value : new THREE.Color(value);
}

function normalizeChoice(value, allowed, fallback = 'none') {
  return allowed.includes(value) ? value : fallback;
}

function clampTrait(value, min, max, fallback) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return THREE.MathUtils.clamp(numeric, min, max);
}

/** Rebuild Color traits from a saved plain snapshot. */
export function hydrateTraits(data) {
  const sides = Number(data.earSides);
  const fitness = Number.isFinite(data.fitness) ? data.fitness : 0.5;
  return {
    ...data,
    bodyWide: clampTrait(data.bodyWide, 0.84, 1.1, 1),
    bodyTall: clampTrait(data.bodyTall, 0.9, 1.02, 0.96),
    bodyDeep: clampTrait(data.bodyDeep, 0.86, 1.06, 1),
    bellySize: clampTrait(data.bellySize, 0.82, 1.04, 1),
    fur: asColor(data.fur),
    belly: asColor(data.belly),
    earInner: asColor(data.earInner),
    nose: asColor(data.nose),
    whisker: asColor(data.whisker),
    accent: asColor(data.accent || '#d45a6a'),
    metal: asColor(data.metal || '#c9b48a'),
    earSides: sides >= 3 && sides <= 8 ? sides : 0,
    fitness,
    accessoryNeck: normalizeChoice(data.accessoryNeck, NECK_ACCESSORIES),
    accessoryHead: normalizeChoice(data.accessoryHead, HEAD_ACCESSORIES),
    accessoryEyes: normalizeChoice(data.accessoryEyes, EYE_ACCESSORIES),
    accessoryEarrings: Boolean(data.accessoryEarrings),
  };
}

function clonePalette(traits, uniformColor) {
  const fur = shared.fur.clone();
  fur.color.copy(asColor(traits.fur));
  const arm = shared.fur.clone();
  arm.color.copy(asColor(traits.fur));
  arm.transparent = false;
  arm.opacity = 1;
  arm.depthWrite = true;
  const belly = shared.belly.clone();
  belly.color.copy(asColor(traits.belly));
  const ear = shared.ear.clone();
  ear.color.copy(asColor(traits.earInner));
  const nose = shared.nose.clone();
  nose.color.copy(asColor(traits.nose));
  const whisker = shared.whisker.clone();
  whisker.color.copy(asColor(traits.whisker));
  const accent = shared.accent.clone();
  accent.color.copy(asColor(traits.accent));
  const metal = shared.metal.clone();
  metal.color.copy(asColor(traits.metal));
  const lens = shared.lens.clone();
  const palette = { fur, arm, belly, ear, nose, whisker, accent, metal, lens };
  if (uniformColor !== undefined) {
    palette.shirt = shared.uniformShirt.clone();
    palette.shirt.color.set(uniformColor);
    palette.uniformTrim = palette.shirt.clone();
    palette.uniformTrim.color.multiplyScalar(0.8);
    palette.pants = shared.uniformPants.clone();
  }
  return palette;
}

function addFacePlane(parent, canvas, key, position, height, maxWidth, order, ownGeometries, surface = HEAD_SURFACE) {
  const isCurved = CURVED_PATCHES.has(key);
  const geometry = isCurved ? shared.plane.clone() : shared.plane;
  if (isCurved) ownGeometries.push(geometry);
  const mesh = new THREE.Mesh(geometry, faceMaterial(canvas, key));
  mesh.position.copy(position);
  mesh.userData.isFace = true;
  mesh.userData.key = key;
  mesh.userData.height = height;
  mesh.userData.maxWidth = maxWidth;
  mesh.userData.order = order;
  mesh.userData.aspect = canvas.aspect || 1.2;
  mesh.userData.surface = surface;
  mesh.userData.isCurved = isCurved;
  if (isCurved) {
    mesh.userData.centerX = position.x;
    mesh.userData.centerY = position.y;
    mesh.userData.baseCenterY = position.y;
    mesh.onBeforeRender = () => updateFaceSurface(mesh);
  }
  fitPlane(mesh, mesh.userData.aspect, true);
  parent.add(mesh);
  return mesh;
}

function addEar(head, side, mats, traits, tuningEars) {
  const size = traits.earSize;
  const geo = earGeometry(traits.earSides);
  const ear = new THREE.Mesh(geo, mats.fur);
  ear.scale.set(0.95 * traits.earWide * size, 1.08 * size, 1.05 * traits.earThick);
  ear.position.set(0.38 * side * traits.earFlare, 0.34 + traits.earTilt * 0.08, 0.15);
  // A 180° yaw flips the ear front-to-back while keeping its tip upright.
  ear.rotation.set(0.4 - traits.earTilt * 0.2, Math.PI - 0.35 * side * traits.earFlare, (-0.35 - traits.earTilt * 0.3) * side);
  ear.userData.tuneBaseZ = ear.position.z;
  ear.userData.tuneBaseRotationX = ear.rotation.x;
  head.add(ear);

  const inner = new THREE.Mesh(geo, mats.ear);
  inner.scale.set(0.82 * traits.earWide * size, 0.94 * size, 0.98 * traits.earThick);
  inner.position.copy(ear.position);
  inner.position.z += 0.015; // shortcut: about 2px at the default camera distance; update if framing changes.
  inner.rotation.copy(ear.rotation);
  inner.userData.tuneBaseZ = inner.position.z;
  inner.userData.tuneBaseRotationX = inner.rotation.x;
  head.add(inner);
  tuningEars.push(ear, inner);
  return ear;
}

function mesh(geometry, material, position, scale, rotation) {
  const part = new THREE.Mesh(geometry, material);
  if (position) part.position.set(position.x, position.y, position.z);
  if (scale) part.scale.set(scale.x, scale.y, scale.z);
  if (rotation) part.rotation.set(rotation.x, rotation.y, rotation.z);
  return part;
}

function addArm(parent, side, mats, traits, uniformParts) {
  const root = new THREE.Group();
  // Attach on the pear’s side surface so the body hides only the stub, not half the arm.
  root.position.set(
    0.37 * 1.05 * traits.bodyWide * side,
    0.08 + 0.98 * traits.bodyTall,
    0.1 * traits.bodyDeep,
  );
  root.rotation.set(0.2, -0.02 * side, 0.2 * side);
  parent.add(root);

  const armMesh = new THREE.Mesh(side < 0 ? shared.armL : shared.armR, mats.arm);
  armMesh.renderOrder = 1;
  root.add(armMesh);
  if (mats.shirt) {
    const sleeve = new THREE.Mesh(side < 0 ? shared.sleeveL : shared.sleeveR, mats.shirt);
    sleeve.renderOrder = 2;
    root.add(sleeve);
    const cuff = new THREE.Mesh(side < 0 ? shared.cuffL : shared.cuffR, mats.uniformTrim);
    cuff.renderOrder = 3;
    root.add(cuff);
    if (uniformParts) uniformParts.push(sleeve, cuff);
    if (side > 0) {
      const badge = new THREE.Mesh(shared.uniformBadgeGeo, uniformBadgeMaterial());
      badge.name = 'school-badge';
      badge.renderOrder = 4;
      root.add(badge);
      if (uniformParts) uniformParts.push(badge);
    }
  }

  const hand = new THREE.Group();
  hand.position.set(0.04 * side, -0.5, 0.12);
  hand.rotation.set(0.4, 0.1 * side, -0.04 * side);
  root.add(hand);

  hand.add(
    mesh(shared.palm, mats.fur, null, { x: 1.1, y: 0.5, z: 0.95 }),
    mesh(shared.palm, mats.belly, { x: 0, y: -0.002, z: 0.04 }, { x: 0.92, y: 0.38, z: 0.52 }),
  );

  const fingerLayout = [
    { x: -0.048, z: 0.006, yaw: 0.38, len: 0.95 },
    { x: -0.016, z: 0.032, yaw: 0.1, len: 1.05 },
    { x: 0.016, z: 0.032, yaw: -0.1, len: 1.05 },
    { x: 0.048, z: 0.006, yaw: -0.38, len: 0.95 },
  ];
  for (const finger of fingerLayout) {
    hand.add(
      mesh(
        shared.finger,
        mats.belly,
        { x: finger.x * side, y: -0.06, z: finger.z },
        { x: 0.95, y: finger.len, z: 0.95 },
        { x: 1.0, y: finger.yaw * side, z: 0 },
      ),
    );
  }

  hand.add(
    mesh(
      shared.finger,
      mats.belly,
      { x: 0.075 * side, y: -0.005, z: 0.015 },
      { x: 1.1, y: 0.72, z: 1.05 },
      { x: 0.7, y: 0.15 * side, z: -0.65 * side },
    ),
  );

  return root;
}

function addLeg(parent, side, mats) {
  const root = new THREE.Group();
  // Short stubs under the pear base — body sits on the feet, not above them.
  root.position.set(0.18 * side, 0.3, 0.03);
  root.rotation.set(0.02, 0.02 * side, -0.01 * side);
  parent.add(root);

  root.add(new THREE.Mesh(side < 0 ? shared.legL : shared.legR, mats.pants || mats.fur));

  const foot = new THREE.Group();
  foot.position.set(0, -0.3, 0.08);
  foot.rotation.set(0.06, 0.04 * side, 0);
  root.add(foot);

  foot.add(
    mesh(shared.foot, mats.fur, null, { x: 1.22, y: 0.3, z: 1.5 }),
    mesh(shared.foot, mats.belly, { x: 0, y: -0.01, z: 0.035 }, { x: 1.02, y: 0.16, z: 1.2 }),
  );

  const toes = [
    { x: -0.062, z: 0.115, yaw: 0.28, len: 1 },
    { x: 0, z: 0.138, yaw: 0, len: 1.1 },
    { x: 0.062, z: 0.115, yaw: -0.28, len: 1 },
  ];
  for (const toe of toes) {
    foot.add(
      mesh(
        shared.toe,
        mats.belly,
        { x: toe.x, y: -0.004, z: toe.z },
        { x: 1, y: 0.5, z: toe.len },
        { x: 1.4, y: toe.yaw, z: 0 },
      ),
    );
  }

  return root;
}

function addWhiskers(head, mats, traits, ownGeometries) {
  const count = traits.whiskerCount;
  for (const side of [-1, 1]) {
    for (let i = 0; i < count; i += 1) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      // Fan from down-forward to up-out so the mustache opens wider.
      const lift = THREE.MathUtils.lerp(-0.55, 0.7, t) + traits.whiskerLift;
      const spread = THREE.MathUtils.lerp(0.95, 1.55, t) * traits.whiskerSpread;
      const forward = THREE.MathUtils.lerp(0.08, -0.02, t);
      const len = traits.whiskerLen;
      const curl = traits.whiskerCurl;
      const geo = taperedTube(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.08 * side, -0.05, 0.44),
          new THREE.Vector3(0.2 * side * spread, -0.02 + lift * 0.1, 0.5 + forward),
          new THREE.Vector3(0.36 * side * spread * len, 0.04 + lift * 0.22 + curl * 0.08, 0.52 + forward * 0.6),
          new THREE.Vector3(
            0.52 * side * spread * len,
            0.06 + lift * 0.28 + curl * 0.18,
            0.42 + forward * 0.4 + (1 - Math.abs(curl)) * 0.04,
          ),
        ]),
        8,
        [0.0075, 0.0022],
        4,
      );
      ownGeometries.push(geo);
      head.add(new THREE.Mesh(geo, mats.whisker));
    }
  }
}

function addBowtie(torso, mats, traits) {
  const group = new THREE.Group();
  group.position.set(0, bodyY(traits, 1.0), 0.42 * traits.bodyDeep);
  group.scale.set(0.95 * traits.bodyWide, 1.1, 1.2 * traits.bodyDeep);
  torso.add(group);
  const left = new THREE.Mesh(shared.decorDisc, mats.accent);
  left.scale.set(1.7, 0.9, 0.45);
  left.position.set(-0.12, 0, 0);
  left.rotation.z = 0.45;
  const right = new THREE.Mesh(shared.decorDisc, mats.accent);
  right.scale.set(1.7, 0.9, 0.45);
  right.position.set(0.12, 0, 0);
  right.rotation.z = -0.45;
  const knot = new THREE.Mesh(shared.decorBall, mats.accent);
  knot.scale.set(0.75, 0.6, 0.65);
  group.add(left, right, knot);
}

function addTie(torso, mats, traits) {
  const group = new THREE.Group();
  group.position.set(0, bodyY(traits, 1.18), 0.4 * traits.bodyDeep);
  group.scale.set(1.45 * traits.bodyWide, 1.45 * traits.bodyTall, 1.45 * traits.bodyDeep);
  torso.add(group);
  const knot = new THREE.Mesh(shared.decorBox, mats.accent);
  knot.scale.set(0.12, 0.1, 0.055);
  knot.position.set(0, 0.02, 0.01);
  const blade = new THREE.Mesh(shared.decorBox, mats.accent);
  blade.scale.set(0.13, 0.48, 0.045);
  blade.position.set(0, -0.24, 0.01);
  const tip = new THREE.Mesh(shared.decorBox, mats.accent);
  tip.scale.set(0.1, 0.1, 0.045);
  tip.rotation.z = Math.PI / 4;
  tip.position.set(0, -0.48, 0.01);
  group.add(knot, blade, tip);
}

function addScarf(torso, mats, traits) {
  const wrap = new THREE.Mesh(shared.decorRing, mats.accent);
  wrap.rotation.x = Math.PI / 2;
  wrap.position.set(0, bodyY(traits, 1.16), 0.22 * traits.bodyDeep);
  wrap.scale.set(1.35 * traits.bodyWide, 1.55, 1.35 * traits.bodyDeep);
  torso.add(wrap);
  for (const side of [-1, 1]) {
    const end = new THREE.Mesh(shared.decorBox, mats.accent);
    end.scale.set(0.14 * traits.bodyWide, 0.48 * traits.bodyTall, 0.07 * traits.bodyDeep);
    end.position.set(0.14 * side * traits.bodyWide, bodyY(traits, 0.92), 0.4 * traits.bodyDeep);
    end.rotation.set(0.2, 0.12 * side, 0.25 * side);
    torso.add(end);
  }
}

function addNecklace(torso, mats, traits) {
  const chain = new THREE.Mesh(shared.decorRing, mats.metal);
  chain.rotation.x = Math.PI / 2 + 0.35;
  chain.position.set(0, bodyY(traits, 1.14), 0.3 * traits.bodyDeep);
  chain.scale.set(1.1 * traits.bodyWide, 1.05, 1.25 * traits.bodyDeep);
  torso.add(chain);
  const pendant = new THREE.Mesh(shared.decorBall, mats.accent);
  pendant.scale.setScalar(0.95);
  pendant.position.set(0, bodyY(traits, 0.9), 0.48 * traits.bodyDeep);
  torso.add(pendant);
}

function headwearScale(traits) {
  return Math.min(1.1, 1 / Math.sqrt(traits.earSize * traits.earWide));
}

function addEarrings(ears, mats, traits) {
  const bounds = new THREE.Box3();
  for (const ear of ears) {
    const side = Math.sign(ear.position.x);
    ear.updateMatrix();
    if (!ear.geometry.boundingBox) ear.geometry.computeBoundingBox();
    bounds.copy(ear.geometry.boundingBox).applyMatrix4(ear.matrix);
    const x = -0.12 * side;
    const z = -0.02;
    const y = (bounds.min.y + 0.12 - ear.matrix.elements[1] * x - ear.matrix.elements[9] * z - ear.matrix.elements[13]) / ear.matrix.elements[5];
    const drop = new THREE.Group();
    drop.position.set(x, y, z);
    drop.scale.setScalar(0.9 / traits.earSize);
    ear.add(drop);
    if (traits.earSize * traits.earWide < 1.2) {
      const stud = new THREE.Mesh(shared.decorBall, mats.metal);
      stud.scale.setScalar(0.9);
      drop.add(stud);
    } else {
      const hoop = new THREE.Mesh(shared.decorThinRing, mats.metal);
      hoop.scale.setScalar(0.75);
      hoop.rotation.y = Math.PI / 2;
      drop.add(hoop);
    }
    const bead = new THREE.Mesh(shared.decorBall, mats.accent);
    bead.scale.setScalar(0.38);
    bead.position.set(0, -0.12, 0);
    drop.add(bead);
  }
}

function addHat(head, mats, traits) {
  const hat = new THREE.Group();
  hat.position.set(0, 0.4 + Math.max(0, traits.earSize - 1) * 0.12, -0.02);
  const fit = headwearScale(traits);
  hat.scale.set(1.25 * fit, 1.25, 1.25 * fit);
  head.add(hat);
  const brim = new THREE.Mesh(shared.decorDisc, mats.accent);
  brim.scale.set(3.8, 0.28, 3.8);
  brim.position.y = 0.02;
  const crown = new THREE.Mesh(shared.decorCylinder, mats.accent);
  crown.scale.set(1.05, 1.35, 1.05);
  crown.position.y = 0.2;
  const band = new THREE.Mesh(shared.decorRing, mats.metal);
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.1;
  band.scale.set(1.05, 0.9, 1.05);
  hat.add(brim, crown, band);
}

function addCap(head, mats, traits) {
  const cap = new THREE.Group();
  cap.position.set(0, 0.32 + Math.max(0, traits.earSize - 1) * 0.12, 0.02);
  const fit = headwearScale(traits);
  cap.scale.set(1.3 * fit, 1.3, 1.3 * fit);
  head.add(cap);
  const crown = new THREE.Mesh(shared.decorCap, mats.accent);
  crown.scale.set(1.5, 1.3, 1.5);
  crown.position.set(0, 0.02, -0.02);
  const bill = new THREE.Mesh(shared.decorBox, mats.accent);
  bill.scale.set(0.48, 0.055, 0.3);
  bill.position.set(0, 0.02, 0.34);
  bill.rotation.x = -0.2;
  cap.add(crown, bill);
}

function addEyewear(head, mats, tinted) {
  const wear = new THREE.Group();
  // Sit just in front of the face planes so lenses frame the live eyes.
  wear.position.set(0, 0.08, 0.54);
  wear.scale.setScalar(1.35);
  head.add(wear);
  const frameMat = tinted ? mats.accent : mats.metal;
  for (const side of [-1, 1]) {
    const rim = new THREE.Mesh(shared.decorThinRing, frameMat);
    rim.position.set(0.15 * side, 0, 0);
    rim.scale.set(1.2, 1.05, 1.15);
    rim.renderOrder = 4;
    wear.add(rim);
    if (tinted) {
      const lens = new THREE.Mesh(shared.decorDisc, mats.lens);
      lens.position.set(0.15 * side, 0, 0.01);
      lens.scale.set(1.0, 0.85, 0.16);
      lens.renderOrder = 4;
      wear.add(lens);
    }
  }
  const bridge = new THREE.Mesh(shared.decorBox, frameMat);
  bridge.scale.set(0.1, 0.03, 0.03);
  bridge.position.set(0, 0.01, 0.01);
  wear.add(bridge);
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(shared.decorBox, frameMat);
    arm.scale.set(0.2, 0.03, 0.03);
    arm.position.set(0.3 * side, 0.02, -0.1);
    arm.rotation.y = -0.55 * side;
    wear.add(arm);
  }
}

function addAccessories(head, torso, mats, traits, ears) {
  switch (traits.accessoryNeck) {
    case 'bowtie':
      addBowtie(torso, mats, traits);
      break;
    case 'tie':
      addTie(torso, mats, traits);
      break;
    case 'scarf':
      addScarf(torso, mats, traits);
      break;
    case 'necklace':
      addNecklace(torso, mats, traits);
      break;
    default:
      break;
  }

  switch (traits.accessoryHead) {
    case 'hat':
      addHat(head, mats, traits);
      break;
    case 'cap':
      addCap(head, mats, traits);
      break;
    default:
      break;
  }

  if (traits.accessoryEyes === 'glasses') addEyewear(head, mats, false);
  if (traits.accessoryEyes === 'sunglasses') addEyewear(head, mats, true);
  if (traits.accessoryEarrings) addEarrings(ears, mats, traits);
}

export function createMouse(canvases, options = {}) {
  buildShared();
  const traits = options.traits ? hydrateTraits(options.traits) : createMouseTraits();
  const switchableUniform = options.switchableUniformColor !== undefined;
  const uniformEnabled = options.uniformColor !== undefined;
  const mats = clonePalette(traits, options.uniformColor ?? options.switchableUniformColor);
  const uniformParts = switchableUniform ? [] : null;
  const ownGeometries = [];

  const root = new THREE.Group();
  root.userData.phase = options.phase ?? Math.random() * Math.PI * 2;
  root.userData.targetYaw = 0;
  root.userData.targetPitch = 0;
  root.userData.targetRoll = 0;
  root.userData.live = false;
  root.userData.mouseId = options.id || null;
  root.userData.traits = traits;
  root.userData.ownMaterials = Object.values(mats);
  root.userData.ownGeometries = ownGeometries;

  // Soft contact patch under the feet (forward of center), not a hover blob.
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.42, 24), shared.shadow);
  shadow.rotation.x = -Math.PI / 2;
  const fitness = traits.fitness ?? 0.5;
  shadow.scale.set(1.05 + fitness * 0.35, 0.65 + fitness * 0.12, 1);
  shadow.position.set(0, 0.008, 0.08);
  root.add(shadow);

  // Planted mass: feet stay on the root while the torso can twist with the head.
  root.userData.legs = [addLeg(root, -1, mats), addLeg(root, 1, mats)];

  const torso = new THREE.Group();
  root.add(torso);
  root.userData.torso = torso;

  const body = new THREE.Mesh(shared.body, mats.fur);
  body.scale.set(1.05 * traits.bodyWide, traits.bodyTall, 0.95 * traits.bodyDeep);
  body.position.set(0, 0.08, 0.02);
  // Body writes depth first so buried arm stubs and belly rim stay inside the silhouette.
  body.renderOrder = 0;
  torso.add(body);

  if (mats.shirt) {
    const pants = new THREE.Mesh(shared.uniformPantsGeo, mats.pants);
    pants.scale.copy(body.scale);
    pants.position.copy(body.position);
    pants.renderOrder = 1;
    torso.add(pants);
    if (uniformParts) uniformParts.push(pants);

    const uniformShirt = new THREE.Mesh(shared.uniformShirtGeo, mats.shirt);
    uniformShirt.scale.copy(body.scale);
    uniformShirt.position.copy(body.position);
    uniformShirt.renderOrder = 2;
    torso.add(uniformShirt);
    if (uniformParts) uniformParts.push(uniformShirt);

    for (const geometry of [shared.uniformHemGeo, shared.uniformCollarGeo]) {
      const trim = new THREE.Mesh(geometry, mats.uniformTrim);
      trim.scale.copy(body.scale);
      trim.position.copy(body.position);
      trim.renderOrder = 3;
      torso.add(trim);
      if (uniformParts) uniformParts.push(trim);
    }
  }

  // Cream patch flush on the pear front — mostly inside the body outline.
  const belly = new THREE.Mesh(shared.bellyGeo, mats.belly);
  const bellyDepth = 0.18 + fitness * 0.08;
  belly.scale.set(0.95 * traits.bellySize, 1.15 * traits.bellySize, bellyDepth);
  belly.position.set(
    0,
    0.68 - fitness * 0.04,
    0.02 + 0.95 * traits.bodyDeep * 0.49 - 0.33 * bellyDepth + 0.015,
  );
  // Tilt the patch's top back to follow the pear's narrowing shoulders.
  belly.rotation.x = -0.35;
  belly.userData.tuneBaseX = belly.position.x;
  belly.userData.tuneBaseY = belly.position.y;
  belly.userData.tuneBaseZ = belly.position.z;
  belly.userData.tuneBaseRotationX = belly.rotation.x;
  belly.visible = !uniformEnabled;
  root.userData.tuneParts = { chest: belly, body, ears: [] };
  belly.renderOrder = 1;
  torso.add(belly);

  torso.add(new THREE.Mesh(shared.tail, mats.fur));

  // Arms after the body so only the outer sleeve shows past the pear.
  root.userData.arms = [
    addArm(torso, -1, mats, traits, uniformParts),
    addArm(torso, 1, mats, traits, uniformParts),
  ];

  const bob = new THREE.Group();
  torso.add(bob);
  root.userData.bob = bob;

  const head = new THREE.Group();
  head.position.set(0, 1.42, 0.05);
  head.scale.setScalar(traits.headScale);
  bob.add(head);
  root.userData.head = head;

  const skull = new THREE.Mesh(shared.head, mats.fur);
  skull.scale.set(1.02, 0.98, 0.96);
  head.add(skull);

  const snout = new THREE.Mesh(shared.snout, mats.fur);
  snout.scale.set(1.12 * traits.snoutRound, 0.82 * traits.snoutRound, 1.18 * traits.snoutLen);
  snout.position.set(0, -0.12, 0.34);
  head.add(snout);
  const snoutSurface = {
    centerX: snout.position.x,
    centerY: snout.position.y,
    centerZ: snout.position.z,
    x: 0.2 * snout.scale.x,
    y: 0.2 * snout.scale.y,
    z: 0.2 * snout.scale.z,
  };

  // Rounder noses stay spherical; flatter ones squash on Z.
  const nose = new THREE.Mesh(shared.noseGeo, mats.nose);
  nose.scale.set(
    traits.noseSize * traits.noseRound,
    traits.noseSize * traits.noseRound,
    traits.noseSize * traits.noseFlat,
  );
  nose.position.set(0, -0.14, faceSurfaceZ(0, -0.14, snoutSurface) + 0.055 * nose.scale.z - FACE_SURFACE_OFFSET);
  head.add(nose);

  const ears = [
    addEar(head, -1, mats, traits, root.userData.tuneParts.ears),
    addEar(head, 1, mats, traits, root.userData.tuneParts.ears),
  ];
  addWhiskers(head, mats, traits, ownGeometries);

  const previousEyeContrast = eyeDisplayContrast;
  const previousEyeShade = eyeShadeEnabled;
  eyeDisplayContrast = Math.max(1, Number(options.eyeContrast) || 1);
  eyeShadeEnabled = options.rawFaceColor !== true;
  let planes;
  try {
    planes = {
      leftEye: addFacePlane(head, canvases.leftEye, 'leftEye', new THREE.Vector3(-0.15, 0.08, 0.47), 0.22, 0.28, 1, ownGeometries),
      rightEye: addFacePlane(head, canvases.rightEye, 'rightEye', new THREE.Vector3(0.15, 0.08, 0.47), 0.22, 0.28, 1, ownGeometries),
      mouth: addFacePlane(head, canvases.mouth, 'mouth', new THREE.Vector3(0, -0.3, 0.42), 0.15, 0.34, 2, ownGeometries),
      nose: addFacePlane(head, canvases.nose, 'nose', new THREE.Vector3(0, -0.15, 0.6), 0.12, 0.16, 3, ownGeometries, snoutSurface),
    };
  } finally {
    eyeDisplayContrast = previousEyeContrast;
    eyeShadeEnabled = previousEyeShade;
  }
  root.userData.planes = planes;
  if (options.faceSettings) {
    const faceSettings = {
      featureScale: boundedFaceSetting(options.faceSettings.featureScale, 2, 3.6),
      nostrilScale: boundedFaceSetting(options.faceSettings.nostrilScale, 2, 3.6),
      eyePosition: boundedFaceSetting(options.faceSettings.eyePosition, -0.15, 0.15),
    };
    for (const plane of Object.values(planes)) {
      plane.userData.faceSettings = faceSettings;
    }
    refitFacePlanes(root);
  }
  if (!uniformEnabled || switchableUniform) {
    if (switchableUniform) {
      const parents = [head, torso, ...ears];
      const counts = parents.map((parent) => parent.children.length);
      addAccessories(head, torso, mats, traits, ears);
      root.userData.uniformParts = {
        clothes: uniformParts,
        accessories: parents.flatMap((parent, index) => parent.children.slice(counts[index])),
        fur: mats.fur,
        pants: mats.pants,
        belly,
      };
      if (mats.shirt && mats.uniformTrim) {
        root.userData.uniformMaterials = { shirt: mats.shirt, trim: mats.uniformTrim };
      }
      setMouseUniform(root, uniformEnabled);
    } else {
      addAccessories(head, torso, mats, traits, ears);
    }
  }
  applyMousePartTuning(root, options.partTuning);
  // staticFace = restored / QR mouse — never wire webcam patch canvases.
  root.userData.liveCanvases = options.staticFace ? null : canvases;
  return root;
}

export function setMouseUniformColor(mouse, color) {
  const materials = mouse.userData.uniformMaterials;
  if (!materials) return;
  materials.shirt.color.set(color);
  materials.trim.color.set(color).multiplyScalar(0.8);
}

export function setMouseUniform(mouse, enabled) {
  const parts = mouse.userData.uniformParts;
  if (!parts) throw new Error('Mouse was not created with a switchable uniform');
  for (const part of parts.clothes) part.visible = enabled;
  for (const part of parts.accessories) part.visible = !enabled;
  for (const leg of mouse.userData.legs) leg.children[0].material = enabled ? parts.pants : parts.fur;
  parts.belly.visible = !enabled;
}

export function retargetFace(mouse, canvases, { copy }) {
  for (const key of PATCH_KEYS) {
    const plane = mouse.userData.planes[key];
    const source = canvases?.[key];
    if (!plane || !source) continue;
    let canvas = source;
    if (copy) {
      canvas = document.createElement('canvas');
      canvas.width = source.width || 192;
      canvas.height = source.height || 192;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(source, 0, 0);
      canvas.aspect = source.aspect;
    }
    const tex = textureForFace(canvas, key);
    const previous = plane.material.map;
    plane.material.map = tex;
    if (EYE_PATCHES.has(key)) plane.material.toneMapped = false;
    plane.material.needsUpdate = true;
    if (previous) previous.dispose();
    plane.userData.aspect = canvas.aspect || 1.2;
    fitPlane(plane, plane.userData.aspect, true);
  }
  mouse.userData.liveCanvases = copy ? null : canvases;
}

/** Wire selected face planes to live webcam patch canvases (no copy). */
export function bindLiveFeatures(mouse, patches, keys = ['leftEye', 'rightEye', 'mouth']) {
  const live = { ...(mouse.userData.liveCanvases || {}) };
  for (const key of keys) {
    const plane = mouse.userData.planes[key];
    const source = patches?.[key];
    if (!plane || !source) continue;
    const tex = textureForFace(source, key);
    const previous = plane.material.map;
    plane.material.map = tex;
    if (EYE_PATCHES.has(key)) plane.material.toneMapped = false;
    plane.material.needsUpdate = true;
    if (previous) previous.dispose();
    plane.userData.aspect = source.aspect || plane.userData.aspect || 1.2;
    fitPlane(plane, plane.userData.aspect, true);
    live[key] = source;
  }
  mouse.userData.liveCanvases = live;
}

export function refreshLiveFace(mouse) {
  const canvases = mouse.userData.liveCanvases;
  if (!canvases) return;
  for (const key of PATCH_KEYS) {
    const plane = mouse.userData.planes[key];
    const canvas = canvases[key];
    if (!plane || !canvas) continue;
    const display = plane.material.map?.userData?.eyeDisplay;
    if (display && paintEyeShade(canvas, display)) plane.material.map.needsUpdate = true;
    else if (plane.material.map) plane.material.map.needsUpdate = true;
    plane.userData.aspect = canvas.aspect || plane.userData.aspect || 1.2;
    fitPlane(plane, plane.userData.aspect, false);
  }
}

export function refitFacePlanes(mouse, snap = true) {
  for (const plane of Object.values(mouse.userData.planes || {})) {
    fitPlane(plane, plane.userData.aspect || 1.2, snap);
  }
}

function faceSurfaceZ(x, y, surface) {
  const xRatio = (x - surface.centerX) / surface.x;
  const yRatio = (y - surface.centerY) / surface.y;
  return surface.centerZ + surface.z * Math.sqrt(Math.max(0, 1 - xRatio * xRatio - yRatio * yRatio));
}

function faceFitScale(x, y, width, height, surface) {
  const rx2 = surface.x * surface.x;
  const ry2 = surface.y * surface.y;
  const localX = x - surface.centerX;
  const localY = y - surface.centerY;
  const a = (width * width) / (4 * rx2) + (height * height) / (4 * ry2);
  const b = (Math.abs(localX) * width) / rx2 + (Math.abs(localY) * height) / ry2;
  const c = (localX * localX) / rx2 + (localY * localY) / ry2;
  if (c >= 1) return 0;
  return Math.min(1, (-b + Math.sqrt(b * b + 4 * a * (1 - c))) / (2 * a));
}

function updateFaceSurface(plane) {
  const width = plane.scale.x;
  const height = plane.scale.y;
  const centerX = plane.userData.centerX;
  const centerY = plane.userData.centerY;
  if (plane.userData.curvedWidth !== undefined
    && Math.abs(width - plane.userData.curvedWidth) < 1e-5
    && Math.abs(height - plane.userData.curvedHeight) < 1e-5
    && Math.abs(centerX - plane.userData.curvedCenterX) < 1e-5
    && Math.abs(centerY - plane.userData.curvedCenterY) < 1e-5) return;

  const surface = plane.userData.surface;
  const centerZ = faceSurfaceZ(centerX, centerY, surface);
  const positions = plane.geometry.getAttribute('position');
  const normals = plane.geometry.getAttribute('normal');
  plane.position.set(centerX, centerY, centerZ + FACE_SURFACE_OFFSET);
  for (let i = 0; i < positions.count; i += 1) {
    const x = centerX + positions.getX(i) * width;
    const y = centerY + positions.getY(i) * height;
    const z = faceSurfaceZ(x, y, surface);
    positions.setZ(i, z - centerZ);
    const surfaceX = x - surface.centerX;
    const surfaceY = y - surface.centerY;
    const nx = surfaceX / (surface.x * surface.x);
    const ny = surfaceY / (surface.y * surface.y);
    const nz = (z - surface.centerZ) / (surface.z * surface.z);
    const normalLength = Math.hypot(nx, ny, nz);
    normals.setXYZ(i, nx / normalLength, ny / normalLength, nz / normalLength);
  }
  positions.needsUpdate = true;
  normals.needsUpdate = true;
  plane.geometry.computeBoundingSphere();
  plane.userData.curvedWidth = width;
  plane.userData.curvedCenterX = centerX;
  plane.userData.curvedCenterY = centerY;
  plane.userData.curvedHeight = height;
}

function fitPlane(plane, aspect, snap) {
  const safeAspect = THREE.MathUtils.clamp(aspect, 0.55, 2.6);
  const key = plane.userData.key;
  const faceSettings = plane.userData.faceSettings;
  if (EYE_PATCHES.has(key)) {
    plane.userData.centerY =
      plane.userData.baseCenterY + (faceSettings?.eyePosition ?? eyePosition);
  }
  const boost = SCALED_PATCHES.has(key)
    ? faceSettings?.featureScale ?? featureScale
    : key === 'nose'
      ? faceSettings?.nostrilScale ?? nostrilScale
      : 1;
  const height = plane.userData.height * boost;
  const maxWidth = plane.userData.maxWidth * boost;
  let width = Math.min(height * safeAspect, maxWidth);
  let fittedHeight = height;
  if (plane.userData.isCurved) {
    const fit = faceFitScale(plane.userData.centerX, plane.userData.centerY, width, height, plane.userData.surface);
    width *= fit;
    fittedHeight *= fit;
  }
  if (!plane.userData.targetScale) plane.userData.targetScale = new THREE.Vector3();
  plane.userData.targetScale.set(width, fittedHeight, 1);
  if (snap) plane.scale.copy(plane.userData.targetScale);
  if (plane.userData.isCurved) updateFaceSurface(plane);
}

export function disposeMouse(mouse) {
  mouse.traverse((obj) => {
    if (!obj.userData?.isFace) return;
    obj.material.map?.dispose();
    obj.material.dispose();
  });
  for (const mat of mouse.userData.ownMaterials || []) mat.dispose();
  for (const geo of mouse.userData.ownGeometries || []) geo.dispose();
}

export const FACE_KEYS = PATCH_KEYS;
