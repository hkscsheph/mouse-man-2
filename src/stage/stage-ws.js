import { SIGNAL_OSC_WS_PORT } from '../signal/signal-osc.js';

const DEFAULT_WS = `ws://localhost:${SIGNAL_OSC_WS_PORT}`;

export function resolveStageWsUrl() {
  const params = new URLSearchParams(location.search);
  const fromQuery = params.get('ws');
  if (fromQuery) return fromQuery;
  const fromEnv = import.meta.env.VITE_STAGE_WS_URL;
  if (fromEnv) return fromEnv;
  const host = location.hostname;
  if (host && host !== 'localhost' && host !== '127.0.0.1') return `ws://${host}:${SIGNAL_OSC_WS_PORT}`;
  return DEFAULT_WS;
}

export const STAGE_SIGNAL_CHANNEL = 'mouse-stage';

const PROP_KINDS = new Set(['figure', 'drawing', 'box', 'poster', 'note', 'pose']);

export function createSignalId(cryptoApi = globalThis.crypto) {
  if (typeof cryptoApi?.randomUUID === 'function') return cryptoApi.randomUUID();
  if (typeof cryptoApi?.getRandomValues === 'function') {
    return Array.from(cryptoApi.getRandomValues(new Uint8Array(16)), (value) => value.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/**
 * @typedef {{
 *   type: 'catEat' | 'catSweep' | 'restartAll' | 'clearScans' | 'admit' | 'demoCue' | 'scratch' | 'prop' | 'station' | 'uniform' | 'spriteScale' | 'camera' | 'hud' | 'fps' | 'backgroundEffects' | 'stageBackground' | 'stageProgress' | 'stageProgressRequest' | 'openingWelcomeDone' | 'stopEatTimer',
 *   id?: string,
 *   raw?: string,
 *   kind?: string,
 *   enabled?: boolean,
 *   delta?: number,
 *   move?: number[],
 *   in?: number,
 *   remaining?: number,
 *   scanned?: string[],
 *   eaten?: string[],
 *   event?: string,
 *   signalId?: string,
 * }} StageWsMessage
 */

/** Scratch first, then eat, then every other show signal. */
export function stageSignalRank(type) {
  if (type === 'scratch') return 0;
  if (type === 'catEat') return 1;
  return 2;
}

/** Insert by priority. Equal ranks keep the order they arrived. */
export function insertStageSignal(queue, message) {
  const rank = stageSignalRank(message?.type);
  const index = queue.findIndex((item) => stageSignalRank(item?.type) > rank);
  if (index < 0) queue.push(message);
  else queue.splice(index, 0, message);
  return queue;
}

export function isStageSignal(message) {
  if (!message || typeof message.type !== 'string') return false;
  if (message.type === 'station') {
    return ['DVC', 'ESS', 'FDA', 'MMPA', 'MSA'].includes(message.station)
      && (message.connected === undefined || typeof message.connected === 'boolean');
  }
  if (message.type === 'catEat' || message.type === 'catSweep' || message.type === 'restartAll' || message.type === 'clearScans') return true;
  if (message.type === 'admit' || message.type === 'demoCue' || message.type === 'scratch' || message.type === 'uniform' || message.type === 'hud'
    || message.type === 'fps' || message.type === 'backgroundEffects' || message.type === 'stageBackground') return true;
  if (message.type === 'stageProgressRequest' || message.type === 'openingWelcomeDone' || message.type === 'stopEatTimer') return true;
  if (message.type === 'stageProgress') {
    const scannedIds = message.scanned;
    const scannedOk = scannedIds === undefined
      || (Array.isArray(scannedIds) && scannedIds.every((id) => typeof id === 'string'));
    const eatenIds = message.eaten;
    const eatenOk = eatenIds === undefined
      || (Array.isArray(eatenIds) && eatenIds.every((id) => typeof id === 'string'));
    return scannedOk
      && eatenOk
      && Number.isInteger(message.in) && message.in >= 0
      && Number.isInteger(message.remaining) && message.remaining >= 0
      && ['sync', 'admitted', 'eaten', 'reset'].includes(message.event);
  }
  if (message.type === 'text') {
    const cue = String(message.cue ?? '').toLowerCase();
    return /^[0-9]$/.test(cue) || ['mmpa', 'msa', 'ess', 'dvc', 'fda'].includes(cue);
  }
  if (message.type === 'prop') return PROP_KINDS.has(message.kind);
  if (message.type === 'spriteScale') return Number.isFinite(Number(message.delta)) && Number(message.delta) !== 0;
  if (message.type === 'camera') return Array.isArray(message.move);
  return false;
}

/**
 * @param {(msg: StageWsMessage) => void} onMessage
 * @param {{ url?: string, onStatus?: (text: string) => void, onStationStatus?: (stations: object | null) => void }} [options]
 */
export function connectStageWebSocket(onMessage, options = {}) {
  const url = options.url ?? resolveStageWsUrl();
  let socket = null;
  let closed = false;
  let reconnectTimer = null;
  let retry = 1000;
  const pending = [];
  const recentSignals = new Set();
  let channel = null;

  function remember(message) {
    if (!message.signalId) return true;
    if (recentSignals.has(message.signalId)) return false;
    recentSignals.add(message.signalId);
    setTimeout(() => recentSignals.delete(message.signalId), 4000);
    return true;
  }

  function dispatch(raw) {
    let msg;
    try {
      msg = typeof raw === 'string' ? JSON.parse(raw) : raw;
    } catch {
      options.onStatus?.('Ignored non-JSON WebSocket payload');
      return;
    }
    if (msg?.type === 'hello') return;
    if (msg?.type === 'stationStatus') {
      options.onStationStatus?.(msg.stations);
      return;
    }
    if (!isStageSignal(msg)) {
      options.onStatus?.(`Unknown message type: ${msg?.type ?? '?'}`);
      return;
    }
    if (!remember(msg)) return;
    onMessage(msg);
  }

  function send(payload) {
    const data = JSON.stringify(payload);
    if (socket?.readyState === WebSocket.OPEN) socket.send(data);
    else if (pending.length < 8) pending.push(data);
  }

  function connect() {
    if (closed) return;
    try {
      socket = new WebSocket(url);
    } catch (error) {
      options.onStatus?.(`WebSocket failed: ${error.message}`);
      return;
    }
    socket.addEventListener('open', () => {
      retry = 1000;
      options.onStatus?.(`WebSocket connected (${url})`);
      while (pending.length && socket?.readyState === WebSocket.OPEN) socket.send(pending.shift());
    });
    socket.addEventListener('message', (event) => dispatch(event.data));
    socket.addEventListener('close', () => {
      options.onStatus?.('WebSocket closed — same-browser stage tabs still receive signals');
      options.onStationStatus?.(null);
      socket = null;
      if (!closed) {
        reconnectTimer = setTimeout(connect, retry);
        retry = Math.min(retry * 2, 8000);
      }
    });
    socket.addEventListener('error', () => {
      options.onStatus?.('WebSocket error — same-browser stage tabs still receive signals');
    });
  }

  connect();

  function onWindowMessage(event) {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.channel !== 'stage-ws') return;
    dispatch(data.payload);
  }

  window.addEventListener('message', onWindowMessage);

  try {
    channel = new BroadcastChannel(STAGE_SIGNAL_CHANNEL);
    channel.addEventListener('message', (event) => dispatch(event.data));
  } catch (error) {
    console.warn('Stage signals cannot cross browser tabs', error);
  }

  return {
    /** Inject a message locally (same schema as WebSocket). */
    inject(payload) {
      dispatch(payload);
    },
    send,
    close() {
      closed = true;
      clearTimeout(reconnectTimer);
      window.removeEventListener('message', onWindowMessage);
      channel?.close();
      socket?.close();
    },
  };
}

/** Send one show event to every stage view on this browser and over WebSocket. */
export function connectStageSignals(options = {}) {
  const connection = connectStageWebSocket(options.onMessage ?? (() => {}), options);
  return {
    send(payload) {
      const message = {
        ...payload,
        signalId: payload?.signalId || createSignalId(),
      };
      try {
        const channel = new BroadcastChannel(STAGE_SIGNAL_CHANNEL);
        channel.postMessage(message);
        channel.close();
      } catch (error) {
        console.warn('Stage signal was not broadcast to other tabs', error);
      }
      connection.send(message);
    },
    close() {
      connection.close();
    },
  };
}

/** postMessage helper for tests and parent iframes. */
export function postStageWsMessage(payload) {
  window.postMessage({ channel: 'stage-ws', payload }, '*');
}
