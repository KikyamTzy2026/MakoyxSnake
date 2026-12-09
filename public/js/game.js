import { call, serverNow } from "./firebase.js";
import { createBoard, escapeHtml } from "./board.js";
import { avatar } from "./characters.js";
import { createDice, announce, confetti, toast } from "./fx.js";
import { play } from "./sound.js";
import { errorText } from "./util.js";
import { logo } from "./brand.js";
import { chatBox, copyText, soundButtons } from "./widgets.js";

const OFFLINE_SKIP_MS = 15000, IDLE_SKIP_MS = 45000; // mirrors the server; the server re-checks

export function createGame(app, { roomId, uid, leave }) {
  app.innerHTML = `
    <div class="game">
      <aside class="side">
        ${logo('side-logo')}
        <section class="card roomcard">
          <div class="row"><span class="grow">Room <b>${roomId}</b></span><button class="btn small blue" id="copy">Copy</button></div>
          <div class="muted" id="status" style="margin:4px 0 8px"></div>
          <div class="row"><span id="sound"></span><button class="btn small red" id="leave">Leave</button></div>
        </section>
        <section class="card players"><h2>Ranking</h2><ul class="list" id="players"></ul></section>
      </aside>
      <div class="boardwrap"><div class="boardhost" id="board"></div></div>
      <aside class="side">
        <section class="card turncard"><div class="turnbox" id="turn"></div></section>
        <section class="card dicecard"><div class="dicezone">
          <div class="dice" id="dice"></div>
          <button class="btn orange roll" id="roll" disabled>ROLL DICE</button>
          <p class="muted" id="last" style="margin-top:8px">No rolls yet.</p>
        </div></section>
        <section class="card logcard"><h2>Activity</h2><ul class="list log" id="log"></ul></section>
        <section class="card chat" id="chat"></section>
      </aside>
    </div>
    <div class="modal" id="winner" hidden></div>`;
  const $ = (s) => app.querySelector(s);
  const board = createBoard($('#board'));
  const dice = createDice($('#dice'));
  soundButtons($('#sound'));
  let room = null, seenSeq = null, animating = false, rolling = false, announcedTurn = 0, winnerShown = false, alive = true, skipAsked = 0;
  const queue = [];
  const chat = chatBox($('#chat'), { roomId, uid, getName: () => room.players[uid].name });

  $('#copy').onclick = () => copyText(roomId, 'Room code');
  $('#leave').onclick = () => { if (room.status === 'finished' || confirm('Leave this match? You cannot rejoin it.')) leave(); };

  const canRoll = () => room?.status === 'playing' && room.game.currentTurnUid === uid && !animating && !rolling && !queue.length && serverNow() >= room.game.turnReadyAt - 300;

  async function roll() {
    if (!canRoll()) return;
    rolling = true;
    $('#roll').disabled = true;
    dice.spin(); play('dice');
    try {
      await call('rollDice', { roomId, turnNumber: room.game.turnNumber });
    } catch (e) {
      dice.stop();
      toast(errorText(e));
    }
    rolling = false;
    hud();
  }
  $('#roll').onclick = roll;
  const onKey = (e) => { if (e.code === 'Space' && !/INPUT|BUTTON|SELECT/.test(e.target.tagName)) { e.preventDefault(); roll(); } };
  addEventListener('keydown', onKey);

  /** Positions on screen lag behind the database until their animation has played. */
  const visual = () => {
    const held = new Set(queue.map((a) => a.uid));
    if (animating) held.add(animating);
    board.sync({ players: room.players, turnUid: animating ? animating : room.status === 'playing' ? room.game.currentTurnUid : null, me: uid }, held);
  };

  async function pump() {
    if (animating || !queue.length || !alive) return;
    const a = queue.shift();
    animating = a.uid;
    hud();
    if (a.uid !== uid) play('dice');
    await dice.roll(a.dice);
    $('#last').textContent = `${a.name} rolled ${a.dice}`;
    await board.animateMove(a, {
      onStep: () => play('step'),
      onSpecial: (kind) => { play(kind); announce(kind === 'ladder' ? 'LADDER BOOST!' : 'OH NO! SNAKE ATTACK!', kind); },
    });
    if (!alive) return;
    if (a.kind === 'blocked') announce(`Need exactly ${100 - a.from}!`, 'info');
    else if (a.kind === 'move' && a.uid !== uid) announce('PLAYER MOVED!', 'info');
    animating = false;
    visual(); hud();
    pump();
  }

  function hud() {
    if (!room || !alive) return;
    const g = room.game;
    const entries = Object.entries(room.players);
    // While a move animates, keep showing the mover and their pre-move square.
    const pending = new Map([...queue].reverse().map((a) => [a.uid, a.from]));
    if (animating && room.game.lastAction?.uid === animating) pending.set(animating, g.lastAction.from);
    const pos = (id, p) => pending.get(id) ?? p.position;
    const turnId = animating || g.currentTurnUid;
    const cur = room.players[turnId];
    const finished = room.status === 'finished' && !animating && !queue.length;

    $('#status').textContent = finished ? 'Match finished' : `Match in progress · turn ${g.turnNumber}`;
    $('#players').innerHTML = entries.sort((a, b) => pos(b[0], b[1]) - pos(a[0], a[1]) || a[1].joinedAt - b[1].joinedAt)
      .map(([id, p], i) => `<li style="--c:${p.color}" class="${id === turnId && !finished ? 'turn' : ''} ${p.connected === false ? 'offline' : ''}">
        <span class="rank">${i + 1}</span>${avatar(p.character, p.color, 26)}<span class="pname grow">${escapeHtml(p.name)}${id === uid ? ' (you)' : ''}</span>
        ${p.connected === false ? '<span class="tag off">OFF</span>' : ''}${id === room.hostUid ? '<span title="Host">👑</span>' : ''}<b>${pos(id, p) || '–'}</b></li>`).join('');
    $('#turn').innerHTML = cur && !finished
      ? `${avatar(cur.character, cur.color, 54)}<div class="grow"><div class="muted">${turnId === uid ? 'YOUR TURN' : 'Now playing'}</div><div class="pname">${escapeHtml(cur.name)}</div><div class="muted">${pos(turnId, cur) ? `Square ${pos(turnId, cur)}` : 'At start'} · <span id="timer"></span></div></div>`
      : `<div class="grow center"><b>${finished ? 'Game over' : 'Waiting…'}</b></div>`;
    $('#log').innerHTML = Object.values(g.moveHistory || {}).reverse()
      // hide entries for moves that are still animating
      .filter((h) => !(animating || queue.length) || h.ts < (g.lastAction?.ts ?? Infinity))
      .map((h) => `<li class="${h.type}">${escapeHtml(h.text)}</li>`).join('');
    $('#roll').disabled = !canRoll();

    if (room.status === 'playing' && !animating && !queue.length && g.currentTurnUid === uid && announcedTurn !== g.turnNumber) {
      announcedTurn = g.turnNumber;
      announce('YOUR TURN!', 'turn'); play('turn');
    }
    if (finished) showWinner();
  }

  function showWinner() {
    const modal = $('#winner');
    const w = room.players[room.game.winnerUid];
    const mine = room.game.winnerUid === uid;
    const ranking = Object.values(room.players).sort((a, b) => b.position - a.position);
    modal.innerHTML = `<div class="card">${logo('mini')}<div class="trophy">🏆</div><h1>${mine ? 'YOU WON!' : `${escapeHtml(w?.name || 'A player')} WINS!`}</h1>
      ${w ? avatar(w.character, w.color, 110) : ''}
      <p class="muted">${room.game.byForfeit ? 'All other players left the match.' : 'First to reach square 100.'}</p>
      <ol style="text-align:left;margin:10px auto;width:max-content">${ranking.map((p) => `<li>${escapeHtml(p.name)} — ${p.position}</li>`).join('')}</ol>
      <div class="row" style="justify-content:center">${room.hostUid === uid ? '<button class="btn" id="again">Play again</button>' : '<span class="muted">The host can start a rematch.</span>'}<button class="btn red" id="exit">Leave Room</button></div></div>`;
    modal.hidden = false;
    modal.querySelector('#exit').onclick = leave;
    const again = modal.querySelector('#again');
    if (again) again.onclick = async () => { again.disabled = true; try { await call('playAgain', { roomId }); } catch (e) { toast(errorText(e)); again.disabled = false; } };
    if (!winnerShown) { winnerShown = true; confetti(); play('win'); if (mine) announce('YOU WON!', 'ladder'); }
  }

  const tick = setInterval(() => {
    if (!room || room.status !== 'playing') return;
    const g = room.game, cur = room.players[g.currentTurnUid];
    $('#roll').disabled = !canRoll();
    if (!cur || animating) return;
    const now = serverNow();
    const deadline = cur.connected === false
      ? Math.max(cur.disconnectedAt || 0, g.turnReadyAt) + OFFLINE_SKIP_MS
      : g.turnReadyAt + IDLE_SKIP_MS;
    const left = Math.max(0, Math.ceil((deadline - now) / 1000));
    const timer = $('#timer');
    if (timer) timer.textContent = cur.connected === false ? `offline, skipping in ${left}s` : `${Math.min(left, IDLE_SKIP_MS / 1000)}s`;
    // Stagger requests so normally only one client asks the server to skip.
    const online = Object.keys(room.players).filter((id) => room.players[id].connected !== false).sort();
    const delay = Math.max(0, online.indexOf(uid)) * 1500 + 500;
    if (now > deadline + delay && skipAsked !== g.turnNumber) {
      skipAsked = g.turnNumber;
      call('skipTurn', { roomId, turnNumber: g.turnNumber }).catch(() => { setTimeout(() => { skipAsked = 0; }, 3000); });
    }
  }, 400);

  return {
    update(next) {
      room = next;
      const a = room.game.lastAction;
      if (seenSeq === null) { // first snapshot (join / reconnect): show the current state without replaying
        seenSeq = room.game.seq;
        if (a) { dice.show(a.dice); $('#last').textContent = `${a.name} rolled ${a.dice}`; }
      } else if (a && a.seq > seenSeq) {
        seenSeq = a.seq;
        queue.push(a);
        if (queue.length > 3) queue.splice(0, queue.length - 1); // fell behind: jump to latest
      }
      visual(); hud(); pump();
    },
    chat,
    destroy() {
      alive = false;
      clearInterval(tick);
      removeEventListener('keydown', onKey);
      board.destroy();
      app.innerHTML = '';
    },
  };
}
