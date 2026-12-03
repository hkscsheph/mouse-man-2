import assert from 'node:assert/strict';
import test from 'node:test';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { printerStatusText } from '../src/registration-print.js';
import { formatRegistrationStamp, qrGrid, slipJob } from '../src/registration-slip.js';

test('printer status names the toggle and the link', () => {
  assert.equal(printerStatusText(true, null), 'Printer on. Checking…');
  assert.equal(printerStatusText(true, true), 'Printer on. Connected.');
  assert.equal(printerStatusText(false, false), 'Printer off. Not connected.');
});

test('stamp is 竄 plus local yyyymmdd hhMM plus a cat', () => {
  assert.equal(formatRegistrationStamp(new Date(2026, 10, 3, 8, 19)), '竄 20261103 0819 😼');
});

test('registration slip is three rasters and the QR spans the full printer head', () => {
  const qr = qrGrid('https://example.test/?m=abc123');
  assert.equal(qr.width, 576);
  assert.equal(qr.height, 576);
  assert.equal(qr.bits[0], 0);
  const span = QRCode.create('https://example.test/?m=abc123', { errorCorrectionLevel: 'M' }).modules.size + 8;
  const inside = Math.floor((5 * 576) / span) - 1;
  const x = inside;
  assert.equal(qr.bits[inside * 576 + x], 1);
  assert.equal(qr.bits[inside * 576 + 8], 0);

  const line = { width: 8, height: 1, bits: Uint8Array.of(1, 1, 1, 1, 1, 1, 1, 1) };
  const job = slipJob([line, qr, line]);
  let images = 0;
  for (let i = 0; i < job.length - 3; i += 1) {
    if (job[i] === 0x1d && job[i + 1] === 0x76 && job[i + 2] === 0x30 && job[i + 3] === 0x00) images += 1;
  }
  assert.equal(images, 3);
  assert.equal(job[0], 0x1b);
  assert.equal(job.at(-4), 0x1d);
  assert.equal(job.at(-1), 0x00);
});

test('the registration order in the center of the QR still scans', () => {
  const text = 'http://10.218.95.254:5173/?m=26120311007~a1b2c3';
  const qr = qrGrid(text);
  const pixels = new Uint8ClampedArray(qr.width * qr.height * 4);
  pixels.fill(255);
  let dark = 0;
  let light = 0;
  const center = Math.floor(qr.width / 2);
  for (let y = center - 30; y <= center + 30; y += 1) {
    for (let x = center - 40; x <= center + 40; x += 1) {
      if (qr.bits[y * qr.width + x]) dark += 1;
      else light += 1;
    }
  }
  assert.ok(dark > 20);
  assert.ok(light > dark);

  for (let i = 0; i < qr.bits.length; i += 1) {
    if (!qr.bits[i]) continue;
    const pixel = i * 4;
    pixels[pixel] = 0;
    pixels[pixel + 1] = 0;
    pixels[pixel + 2] = 0;
  }
  const found = jsQR(pixels, qr.width, qr.height);
  assert.equal(found?.data, text);
});
