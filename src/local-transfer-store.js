import { cp, readdir, rm, stat } from 'node:fs/promises';
import { resolve } from 'node:path';

const mouseFilePattern = /^([a-z0-9]{8,32})\.(?:json|png)(?:\.tmp)?$/i;

export function transferBackupFolderName(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

/** Copy the transfer directory to a sibling folder named with the local datetime. */
export async function duplicateTransferFolder(store, date = new Date()) {
  try {
    await stat(store);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  const parent = resolve(store, '..');
  const base = transferBackupFolderName(date);
  let name = base;
  let dest = resolve(parent, name);
  for (let extra = 2; ; extra += 1) {
    try {
      await stat(dest);
    } catch (error) {
      if (error.code === 'ENOENT') break;
      throw error;
    }
    name = `${base}-${extra}`;
    dest = resolve(parent, name);
  }
  await cp(store, dest, { recursive: true });
  return name;
}

export async function removeStoredMice(stores, id = null) {
  const removed = new Set();
  for (const store of stores) {
    let names;
    try {
      names = await readdir(store);
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    for (const name of names) {
      const match = name.match(mouseFilePattern);
      if (!match || (id && match[1].toLowerCase() !== id.toLowerCase())) continue;
      await rm(resolve(store, name), { force: true });
      removed.add(match[1].toLowerCase());
    }
  }
  return removed;
}
