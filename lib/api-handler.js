import { randomInt } from 'node:crypto';
import * as engine from './engine.js';
import { getRoom, saveRoom, syncPublicIndex, listPublicRooms } from './db.js';
import { CHARACTERS } from './board.js';

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const STALE_MS = 10 * 60 * 1000;
const dice = () => randomInt(1, 7);

function roomIdOf(data) {
  const id = String(data.roomId || '').toUpperCase();
  if (!/^[A-Z2-9]{6}$/.test(id)) {
    const err = new Error('Room codes have 6 characters.');
    err.code = 'invalid-argument';
    throw err;
  }
  return id;
}

async function mutate(id, action) {
  const room = await getRoom(id);
  if (room === null) {
    const err = new Error('Room not found.');
    err.code = 'not-found';
    throw err;
  }
  let next;
  try {
    next = action(room);
  } catch (e) {
    if (e instanceof engine.GameError) {
      const err = new Error(e.message);
      err.code = e.code;
      throw err;
    }
    throw e;
  }
  await saveRoom(id, next);
  await syncPublicIndex(id, next);
  return next;
}

async function create(uid, data) {
  const room = engine.createRoom(uid, data, Date.now());
  for (let i = 0; i < 8; i++) {
    const id = Array.from({ length: 6 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
    const existing = await getRoom(id);
    if (!existing) {
      await saveRoom(id, room);
      await syncPublicIndex(id, room);
      return { roomId: id };
    }
  }
  const err = new Error('Could not allocate a room code. Try again.');
  err.code = 'unavailable';
  throw err;
}

const handlers = {
  async createRoom(uid, data) {
    return create(uid, data);
  },

  async joinRoom(uid, data) {
    const id = roomIdOf(data);
    await mutate(id, (r) => engine.joinRoom(r, uid, data, Date.now()));
    return { roomId: id };
  },

  async quickMatch(uid, data) {
    const index = await listPublicRooms(25);
    for (const row of index) {
      const id = row.id;
      const room = await getRoom(id);
      const live = room && Object.values(room.players || {}).some((p) => p.connected !== false);
      if (!live) {
        if (!room || Date.now() - room.createdAt > STALE_MS) {
          await saveRoom(id, null);
          await syncPublicIndex(id, null);
        }
        continue;
      }
      const taken = new Set(Object.values(room.players).map((p) => p.character));
      const character = !taken.has(data.character)
        ? data.character
        : CHARACTERS.find((c) => !taken.has(c));
      try {
        await mutate(id, (r) => engine.joinRoom(r, uid, { ...data, character, rejoin: false }, Date.now()));
        return { roomId: id };
      } catch (e) {
        if (!['failed-precondition', 'resource-exhausted', 'already-exists', 'not-found'].includes(e.code)) throw e;
      }
    }
    return create(uid, { ...data, settings: { isPrivate: false } });
  },

  async updatePlayer(uid, data) {
    await mutate(roomIdOf(data), (r) => engine.updatePlayer(r, uid, data));
    return { ok: true };
  },
  async updateSettings(uid, data) {
    await mutate(roomIdOf(data), (r) => engine.updateSettings(r, uid, data));
    return { ok: true };
  },
  async startGame(uid, data) {
    await mutate(roomIdOf(data), (r) => engine.startGame(r, uid, Date.now()));
    return { ok: true };
  },
  async rollDice(uid, data) {
    await mutate(roomIdOf(data), (r) => engine.rollDice(r, uid, data, Date.now(), dice));
    return { ok: true };
  },
  async skipTurn(uid, data) {
    await mutate(roomIdOf(data), (r) => engine.skipTurn(r, uid, data, Date.now()));
    return { ok: true };
  },
  async leaveRoom(uid, data) {
    await mutate(roomIdOf(data), (r) => engine.removePlayer(r, uid, Date.now()));
    return { ok: true };
  },
  async kickPlayer(uid, data) {
    await mutate(roomIdOf(data), (r) => engine.kickPlayer(r, uid, data, Date.now()));
    return { ok: true };
  },
  async playAgain(uid, data) {
    await mutate(roomIdOf(data), (r) => engine.playAgain(r, uid));
    return { ok: true };
  },

  async getRoom(uid, data) {
    const id = roomIdOf(data);
    const room = await getRoom(id);
    if (!room || !room.players?.[uid]) {
      const err = new Error('Room not found or you are not in it.');
      err.code = 'not-found';
      throw err;
    }
    // heartbeat: mark self connected
    if (room.players[uid].connected === false) {
      room.players[uid].connected = true;
      delete room.players[uid].disconnectedAt;
      const host = room.players[room.hostUid];
      if (!host || host.connected === false) room.hostUid = uid;
      await saveRoom(id, room);
    }
    return { room };
  },

  async setReady(uid, data) {
    const id = roomIdOf(data);
    await mutate(id, (room) => {
      const p = room.players?.[uid];
      if (!p) {
        const err = new Error('You are not in this room.');
        err.code = 'permission-denied';
        throw err;
      }
      if (room.status !== 'waiting') {
        const err = new Error('The match has already started.');
        err.code = 'failed-precondition';
        throw err;
      }
      p.ready = !!data.ready;
      return room;
    });
    return { ok: true };
  },

  async sendChat(uid, data) {
    const id = roomIdOf(data);
    await mutate(id, (room) => {
      const p = room.players?.[uid];
      if (!p) {
        const err = new Error('You are not in this room.');
        err.code = 'permission-denied';
        throw err;
      }
      const message = String(data.message || '').trim().slice(0, 200);
      if (!message) {
        const err = new Error('Empty message.');
        err.code = 'invalid-argument';
        throw err;
      }
      const chat = Array.isArray(room.chat) ? room.chat : [];
      chat.push({
        uid,
        name: p.name,
        message,
        timestamp: Date.now(),
      });
      room.chat = chat.slice(-40);
      return room;
    });
    return { ok: true };
  },

  async heartbeat(uid, data) {
    const id = roomIdOf(data);
    const room = await getRoom(id);
    if (!room?.players?.[uid]) return { ok: false };
    const now = Date.now();
    // mark others offline if stale (>20s without poll)
    let changed = false;
    for (const [pid, p] of Object.entries(room.players)) {
      if (pid === uid) {
        if (p.connected === false) {
          p.connected = true;
          delete p.disconnectedAt;
          changed = true;
        }
        p.lastSeen = now;
      } else if (p.connected !== false && p.lastSeen && now - p.lastSeen > 20000) {
        p.connected = false;
        p.disconnectedAt = now;
        if (room.hostUid === pid) {
          const next = Object.keys(room.players).find(
            (id2) => id2 !== pid && room.players[id2].connected !== false
          );
          if (next) room.hostUid = next;
        }
        changed = true;
      }
    }
    if (changed) {
      await saveRoom(id, room);
      await syncPublicIndex(id, room);
    }
    return { ok: true };
  },
};

export async function handleApi(req, res) {
  // CORS
  const origin = req.headers.origin || '*';
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Player-Id');
  res.setHeader('Access-Control-Allow-Credentials', 'true');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  body = body || {};

  const action = body.action || req.query?.action;
  const uid = String(req.headers['x-player-id'] || body.uid || '').slice(0, 64);
  const data = body.data || {};

  if (!uid || uid.length < 8) {
    res.statusCode = 401;
    res.end(JSON.stringify({ error: { code: 'unauthenticated', message: 'Missing player id.' } }));
    return;
  }

  const fn = handlers[action];
  if (!fn) {
    res.statusCode = 404;
    res.end(JSON.stringify({ error: { code: 'not-found', message: `Unknown action: ${action}` } }));
    return;
  }

  try {
    const result = await fn(uid, data);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ data: result }));
  } catch (e) {
    const code = e.code || 'internal';
    const status = code === 'not-found' ? 404
      : code === 'permission-denied' || code === 'unauthenticated' ? 403
      : code === 'invalid-argument' ? 400
      : 400;
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: { code, message: e.message || 'Something went wrong.' } }));
  }
}
