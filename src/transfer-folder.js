function transferApiUrl(query = '') {
  const url = new URL('api/transfer', `${location.origin}/`);
  if (query) {
    const params = new URLSearchParams(query);
    for (const [key, value] of params) url.searchParams.set(key, value);
  }
  return url.toString();
}

export function transferPerspectiveUrl() {
  return transferApiUrl('kind=perspective');
}

export async function loadTransferPerspective() {
  const response = await fetch(transferPerspectiveUrl());
  if (!response.ok) throw new Error(`perspective ${response.status}`);
  return response.json();
}

export async function saveTransferPerspective(config) {
  const response = await fetch(transferPerspectiveUrl(), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(config),
  });
  return response.ok;
}

export function transferPhotoUrl(id) {
  return transferApiUrl(`id=${encodeURIComponent(id)}&kind=photo`);
}

export async function publishTransferPhoto(id, blob) {
  try {
    const response = await fetch(transferApiUrl(`id=${encodeURIComponent(id)}&kind=photo`), {
      method: 'POST',
      headers: { 'content-type': 'image/png' },
      body: blob,
    });
    return response.ok;
  } catch (error) {
    console.warn('student card upload failed', error);
    return false;
  }
}

export async function allocateRegistrationId() {
  const response = await fetch(transferApiUrl('allocate=1'), { method: 'POST' });
  if (!response.ok) throw new Error(`registration id ${response.status}`);
  const payload = await response.json();
  if (!/^\d{11}$/.test(payload?.id || '')) throw new Error('registration id missing');
  return payload.id;
}

export async function publishTransferRecord(record) {
  try {
    const response = await fetch(transferApiUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(record),
    });
    return response.ok;
  } catch (error) {
    console.warn('shared folder upload failed', error);
    return false;
  }
}

export async function deleteTransferRecord(id) {
  const response = await fetch(transferApiUrl(`id=${encodeURIComponent(id)}`), {
    method: 'DELETE',
  });
  if (!response.ok) throw new Error(`transfer delete ${response.status}`);
}

export async function clearTransferRecords() {
  const response = await fetch(transferApiUrl(), { method: 'DELETE' });
  if (!response.ok) throw new Error(`transfer clear ${response.status}`);
  return response.json();
}

export function planTransferSync({ shown = [], versions = new Map(), entries = [], limit = 30 } = {}) {
  const wanted = entries.slice(0, limit).filter((entry) => entry?.id);
  const wantedIds = new Set(wanted.map((entry) => entry.id));
  const remove = [];
  for (const id of shown) {
    if (wantedIds.has(id)) {
      const entry = wanted.find((item) => item.id === id);
      const createdAt = Number(entry.createdAt) || 0;
      if (versions.has(id) && versions.get(id) !== createdAt) remove.push(id);
      continue;
    }
    const fill = /^(.*)-fill-\d+$/.exec(id);
    if (fill) {
      if (!wantedIds.has(fill[1])) remove.push(id);
      continue;
    }
    remove.push(id);
  }
  const removed = new Set(remove);
  return {
    remove,
    add: wanted.filter((entry) => removed.has(entry.id) || !shown.includes(entry.id)).map((entry) => entry.id),
    place: wanted.map((entry, slot) => ({ id: entry.id, slot, createdAt: Number(entry.createdAt) || 0 })),
  };
}

export async function listTransferRecords() {
  const response = await fetch(transferApiUrl(), { cache: 'no-store' });
  if (!response.ok) throw new Error(`transfer list ${response.status}`);
  const payload = await response.json();
  if (!Array.isArray(payload?.entries)) throw new Error('transfer list missing entries');
  return payload.entries;
}

export async function fetchTransferRecord(id) {
  const response = await fetch(transferApiUrl(`id=${encodeURIComponent(id)}`), { cache: 'no-store' });
  if (!response.ok) throw new Error(`transfer read ${response.status}`);
  const record = await response.json();
  if (!record?.snapshot?.traits || !record.snapshot.patches || !record.portrait) {
    throw new Error('transfer record is missing mouse appearance data');
  }
  return record;
}
