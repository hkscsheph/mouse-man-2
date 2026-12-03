import * as THREE from 'three';
import { createMouse, disposeMouse, setMouseUniform, setMouseUniformColor, UNIFORM_COLORS } from '../mouse.js';
import { createFrameRateLimiter } from './frame-rate.js';
import { createScratchStyle, drawScratches } from './stage-scratch.js';

const teacherEyeLeftUrl = new URL('./cat-teacher-eye-left.png', import.meta.url).href;
const teacherNoseUrl = new URL('./cat-teacher-nose.png', import.meta.url).href;

const COLS = 10;
const ROWS = 3;
const MAX = COLS * ROWS;
const ROW_SPACING = 0.92;
const DEFAULT_ROW_RISE = 0.8;
const MIN_ROW_RISE = 0.2;
const MAX_ROW_RISE = 0.9;
const DEFAULT_CAMERA_HEIGHT = 1.8;
const MIN_CAMERA_HEIGHT = 0.3;
const MAX_CAMERA_HEIGHT = 2.5;
const MIN_CAMERA_X = -4;
const MAX_CAMERA_X = 4;
const MIN_CAMERA_DEPTH_OFFSET = -2;
const MAX_CAMERA_DEPTH_OFFSET = 10;
const MIN_CAMERA_FOV = 20;
const MAX_CAMERA_FOV = 70;
const MIN_TARGET_OFFSET_Y = -2;
const MAX_TARGET_OFFSET_Y = 2;
const COLUMN_SPACING = 0.64;
export const DEFAULT_STAGE_UNIFORM_ENABLED = true;

const [black, white, olive, burgundy, indigo] = UNIFORM_COLORS;
// Front to back, left to right; purple and navy share the five-color indigo.
const UNIFORM_ROWS = [
  [black, white, olive, olive, burgundy, indigo, olive, white, indigo, olive],
  [black, white, black, burgundy, indigo, indigo, olive, burgundy, indigo, indigo],
  [black, white, olive, burgundy, indigo, indigo, indigo, olive, burgundy, indigo],
];

export function stageUniformColor(slot) {
  if (!Number.isInteger(slot) || slot < 0 || slot >= MAX) {
    throw new RangeError('Stage uniform slot must be an integer from 0 to 29');
  }
  const seat = slot % COLS;
  const offset = Math.floor(seat / 2);
  const column = seat % 2 === 0 ? COLS / 2 - 1 - offset : COLS / 2 + offset;
  return UNIFORM_ROWS[Math.floor(slot / COLS)][column];
}

const STEP_HEIGHT = 0.12;
const STEP_DEPTH = 0.62;
const STEP_DROP = 0.16;
// The scaled foot sole sits just below the mouse origin.
const FOOT_SOLE = 0.021;
// Face photos are unlit and then crushed by filmic tone mapping, so they read darker than the body.
const FACE_PART_BRIGHTNESS = 1.45;

function brightenFacialMaterial(material) {
  if (!material?.color) return;
  material.toneMapped = false;
  material.color.multiplyScalar(FACE_PART_BRIGHTNESS);
}

function brightenFacialParts(root) {
  root.traverse((child) => {
    if (!child.userData?.isFace) return;
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    for (const material of materials) brightenFacialMaterial(material);
  });
}

function slotPose(index, rowRise, teacherGap = false) {
  const seat = index % COLS;
  const row = Math.floor(index / COLS);
  const side = seat % 2 === 0 ? -1 : 1;
  const distanceFromCenter = Math.floor(seat / 2) + 0.5 + (teacherGap && row === 0 ? 0.36 : 0);
  const x = side * distanceFromCenter * COLUMN_SPACING;
  const y = 0.12 + row * rowRise;
  const z = 1.35 - row * ROW_SPACING;
  return { x, y, z, ry: 0, s: 0.52 };
}

function standY(pose) {
  return pose.y - STEP_DROP + STEP_HEIGHT / 2 + FOOT_SOLE;
}

const GESTURES = ['wave', 'nod', 'look', 'shrug'];

function restRotations(parts) {
  return parts.map((part) => part.rotation.clone());
}

