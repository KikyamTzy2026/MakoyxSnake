'use strict';
// Pure game rules. Each action takes the current room object and returns the next one
// (or null to delete the room). No I/O, so every rule is unit-testable.
const { LADDERS, SNAKES, CHARACTERS, COLORS } = require('./board');

const MAX_PLAYERS = 12;
const OFFLINE_SKIP_MS = 15000;
const IDLE_SKIP_MS = 45000;
const HISTORY = 30;

class GameError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const fail = (code, msg) => { throw new GameError(code, msg); };

const players = (room) => room.players || {};
const byJoin = (room) => Object.keys(players(room)).sort(
  (a, b) => (players(room)[a].joinedAt - players(room)[b].joinedAt) || a.localeCompare(b));

function cleanName(name) {
  const n = String(name == null ? '' : name).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);
  if (!n) fail('invalid-argument', 'Please enter a display name.');
  return n;
}
function cleanSettings(s = {}, base = { maxPlayers: 12, exactRollToWin: true, isPrivate: true }) {
  const out = { ...base };
  if (s.maxPlayers !== undefined) {
    const m = Number(s.maxPlayers);
    if (!Number.isInteger(m) || m < 2 || m > MAX_PLAYERS) fail('invalid-argument', 'Max players must be 2 to 12.');
    out.maxPlayers = m;
  }
  for (const k of ['exactRollToWin', 'isPrivate']) {
    if (s[k] !== undefined) out[k] = !!s[k];
  }
  return out;
}
function log(game, type, text, now) {
  const list = Object.values(game.moveHistory || {});
  list.push({ type, text, ts: now });
  game.moveHistory = list.slice(-HISTORY);
}
function member(room, uid) {
  const p = players(room)[uid];
  if (!p) fail('permission-denied', 'You are not in this room.');
  return p;
}
function hostOnly(room, uid) {
  member(room, uid);
  if (room.hostUid !== uid) fail('permission-denied', 'Only the host can do that.');
}
function waitingOnly(room) {
  if (room.status !== 'waiting') fail('failed-precondition', 'The match has already started.');
}

/** Every character has its own colour, so unique characters give unique colours. */
const colorOf = (character) => COLORS[CHARACTERS.indexOf(character)];

function makePlayer(room, { name, character }, now) {
  const others = Object.values(players(room));
  if (!CHARACTERS.includes(character)) fail('invalid-argument', 'Unknown character.');
  if (others.some((p) => p.character === character)) {
    fail('already-exists', 'That character is taken. Pick another one.');
  }
  return { name: cleanName(name), character, color: colorOf(character), position: 0, ready: false, joinedAt: now, connected: true };
}

function createRoom(uid, args, now) {
  const room = { hostUid: uid, status: 'waiting', createdAt: now, settings: cleanSettings(args.settings) };
  const host = makePlayer(room, args, now);
  host.ready = true;
  room.players = { [uid]: host };
  return room;
}

function joinRoom(room, uid, args, now) {
  if (players(room)[uid]) { // reconnection: allowed in any state
    players(room)[uid].connected = true;
    delete players(room)[uid].disconnectedAt;
    return room;
  }
  if (args.rejoin) fail('not-found', 'Your seat in that room is gone.');
  waitingOnly(room);
  if (Object.keys(players(room)).length >= room.settings.maxPlayers) fail('resource-exhausted', 'That room is full.');
  room.players = { ...players(room), [uid]: makePlayer(room, args, now) };
  return room;
}

function updatePlayer(room, uid, args) {
  const me = member(room, uid);
  waitingOnly(room);
  if (args.character !== undefined && args.character !== me.character) {
    if (!CHARACTERS.includes(args.character)) fail('invalid-argument', 'Unknown character.');
    const taken = Object.entries(players(room)).some(([id, p]) => id !== uid && p.character === args.character);
    if (taken) fail('already-exists', 'That character is taken.');
    me.character = args.character;
    me.color = colorOf(args.character);
  }
  if (args.name !== undefined) me.name = cleanName(args.name);
  return room;
}

function updateSettings(room, uid, args) {
  hostOnly(room, uid);
  waitingOnly(room);
  const next = cleanSettings(args.settings, room.settings);
  if (next.maxPlayers < Object.keys(players(room)).length) fail('failed-precondition', 'More players are already in the room.');
  room.settings = next;
  return room;
}

function startGame(room, uid, now) {
  hostOnly(room, uid);
  waitingOnly(room); // also blocks a second simultaneous session
  const ready = Object.values(players(room)).filter((p) => p.ready && p.connected !== false);
  if (ready.length < 2) fail('failed-precondition', 'At least 2 connected players must be ready.');
  const order = byJoin(room);
  order.forEach((id) => { players(room)[id].position = 0; });
  const first = order.find((id) => players(room)[id].connected !== false);
  room.status = 'playing';
  room.game = { order, currentTurnUid: first, turnNumber: 1, turnReadyAt: now + 1200, seq: 0 };
  log(room.game, 'start', `Match started. ${players(room)[first].name} rolls first.`, now);
  return room;
}

function advanceTurn(room, fromUid) {
  const g = room.game;
  const order = Object.values(g.order);
  const start = order.indexOf(fromUid);
  const ring = order.map((_, i) => order[(start + 1 + i) % order.length]).filter((id) => players(room)[id]);
  g.currentTurnUid = ring.find((id) => players(room)[id].connected !== false) || ring[0];
  g.turnNumber += 1;
}

