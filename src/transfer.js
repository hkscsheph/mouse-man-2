import { canvasesFromSnapshot } from './persist.js';
import { createStagePhoto, DEFAULT_STAGE_UNIFORM_ENABLED } from './stage/stage-photo.js';
import { DEFAULT_PART_TUNING } from './mouse.js';
import {
  fetchTransferRecord,
  listTransferRecords,
  loadTransferPerspective,
  planTransferSync,
  saveTransferPerspective,
  transferPhotoUrl,
} from './transfer-folder.js';
import { listShowMedia, SHOW_MEDIA_UPDATED_EVENT } from './show-media.js';
import { saveScreenCapture } from './screencap.js';

document.title = 'Transfer — Mouse Exhibition';
document.body.classList.add('transfer-mode');

for (const id of ['gate', 'tune-toggle', 'tune', 'share', 'cam', 'view']) {
  const element = document.querySelector(`#${id}`);
  if (element) element.hidden = true;
}

const photoCanvas = document.createElement('canvas');
photoCanvas.id = 'stage-photo';
photoCanvas.setAttribute('aria-label', 'Class photo from the shared registration folder');
const transferBackground = document.createElement('div');
transferBackground.id = 'transfer-background';
transferBackground.setAttribute('aria-hidden', 'true');
document.body.prepend(transferBackground);
document.body.prepend(photoCanvas);

const status = document.createElement('p');
status.id = 'transfer-status';
status.hidden = true;
status.setAttribute('role', 'status');
status.textContent = 'Waiting for the shared folder…';
document.body.appendChild(status);

const photo = createStagePhoto(photoCanvas, {
  idle: true,
  showBackdrop: false,
  showTeacher: true,
  rawFaceColor: true,
});
const card = document.createElement('div');
card.id = 'transfer-card';
card.hidden = true;
card.innerHTML = `
  <button type="button" aria-label="Close student card">Close</button>
  <img alt="Student card photo" />
`;
document.body.appendChild(card);
const cardImage = card.querySelector('img');
const cardClose = card.querySelector('button');

function showCard(id) {
  cardImage.src = transferPhotoUrl(id);
  card.hidden = false;
}

function hideCard() {
  card.hidden = true;
  cardImage.removeAttribute('src');
}
const folderVersions = new Map();
const folderMice = new Map();
let syncing = false;
let syncQueued = false;
let uniformsEnabled = DEFAULT_STAGE_UNIFORM_ENABLED;
let spacePressed = false;
let statusHiddenByUser = true;
let currentRegistrationBackground = '';
let firstMouse = null;

const transferBackgroundFiles = {
  canteen: 'canteen_mouseview.webp',
  br_class: 'br_mouseview.webp',
  entrance: 'entrance_mouseview.webp',
  roof: 'roof_mouseview.webp',
};

async function syncRegistrationBackground() {
  try {
    const state = await listShowMedia();
    const filename = transferBackgroundFiles[state.registrationBackground];
    if (!filename || state.registrationBackground === currentRegistrationBackground) return;
    currentRegistrationBackground = state.registrationBackground;
    transferBackground.style.backgroundImage = `url("${import.meta.env.BASE_URL}${filename}")`;
  } catch (error) {
    console.error('transfer background sync failed', error);
  }
}

function layout() {
  photoCanvas.style.width = '100%';
  photoCanvas.style.height = '100%';
  photo.frame();
}

function showStatus(text) {
  status.textContent = text;
  status.hidden = statusHiddenByUser;
}

function showPerspective() {
  const view = photo.perspectiveState();
  showStatus(
    `fov ${view.fov} · height ${view.cameraHeight} · x ${view.cameraX} · depth ${view.cameraDepthOffset} · rise ${view.rowRise}`,
  );
}

async function fillAllWithFirstMouse() {
  if (!firstMouse) await syncFolder();
  if (!firstMouse) {
    showStatus('Waiting for registration captures…');
    return;
  }
  for (let slot = 0; slot < 30; slot += 1) {
    photo.addFigure(
      `${firstMouse.id}-fill-${slot}`,
      firstMouse.canvases,
      firstMouse.traits,
      firstMouse.faceSettings,
      firstMouse.partTuning,
      { slot },
    );
  }
  showStatus(`${photo.listIds().length} in the class photo`);
}

function rememberFolderMouse(record, canvases) {
  folderMice.set(record.id, {
    id: record.id,
    canvases,
    traits: record.snapshot.traits,
    faceSettings: {
      featureScale: record.snapshot.featureScale,
      nostrilScale: record.snapshot.nostrilScale,
      eyePosition: record.snapshot.eyePosition,
    },
    partTuning: { ...DEFAULT_PART_TUNING, ...record.snapshot.partTuning },
  });
}

async function addFolderMouse(id) {
  const record = await fetchTransferRecord(id);
  const canvases = await canvasesFromSnapshot(record.snapshot);
  const figure = photo.addFigure(
    record.id,
    canvases,
    record.snapshot.traits,
    {
      featureScale: record.snapshot.featureScale,
      nostrilScale: record.snapshot.nostrilScale,
      eyePosition: record.snapshot.eyePosition,
    },
    { ...DEFAULT_PART_TUNING, ...record.snapshot.partTuning },
  );
  if (!figure) return false;
  folderVersions.set(record.id, Number(record.createdAt) || 0);
  rememberFolderMouse(record, canvases);
  return true;
}