function createCatLimbGeometry(curve, segments, radiusAt, radial = 12) {
  const frames = curve.computeFrenetFrames(segments, false);
  const points = curve.getSpacedPoints(segments);
  const positions = [];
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
    }
  }
  for (let i = 0; i < segments; i += 1) {
    for (let j = 0; j < radial; j += 1) {
      const a = i * (radial + 1) + j;
      const b = a + radial + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createTeacher(onTextureLoad) {
  const teacher = new THREE.Group();
  const fur = new THREE.MeshStandardMaterial({ color: 0x17171b, roughness: 0.88 });
  const suit = new THREE.MeshStandardMaterial({ color: 0x42454c, roughness: 0.84 });
  const lapel = new THREE.MeshStandardMaterial({ color: 0x52565e, roughness: 0.8 });
  const shirt = new THREE.MeshStandardMaterial({ color: 0xe7e2d9, roughness: 0.8 });
  const tie = new THREE.MeshStandardMaterial({ color: 0x194979, roughness: 0.7 });
  const earInner = new THREE.MeshStandardMaterial({ color: 0x754d55, roughness: 0.9 });
  const whisker = new THREE.MeshStandardMaterial({ color: 0x99949a, roughness: 0.8 });
  const shoe = new THREE.MeshStandardMaterial({ color: 0x16171b, roughness: 0.25, metalness: 0.22 });
  const shoeSole = new THREE.MeshStandardMaterial({ color: 0x2b2019, roughness: 0.65 });
  const materials = [fur, suit, lapel, shirt, tie, earInner, whisker, shoe, shoeSole];
  const textureLoader = new THREE.TextureLoader();
  const textureLoads = [];
  teacher.userData.disposed = false;

  function featureMaterial(url) {
    let texture;
    textureLoads.push(new Promise((resolve, reject) => {
      texture = textureLoader.load(url, () => {
        if (!teacher.userData.disposed) onTextureLoad();
        resolve();
      }, undefined, () => reject(new Error(`Cat teacher feature failed to load: ${url}`)));
    }));
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      alphaTest: 0.02,
      depthWrite: false,
    });
    brightenFacialMaterial(material);
    materials.push(material);
    return material;
  }

  function addTo(parent, geometry, material, position, scale, rotation) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...position);
    if (scale) mesh.scale.set(...scale);
    if (rotation) mesh.rotation.set(...rotation);
    parent.add(mesh);
    return mesh;
  }

  for (const side of [-1, 1]) {
    const shoeGroup = new THREE.Group();
    shoeGroup.position.set(side * 0.082, 0, 0.015);
    shoeGroup.rotation.y = side * 0.06;
    teacher.add(shoeGroup);
    addTo(shoeGroup, new THREE.BoxGeometry(0.082, 0.016, 0.056), shoeSole, [0, 0.008, -0.008]);
    addTo(shoeGroup, new THREE.BoxGeometry(0.08, 0.011, 0.128), shoeSole, [0, 0.014, 0.062]);
    addTo(shoeGroup, new THREE.SphereGeometry(1, 20, 16), shoe, [0, 0.042, 0.036], [0.046, 0.032, 0.072]);
    addTo(shoeGroup, new THREE.BoxGeometry(0.068, 0.026, 0.072), shoe, [0, 0.028, 0.09], null, [0.08, 0, 0]);
    addTo(shoeGroup, new THREE.SphereGeometry(1, 16, 12), shoe, [0, 0.029, 0.128], [0.034, 0.017, 0.026]);
    addTo(shoeGroup, new THREE.CylinderGeometry(0.038, 0.042, 0.026, 14), shoe, [0, 0.058, 0.004]);

    const legCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.082, 0.31, 0),
      new THREE.Vector3(side * 0.082, 0.19, 0.01),
      new THREE.Vector3(side * 0.082, 0.062, 0.015),
    ]);
    addTo(teacher, createCatLimbGeometry(legCurve, 12, [0.068, 0.052], 14), suit, [0, 0, 0]);
  }

  const upperBody = new THREE.Group();
  upperBody.position.set(0, 0.28, 0);
  teacher.add(upperBody);

  const torsoProfile = [
    [0, 0], [0.15, 0], [0.165, 0.08], [0.155, 0.22],
    [0.188, 0.36], [0.172, 0.44], [0.1, 0.48], [0, 0.48],
  ].map(([radius, height]) => new THREE.Vector2(radius, height));
  addTo(upperBody, new THREE.LatheGeometry(torsoProfile, 32), suit, [0, 0, 0], [1, 1, 0.78]);
  const shirtShape = new THREE.Shape();
  shirtShape.moveTo(-0.07, 0.485);
  shirtShape.lineTo(0.07, 0.485);
  shirtShape.lineTo(0, 0.2);
  shirtShape.closePath();
  addTo(upperBody, new THREE.ShapeGeometry(shirtShape), shirt, [0, 0, 0.149]);
  addTo(upperBody, new THREE.CylinderGeometry(0.095, 0.106, 0.085, 24), shirt, [0, 0.49, 0.012], [1, 1, 0.88]);
  addTo(upperBody, new THREE.CylinderGeometry(0.02, 0.042, 0.25, 6), tie, [0, 0.335, 0.159]);
  addTo(upperBody, new THREE.SphereGeometry(0.025, 12, 10), tie, [0, 0.475, 0.146], [1, 1, 0.5]);

  const arms = [];
  for (const side of [-1, 1]) {
    addTo(upperBody, new THREE.SphereGeometry(1, 16, 12), lapel, [side * 0.068, 0.39, 0.148], [0.026, 0.112, 0.012], [0, 0, side * -0.34]);
    const armGroup = new THREE.Group();
    armGroup.position.set(side * 0.135, 0.385, 0);
    upperBody.add(armGroup);
    arms.push(armGroup);

    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(side * 0.056, -0.06, 0.016),
      new THREE.Vector3(side * 0.076, -0.165, 0.036),
      new THREE.Vector3(side * 0.068, -0.29, 0.085),
    ]);
    addTo(
      armGroup,
      createCatLimbGeometry(armCurve, 18, (t) => 0.054 + 0.01 * Math.sin(t * Math.PI) - 0.004 * t, 14),
      suit,
      [0, 0, 0],
    );
    addTo(armGroup, new THREE.SphereGeometry(1, 16, 12), fur, [side * 0.068, -0.32, 0.1], [0.048, 0.043, 0.06], [0.25, 0, 0]);
    for (const offset of [-1.5, -0.5, 0.5, 1.5]) {
      addTo(armGroup, new THREE.ConeGeometry(0.009, 0.042, 8), shirt,
        [side * 0.068 + offset * 0.017, -0.354, 0.148], null, [Math.PI * 0.68, 0, 0]);
    }
  }

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.48, 0);
  upperBody.add(headGroup);

  addTo(headGroup, new THREE.SphereGeometry(1, 24, 20), fur, [0, 0, 0], [0.115, 0.105, 0.1]);
  addTo(headGroup, new THREE.SphereGeometry(1, 32, 24), fur, [0, 0.19, 0.02], [0.24, 0.2, 0.185]);
  for (const side of [-1, 1]) {
    addTo(
      headGroup,
      new THREE.ConeGeometry(0.115, 0.27, 3),
      fur,
      [side * 0.15, 0.36, 0],
      [1, 1, 0.8],
      [0, 0, side * -0.16],
    );
    addTo(
      headGroup,
      new THREE.ConeGeometry(0.06, 0.15, 3),
      earInner,
      [side * 0.15, 0.375, 0.07],
      [1, 1, 0.55],
      [0, 0, side * -0.16],
    );
    addTo(headGroup, new THREE.SphereGeometry(1, 20, 16), fur, [side * 0.052, 0.105, 0.175], [0.082, 0.055, 0.065]);

    for (const offset of [-0.025, 0, 0.025]) {
      const start = new THREE.Vector3(side * 0.065, 0.105 + offset, 0.225);
      const end = new THREE.Vector3(side * 0.26, 0.105 + offset * 1.8, 0.21);
      const direction = end.clone().sub(start);
      const line = addTo(
        headGroup,
        new THREE.CylinderGeometry(0.0015, 0.0025, direction.length(), 5),
        whisker,
        start.clone().add(end).multiplyScalar(0.5).toArray(),
      );
      line.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    }
  }
  const eyeMaterial = featureMaterial(teacherEyeLeftUrl);
  const rightEyeGeometry = new THREE.PlaneGeometry(0.13, 0.075);
  const eyeUvs = rightEyeGeometry.attributes.uv;
  for (let i = 0; i < eyeUvs.count; i += 1) eyeUvs.setX(i, 1 - eyeUvs.getX(i));
  addTo(headGroup, new THREE.PlaneGeometry(0.13, 0.075), eyeMaterial, [-0.105, 0.215, 0.215]);
  addTo(headGroup, rightEyeGeometry, eyeMaterial, [0.105, 0.215, 0.215]);
  addTo(headGroup, new THREE.PlaneGeometry(0.075, 0.05), featureMaterial(teacherNoseUrl), [0, 0.12, 0.247]);

  const tailGroup = new THREE.Group();
  tailGroup.position.set(0, 0, -0.09);
  teacher.add(tailGroup);
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.28, 0),
    new THREE.Vector3(0.09, 0.14, -0.06),
    new THREE.Vector3(0.19, 0.015, -0.05),
    new THREE.Vector3(0.29, 0.002, 0.02),
    new THREE.Vector3(0.36, 0.002, 0.12),
  ]);
  addTo(tailGroup, createCatLimbGeometry(tailCurve, 24, [0.028, 0.019], 12), fur, [0, 0, 0]);
  addTo(tailGroup, new THREE.SphereGeometry(0.022, 14, 12), fur, [0.36, 0.002, 0.12]);

  upperBody.rotation.x = 0.14;
  teacher.userData.rig = { upperBody, headGroup, arms, tailGroup, idle: null };
  teacher.userData.ready = Promise.all(textureLoads);
  teacher.userData.ready.catch((error) => console.error(error));
  teacher.userData.materials = materials;
  return teacher;
}

