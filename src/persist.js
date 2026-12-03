const DB_NAME = 'mouse-crowd';
const DB_VERSION = 1;
const STORE = 'mice';
const PATCH_KEYS = ['leftEye', 'rightEye', 'nose', 'mouth'];

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbRequest(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function newMouseId() {
  if (crypto.randomUUID) return crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

const REGISTRATION_ID = /^(\d{8})(\d{3})$/;

/** yymmddhh plus a 3-digit registration order, used as the mouse id and filename. */
export function registrationId(order, date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  const stamp = `${pad(date.getFullYear() % 100)}${pad(date.getMonth() + 1)}${pad(date.getDate())}${pad(date.getHours())}`;
  const sequence = Math.trunc(Number(order));
  if (!Number.isInteger(sequence) || sequence < 1 || sequence > 999) {
    throw new RangeError('Registration order must be from 1 to 999');
  }
  return `${stamp}${String(sequence).padStart(3, '0')}`;
}

export function registrationOrder(id) {
  const match = REGISTRATION_ID.exec(String(id || ''));
  return match ? Number(match[2]) : 0;
}

export function nextRegistrationOrder(ids) {
  let order = 0;
  for (const id of ids) order = Math.max(order, registrationOrder(id));
  return order + 1;
}

export function colorToHex(color) {
  return `#${color.getHexString()}`;
}

export function serializeTraits(traits) {
  return {
    fur: colorToHex(traits.fur),
    belly: colorToHex(traits.belly),
    earInner: colorToHex(traits.earInner),
    nose: colorToHex(traits.nose),
    whisker: colorToHex(traits.whisker),
    accent: colorToHex(traits.accent),
    metal: colorToHex(traits.metal),
    earSides: traits.earSides ?? 0,
    earSize: traits.earSize,
    earWide: traits.earWide,
    earThick: traits.earThick,
    earFlare: traits.earFlare,
    earTilt: traits.earTilt,
    noseRound: traits.noseRound,
    noseFlat: traits.noseFlat,
    noseSize: traits.noseSize,
    fitness: traits.fitness ?? 0.5,
    headScale: traits.headScale,
    bodyWide: traits.bodyWide,
    bodyTall: traits.bodyTall,
    bodyDeep: traits.bodyDeep,
    bellySize: traits.bellySize,
    snoutLen: traits.snoutLen,
    snoutRound: traits.snoutRound,
    whiskerCount: traits.whiskerCount,
    whiskerLen: traits.whiskerLen,
    whiskerSpread: traits.whiskerSpread,
    whiskerLift: traits.whiskerLift,
    whiskerCurl: traits.whiskerCurl,
    accessoryNeck: traits.accessoryNeck || 'none',
    accessoryHead: traits.accessoryHead || 'none',
    accessoryEyes: traits.accessoryEyes || 'none',
    accessoryEarrings: Boolean(traits.accessoryEarrings),
  };
}

function canvasToPng(source, size = 160) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  ctx.drawImage(source, 0, 0, size, size);
  return {
    dataUrl: canvas.toDataURL('image/png'),
    aspect: source.aspect || 1,
  };
}

function cloneCanvas(source) {
  const canvas = document.createElement('canvas');
  canvas.width = source.width || 160;
  canvas.height = source.height || 160;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0);
  canvas.aspect = source.aspect || canvas.width / canvas.height || 1;
  return canvas;
}

/** Independent face canvases at a moment in time (for freeze / persist). */
export function captureFaceCanvases(mouse) {
  const patches = {};
  for (const key of PATCH_KEYS) {
    const plane = mouse.userData.planes[key];
    const map = plane?.material?.map;
    const source = map?.userData?.eyeSource || mouse.userData.liveCanvases?.[key] || map?.image;
    if (!source) continue;
    patches[key] = cloneCanvas(source);
  }
  return patches;
}

