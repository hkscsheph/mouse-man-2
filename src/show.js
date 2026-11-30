import {
  listShowMedia,
  SHOW_MEDIA_UPDATED_EVENT,
  showMediaUrl,
} from './show-media.js';

const root = document.createElement('main');
root.id = 'registration-show';
root.setAttribute('aria-label', 'Registration slideshow');
const status = document.createElement('p');
status.id = 'registration-show-message';
status.setAttribute('role', 'status');
const frame = document.createElement('div');
frame.id = 'registration-show-frame';
root.append(status, frame);
document.body.append(root);
document.body.classList.add('registration-show-mode');

let items = [];
let currentIndex = 0;
let signature = '';
let refreshInProgress = false;
let advanceTimer = 0;

function classPhotoSlide() {
  const source = document.querySelector('#registration-photo');
  const slide = document.createElement('canvas');
  slide.width = Math.max(1, source.width);
  slide.height = Math.max(1, source.height);
  slide.setAttribute('aria-label', 'Class photo');
  const context = slide.getContext('2d');
  if (!context) throw new Error('Could not render class photo slide');
  context.drawImage(source, 0, 0);
  return slide;
}

function displayCurrent() {
  window.clearTimeout(advanceTimer);
  frame.replaceChildren();
  if (!items.length) {
    status.textContent = 'No slideshow items available.';
    return;
  }

  const item = items[currentIndex];
  status.textContent = '';
  let media;
  if (item.type === 'class-photo') {
    media = classPhotoSlide();
  } else {
    media = document.createElement(item.type.startsWith('video/') ? 'video' : 'img');
    media.src = showMediaUrl(item.name);
    if (media instanceof HTMLVideoElement) {
      media.autoplay = true;
      media.muted = true;
      media.loop = true;
      media.playsInline = true;
      void media.play().catch((error) => console.warn('slideshow video could not autoplay', error));
    } else {
      media.alt = item.name;
    }
  }
  media.className = 'registration-show-slide';
  frame.append(media);
  requestAnimationFrame(() => media.classList.add('visible'));
  advanceTimer = window.setTimeout(() => {
    currentIndex = (currentIndex + 1) % items.length;
    displayCurrent();
  }, item.duration * 1000);
}

async function refreshItems() {
  if (refreshInProgress) return;
  refreshInProgress = true;
  try {
    const state = await listShowMedia();
    const nextItems = [
      {
        id: 'class-photo',
        name: 'Class photo',
        type: 'class-photo',
        duration: state.classPhotoDuration,
      },
      ...state.items.map((item) => ({ ...item, id: item.name })),
    ];
    const nextSignature = JSON.stringify([
      state.registrationBackground,
      ...nextItems.map(({ id, size, updatedAt, duration }) => [id, size, updatedAt, duration]),
    ]);
    if (nextSignature !== signature) {
      const currentId = items[currentIndex]?.id;
      items = nextItems;
      signature = nextSignature;
      const preservedIndex = items.findIndex((item) => item.id === currentId);
      currentIndex = preservedIndex >= 0 ? preservedIndex : 0;
      displayCurrent();
    }
  } catch (error) {
    console.error('slideshow refresh failed', error);
    status.textContent = `Could not load slideshow: ${error.message}`;
  } finally {
    refreshInProgress = false;
  }
}

function refreshClassPhoto() {
  if (items[currentIndex]?.type === 'class-photo') displayCurrent();
}

if (import.meta.hot) import.meta.hot.on(SHOW_MEDIA_UPDATED_EVENT, () => void refreshItems());
window.addEventListener('registration-photo-updated', refreshClassPhoto);
const refreshTimer = window.setInterval(() => void refreshItems(), 3000);
window.addEventListener('pagehide', () => {
  window.clearInterval(refreshTimer);
  window.clearTimeout(advanceTimer);
  window.removeEventListener('registration-photo-updated', refreshClassPhoto);
}, { once: true });
void refreshItems();