async function syncFolder() {
  if (syncing) {
    syncQueued = true;
    return;
  }
  syncing = true;
  try {
    const entries = await listTransferRecords();
    const plan = planTransferSync({
      shown: photo.listIds(),
      versions: folderVersions,
      entries,
    });
    for (const id of plan.remove) {
      photo.removeFigure(id);
      folderVersions.delete(id);
      folderMice.delete(id);
    }
    for (const id of plan.add) {
      try {
        await addFolderMouse(id);
      } catch (error) {
        console.error('transfer record skipped', id, error);
      }
    }
    for (const seat of plan.place) photo.placeFigure(seat.id, seat.slot);
    firstMouse = folderMice.get(plan.place[0]?.id) ?? null;
    const count = plan.place.filter((seat) => photo.listIds().includes(seat.id)).length;
    showStatus(count ? `${count} from the shared folder` : 'Waiting for registration captures…');
  } catch (error) {
    console.error(error);
    showStatus('Could not read the shared folder.');
  } finally {
    syncing = false;
    if (syncQueued) {
      syncQueued = false;
      void syncFolder();
    }
  }
}

photoCanvas.addEventListener('click', (event) => {
  const id = photo.pick(event.clientX, event.clientY);
  if (!id) {
    hideCard();
    return;
  }
  showCard(id);
});
card.addEventListener('click', (event) => {
  if (event.target === card || event.target === cardClose) hideCard();
});

window.addEventListener('resize', layout);
layout();
void loadTransferPerspective()
  .then((config) => photo.applyPerspective(config))
  .catch((error) => {
    console.error(error);
    showStatus('Could not load the perspective config.');
  });
void syncRegistrationBackground();
const backgroundSyncTimer = window.setInterval(() => void syncRegistrationBackground(), 3000);
if (import.meta.hot) {
  import.meta.hot.on(SHOW_MEDIA_UPDATED_EVENT, () => void syncRegistrationBackground());
}
const initialFolderSync = syncFolder();
void initialFolderSync;
const folderSyncTimer = window.setInterval(() => void syncFolder(), 1500);
window.addEventListener('pagehide', () => {
  window.clearInterval(backgroundSyncTimer);
  window.clearInterval(folderSyncTimer);
}, { once: true });

const captureRequestId = new URLSearchParams(location.search).get('capture-frame');
if (captureRequestId) {
  window.addEventListener('message', async (event) => {
    if (event.source !== window.parent || event.origin !== location.origin) return;
    if (event.data?.type !== 'screencap:capture' || event.data.requestId !== captureRequestId) return;
    try {
      await syncRegistrationBackground();
      await initialFolderSync;
      await photo.ready;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const result = await saveScreenCapture('trans', {
        canvasSnapshots: [{
          canvas: photoCanvas,
          snapshot: photo.captureCanvas(),
          alsoHide: [photoCanvas.nextElementSibling],
        }],
      });
      window.parent.postMessage({
        type: 'screencap:complete',
        requestId: captureRequestId,
        result,
      }, location.origin);
    } catch (error) {
      console.error('transfer screen capture failed', error);
      window.parent.postMessage({
        type: 'screencap:complete',
        requestId: captureRequestId,
        error: error.message,
      }, location.origin);
    }
  });
  void Promise.all([syncRegistrationBackground(), initialFolderSync]).then(() => {
    window.parent.postMessage({ type: 'screencap:ready', requestId: captureRequestId }, location.origin);
  });
}

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    hideCard();
    return;
  }
  if (event.code === 'Space' || event.key === ' ') {
    spacePressed = true;
    event.preventDefault();
    return;
  }
  const moveStep = 0.01;
  const movement = {
    ArrowLeft: [-moveStep, 0],
    ArrowRight: [moveStep, 0],
    ArrowUp: spacePressed ? [0, 0, moveStep] : [0, -moveStep, 0],
    ArrowDown: spacePressed ? [0, 0, -moveStep] : [0, moveStep, 0],
  }[event.key];
  if (movement) {
    event.preventDefault();
    photo.moveCamera(...movement);
    showPerspective();
    return;
  }
  if (event.key === '-' || event.key === '_') {
    event.preventDefault();
    photo.adjustFov(event.shiftKey ? -1 : -0.5);
    showPerspective();
    return;
  }
  if (event.key === '=' || event.key === '+') {
    event.preventDefault();
    photo.adjustFov(event.shiftKey ? 1 : 0.5);
    showPerspective();
    return;
  }
  if (event.key === '[' || event.key === ']') {
    event.preventDefault();
    const view = photo.perspectiveState();
    photo.applyPerspective({ rowRise: view.rowRise + (event.key === ']' ? 0.02 : -0.02) });
    showPerspective();
    return;
  }
  if (event.repeat) return;
  if (event.key === 's' || event.key === 'S') {
    event.preventDefault();
    void saveTransferPerspective(photo.perspectiveState()).then((saved) => {
      showStatus(saved ? 'Perspective saved to src/transfer-perspective.json' : 'Could not save the perspective.');
    });
    return;
  }
  if (event.key === 't' || event.key === 'T') {
    statusHiddenByUser = !statusHiddenByUser;
    status.hidden = statusHiddenByUser;
    return;
  }
  if (event.key === 'u' || event.key === 'U') {
    uniformsEnabled = photo.setUniformEnabled(!uniformsEnabled);
    return;
  }
  if ((event.key === 'a' || event.key === 'A') && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault();
    void fillAllWithFirstMouse();
  }
});

window.addEventListener('keyup', (event) => {
  if (event.code === 'Space' || event.key === ' ') spacePressed = false;
});

window.addEventListener('blur', () => {
  spacePressed = false;
});
