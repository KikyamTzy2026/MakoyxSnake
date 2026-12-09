// Neon + Vercel API client (replaces Firebase)
import { store } from './util.js';

function playerId() {
  let id = store.get('pid');
  if (!id || id.length < 16) {
    id = (crypto.randomUUID && crypto.randomUUID()) ||
      ('p' + Math.random().toString(36).slice(2) + Date.now().toString(36));
    store.set('pid', id);
  }
  return id;
}

export async function ensureAuth() {
  return playerId();
}

async function post(action, data = {}) {
  const res = await fetch('/api', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Player-Id': playerId(),
    },
    body: JSON.stringify({ action, data }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(json?.error?.message || res.statusText || 'Request failed');
    err.code = json?.error?.code || 'internal';
    throw err;
  }
  return json.data;
}

export async function call(name, data) {
  await ensureAuth();
  return post(name, data);
}

export function watchConnection(cb) {
  const on = () => cb(navigator.onLine);
  addEventListener('online', on);
  addEventListener('offline', on);
  on();
  return () => {
    removeEventListener('online', on);
    removeEventListener('offline', on);
  };
}

/** Poll room state ~every 1.2s. Returns { onChat, stop }. */
export function subscribeRoom(roomId, uid, onRoom, onError) {
  let live = true;
  let timer = null;
  let lastChatLen = 0;

  const tick = async () => {
    if (!live) return;
    try {
      await post('heartbeat', { roomId });
      const { room } = await post('getRoom', { roomId });
      if (!live) return;
      onRoom(room);
      const chat = room?.chat || [];
      if (chat.length !== lastChatLen && chatHandlers.length) {
        lastChatLen = chat.length;
        chatHandlers.forEach((h) => h(chat));
      }
    } catch (e) {
      if (!live) return;
      if (e.code === 'not-found' || e.code === 'permission-denied') {
        onError?.(e);
        return;
      }
      // transient – keep polling
    }
    if (live) timer = setTimeout(tick, 1200);
  };

  const chatHandlers = [];
  tick();

  return {
    onChat(cb) {
      chatHandlers.push(cb);
    },
    stop() {
      live = false;
      if (timer) clearTimeout(timer);
    },
  };
}

export const setReady = (roomId, uid, value) =>
  post('setReady', { roomId, ready: value });

export const sendChat = (roomId, uid, name, message) =>
  post('sendChat', { roomId, message });

export const serverNow = () => Date.now();
