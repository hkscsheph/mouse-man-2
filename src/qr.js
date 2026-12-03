import QRCode from 'qrcode';
import { qrModules, registrationOrderLabel } from './qr-order.js';

/** Bitmap size large enough for long Netlify share URLs (library ignores small widths). */
const QR_BITMAP = 256;

export async function renderShareQr(canvas, text) {
  if (!canvas) return;

  if (!text) {
    canvas.width = QR_BITMAP;
    canvas.height = QR_BITMAP;
    canvas.style.removeProperty('width');
    canvas.style.removeProperty('height');
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, QR_BITMAP, QR_BITMAP);
    return;
  }

  const ctx = canvas.getContext('2d');
  if (registrationOrderLabel(text)) {
    drawMarkedQr(ctx, canvas, text);
  } else {
    // Draw off-DOM so the library cannot force oversized inline CSS on our display canvas.
    const temp = document.createElement('canvas');
    await QRCode.toCanvas(temp, text, {
      width: QR_BITMAP,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: {
        dark: '#2a160c',
        light: '#ffe8d4',
      },
    });
    canvas.width = temp.width;
    canvas.height = temp.height;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(temp, 0, 0);
  }
  // Let CSS size the element; qrcode sets style width/height to the bitmap px.
  canvas.style.removeProperty('width');
  canvas.style.removeProperty('height');
}

function drawMarkedQr(ctx, canvas, text) {
  const { size, data } = qrModules(text);
  const margin = 2;
  const span = size + margin * 2;
  const scale = Math.max(1, Math.round(QR_BITMAP / span));
  const px = span * scale;
  canvas.width = px;
  canvas.height = px;
  ctx.fillStyle = '#ffe8d4';
  ctx.fillRect(0, 0, px, px);
  ctx.fillStyle = '#2a160c';
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (!data[y * size + x]) continue;
      ctx.fillRect((x + margin) * scale, (y + margin) * scale, scale, scale);
    }
  }
}
