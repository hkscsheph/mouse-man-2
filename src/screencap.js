function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

export async function saveScreenCapture(mode, { hideHud = false, canvasSnapshots = [] } = {}) {
  const hadHiddenHud = document.body.classList.contains('registration-hud-hidden');
  const hiddenCanvases = [];
  const snapshotImages = [];

  if (hideHud) document.body.classList.add('registration-hud-hidden');

  try {
    for (const { canvas, snapshot, alsoHide = [] } of canvasSnapshots) {
      const rect = canvas.getBoundingClientRect();
      const image = new Image();
      image.src = snapshot.toDataURL('image/png');
      image.alt = '';
      image.style.cssText = [
        'position:fixed',
        `left:${rect.left}px`,
        `top:${rect.top}px`,
        `width:${rect.width}px`,
        `height:${rect.height}px`,
        `z-index:${Math.max(2, Number.parseInt(getComputedStyle(canvas).zIndex, 10) || 0)}`,
        'pointer-events:none',
      ].join(';');
      await image.decode();
      document.body.appendChild(image);
      snapshotImages.push(image);
      for (const target of [canvas, ...alsoHide]) {
        hiddenCanvases.push([target, target.style.visibility]);
        target.style.visibility = 'hidden';
      }
    }

    await nextFrame();
    const { toBlob } = await import('html-to-image');
    const blob = await toBlob(document.documentElement, {
      width: window.innerWidth,
      height: window.innerHeight,
      pixelRatio: window.devicePixelRatio || 1,
      filter: (node) => !(
        node instanceof HTMLVideoElement ||
        (node instanceof HTMLImageElement && !node.currentSrc)
      ),
    });
    if (!blob) throw new Error('Could not render the screen capture.');

    const response = await fetch(`/api/screencap?mode=${encodeURIComponent(mode)}`, {
      method: 'POST',
      headers: { 'content-type': 'image/png' },
      body: blob,
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw new Error(result.error || `Screenshot upload failed (${response.status}).`);
    }
    return response.json();
  } finally {
    for (const [canvas, visibility] of hiddenCanvases) canvas.style.visibility = visibility;
    for (const image of snapshotImages) image.remove();
    if (hideHud && !hadHiddenHud) document.body.classList.remove('registration-hud-hidden');
  }
}

export function captureTransferScreen() {
  const requestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const url = new URL(location.href);
  url.search = '';
  url.searchParams.set('mode', 'trans');
  url.searchParams.set('capture-frame', requestId);

  const frame = document.createElement('iframe');
  frame.title = 'Transfer screen capture';
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.src = url.href;
  frame.style.cssText = [
    'position:fixed',
    'left:-100000px',
    'top:0',
    `width:${window.innerWidth}px`,
    `height:${window.innerHeight}px`,
    'border:0',
    'opacity:0',
    'pointer-events:none',
  ].join(';');

  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => finish(new Error('Transfer screen capture timed out.')), 30000);
    function finish(error, result) {
      window.clearTimeout(timeout);
      window.removeEventListener('message', onMessage);
      frame.remove();
      if (error) reject(error);
      else resolve(result);
    }
    function onMessage(event) {
      if (event.source !== frame.contentWindow || event.origin !== location.origin) return;
      const message = event.data;
      if (message?.requestId !== requestId) return;
      if (message.type === 'screencap:ready') {
        frame.contentWindow.postMessage({ type: 'screencap:capture', requestId }, location.origin);
      } else if (message.type === 'screencap:complete') {
        finish(message.error ? new Error(message.error) : null, message.result);
      }
    }
    window.addEventListener('message', onMessage);
    document.body.appendChild(frame);
  });
}
