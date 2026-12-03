import assert from 'node:assert/strict';
import test from 'node:test';
import { contrastEyePixels, liftEyeShadePixels } from '../src/mouse.js';

function pixel(data, index) {
  return [data[index], data[index + 1], data[index + 2], data[index + 3]];
}

function luma(px) {
  return 0.2126 * px[0] + 0.7152 * px[1] + 0.0722 * px[2];
}

test('eye shade lift opens socket shadows and keeps the pupil', () => {
  const data = new Uint8ClampedArray(8);
  data.set([8, 6, 5, 255, 48, 36, 30, 255]);
  liftEyeShadePixels(data, 0, 0);
  assert.deepEqual(pixel(data, 0), [8, 6, 5, 255]);
  const shade = pixel(data, 4);
  assert.ok(luma(shade) > 110);
  assert.ok(luma(shade) < 170);
  assert.ok(shade[0] / shade[2] > 1.3);
});

test('eye shade lift leaves the sclera alone', () => {
  const data = new Uint8ClampedArray(4);
  data.set([236, 228, 220, 255]);
  liftEyeShadePixels(data, 0, 0);
  assert.deepEqual(pixel(data, 0), [236, 228, 220, 255]);
});

test('eye contrast separates a dark crease from the lid', () => {
  const data = new Uint8ClampedArray(8);
  data.set([70, 60, 50, 255, 150, 130, 110, 255]);
  contrastEyePixels(data, 1.7);
  const crease = luma(pixel(data, 0));
  const lid = luma(pixel(data, 4));
  assert.ok(crease < 50);
  assert.ok(lid - crease > 80);
});

test('eye fringe borrows color from the eye instead of staying black', () => {
  const data = new Uint8ClampedArray(8);
  data.set([0, 0, 0, 0, 236, 228, 220, 255]);
  liftEyeShadePixels(data, 2, 1);
  assert.deepEqual(pixel(data, 0), [236, 228, 220, 0]);
});
