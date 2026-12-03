import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classPhotoChipRows,
  registrationMinuteSecond,
} from '../../src/class-photo-slots.js';

test('places registration order left to right on the class photo, back row first', () => {
  const ids = Array.from({ length: 12 }, (_, index) => `id${index}`);
  const rows = classPhotoChipRows(ids);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], Array(10).fill(null));
  assert.deepEqual(rows[1].filter(Boolean), ['id10', 'id11']);
  assert.equal(rows[1][4], 'id10');
  assert.equal(rows[1][5], 'id11');
  assert.deepEqual(
    rows[2].filter(Boolean),
    ['id8', 'id6', 'id4', 'id2', 'id0', 'id1', 'id3', 'id5', 'id7', 'id9'],
  );
});

test('shows the registration order, or minute and second from an older id', () => {
  assert.equal(registrationMinuteSecond('26120311007'), '007');
  assert.equal(registrationMinuteSecond('2611301546386d07cabf'), '46:38');
  assert.equal(registrationMinuteSecond('pending01'), 'pending01');
});
