import { call } from "./firebase.js";
import { CHARACTERS, COLORS } from "./board-data.js";
import { avatar } from "./characters.js";
import { toast } from "./fx.js";
import { play } from "./sound.js";
import { store, busy } from "./util.js";
import { logo } from "./brand.js";

export function renderHome(app, { onEnter }) {
  let character = CHARACTERS.includes(store.get('character')) ? store.get('character') : CHARACTERS[0];
  const invited = (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  app.innerHTML = `
    ${logo('big')}
    <div class="home">
      <section class="card">
        <h2>Choose your character</h2>
        <input type="text" id="name" maxlength="16" placeholder="Your display name" autocomplete="nickname" aria-label="Display name">
        <div class="gallery">${CHARACTERS.map((c, i) => `<button class="pick" data-c="${c}">${avatar(c, COLORS[i], 64)}<span>${c}</span></button>`).join('')}</div>
      </section>
      <section class="card stack">
        <div><h2>Play now</h2><button class="btn orange grow" id="quick" style="width:100%;font-size:22px">⚡ Quick Match</button></div>
        <hr>
        <div class="stack">
          <h2 style="margin:0">Create room</h2>
          <label class="check"><input type="checkbox" id="private" checked> Private room (join by code only)</label>
          <button class="btn" id="create">Create Room</button>
        </div>
        <hr>
        <form id="joinform" class="stack">
          <h2 style="margin:0">Join room</h2>
          <input type="text" id="code" class="code-input" maxlength="6" placeholder="CODE" aria-label="Room code" value="${invited}">
          <button class="btn blue" id="join" type="submit">Join Room</button>
        </form>
        <p class="muted">2–12 players · everyone for themselves · first to exactly 100 wins</p>
      </section>
    </div>`;
  const $ = (s) => app.querySelector(s);
  const name = $('#name');
  name.value = store.get('name');
  const paint = () => app.querySelectorAll('.pick').forEach((b) => b.classList.toggle('on', b.dataset.c === character));
  app.querySelectorAll('.pick').forEach((b) => { b.onclick = () => { character = b.dataset.c; store.set('character', character); play('click'); paint(); }; });
  paint();

  const profile = () => {
    const n = name.value.trim();
    if (!n) { name.focus(); throw new Error('Enter a display name first.'); }
    store.set('name', n);
    return { name: n, character };
  };
  const go = (button, fn, extra) => busy(button, async () => {
    const p = profile();
    const { roomId } = await call(fn, { ...p, ...extra() });
    onEnter(roomId);
  }, toast);

  $('#quick').onclick = (e) => go(e.currentTarget, 'quickMatch', () => ({}));
  $('#create').onclick = (e) => go(e.currentTarget, 'createRoom', () => ({ settings: { isPrivate: $('#private').checked } }));
  $('#joinform').onsubmit = (e) => {
    e.preventDefault();
    const roomId = $('#code').value.trim().toUpperCase();
    if (roomId.length !== 6) return toast('Room codes have 6 characters.');
    go($('#join'), 'joinRoom', () => ({ roomId }));
  };
}
