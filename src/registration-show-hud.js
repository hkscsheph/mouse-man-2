import {
  deleteShowMedia,
  listShowMedia,
  saveShowSetting,
  SHOW_MEDIA_UPDATED_EVENT,
  showMediaUrl,
  uploadShowMedia,
} from './show-media.js';

const MIN_DURATION = 1;
const MAX_DURATION = 3600;

export function mountRegistrationShowHud() {
  const form = document.querySelector('#registration-show-upload');
  const input = document.querySelector('#registration-show-files');
  const list = document.querySelector('#registration-show-list');
  const status = document.querySelector('#registration-show-status');
  const classPhotoDuration = document.querySelector('#registration-show-class-photo-duration');
  const classPhotoThumbnail = document.querySelector('#registration-show-class-photo-thumbnail');
  const sourceClassPhoto = document.querySelector('#registration-photo');

  function showStatus(message) {
    status.textContent = message;
  }

  function updateClassPhotoThumbnail() {
    try {
      classPhotoThumbnail.src = sourceClassPhoto.toDataURL('image/png');
    } catch (error) {
      console.error('class photo thumbnail could not be updated', error);
    }
  }

  async function saveDuration(setting, control) {
    const duration = control.valueAsNumber;
    if (!Number.isInteger(duration) || duration < MIN_DURATION || duration > MAX_DURATION) {
      control.reportValidity();
      return;
    }
    control.disabled = true;
    try {
      await saveShowSetting(setting(duration));
      showStatus('Slideshow duration saved for all devices.');
      await refreshItems();
    } catch (error) {
      console.error('slideshow duration update failed', error);
      showStatus(`Could not save slideshow duration: ${error.message}`);
    } finally {
      control.disabled = false;
    }
  }

  function createDurationControl(item) {
    const label = document.createElement('label');
    label.textContent = 'Duration (seconds)';
    const duration = document.createElement('input');
    duration.type = 'number';
    duration.min = String(MIN_DURATION);
    duration.max = String(MAX_DURATION);
    duration.step = '1';
    duration.value = String(item.duration || 10);
    duration.dataset.mediaName = item.name;
    duration.setAttribute('aria-label', `${item.name} duration in seconds`);
    duration.addEventListener('change', () => {
      void saveDuration((value) => ({ name: item.name, duration: value }), duration);
    });
    label.append(duration);
    return label;
  }

  function renderItems(items) {
    const fragment = document.createDocumentFragment();
    for (const item of items) {
      const row = document.createElement('li');
      const thumbnail = document.createElement(item.type.startsWith('video/') ? 'video' : 'img');
      thumbnail.className = 'registration-show-thumbnail';
      thumbnail.src = showMediaUrl(item.name);
      if (thumbnail instanceof HTMLVideoElement) {
        thumbnail.muted = true;
        thumbnail.playsInline = true;
        thumbnail.preload = 'metadata';
        thumbnail.setAttribute('aria-label', `${item.name} thumbnail`);
      } else {
        thumbnail.alt = `${item.name} thumbnail`;
      }

      const details = document.createElement('div');
      details.className = 'registration-show-item-details';
      const name = document.createElement('span');
      name.textContent = `${item.name} (${Math.ceil(item.size / 1024)} KB)`;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Remove';
      remove.setAttribute('aria-label', `Remove ${item.name}`);
      remove.addEventListener('click', async () => {
        remove.disabled = true;
        try {
          await deleteShowMedia(item.name);
          showStatus(`Removed ${item.name}.`);
          await refreshItems();
        } catch (error) {
          console.error('show media removal failed', error);
          showStatus(`Could not remove ${item.name}: ${error.message}`);
          remove.disabled = false;
        }
      });

      details.append(name, createDurationControl(item), remove);
      row.append(thumbnail, details);
      fragment.append(row);
    }
    list.replaceChildren(fragment);
  }

  let lastSignature = '';
  let refreshing = false;

  async function refreshItems() {
    if (refreshing) return;
    refreshing = true;
    try {
      const state = await listShowMedia();
      const signature = JSON.stringify(state.items.map(({ name, size, updatedAt }) => [name, size, updatedAt]));
      if (signature !== lastSignature) {
        renderItems(state.items);
        lastSignature = signature;
      }
      if (document.activeElement !== classPhotoDuration) {
        classPhotoDuration.value = String(state.classPhotoDuration);
      }
      for (const item of state.items) {
        const control = [...list.querySelectorAll('input[data-media-name]')]
          .find((entry) => entry.dataset.mediaName === item.name);
        if (control && document.activeElement !== control) control.value = String(item.duration || 10);
      }
      if (!state.items.length) showStatus('No uploaded media; the class photo still appears in the slideshow.');
      else if (status.textContent.startsWith('Loading')) {
        showStatus(`${state.items.length} media file${state.items.length === 1 ? '' : 's'} ready.`);
      }
    } catch (error) {
      console.error('show media list failed', error);
      showStatus(`Could not load slideshow media: ${error.message}`);
    } finally {
      refreshing = false;
    }
  }

  classPhotoDuration.addEventListener('change', () => {
    void saveDuration((value) => ({ classPhotoDuration: value }), classPhotoDuration);
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const files = [...input.files];
    if (!files.length) {
      showStatus('Choose one or more images or videos first.');
      return;
    }
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    let uploaded = 0;
    try {
      for (const file of files) {
        await uploadShowMedia(file);
        uploaded += 1;
      }
      input.value = '';
      showStatus(`Uploaded ${uploaded} media file${uploaded === 1 ? '' : 's'}.`);
      await refreshItems();
    } catch (error) {
      console.error('show media upload failed', error);
      showStatus(`Upload stopped after ${uploaded} file${uploaded === 1 ? '' : 's'}: ${error.message}`);
      await refreshItems();
    } finally {
      submit.disabled = false;
    }
  });

  const slideshowLink = document.querySelector('#registration-show-link');
  const slideshowUrl = new URL(location.href);
  slideshowUrl.search = '?mode=reg&show';
  slideshowLink.href = slideshowUrl.toString();
  updateClassPhotoThumbnail();
  window.addEventListener('registration-photo-updated', updateClassPhotoThumbnail);
  if (import.meta.hot) import.meta.hot.on(SHOW_MEDIA_UPDATED_EVENT, () => void refreshItems());

  const refreshTimer = window.setInterval(() => void refreshItems(), 3000);
  window.addEventListener('pagehide', () => {
    window.clearInterval(refreshTimer);
    window.removeEventListener('registration-photo-updated', updateClassPhotoThumbnail);
  }, { once: true });
  void refreshItems();
}
