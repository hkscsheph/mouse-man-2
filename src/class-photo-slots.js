export const PHOTO_WIDTH = 1408;
export const PHOTO_HEIGHT = 768;
export const CLASS_PHOTO_COLS = 10;
export const CLASS_PHOTO_ROWS = 3;

/** Registration seat within a row, left to right across the class photo. */
export function classPhotoColumn(seat) {
  const offset = Math.floor(seat / 2);
  return seat % 2 === 0
    ? CLASS_PHOTO_COLS / 2 - 1 - offset
    : CLASS_PHOTO_COLS / 2 + offset;
}

/**
 * Registration order placed on the class photo. The first returned row is the back row,
 * so the list reads like the photo. Missing seats are null.
 */
export function classPhotoChipRows(ids) {
  const rows = Array.from({ length: CLASS_PHOTO_ROWS }, () => Array(CLASS_PHOTO_COLS).fill(null));
  ids.forEach((id, index) => {
    if (index >= CLASS_PHOTO_ROWS * CLASS_PHOTO_COLS) return;
    const row = Math.floor(index / CLASS_PHOTO_COLS);
    rows[row][classPhotoColumn(index % CLASS_PHOTO_COLS)] = id;
  });
  return rows.reverse();
}

/** Short chip label: registration order, or minute:second from an older id. */
export function registrationMinuteSecond(id) {
  const order = /^(\d{8})(\d{3})$/.exec(String(id));
  if (order) return order[2];
  const match = /^\d{8}(\d{2})(\d{2})/.exec(String(id));
  return match ? `${match[1]}:${match[2]}` : String(id);
}

// Head positions on the class photo, front row first. Each row is filled from the center outward,
// matching registration order. The wide gap between the two center heads is the teacher's place.
export const CLASS_PHOTO_HEADS = [
  [[579, 435], [836, 439], [466, 435], [956, 434], [355, 430], [1075, 432], [250, 426], [1187, 444], [146, 425], [1293, 434]],
  [[654, 327], [775, 336], [544, 325], [881, 341], [445, 323], [984, 336], [347, 322], [1081, 351], [244, 327], [1179, 344]],
  [[669, 215], [764, 240], [581, 225], [853, 233], [492, 222], [942, 220], [402, 243], [1035, 235], [310, 220], [1135, 225]],
];
