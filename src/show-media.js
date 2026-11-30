export const SHOW_MEDIA_UPDATED_EVENT = 'show-media-updated';

function showApiUrl(name) {
  const url = new URL('/api/show', location.origin);
  if (name) url.searchParams.set('name', name);
  return url;
}

async function readResponse(response) {
  if (!response.ok) {
    let message = `show media ${response.status}`;
    try {
      const payload = await response.json();
      if (payload?.error) message = payload.error;
    } catch {
      // Keep the HTTP status when the server does not return JSON.
    }
    throw new Error(message);
  }
  return response;
}

export async function listShowMedia() {
  const response = await readResponse(await fetch(showApiUrl()));
  const payload = await response.json();
  if (!Array.isArray(payload?.items)) throw new Error('show media list is invalid');
  return payload;
}

export async function saveShowSetting(setting) {
  const url = showApiUrl();
  url.searchParams.set('settings', '1');
  const response = await readResponse(await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(setting),
  }));
  return response.json();
}

export async function uploadShowMedia(file) {
  const url = showApiUrl(file.name);
  const response = await readResponse(await fetch(url, {
    method: 'POST',
    headers: { 'content-type': file.type || 'application/octet-stream' },
    body: file,
  }));
  return response.json();
}

export async function deleteShowMedia(name) {
  const response = await readResponse(await fetch(showApiUrl(name), { method: 'DELETE' }));
  return response.json();
}

export function showMediaUrl(name) {
  return showApiUrl(name).toString();
}