function poseTeacher(teacher, time) {
  const rig = teacher?.userData?.rig;
  if (!rig) return;
  if (!rig.idle) {
    rig.idle = {
      nextGesture: time + 0.6,
      gesture: null,
    };
  }
  const idle = rig.idle;
  const sway = Math.sin(time * 0.7);
  rig.upperBody.position.y = 0.28 + Math.sin(time * 1.4) * 0.006;
  rig.upperBody.rotation.x = 0.14;
  rig.upperBody.rotation.z = sway * 0.015;
  rig.upperBody.rotation.y = Math.sin(time * 0.4) * 0.035;
  rig.headGroup.rotation.y = Math.sin(time * 0.55) * 0.06;
  rig.headGroup.rotation.x = -0.04 + Math.sin(time * 0.38) * 0.03;
  rig.headGroup.rotation.z = Math.sin(time * 0.31) * 0.025;
  rig.tailGroup.rotation.y = Math.sin(time * 1.35) * 0.065;

  const gesture = idle.gesture;
  const active = gesture && (time - gesture.start) / gesture.dur;
  if (!gesture && time >= idle.nextGesture) {
    idle.gesture = {
      name: GESTURES[Math.floor(Math.random() * GESTURES.length)],
      start: time,
      dur: 1.5 + Math.random() * 0.9,
      side: Math.random() < 0.5 ? 0 : 1,
    };
  } else if (gesture && active >= 1) {
    idle.gesture = null;
    idle.nextGesture = time + 2.2 + Math.random() * 3.5;
  }

  const envelope = gesture && active < 1 ? Math.sin(active * Math.PI) : 0;
  rig.arms.forEach((arm, index) => {
    arm.rotation.set(0, 0, 0);
    if (!gesture || active >= 1) return;
    const outward = index === 0 ? -1 : 1;
    if (gesture.name === 'wave' && index === gesture.side) {
      arm.rotation.x = -1.05 * envelope;
      arm.rotation.z = outward * 0.35 * envelope + Math.sin(time * 9) * 0.1 * envelope;
    } else if (gesture.name === 'shrug') {
      arm.rotation.z = outward * 0.25 * envelope;
      arm.rotation.x = -0.22 * envelope;
    }
  });
  if (gesture && active < 1 && gesture.name === 'nod') {
    rig.headGroup.rotation.x += Math.sin(active * Math.PI * 2) * 0.14;
  } else if (gesture && active < 1 && gesture.name === 'look') {
    const dir = gesture.side === 0 ? -1 : 1;
    rig.headGroup.rotation.y += dir * 0.28 * envelope;
    rig.upperBody.rotation.y += dir * 0.06 * envelope;
  }
}