/** Applies one dice value to a position. */
function resolveMove(from, dice, exactRollToWin = true) {
  let landed = from + dice;
  if (landed > 100) {
    if (exactRollToWin) return { landed: from, final: from, kind: 'blocked' };
    landed = 100;
  }
  if (LADDERS[landed]) return { landed, final: LADDERS[landed], kind: 'ladder' };
  if (SNAKES[landed]) return { landed, final: SNAKES[landed], kind: 'snake' };
  return { landed, final: landed, kind: landed === 100 ? 'win' : 'move' };
}
/** How long clients need to animate a move; the next roll is refused before then. */
function animationMs({ from, landed, kind }) {
  return 1100 + (landed - from) * 230 + (kind === 'ladder' || kind === 'snake' ? 1500 : 0);
}

function rollDice(room, uid, args, now, rng) {
  const me = member(room, uid);
  if (room.status !== 'playing') fail('failed-precondition', 'The match is not running.');
  const g = room.game;
  if (g.currentTurnUid !== uid) fail('permission-denied', 'It is not your turn.');
  if (args.turnNumber !== g.turnNumber) fail('aborted', 'That turn was already played.');
  if (now < g.turnReadyAt - 400) fail('aborted', 'Wait for the previous move to finish.');
  const dice = rng();
  const from = me.position;
  const move = resolveMove(from, dice, room.settings.exactRollToWin);
  me.position = move.final;
  me.connected = true;
  g.seq += 1;
  g.diceValue = dice;
  g.lastAction = { seq: g.seq, uid, name: me.name, dice, from, ...move, ts: now };
  const text = {
    blocked: `${me.name} rolled ${dice} but needs exactly ${100 - from}.`,
    ladder: `${me.name} rolled ${dice}: ladder ${move.landed} to ${move.final}!`,
    snake: `${me.name} rolled ${dice}: snake ${move.landed} to ${move.final}!`,
    win: `${me.name} rolled ${dice} and reached 100!`,
    move: `${me.name} rolled ${dice}: ${from || 'start'} to ${move.final}.`,
  };
  const won = move.final === 100;
  log(g, won ? 'win' : move.kind, text[won ? 'win' : move.kind], now);
  g.turnReadyAt = now + animationMs({ from, ...move });
  if (won) {
    room.status = 'finished';
    g.winnerUid = uid;
  } else {
    advanceTurn(room, uid);
  }
  return room;
}

/** Any member may ask; the server decides whether the current turn really has expired. */
function skipTurn(room, uid, args, now) {
  member(room, uid);
  if (room.status !== 'playing') fail('failed-precondition', 'The match is not running.');
  const g = room.game;
  if (args.turnNumber !== g.turnNumber) fail('aborted', 'That turn is over.');
  const cur = players(room)[g.currentTurnUid];
  if (cur) {
    const offline = cur.connected === false &&
      now - Math.max(cur.disconnectedAt || 0, g.turnReadyAt) >= OFFLINE_SKIP_MS;
    if (!offline && now - g.turnReadyAt < IDLE_SKIP_MS) fail('failed-precondition', 'That player still has time.');
    log(g, 'skip', `${cur.name}'s turn was skipped.`, now);
  }
  g.turnReadyAt = now;
  advanceTurn(room, g.currentTurnUid);
  return room;
}

function nextHost(room, exclude) {
  const ids = byJoin(room).filter((id) => id !== exclude);
  return ids.find((id) => players(room)[id].connected !== false) || null;
}

function removePlayer(room, uid, now) {
  const me = member(room, uid);
  const wasTurn = room.status === 'playing' && room.game.currentTurnUid === uid;
  if (wasTurn) { advanceTurn(room, uid); room.game.turnReadyAt = now; }
  delete room.players[uid];
  const left = byJoin(room);
  if (!left.length) return null;
  if (room.hostUid === uid) room.hostUid = nextHost(room) || left[0];
  if (room.status === 'playing') {
    log(room.game, 'leave', `${me.name} left the match.`, now);
    if (left.length === 1) {
      room.status = 'finished';
      room.game.winnerUid = left[0];
      room.game.byForfeit = true;
    }
  }
  return room;
}

function kickPlayer(room, uid, args, now) {
  hostOnly(room, uid);
  waitingOnly(room);
  if (args.targetUid === uid || !players(room)[args.targetUid]) fail('invalid-argument', 'No such player.');
  return removePlayer(room, args.targetUid, now);
}

/** Called by the presence trigger after `connected` changed. */
function presenceChanged(room, uid, now) {
  const p = players(room)[uid];
  if (!p) return room;
  if (p.connected === false) {
    p.disconnectedAt = now;
    if (room.hostUid === uid) room.hostUid = nextHost(room, uid) || uid;
  } else {
    delete p.disconnectedAt;
    const host = players(room)[room.hostUid];
    if (!host || host.connected === false) room.hostUid = uid;
  }
  return room;
}

function playAgain(room, uid) {
  hostOnly(room, uid);
  if (room.status !== 'finished') fail('failed-precondition', 'The match is not over.');
  room.status = 'waiting';
  delete room.game;
  for (const [id, p] of Object.entries(players(room))) {
    p.position = 0;
    p.ready = id === uid;
  }
  return room;
}

module.exports = {
  GameError, OFFLINE_SKIP_MS, IDLE_SKIP_MS,
  createRoom, joinRoom, updatePlayer, updateSettings, startGame, rollDice, skipTurn,
  removePlayer, kickPlayer, presenceChanged, playAgain, resolveMove, animationMs,
};
