import QRCode from 'qrcode';

// 3×5 digits. A one-module white pad keeps them off the surrounding code.
const DIGIT_ROWS = {
  0: ['111', '101', '101', '101', '111'],
  1: ['010', '110', '010', '010', '111'],
  2: ['111', '001', '111', '100', '111'],
  3: ['111', '001', '111', '001', '111'],
  4: ['101', '101', '111', '001', '001'],
  5: ['111', '100', '111', '001', '111'],
  6: ['111', '100', '111', '101', '111'],
  7: ['111', '001', '001', '001', '001'],
  8: ['111', '101', '111', '101', '111'],
  9: ['111', '101', '111', '001', '111'],
};

const GLYPH_WIDTH = 3;
const GLYPH_HEIGHT = 5;
const GLYPH_GAP = 1;
const ORDER_PAD = 1;

export function registrationOrderLabel(text) {
  const match = /(?:^|[?&#])m=(\d{8})(\d{3})(?:~|%7E|&|#|$)/i.exec(String(text || ''));
  return match ? match[2] : '';
}

function orderBox() {
  return {
    width: GLYPH_WIDTH * 3 + GLYPH_GAP * 2 + ORDER_PAD * 2,
    height: GLYPH_HEIGHT + ORDER_PAD * 2,
  };
}

/** Copy the modules and clear a center pad for the registration order. Level H covers this hole. */
export function stampRegistrationOrder(modules, size, label) {
  const data = Uint8Array.from(modules);
  if (!DIGIT_ROWS[label?.[0]] || label.length !== 3) return data;
  const box = orderBox();
  const originX = Math.floor((size - box.width) / 2);
  const originY = Math.floor((size - box.height) / 2);
  // Finders occupy the first eight modules. Skip the mark rather than cover them.
  if (originX < 8 || originY < 8) return data;
  for (let y = 0; y < box.height; y += 1) {
    for (let x = 0; x < box.width; x += 1) data[(originY + y) * size + originX + x] = 0;
  }
  for (let digit = 0; digit < 3; digit += 1) {
    const rows = DIGIT_ROWS[label[digit]];
    const glyphX = originX + ORDER_PAD + digit * (GLYPH_WIDTH + GLYPH_GAP);
    const glyphY = originY + ORDER_PAD;
    for (let y = 0; y < GLYPH_HEIGHT; y += 1) {
      for (let x = 0; x < GLYPH_WIDTH; x += 1) {
        if (rows[y][x] === '1') data[(glyphY + y) * size + glyphX + x] = 1;
      }
    }
  }
  return data;
}

export function qrModules(text) {
  const label = registrationOrderLabel(text);
  const qr = QRCode.create(text, { errorCorrectionLevel: label ? 'H' : 'M' });
  const size = qr.modules.size;
  return {
    size,
    label,
    data: stampRegistrationOrder(qr.modules.data, size, label),
  };
}
