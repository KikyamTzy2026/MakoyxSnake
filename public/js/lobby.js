import { call, setReady } from "./firebase.js";
import { CHARACTERS, COLORS } from "./board-data.js";
import { avatar } from "./characters.js";
import { escapeHtml } from "./board.js";
import { toast } from "./fx.js";
import { busy, errorText, store } from "./util.js";
import { logo } from "./brand.js";
import { chatBox, copyText, soundButtons } from "./widgets.js";

export function createLobby(app, { roomId, uid, leave }) {
  let room = null;
  app.innerHTML = `
    ${logo('mid')}
    <h1 class="logo">WAITING <span>LOBBY</span></h1>
    <div class="lobby">
      <section class="card">
        <div class="row"><span>Room code</span><span class="code" id="code">${roomId}</span>
          <button class="btn small blue" id="copy">Copy code</button><button class="btn small blue" id="link">Copy invite link</button></div>
        <h2 id="count" style="margin-top:12px"></h2>
        <div class="seats" id="seats"></div>
        <div class="row"><button class="btn" id="ready"></button><button class="btn orange" id="start">Start Game</button><span class="grow"></span><button class="btn red" id="leave">Leave Room</button></div>
        <p class="muted" id="hint" style="margin-top:10px"></p>
      </section>
      <section class="card">
        <h2>Your piece</h2>
        <div class="row"><input type="text" class="grow" id="name" maxlength="16" aria-label="Display name"><button class="btn small" id="rename">Save name</button></div>
        <div class="gallery" id="gallery">${CHARACTERS.map((c) => `<button class="pick" data-c="${c}">${avatar(c, COLORS[CHARACTERS.indexOf(c)], 56)}<span>${c}</span></button>`).join('')}</div>
        <div id="settings" class="row" style="margin-top:10px">
          <label class="check">Max <select id="max" style="width:auto;padding:3px">${Array.from({ length: 11 }, (_, i) => `<option>${i + 2}</option>`).join('')}</select></label>
          <label class="check"><input type="checkbox" id="exact"> Exact roll to win</label>
          <label class="check"><input type="checkbox" id="private"> Private</label>
        </div>
        <div class="chat" id="chat"></div>
        <div id="sound" style="margin-top:8px"></div>
      </section>
    </div>`;
  const $ = (s) => app.querySelector(s);
  const me = () => room.players[uid];
  const action = (button, fn, data = {}) => busy(button, () => call(fn, { roomId, ...data }), toast);
  soundButtons($('#sound'));
  const chat = chatBox($('#chat'), { roomId, uid, getName: () => me().name });

  $('#copy').onclick = () => copyText(roomId, 'Room code');
  $('#link').onclick = () => copyText(`${location.origin}${location.pathname}?room=${roomId}`, 'Invite link');
  $('#ready').onclick = async () => { try { await setReady(roomId, uid, !me().ready); } catch (e) { toast(errorText(e)); } };
  $('#start').onclick = (e) => action(e.currentTarget, 'startGame');
  $('#leave').onclick = leave;
  $('#rename').onclick = (e) => { const name = $('#name').value.trim(); store.set('name', name); action(e.currentTarget, 'updatePlayer', { name }); };
  app.querySelectorAll('.pick').forEach((b) => {
    b.onclick = async () => {
      try { await call('updatePlayer', { roomId, character: b.dataset.c }); store.set('character', b.dataset.c); }
      catch (e) { toast(errorText(e)); }
    };
  });
  for (const [id, key] of [['max', 'maxPlayers'], ['exact', 'exactRollToWin'], ['private', 'isPrivate']]) {
    $(`#${id}`).onchange = async (e) => {
      const value = id === 'max' ? Number(e.target.value) : e.target.checked;
      try { await call('updateSettings', { roomId, settings: { [key]: value } }); }
      catch (err) { toast(errorText(err)); update(room); }
    };
  }

  function update(next) {
    room = next;
    const entries = Object.entries(room.players).sort((a, b) => a[1].joinedAt - b[1].joinedAt);
    const host = room.hostUid === uid;
    const readyCount = entries.filter(([, p]) => p.ready && p.connected !== false).length;
    $('#count').textContent = `Players ${entries.length} / ${room.settings.maxPlayers} · ${readyCount} ready`;
    $('#seats').innerHTML = entries.map(([id, p]) => `
      <div class="seat" style="--c:${p.color}">${avatar(p.character, p.color, 40)}
        <b class="grow">${escapeHtml(p.name)}${id === uid ? ' (you)' : ''}</b>
        ${id === room.hostUid ? '<span class="tag host">HOST</span>' : ''}
        ${p.connected === false ? '<span class="tag off">OFFLINE</span>' : `<span class="tag ${p.ready ? 'ok' : ''}">${p.ready ? 'READY' : 'NOT READY'}</span>`}
        ${host && id !== uid ? `<button class="btn small red" data-kick="${escapeHtml(id)}" aria-label="Remove player">✕</button>` : ''}
      </div>`).join('') + '<div class="seat empty">Open seat</div>'.repeat(Math.max(0, room.settings.maxPlayers - entries.length));
    app.querySelectorAll('[data-kick]').forEach((b) => { b.onclick = () => action(b, 'kickPlayer', { targetUid: b.dataset.kick }); });
    $('#ready').textContent = me().ready ? 'Not Ready' : "I'm Ready";
    $('#ready').classList.toggle('blue', me().ready);
    $('#start').hidden = !host;
    $('#start').disabled = readyCount < 2;
    $('#hint').textContent = host
      ? (readyCount < 2 ? 'Share the code. You can start once 2 players are ready.' : 'Everyone in the room joins the match when you start.')
      : 'Press ready. The host starts the match.';
    if (document.activeElement !== $('#name')) $('#name').value = me().name;
    app.querySelectorAll('.pick').forEach((b) => {
      b.classList.toggle('on', me().character === b.dataset.c);
      const owner = entries.find(([id, p]) => id !== uid && p.character === b.dataset.c)?.[1];
      b.disabled = !!owner;
      b.querySelector('span').textContent = owner ? owner.name : b.dataset.c; // show who took it
    });
    $('#max').value = room.settings.maxPlayers;
    $('#exact').checked = room.settings.exactRollToWin;
    $('#private').checked = room.settings.isPrivate;
    app.querySelectorAll('#settings input, #settings select').forEach((el) => { el.disabled = !host; });
  }
  return { update, chat, destroy() { app.innerHTML = ''; } };
}
