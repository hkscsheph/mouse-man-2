import assert from 'node:assert/strict';
import test from 'node:test';
import { gradeStudentCardPixels } from '../src/student-card.js';

test('student card pixels stay darker while the contrast gap grows', () => {
  const data = new Uint8ClampedArray(8);
  data.set([70, 70, 70, 255, 190, 190, 190, 255]);
  gradeStudentCardPixels(data);
  assert.ok(data[0] < 70);
  assert.ok(data[4] < 190);
  assert.ok(data[4] - data[0] > 190 - 70);
  assert.equal(data[3], 255);
});
