import assert from 'node:assert/strict';
import test from 'node:test';
import { autotuneEyePixels, contrastEyePixels, eyeAutotune, liftEyeShadePixels } from '../src/mouse.js';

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
  const shadeLuma = luma(shade);
  assert.ok(shadeLuma > luma([48, 36, 30]));
  assert.ok(shadeLuma < 90);
  assert.ok(shade[0] / shade[2] > 1.3);
});

test('eye shade lift leaves the iris so the eyeball stays visible', () => {
  const data = new Uint8ClampedArray(4);
  data.set([100, 90, 70, 255]);
  liftEyeShadePixels(data, 0, 0);
  assert.deepEqual(pixel(data, 0), [100, 90, 70, 255]);
});

test('eye shade lift leaves the sclera alone', () => {
  const data = new Uint8ClampedArray(4);
  data.set([236, 228, 220, 255]);
  liftEyeShadePixels(data, 0, 0);
  assert.deepEqual(pixel(data, 0), [236, 228, 220, 255]);
});

test('eye contrast stays low enough that the iris is not pushed to the extremes', () => {
  const data = new Uint8ClampedArray(12);
  data.set([70, 60, 50, 255, 100, 90, 70, 255, 150, 130, 110, 255]);
  contrastEyePixels(data, 1.2);
  const crease = luma(pixel(data, 0));
  const iris = luma(pixel(data, 4));
  const lid = luma(pixel(data, 8));
  assert.ok(iris > crease + 15);
  assert.ok(lid > iris + 15);
  assert.ok(iris > 70 && iris < 130);
});

function fillEye(dark, mid, light) {
  const data = new Uint8ClampedArray(30 * 4);
  for (let i = 0; i < 10; i += 1) data.set(dark, i * 4);
  for (let i = 10; i < 20; i += 1) data.set(mid, i * 4);
  for (let i = 20; i < 30; i += 1) data.set(light, i * 4);
  return data;
}

test('each eye photo lowers contrast when the crease and lid are far apart', () => {
  const data = fillEye([24, 18, 16, 255], [110, 96, 80, 255], [220, 210, 200, 255]);
  const tune = eyeAutotune(data);
  assert.ok(tune.gain < 1);
  const before = luma([110, 96, 80]);
  autotuneEyePixels(data, 0, 0);
  const iris = luma(pixel(data, 10 * 4));
  const crease = luma(pixel(data, 0));
  const lid = luma(pixel(data, 20 * 4));
  assert.ok(Math.abs(iris - before) < 18);
  assert.ok(iris > crease + 12);
  assert.ok(lid > iris + 12);
});

test('each dark flat eye photo is lifted without losing the eyeball', () => {
  const data = fillEye([28, 24, 20, 255], [48, 42, 36, 255], [62, 56, 48, 255]);
  const tune = eyeAutotune(data);
  assert.ok(tune.lift > 0);
  autotuneEyePixels(data, 0, 0);
  const iris = luma(pixel(data, 10 * 4));
  const lid = luma(pixel(data, 20 * 4));
  assert.ok(iris > luma([48, 42, 36]));
  assert.ok(lid > iris);
});

test('eye fringe borrows color from the eye instead of staying black', () => {
  const data = new Uint8ClampedArray(8);
  data.set([0, 0, 0, 0, 236, 228, 220, 255]);
  liftEyeShadePixels(data, 2, 1);
  assert.deepEqual(pixel(data, 0), [236, 228, 220, 0]);
});
