import { ensureAuth, call, subscribeRoom, watchConnection } from "./firebase.js";
import { renderHome } from "./home.js";
import { createLobby } from "./lobby.js";
import { createGame } from "./game.js";
import { paintScenery, toast } from "./fx.js";
import { errorText, store } from "./util.js";

const app = document.getElementById('app');
const net = document.getElementById('net');
let uid = null, session = null;

paintScenery();
let resizeTimer;
addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(paintScenery, 200); });

function closeSession() {
  session?.sub.stop();
  session?.view?.destroy();
  session = null;
  app.className = '';
}

function showHome(message) {
  closeSession();
  store.set('room', '');
  renderHome(app, { onEnter: openRoom });
  if (message) toast(message);
}

function openRoom(roomId) {
  closeSession();
  store.set('room', roomId);
  history.replaceState(null, '', `?room=${roomId}`);
  app.innerHTML = '<div class="card center"><div class="spinner"></div><p>Entering room…</p></div>';
  const current = { roomId, view: null, kind: null, chat: [] };
  const exit = (message) => { if (session === current) { history.replaceState(null, '', location.pathname); showHome(message); } };
  const leave = async () => {
    current.leaving = true;
    try { await call('leaveRoom', { roomId }); exit(); }
    catch (e) { current.leaving = false; toast(errorText(e)); }
  };
  current.sub = subscribeRoom(roomId, uid, (room) => {
    if (session !== current) return;
    // Ignore half-written entries (a presence write that the server is about to reject).
    for (const [id, p] of Object.entries(room?.players || {})) if (!p.joinedAt) delete room.players[id];
    if (!room || !room.players?.[uid]) return exit(current.leaving ? '' : 'You are no longer in that room.');
    const kind = room.status === 'waiting' ? 'lobby' : 'game';
    if (current.kind !== kind) {
      current.view?.destroy();
      current.kind = kind;
      app.className = kind === 'game' ? 'playing' : '';
      current.view = (kind === 'lobby' ? createLobby : createGame)(app, { roomId, uid, leave });
      current.view.chat(current.chat);
    }
    current.view.update(room);
  }, () => exit(current.leaving ? '' : 'You no longer have access to that room.'));
  session = current;
  current.sub.onChat((messages) => { current.chat = messages; current.view?.chat(messages); });
}

async function boot() {
  try {
    uid = await ensureAuth();
  } catch (e) {
    app.innerHTML = `<div class="card center"><h2>Could not sign in</h2><p></p><br><button class="btn">Try again</button></div>`;
    app.querySelector('p').textContent = errorText(e);
    app.querySelector('button').onclick = boot;
    return;
  }
  watchConnection((on) => { net.textContent = on ? 'Online' : 'Offline – reconnecting'; net.className = `net ${on ? 'online' : 'offline'}`; });
  // Reconnect to the room this browser was last in.
  const saved = store.get('room');
  const invited = new URLSearchParams(location.search).get('room')?.toUpperCase();
  if (saved && (!invited || invited === saved)) {
    try {
      await call('joinRoom', { roomId: saved, rejoin: true });
      return openRoom(saved);
    } catch { store.set('room', ''); }
  }
  showHome();
}
boot();
