'use strict';
const { randomInt } = require('node:crypto');
const { initializeApp } = require('firebase-admin/app');
const { getDatabase } = require('firebase-admin/database');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onValueWritten } = require('firebase-functions/v2/database');
const { setGlobalOptions } = require('firebase-functions/v2');
const engine = require('./engine');

initializeApp();
const REGION = 'asia-southeast1';            // same region as the Realtime Database
const INSTANCE = 'eserve-proof-portal-default-rtdb';
setGlobalOptions({ region: REGION, maxInstances: 10 });

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const STALE_MS = 10 * 60 * 1000;
const db = () => getDatabase();
const roomRef = (id) => db().ref(`rooms/${id}`);
const dice = () => randomInt(1, 7);

function callable(handler) {
  // v2 callables need an explicit cors policy so the browser preflight succeeds.
  // Include the production Vercel origin plus common local dev origins.
  // Security is enforced by Firebase Auth (anonymous required) + the callable protocol.
  return onCall({
    cors: [
      'https://makoyxsnanke.vercel.app',
      'http://localhost:3000',
      'http://localhost:5000',
      'http://localhost:5173',
      'http://127.0.0.1:3000',
      'http://127.0.0.1:5000',
      'http://127.0.0.1:5173',
    ],
  }, async (req) => {
    if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
    try {
      return await handler(req.auth.uid, req.data || {});
    } catch (e) {
      if (e instanceof engine.GameError) throw new HttpsError(e.code, e.message);
      if (e instanceof HttpsError) throw e;
      console.error(e);
      throw new HttpsError('internal', 'Something went wrong. Please try again.');
    }
  });
}

function roomId(data) {
  const id = String(data.roomId || '').toUpperCase();
  if (!/^[A-Z2-9]{6}$/.test(id)) throw new HttpsError('invalid-argument', 'Room codes have 6 characters.');
  return id;
}

/** Atomically apply an engine action to one room. */
async function mutate(id, action) {
  let error = null;
  let deleted = false;
  const result = await roomRef(id).transaction((room) => {
    error = null;
    deleted = false;
    if (room === null) return null; // first pass has no cached value; server will retry with real data
    try {
      const next = action(room);
      deleted = next === null;
      return next;
    } catch (e) {
      error = e;
      return undefined;
    }
  });
  if (error) throw error;
  const value = result.snapshot.val();
  if (value === null && !deleted) throw new HttpsError('not-found', 'Room not found.');
  await syncLobbyIndex(id, value);
  return value;
}

/** Server-only index of joinable public rooms, used by Quick Match. */
async function syncLobbyIndex(id, room) {
  const open = room && room.status === 'waiting' && !room.settings.isPrivate &&
    Object.keys(room.players || {}).length < room.settings.maxPlayers;
  await db().ref(`publicRooms/${id}`).set(open ? { createdAt: room.createdAt } : null);
}

async function create(uid, data) {
  const room = engine.createRoom(uid, data, Date.now());
  for (let i = 0; i < 8; i++) {
    const id = Array.from({ length: 6 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
    const res = await roomRef(id).transaction((cur) => (cur === null ? room : undefined));
    if (res.committed) {
      await syncLobbyIndex(id, room);
      return { roomId: id };
    }
  }
  throw new HttpsError('unavailable', 'Could not allocate a room code. Try again.');
}

exports.createRoom = callable(create);

exports.joinRoom = callable(async (uid, data) => {
  const id = roomId(data);
  await mutate(id, (r) => engine.joinRoom(r, uid, data, Date.now()));
  return { roomId: id };
});

exports.quickMatch = callable(async (uid, data) => {
  const index = (await db().ref('publicRooms').orderByChild('createdAt').limitToFirst(25).get()).val() || {};
  for (const id of Object.keys(index).sort((a, b) => index[a].createdAt - index[b].createdAt)) {
    const room = (await roomRef(id).get()).val();
    const live = room && Object.values(room.players || {}).some((p) => p.connected !== false);
    if (!live) {
      if (!room || Date.now() - room.createdAt > STALE_MS) {
        await roomRef(id).remove();
        await db().ref(`publicRooms/${id}`).remove();
      }
      continue;
    }
    // Take any free character if the preferred one is already used.
    const taken = new Set(Object.values(room.players).map((p) => p.character));
    const { CHARACTERS } = require('./board');
    const character = !taken.has(data.character)
      ? data.character : CHARACTERS.find((c) => !taken.has(c));
    try {
      await mutate(id, (r) => engine.joinRoom(r, uid, { ...data, character, rejoin: false }, Date.now()));
      return { roomId: id };
    } catch (e) {
      if (!['failed-precondition', 'resource-exhausted', 'already-exists', 'not-found'].includes(e.code)) throw e;
    }
  }
  return create(uid, { ...data, settings: { isPrivate: false } });
});

const roomAction = (fn) => callable(async (uid, data) => {
  await mutate(roomId(data), (room) => fn(room, uid, data));
  return { ok: true };
});

exports.updatePlayer = roomAction((r, uid, d) => engine.updatePlayer(r, uid, d));
exports.updateSettings = roomAction((r, uid, d) => engine.updateSettings(r, uid, d));
exports.startGame = roomAction((r, uid) => engine.startGame(r, uid, Date.now()));
exports.rollDice = roomAction((r, uid, d) => engine.rollDice(r, uid, d, Date.now(), dice));
exports.skipTurn = roomAction((r, uid, d) => engine.skipTurn(r, uid, d, Date.now()));
exports.leaveRoom = roomAction((r, uid) => engine.removePlayer(r, uid, Date.now()));
exports.kickPlayer = roomAction((r, uid, d) => engine.kickPlayer(r, uid, d, Date.now()));
exports.playAgain = roomAction((r, uid) => engine.playAgain(r, uid));

/** Host transfer and disconnect timestamps. */
exports.onPresence = onValueWritten(
  { ref: '/rooms/{roomId}/players/{uid}/connected', region: REGION, instance: INSTANCE },
  async (event) => {
    if (!event.data.after.exists()) return;
    const { roomId: id, uid } = event.params;
    try {
      await mutate(id, (r) => engine.presenceChanged(r, uid, Date.now()));
    } catch (e) {
      if (e.code !== 'not-found') throw e;
    }
  });