export function snapshotFromMouse(mouse, { id, featureScale, nostrilScale, eyePosition, faceCanvases } = {}) {
  const patches = {};
  const sources = faceCanvases || null;
  for (const key of PATCH_KEYS) {
    const plane = mouse.userData.planes[key];
    const map = plane?.material?.map;
    const source = sources?.[key] || map?.userData?.eyeSource || mouse.userData.liveCanvases?.[key] || map?.image;
    if (!source) continue;
    patches[key] = canvasToPng(source);
  }
  return {
    id: id || mouse.userData.mouseId || newMouseId(),
    createdAt: Date.now(),
    featureScale: featureScale ?? 1,
    nostrilScale: nostrilScale ?? 1,
    eyePosition: eyePosition ?? 0,
    traits: serializeTraits(mouse.userData.traits),
    partTuning: mouse.userData.partTuning ? { ...mouse.userData.partTuning } : undefined,
    patches,
  };
}

export async function canvasesFromSnapshot(snapshot) {
  const patches = {};
  await Promise.all(
    PATCH_KEYS.map(
      (key) =>
        new Promise((resolve, reject) => {
          const entry = snapshot.patches[key];
          if (!entry?.dataUrl) {
            reject(new Error(`Missing patch ${key}`));
            return;
          }
          const img = new Image();
          img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth || 128;
            canvas.height = img.naturalHeight || 128;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0);
            canvas.aspect = entry.aspect || canvas.width / canvas.height;
            patches[key] = canvas;
            resolve();
          };
          img.onerror = () => reject(new Error(`Bad patch ${key}`));
          img.src = entry.dataUrl;
        }),
    ),
  );
  return patches;
}

export async function saveLocal(snapshot) {
  const db = await openDb();
  await idbRequest(db.transaction(STORE, 'readwrite').objectStore(STORE).put(snapshot));
  db.close();
  return snapshot.id;
}

export async function loadLocal(id) {
  const db = await openDb();
  const row = await idbRequest(db.transaction(STORE, 'readonly').objectStore(STORE).get(id));
  db.close();
  return row || null;
}

function mouseApiUrl(query = '') {
  // Absolute origin so Vite's relative `base: './'` never breaks the API path.
  const url = new URL('api/mouse', `${location.origin}/`);
  if (query) {
    const params = new URLSearchParams(query);
    for (const [key, value] of params) url.searchParams.set(key, value);
  }
  return url.toString();
}

export async function publishSnapshot(snapshot) {
  await saveLocal(snapshot);
  try {
    const res = await fetch(mouseApiUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(snapshot),
    });
    if (!res.ok) {
      let detail = '';
      try {
        const payload = await res.json();
        detail = payload?.detail || payload?.error || '';
      } catch {
        /* ignore */
      }
      throw new Error(`publish ${res.status}${detail ? `: ${detail}` : ''}`);
    }
    const data = await res.json();
    return { id: data.id || snapshot.id, remote: true };
  } catch (error) {
    // Vite/local has no /api/mouse — keep IndexedDB save so QR still works on this device.
    console.warn('remote publish unavailable', error);
    return { id: snapshot.id, remote: false };
  }
}

export async function fetchSnapshot(id) {
  // Prefer remote on share links so another device does not stick to a stale local miss.
  try {
    const res = await fetch(mouseApiUrl(`id=${encodeURIComponent(id)}`));
    if (res.ok) {
      const snapshot = await res.json();
      // Vite may serve index.html for unknown routes — require a real snapshot.
      if (snapshot?.traits && snapshot?.patches) {
        await saveLocal(snapshot);
        return snapshot;
      }
    } else if (res.status !== 404) {
      throw new Error(`fetch ${res.status}`);
    }
  } catch (error) {
    const local = await loadLocal(id);
    if (local) return local;
    throw error;
  }
  const local = await loadLocal(id);
  if (local) return local;
  throw new Error('Mouse not found');
}

export function shareUrlForId(id, furColor) {
  const url = new URL(location.href);
  url.search = '';
  url.hash = '';
  const color = /^#?([0-9a-f]{6})$/i.exec(furColor || '');
  url.searchParams.set('m', color ? `${id}~${color[1]}` : id);
  return url.toString();
}
