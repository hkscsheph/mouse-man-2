import assert from 'node:assert/strict';
import test from 'node:test';
import { planTransferSync } from '../src/transfer-folder.js';

test('transfer sync adds folder mice that are not on stage yet', () => {
  const plan = planTransferSync({
    shown: [],
    entries: [
      { id: '26120313001', createdAt: 10 },
      { id: '26120313002', createdAt: 20 },
    ],
  });
  assert.deepEqual(plan.remove, []);
  assert.deepEqual(plan.add, ['26120313001', '26120313002']);
  assert.deepEqual(plan.place.map((seat) => seat.slot), [0, 1]);
});

test('transfer sync removes mice deleted from the folder and keeps the rest seated in order', () => {
  const versions = new Map([['26120313001', 10], ['26120313002', 20]]);
  const plan = planTransferSync({
    shown: ['26120313001', '26120313002'],
    versions,
    entries: [{ id: '26120313002', createdAt: 20 }],
  });
  assert.deepEqual(plan.remove, ['26120313001']);
  assert.deepEqual(plan.add, []);
  assert.deepEqual(plan.place, [{ id: '26120313002', slot: 0, createdAt: 20 }]);
});

test('transfer sync reloads a mouse whose folder file changed', () => {
  const plan = planTransferSync({
    shown: ['26120313001'],
    versions: new Map([['26120313001', 10]]),
    entries: [{ id: '26120313001', createdAt: 40 }],
  });
  assert.deepEqual(plan.remove, ['26120313001']);
  assert.deepEqual(plan.add, ['26120313001']);
});

test('transfer sync drops fill copies only after their source leaves the folder', () => {
  const kept = planTransferSync({
    shown: ['26120313001', '26120313001-fill-4'],
    versions: new Map([['26120313001', 10]]),
    entries: [{ id: '26120313001', createdAt: 10 }],
  });
  assert.deepEqual(kept.remove, []);
  const dropped = planTransferSync({
    shown: ['26120313001-fill-4'],
    entries: [],
  });
  assert.deepEqual(dropped.remove, ['26120313001-fill-4']);
});