function poseClassMouse(entry, time) {
  if (entry.eaten || entry.scratching || entry.entrance) return;
  const mesh = entry.mesh;
  const phase = mesh.userData.phase;
  const bob = mesh.userData.bob;
  const torso = mesh.userData.torso;
  const head = mesh.userData.head;
  const arms = mesh.userData.arms;
  const legs = mesh.userData.legs;
  if (!entry.idle) {
    entry.idle = {
      nextGesture: time + 0.8 + Math.random() * 3.5,
      gesture: null,
      armRest: restRotations(arms),
      legRest: legs.map((leg) => leg.rotation.x),
    };
  }
  const idle = entry.idle;
  const sway = Math.sin(time * 0.55 + phase);

  bob.position.y = Math.sin(time * 1.15 + phase) * 0.01;
  bob.rotation.z = Math.sin(time * 0.72 + phase) * 0.01;
  torso.rotation.y = Math.sin(time * 0.31 + phase) * 0.045;
  torso.rotation.z = sway * 0.02;
  head.rotation.y = Math.sin(time * 0.42 + phase) * 0.07;
  head.rotation.x = Math.sin(time * 0.27 + phase * 1.3) * 0.035;
  head.rotation.z = Math.sin(time * 0.24 + phase * 0.7) * 0.03;
  mesh.rotation.z = sway * 0.018;
  legs.forEach((leg, index) => {
    const side = index === 0 ? 1 : -1;
    leg.rotation.x = idle.legRest[index] + sway * 0.035 * side;
  });

  const gesture = idle.gesture;
  const active = gesture && (time - gesture.start) / gesture.dur;
  if (!gesture && time >= idle.nextGesture) {
    idle.gesture = {
      name: GESTURES[Math.floor(Math.random() * GESTURES.length)],
      start: time,
      dur: 1.4 + Math.random() * 1.1,
      side: Math.random() < 0.5 ? 0 : 1,
    };
  } else if (gesture && active >= 1) {
    idle.gesture = null;
    idle.nextGesture = time + 2.8 + Math.random() * 5.5;
  }

  const envelope = gesture && active < 1 ? Math.sin(active * Math.PI) : 0;
  arms.forEach((arm, index) => {
    const rest = idle.armRest[index];
    arm.rotation.x = rest.x;
    arm.rotation.y = rest.y;
    arm.rotation.z = rest.z;
    if (!gesture || active >= 1) return;
    if (gesture.name === 'wave' && index === gesture.side) {
      const outward = index === 0 ? -1 : 1;
      arm.rotation.x = rest.x - 0.95 * envelope;
      arm.rotation.z = rest.z + outward * 0.28 * envelope + Math.sin(time * 9) * 0.08 * envelope;
    } else if (gesture.name === 'shrug') {
      const outward = index === 0 ? -1 : 1;
      arm.rotation.z = rest.z + outward * 0.32 * envelope;
      arm.rotation.x = rest.x - 0.22 * envelope;
    }
  });
  if (gesture && active < 1 && gesture.name === 'nod') {
    head.rotation.x += Math.sin(active * Math.PI * 2) * 0.14;
  } else if (gesture && active < 1 && gesture.name === 'look') {
    const dir = gesture.side === 0 ? -1 : 1;
    head.rotation.y += dir * 0.28 * envelope;
    torso.rotation.y += dir * 0.06 * envelope;
  }
}

