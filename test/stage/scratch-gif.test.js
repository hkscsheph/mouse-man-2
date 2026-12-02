import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { decompressFrames, parseGIF } from 'gifuct-js';

test('the scratch GIF can be decoded without WebCodecs', async () => {
  const gif = parseGIF(await readFile(new URL('../../src/cat_scratch.gif', import.meta.url)));
  const frames = decompressFrames(gif, true);
  assert.equal(gif.lsd.width, 792);
  assert.equal(gif.lsd.height, 792);
  assert.equal(frames.length, 55);
  assert.ok(frames.every((frame) => frame.patch.length === frame.dims.width * frame.dims.height * 4));
});
