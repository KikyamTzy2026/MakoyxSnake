import { sendChat } from "./firebase.js";
import { escapeHtml } from "./board.js";
import { toggle, soundPrefs } from "./sound.js";
import { toast } from "./fx.js";

export function soundButtons(host) {
  const draw = () => {
    const p = soundPrefs();
    host.innerHTML = `<button class="btn small blue" data-k="sfx" aria-pressed="${p.sfx}">${p.sfx ? '🔊 Sound' : '🔇 Muted'}</button> <button class="btn small blue" data-k="music" aria-pressed="${p.music}">${p.music ? '🎵 Music on' : '🎵 Music off'}</button>`;
    host.querySelectorAll('button').forEach((b) => { b.onclick = () => { toggle(b.dataset.k); draw(); }; });
  };
  draw();
}

export async function copyText(text, label) {
  try { await navigator.clipboard.writeText(text); toast(`${label} copied.`); }
  catch { toast(`${label}: ${text}`); }
}

export function chatBox(host, { roomId, uid, getName }) {
  host.innerHTML = `<h2>Chat</h2><ul class="list grow"></ul><form><input type="text" maxlength="200" placeholder="Say something…" aria-label="Chat message"><button class="btn small">Send</button></form>`;
  const list = host.querySelector('ul'), input = host.querySelector('input');
  let lastSent = 0;
  host.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    const message = input.value.trim().slice(0, 200);
    if (!message || Date.now() - lastSent < 800) return;
    lastSent = Date.now();
    input.value = '';
    try { await sendChat(roomId, uid, getName(), message); }
    catch { toast('Message not sent.'); }
  };
  return (messages) => {
    list.innerHTML = messages.map((m) => `<li><b>${escapeHtml(m.name)}:</b> ${escapeHtml(m.message)}</li>`).join('');
    list.scrollTop = list.scrollHeight;
  };
}