export function createStagePhoto(canvas, {
  idle = false,
  pinStandBottom = false,
  showBackdrop = true,
  showTeacher = false,
  eyeContrast = 1,
  rawFaceColor = false,
  getFps,
} = {}) {
  const shouldAnimateFrame = createFrameRateLimiter(getFps);
  let rowRise = DEFAULT_ROW_RISE;
  let cameraHeight = DEFAULT_CAMERA_HEIGHT;
  let cameraX = 0;
  let cameraDepthOffset = 0;
  let cameraTargetOffsetY = 0;
  let uniformEnabled = DEFAULT_STAGE_UNIFORM_ENABLED;
  let badgeTexture = null;
  const cameraTarget = new THREE.Vector3(0, 0.85, 0.2);
  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: true, alpha: true, powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  let renderWidth = 0;
  let renderHeight = 0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xe8dcc8, 8, 22);

  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 50);
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  camera.position.set(0, cameraHeight, 5.2);
  camera.lookAt(cameraTarget);

  scene.add(new THREE.HemisphereLight(0xfff0d8, 0x6a5040, 0.72));
  const key = new THREE.DirectionalLight(0xfff4e0, 1.2);
  key.position.set(-2, 6, 5);
  scene.add(key);

  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 6),
    new THREE.MeshStandardMaterial({ color: 0xd9cbb0, roughness: 0.92 }),
  );
  backdrop.position.set(0, 1.05, -0.6);
  if (showBackdrop) scene.add(backdrop);

  const stepMaterial = new THREE.MeshStandardMaterial({ color: 0x79553b, roughness: 0.86 });
  const stepGeometry = new THREE.BoxGeometry(7, STEP_HEIGHT, STEP_DEPTH);
  const rowSteps = [];
  for (let row = 0; row < ROWS; row += 1) {
    const pose = slotPose(row * COLS, rowRise, showTeacher);
    const step = new THREE.Mesh(stepGeometry, stepMaterial);
    step.position.set(0, pose.y - STEP_DROP, pose.z);
    scene.add(step);
    rowSteps.push(step);
  }
  const teacher = showTeacher ? createTeacher(frame) : null;
  if (teacher) {
    const pose = slotPose(0, rowRise, showTeacher);
    teacher.position.set(0, standY(pose), pose.z + 0.02);
    teacher.scale.set(1.18, 1.14, 1.18);
    scene.add(teacher);
  }

  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 0.45),
    new THREE.MeshStandardMaterial({ color: 0x345c50, roughness: 0.85 }),
  );
  banner.position.set(0, 1.85, -0.55);
  if (showBackdrop) scene.add(banner);

  const scratchCanvas = document.createElement('canvas');
  scratchCanvas.className = 'stage-scratch-layer';
  canvas.insertAdjacentElement('afterend', scratchCanvas);

  /** @type {{ id: string, mesh: THREE.Group, slot: number, scratching: boolean, eaten: boolean, scratchProgress: number, scratchStyle: ReturnType<typeof createScratchStyle> | null }[]} */
  const roster = [];

  function layoutScratchCanvas() {
    const rect = canvas.getBoundingClientRect();
    const width = Math.round(rect.width * devicePixelRatio);
    const height = Math.round(rect.height * devicePixelRatio);
    if (scratchCanvas.width !== width) scratchCanvas.width = width;
    if (scratchCanvas.height !== height) scratchCanvas.height = height;
    scratchCanvas.style.position = 'fixed';
    scratchCanvas.style.left = `${rect.left}px`;
    scratchCanvas.style.top = `${rect.top}px`;
    scratchCanvas.style.width = `${rect.width}px`;
    scratchCanvas.style.height = `${rect.height}px`;
    scratchCanvas.style.pointerEvents = 'none';
    scratchCanvas.style.zIndex = '2';
  }

  const standBottom = new THREE.Vector3();
  const worldUpInCamera = new THREE.Vector3();

  function frontStandBottom(target) {
    const pose = slotPose(0, rowRise);
    return target.set(0, pose.y - STEP_DROP - STEP_HEIGHT / 2, pose.z + STEP_DEPTH / 2);
  }

  // Shift that puts the front riser's bottom edge on the bottom of the view.
  // Camera orientation stays put; only a shared vertical pan of camera and target changes.
  function standBottomLift() {
    camera.updateMatrixWorld(true);
    frontStandBottom(standBottom).applyMatrix4(camera.matrixWorldInverse);
    worldUpInCamera.set(0, 1, 0).transformDirection(camera.matrixWorldInverse);
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const denom = worldUpInCamera.y - worldUpInCamera.z * tanHalf;
    if (Math.abs(denom) < 1e-5) return 0;
    return (standBottom.y - tanHalf * standBottom.z) / denom;
  }

  function frame() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || Math.floor(window.innerHeight * 0.42);
    camera.aspect = w / Math.max(1, h);
    const horizontalHalfFov = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
    const fitDistance = 3.8 / Math.max(0.01, Math.tan(horizontalHalfFov));
    const panY = pinStandBottom ? cameraTargetOffsetY : 0;
    cameraTarget.y = 0.85 + rowRise - DEFAULT_ROW_RISE + (pinStandBottom ? 0 : cameraTargetOffsetY);
    const baseDistance = Math.max(5.2, cameraTarget.z + fitDistance);
    const baseHeight = pinStandBottom ? cameraHeight - panY : cameraHeight;
    camera.position.set(cameraX, baseHeight, Math.max(3.5, baseDistance + cameraDepthOffset));
    camera.lookAt(cameraTarget);
    if (pinStandBottom) {
      const lift = standBottomLift();
      camera.position.y = baseHeight + lift + panY;
      cameraTarget.y += lift + panY;
      camera.lookAt(cameraTarget);
    }
    camera.updateProjectionMatrix();
    if (w !== renderWidth || h !== renderHeight) {
      renderer.setSize(w, h, false);
      renderWidth = w;
      renderHeight = h;
    }
    layoutScratchCanvas();
    renderer.render(scene, camera);
    renderScratchOverlay();
  }

  function captureCanvas() {
    frame();
    const snapshot = document.createElement('canvas');
    snapshot.width = canvas.width;
    snapshot.height = canvas.height;
    const context = snapshot.getContext('2d');
    context.drawImage(canvas, 0, 0);
    context.drawImage(scratchCanvas, 0, 0, snapshot.width, snapshot.height);
    return snapshot;
  }

  function projectSlotCenterFixed(slot) {
    const pose = slotPose(slot, rowRise, showTeacher);
    const v = new THREE.Vector3(pose.x, standY(pose) + 0.55, pose.z);
    v.project(camera);
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((v.x + 1) / 2) * rect.width,
      y: ((-v.y + 1) / 2) * rect.height,
    };
  }

  function setRowRise(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) throw new TypeError('Row rise must be a finite number');
    rowRise = THREE.MathUtils.clamp(numeric, MIN_ROW_RISE, MAX_ROW_RISE);
    for (let row = 0; row < ROWS; row += 1) {
      const pose = slotPose(row * COLS, rowRise, showTeacher);
      rowSteps[row].position.set(0, pose.y - STEP_DROP, pose.z);
    }
    for (const entry of roster) {
      if (!entry.presented) continue;
      const pose = slotPose(entry.slot, rowRise, showTeacher);
      entry.mesh.position.set(pose.x, standY(pose), pose.z);
    }
    frame();
    return rowRise;
  }

  function setCameraHeight(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) throw new TypeError('Camera height must be a finite number');
    cameraHeight = THREE.MathUtils.clamp(numeric, MIN_CAMERA_HEIGHT, MAX_CAMERA_HEIGHT);
    frame();
    return cameraHeight;
  }

  function moveCamera(deltaX, deltaDepth, deltaHeight = 0) {
    const horizontal = Number(deltaX);
    const depth = Number(deltaDepth);
    const vertical = Number(deltaHeight);
    if (!Number.isFinite(horizontal) || !Number.isFinite(depth) || !Number.isFinite(vertical)) {
      throw new TypeError('Camera movement must be finite');
    }
    cameraX = THREE.MathUtils.clamp(cameraX + horizontal, MIN_CAMERA_X, MAX_CAMERA_X);
    cameraDepthOffset = THREE.MathUtils.clamp(
      cameraDepthOffset + depth,
      MIN_CAMERA_DEPTH_OFFSET,
      MAX_CAMERA_DEPTH_OFFSET,
    );
    const nextCameraHeight = THREE.MathUtils.clamp(
      cameraHeight + vertical,
      MIN_CAMERA_HEIGHT,
      MAX_CAMERA_HEIGHT,
    );
    cameraTargetOffsetY += nextCameraHeight - cameraHeight;
    cameraHeight = nextCameraHeight;
    frame();
    return cameraHeight;
  }

  function perspectiveState() {
    return {
      fov: Math.round(camera.fov * 1000) / 1000,
      rowRise: Math.round(rowRise * 1000) / 1000,
      cameraHeight: Math.round(cameraHeight * 1000) / 1000,
      cameraX: Math.round(cameraX * 1000) / 1000,
      cameraDepthOffset: Math.round(cameraDepthOffset * 1000) / 1000,
      cameraTargetOffsetY: Math.round(cameraTargetOffsetY * 1000) / 1000,
    };
  }

  function applyPerspective(config = {}) {
    if (Number.isFinite(Number(config.fov))) {
      camera.fov = THREE.MathUtils.clamp(Number(config.fov), MIN_CAMERA_FOV, MAX_CAMERA_FOV);
    }
    if (Number.isFinite(Number(config.rowRise))) setRowRise(config.rowRise);
    if (Number.isFinite(Number(config.cameraHeight))) {
      cameraHeight = THREE.MathUtils.clamp(Number(config.cameraHeight), MIN_CAMERA_HEIGHT, MAX_CAMERA_HEIGHT);
    }
    if (Number.isFinite(Number(config.cameraX))) {
      cameraX = THREE.MathUtils.clamp(Number(config.cameraX), MIN_CAMERA_X, MAX_CAMERA_X);
    }
    if (Number.isFinite(Number(config.cameraDepthOffset))) {
      cameraDepthOffset = THREE.MathUtils.clamp(
        Number(config.cameraDepthOffset),
        MIN_CAMERA_DEPTH_OFFSET,
        MAX_CAMERA_DEPTH_OFFSET,
      );
    }
    if (Number.isFinite(Number(config.cameraTargetOffsetY))) {
      cameraTargetOffsetY = THREE.MathUtils.clamp(
        Number(config.cameraTargetOffsetY),
        MIN_TARGET_OFFSET_Y,
        MAX_TARGET_OFFSET_Y,
      );
    }
    frame();
    return perspectiveState();
  }

  function adjustFov(delta) {
    camera.fov = THREE.MathUtils.clamp(camera.fov + Number(delta), MIN_CAMERA_FOV, MAX_CAMERA_FOV);
    frame();
    return camera.fov;
  }

  function addFigure(id, canvases, traits, faceSettings, partTuning, options = {}) {
    if (roster.find((r) => r.id === id)) return null;
    const reserved = new Set(
      (options.avoidSlots || []).filter((seat) => Number.isInteger(seat) && seat >= 0 && seat < MAX),
    );
    let slot = options.slot;
    if (Number.isInteger(slot)) {
      if (slot < 0 || slot >= MAX || roster.some((entry) => entry.slot === slot)) return null;
    } else {
      slot = 0;
      while (slot < MAX && (reserved.has(slot) || roster.some((entry) => entry.slot === slot))) slot += 1;
      if (slot >= MAX) return null;
    }
    const mesh = createMouse(canvases, {
      traits,
      faceSettings,
      partTuning,
      id,
      staticFace: true,
      eyeContrast,
      rawFaceColor,
      switchableUniformColor: stageUniformColor(slot),
    });
    if (!badgeTexture) {
      badgeTexture = mesh.getObjectByName('school-badge').material.map;
      badgeTexture.addEventListener('load', frame);
    }
    setMouseUniform(mesh, uniformEnabled);
    if (!rawFaceColor) brightenFacialParts(mesh);
    const enter = options.enter === true;
    const pose = slotPose(slot, rowRise, showTeacher);
    mesh.position.set(pose.x, standY(pose), pose.z);
    mesh.rotation.y = pose.ry;
    mesh.scale.setScalar(pose.s);
    mesh.visible = !enter;
    scene.add(mesh);
    const entry = {
      id,
      mesh,
      slot,
      presented: !enter,
      scratching: false,
      eaten: false,
      scratchProgress: 0,
      scratchStyle: null,
      entrance: null,
    };
    roster.push(entry);
    frame();
    return entry;
  }

  function offscreenRightX(z) {
    const distance = Math.max(0.4, camera.position.z - z);
    const halfWidth = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect * distance;
    return camera.position.x + halfWidth + 0.55;
  }

  function smoothStep(t) {
    const clamped = THREE.MathUtils.clamp(t, 0, 1);
    return clamped * clamped * (3 - 2 * clamped);
  }

  function swingWalk(entry, gait, amount) {
    const motion = entry.entrance;
    const legs = entry.mesh.userData.legs;
    const arms = entry.mesh.userData.arms;
    if (legs?.[0]) legs[0].rotation.x = motion.legRest[0] + gait * 0.48 * amount;
    if (legs?.[1]) legs[1].rotation.x = motion.legRest[1] - gait * 0.48 * amount;
    if (arms?.[0]) arms[0].rotation.x = motion.armRest[0] - gait * 0.18 * amount;
    if (arms?.[1]) arms[1].rotation.x = motion.armRest[1] + gait * 0.18 * amount;
  }

  function finishEntrance(entry, arrived) {
    const motion = entry.entrance;
    if (!motion) return;
    entry.entrance = null;
    if (arrived) {
      const pose = slotPose(entry.slot, rowRise, showTeacher);
      entry.mesh.position.set(pose.x, standY(pose), pose.z);
      entry.mesh.rotation.set(0, pose.ry, 0);
      entry.mesh.userData.legs?.forEach((leg, index) => {
        leg.rotation.x = motion.legRest[index];
      });
      entry.mesh.userData.arms?.forEach((arm, index) => {
        arm.rotation.x = motion.armRest[index];
      });
      entry.presented = true;
    }
    motion.resolve(arrived);
  }

  function advanceEntrance(entry, now) {
    const motion = entry.entrance;
    if (!motion) return;
    motion.onProgress?.(smoothStep((now - motion.t0) / motion.walkMs));
    const pose = slotPose(entry.slot, rowRise, showTeacher);
    const elapsed = now - motion.t0;
    const gait = Math.sin(elapsed / 1000 * 9);
    if (elapsed < motion.walkMs) {
      const along = smoothStep(elapsed / motion.walkMs);
      entry.mesh.position.set(
        THREE.MathUtils.lerp(motion.startX, pose.x, along),
        motion.floorY + Math.abs(gait) * 0.012,
        motion.floorZ,
      );
      entry.mesh.rotation.set(0, -Math.PI / 2, 0);
      swingWalk(entry, gait, 1);
      return;
    }
    const climb = (elapsed - motion.walkMs) / motion.climbMs;
    if (climb < 1) {
      const along = smoothStep(climb);
      entry.mesh.position.set(
        pose.x,
        THREE.MathUtils.lerp(motion.floorY, standY(pose), along),
        THREE.MathUtils.lerp(motion.floorZ, pose.z, along),
      );
      entry.mesh.rotation.set(Math.sin(along * Math.PI) * 0.2, THREE.MathUtils.lerp(-Math.PI / 2, pose.ry, along), 0);
      swingWalk(entry, gait, 1 - along);
      return;
    }
    finishEntrance(entry, true);
  }

  function playEntrance(entry, onProgress) {
    if (!entry || entry.eaten || !roster.includes(entry)) return Promise.resolve(false);
    if (entry.entrance) return entry.entrance.promise;
    frame();
    // Feet stay in the visible foreground, level with the front step.
    const floorZ = 2.05;
    const floorY = standY(slotPose(0, rowRise, showTeacher));
    const pose = slotPose(entry.slot, rowRise, showTeacher);
    const startX = Math.max(offscreenRightX(floorZ), pose.x + 0.8);
    entry.mesh.visible = true;
    entry.mesh.position.set(startX, floorY, floorZ);
    entry.mesh.rotation.set(0, -Math.PI / 2, 0);
    entry.mesh.scale.setScalar(pose.s);
    const legs = entry.mesh.userData.legs ?? [];
    const arms = entry.mesh.userData.arms ?? [];
    let resolve = () => {};
    const promise = new Promise((done) => {
      resolve = done;
    });
    entry.entrance = {
      t0: performance.now(),
      walkMs: Math.max(900, (Math.abs(startX - pose.x) / 2.15) * 1000),
      climbMs: 900,
      startX,
      floorY,
      floorZ,
      legRest: legs.map((leg) => leg.rotation.x),
      armRest: arms.map((arm) => arm.rotation.x),
      onProgress,
      resolve,
      promise,
    };
    onProgress?.(0);
    ensureAnimate();
    frame();
    return promise;
  }

  function renderScratchOverlay() {
    const ctx = scratchCanvas.getContext('2d');
    ctx.clearRect(0, 0, scratchCanvas.width, scratchCanvas.height);
    for (const entry of roster) {
      if (entry.scratchProgress <= 0) continue;
      const center = projectSlotCenterFixed(entry.slot);
      drawScratches(
        ctx,
        center.x * devicePixelRatio,
        center.y * devicePixelRatio,
        entry.scratchProgress,
        entry.scratchStyle,
        devicePixelRatio,
      );
    }
  }

  function blackOutFigure(entry) {
    for (const material of entry.mesh.userData.ownMaterials ?? []) {
      material.color?.set(0x000000);
      material.emissive?.set(0x000000);
    }
    entry.mesh.traverse((child) => {
      if (child.name === 'school-badge') child.visible = false;
      if (!child.isMesh || !child.userData.isFace) return;
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      for (const material of materials) material.color?.set(0x000000);
    });
  }

  function setUniformEnabled(enabled) {
    uniformEnabled = enabled;
    for (const entry of roster) {
      setMouseUniform(entry.mesh, enabled);
      if (entry.eaten) blackOutFigure(entry);
    }
    frame();
    return uniformEnabled;
  }

  function scratchOut(id) {
    const entry = roster.find((r) => r.id === id);
    if (!entry || entry.scratching || entry.eaten) return Promise.resolve(false);
    entry.scratching = true;
    entry.scratchStyle = createScratchStyle();
    frame();

    return new Promise((resolve) => {
      const start = performance.now();
      const dur = 250;
      const shouldRenderFrame = createFrameRateLimiter(getFps);
      function tick(now) {
        if (!roster.includes(entry)) {
          resolve(false);
          return;
        }
        if (!shouldRenderFrame(now)) {
          requestAnimationFrame(tick);
          return;
        }
        const t = Math.min(1, (now - start) / dur);
        entry.scratchProgress = t;
        renderScratchOverlay();
        if (t >= 1) {
          entry.scratching = false;
          entry.eaten = true;
          blackOutFigure(entry);
          frame();
          resolve(true);
          return;
        }
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  }

  function indexOf(id) {
    return roster.findIndex((r) => r.id === id && !r.eaten);
  }

  function pick(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    pointer.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(roster.map((entry) => entry.mesh), true);
    for (const hit of hits) {
      let object = hit.object;
      while (object) {
        const entry = roster.find((candidate) => candidate.mesh === object);
        if (entry) return entry.id;
        object = object.parent;
      }
    }
    return null;
  }

  function applySlotPose(entry) {
    const pose = slotPose(entry.slot, rowRise, showTeacher);
    entry.mesh.position.set(pose.x, standY(pose), pose.z);
    entry.mesh.rotation.y = pose.ry;
    entry.mesh.scale.setScalar(pose.s);
    setMouseUniformColor(entry.mesh, stageUniformColor(entry.slot));
  }

  function removeFigure(id) {
    const index = roster.findIndex((entry) => entry.id === id);
    if (index < 0) return false;
    const entry = roster[index];
    finishEntrance(entry, false);
    scene.remove(entry.mesh);
    disposeMouse(entry.mesh);
    roster.splice(index, 1);
    renderScratchOverlay();
    frame();
    return true;
  }

  function placeFigure(id, slot) {
    const entry = roster.find((item) => item.id === id);
    if (!entry || !Number.isInteger(slot) || slot < 0 || slot >= MAX) return false;
    if (entry.slot === slot) return true;
    const occupant = roster.find((item) => item !== entry && item.slot === slot);
    if (occupant) {
      occupant.slot = entry.slot;
      applySlotPose(occupant);
    }
    entry.slot = slot;
    applySlotPose(entry);
    frame();
    return true;
  }

  function listIds() {
    return roster.filter((r) => r.presented && !r.eaten).map((r) => r.id);
  }

  function clearRoster() {
    for (const entry of roster) {
      finishEntrance(entry, false);
      scene.remove(entry.mesh);
      disposeMouse(entry.mesh);
    }
    roster.length = 0;
    renderScratchOverlay();
    frame();
  }

  window.addEventListener('resize', frame);
  frame();

  let running = true;
  let animating = false;
  function animate(now) {
    if (!running) {
      animating = false;
      return;
    }
    if (!shouldAnimateFrame(now)) {
      requestAnimationFrame(animate);
      return;
    }
    const time = now / 1000;
    if (idle) {
      for (const entry of roster) poseClassMouse(entry, time);
      poseTeacher(teacher, time);
    }
    for (const entry of roster) {
      if (entry.entrance) advanceEntrance(entry, now);
    }
    const moving = roster.some((entry) => entry.entrance);
    if (idle || moving) {
      frame();
      requestAnimationFrame(animate);
    } else {
      animating = false;
      frame();
    }
  }
  function ensureAnimate() {
    if (animating || !running) return;
    animating = true;
    requestAnimationFrame(animate);
  }
  if (idle) ensureAnimate();

  return {
    ready: teacher ? teacher.userData.ready : Promise.resolve(),
    addFigure,
    removeFigure,
    placeFigure,
    playEntrance,
    scratchOut,
    clearRoster,
    indexOf,
    listIds,
    pick,
    setRowRise,
    setCameraHeight,
    moveCamera,
    setUniformEnabled,
    perspectiveState,
    applyPerspective,
    adjustFov,
    frame,
    captureCanvas,
    destroy() {
      running = false;
      for (const entry of roster) finishEntrance(entry, false);
      for (const entry of [...roster]) {
        scene.remove(entry.mesh);
        disposeMouse(entry.mesh);
      }
      roster.length = 0;
      for (const step of rowSteps) scene.remove(step);
      if (teacher) {
        teacher.userData.disposed = true;
        scene.remove(teacher);
        teacher.traverse((object) => {
          if (!object.isMesh) return;
          object.geometry.dispose();
        });
        for (const material of teacher.userData.materials) {
          material.map?.dispose();
          material.dispose();
        }
      }
      stepGeometry.dispose();
      stepMaterial.dispose();
      badgeTexture?.removeEventListener('load', frame);
      scratchCanvas.remove();
      renderer.dispose();
    },
  };
}
