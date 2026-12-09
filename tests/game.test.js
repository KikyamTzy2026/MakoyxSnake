'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const fake = require('./fake-firebase');
const server = require('../functions/index');
const engine = require('../functions/engine');
const board = require('../functions/board');

const as = (uid, data) => ({ auth: { uid }, data });
const room = (id) => fake.read(`rooms/${id}`);
const rejects = (p, code) => assert.rejects(p, (e) => e.code === code);

async function lobby(n, settings) {
  fake.reset();
  const { roomId } = await server.createRoom(as('u0', { name: 'P0', character: board.CHARACTERS[0], settings }));
  for (let i = 1; i < n; i++) {
    await server.joinRoom(as(`u${i}`, { roomId, name: `P${i}`, character: board.CHARACTERS[i] }));
    fake.write(`rooms/${roomId}/players/u${i}/ready`, true);
    fake.write(`rooms/${roomId}/players/u${i}/joinedAt`, Date.now() + i); // distinct join order
  }
  return roomId;
}
const unlock = (id) => fake.write(`rooms/${id}/game/turnReadyAt`, 0);

test('board data: client and server copies match and are consistent', () => {
  const src = fs.readFileSync(path.join(__dirname, '../public/js/board-data.js'), 'utf8');
  const client = new Function(`${src.replace(/export /g, '')}; return { LADDERS, SNAKES, CHARACTERS, COLORS, squareToCell };`)();
  for (const k of ['LADDERS', 'SNAKES', 'CHARACTERS', 'COLORS']) assert.deepStrictEqual(client[k], board[k]);
  for (const [a, b] of Object.entries(board.LADDERS)) assert.ok(b > +a);
  for (const [a, b] of Object.entries(board.SNAKES)) assert.ok(b < +a);
  const ends = [board.LADDERS, board.SNAKES].flatMap((m) => Object.entries(m).flatMap(([a, b]) => [+a, b]));
  assert.strictEqual(new Set(ends).size, ends.length, 'no shared endpoints');
  assert.ok(!ends.includes(1) && !ends.includes(100));
  const cell = (n) => client.squareToCell(n);
  assert.deepStrictEqual([1, 10, 11, 20, 91, 100].map(cell), [
    { col: 0, row: 9 }, { col: 9, row: 9 }, { col: 9, row: 8 }, { col: 0, row: 8 }, { col: 9, row: 0 }, { col: 0, row: 0 }]);
  assert.strictEqual(new Set(Array.from({ length: 100 }, (_, i) => JSON.stringify(cell(i + 1)))).size, 100);
});

test('every snake, ladder and exact-roll case', () => {
  for (const [a, b] of Object.entries(board.LADDERS)) assert.deepStrictEqual(engine.resolveMove(+a - 1, 1), { landed: +a, final: b, kind: 'ladder' });
  for (const [a, b] of Object.entries(board.SNAKES)) assert.deepStrictEqual(engine.resolveMove(+a - 1, 1), { landed: +a, final: b, kind: 'snake' });
  assert.deepStrictEqual(engine.resolveMove(97, 5), { landed: 97, final: 97, kind: 'blocked' });
  assert.strictEqual(engine.resolveMove(97, 3).kind, 'win');
  assert.strictEqual(engine.resolveMove(97, 5, false).final, 100);
});

test('12 players max, unique characters and colours, room codes', async () => {
  const id = await lobby(12);
  assert.match(id, /^[A-Z2-9]{6}$/);
  const ps = Object.values(room(id).players);
  assert.strictEqual(ps.length, 12);
  assert.strictEqual(new Set(ps.map((p) => p.color)).size, 12);
  await rejects(server.joinRoom(as('u12', { roomId: id, name: 'X', character: 'boy' })), 'resource-exhausted');
  const two = await lobby(2);
  await rejects(server.joinRoom(as('z', { roomId: two, name: 'Z', character: 'boy' })), 'already-exists');
  await rejects(server.updatePlayer(as('u1', { roomId: two, character: 'boy' })), 'already-exists');
  await rejects(server.joinRoom(as('z', { roomId: 'ZZZZZZ', name: 'Z', character: 'cat' })), 'not-found');
  await rejects(server.createRoom({ data: {} }), 'unauthenticated');
  assert.strictEqual(fake.read(`publicRooms/${two}`), null, 'private rooms are not listed');
});

test('no two players share a character or colour, even after switching', async () => {
  const id = await lobby(12);
  const check = () => {
    const ps = Object.values(room(id).players);
    assert.strictEqual(new Set(ps.map((p) => p.character)).size, ps.length);
    assert.strictEqual(new Set(ps.map((p) => p.color)).size, ps.length);
    for (const p of ps) assert.strictEqual(p.color, board.COLORS[board.CHARACTERS.indexOf(p.character)]);
  };
  check();
  await server.leaveRoom(as('u3', { roomId: id }));
  await server.updatePlayer(as('u5', { roomId: id, character: board.CHARACTERS[3] }));
  check();
  await server.updateSettings(as('u0', { roomId: id, settings: { allowDuplicates: true } }));
  await rejects(server.updatePlayer(as('u1', { roomId: id, character: 'boy' })), 'already-exists');
});

test('start rules, turn ownership, duplicate and early rolls', async () => {
  const id = await lobby(3);
  await rejects(server.startGame(as('u1', { roomId: id })), 'permission-denied');
  await server.startGame(as('u0', { roomId: id }));
  await rejects(server.startGame(as('u0', { roomId: id })), 'failed-precondition');
  await rejects(server.joinRoom(as('late', { roomId: id, name: 'L', character: 'alien' })), 'failed-precondition');
  await rejects(server.rollDice(as('u0', { roomId: id, turnNumber: 1 })), 'aborted'); // too early
  unlock(id);
  await rejects(server.rollDice(as('u1', { roomId: id, turnNumber: 1 })), 'permission-denied');
  await rejects(server.rollDice(as('stranger', { roomId: id, turnNumber: 1 })), 'permission-denied');
  await server.rollDice(as('u0', { roomId: id, turnNumber: 1, dice: 6, position: 99 }));
  const g = room(id).game;
  assert.ok(g.diceValue >= 1 && g.diceValue <= 6);
  assert.strictEqual(room(id).players.u0.position, engine.resolveMove(0, g.diceValue).final, 'client values are ignored');
  assert.strictEqual(g.currentTurnUid, 'u1');
  unlock(id);
  await rejects(server.rollDice(as('u0', { roomId: id, turnNumber: 1 })), 'permission-denied');
});

test('full 12-player match runs to a winner in turn order, then rematch', async () => {
  const id = await lobby(12);
  await server.startGame(as('u0', { roomId: id }));
  let rolls = 0;
  while (room(id).status === 'playing') {
    const g = room(id).game;
    assert.strictEqual(g.currentTurnUid, `u${rolls % 12}`);
    unlock(id);
    await server.rollDice(as(g.currentTurnUid, { roomId: id, turnNumber: g.turnNumber }));
    assert.ok(++rolls < 5000);
  }
  const r = room(id);
  assert.strictEqual(r.players[r.game.winnerUid].position, 100);
  assert.ok(Object.values(r.game.moveHistory).length <= 30);
  await rejects(server.rollDice(as('u1', { roomId: id, turnNumber: r.game.turnNumber })), 'failed-precondition');
  await server.playAgain(as('u0', { roomId: id }));
  assert.strictEqual(room(id).status, 'waiting');
  assert.ok(Object.values(room(id).players).every((p) => p.position === 0));
});

test('disconnect: host transfer, skipping, reconnect, leaving', async () => {
  const id = await lobby(3);
  await server.startGame(as('u0', { roomId: id }));
  fake.write(`rooms/${id}/players/u0/connected`, false);
  await fake.triggers[0]({ params: { roomId: id, uid: 'u0' }, data: { after: { exists: () => true } } });
  assert.strictEqual(room(id).hostUid, 'u1');
  await rejects(server.skipTurn(as('u1', { roomId: id, turnNumber: 1 })), 'failed-precondition');
  unlock(id);
  fake.write(`rooms/${id}/players/u0/disconnectedAt`, 1);
  await server.skipTurn(as('u1', { roomId: id, turnNumber: 1 }));
  assert.strictEqual(room(id).game.currentTurnUid, 'u1');
  await server.joinRoom(as('u0', { roomId: id, rejoin: true }));
  assert.strictEqual(room(id).players.u0.connected, true);
  assert.strictEqual(Object.keys(room(id).players).length, 3, 'no duplicate entry');
  await server.leaveRoom(as('u1', { roomId: id }));
  assert.strictEqual(room(id).game.currentTurnUid, 'u2');
  await server.leaveRoom(as('u2', { roomId: id }));
  assert.strictEqual(room(id).game.winnerUid, 'u0');
  await server.leaveRoom(as('u0', { roomId: id }));
  assert.strictEqual(room(id), null);
});

test('quick match fills a public room, then opens a new one', async () => {
  fake.reset();
  const ids = [];
  for (let i = 0; i < 13; i++) ids.push((await server.quickMatch(as(`q${i}`, { name: `Q${i}`, character: 'cat' }))).roomId);
  assert.strictEqual(new Set(ids.slice(0, 12)).size, 1);
  assert.notStrictEqual(ids[12], ids[0]);
});
