// SVG board: scenery frame, tiles, ladders, snakes, tokens and movement animation.
import { LADDERS, SNAKES, squareToCell } from "./board-data.js";
import { characterArt } from "./characters.js";

const T = 100;               // tile size
const FRAME = 52;            // margin around the grid, holds the stone border
const TRAY = 190;            // start area
const NS = 'http://www.w3.org/2000/svg';
export const centre = (n) => { const { col, row } = squareToCell(n); return { x: col * T + 50, y: row * T + 50 }; };
export const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const SNAKE_COLORS = [['#e53935', '#fff3e0'], ['#2e7d32', '#cddc39'], ['#6a1b9a', '#f48fb1'], ['#00838f', '#b2ff59'],
  ['#ef6c00', '#fff176'], ['#1565c0', '#ffb74d'], ['#ad1457', '#ce93d8'], ['#5d4037', '#ffca28']];
const LADDER_COLORS = ['#a9672d', '#1e88e5', '#c0392b', '#2e9e44', '#8e44ad', '#a9672d', '#00a6b8', '#e67e22'];

/** Points along a snake from head to tail; also used for the slide animation. */
function snakePoints(head, tail, index) {
  const a = centre(head), b = centre(tail);
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
  const nx = -dy / len, ny = dx / len;
  const waves = Math.max(1, Math.round(len / 210)) + 0.5;
  const amp = (index % 2 ? -1 : 1) * Math.min(38, len * 0.12);
  return Array.from({ length: 61 }, (_, i) => {
    const t = i / 60, off = Math.sin(t * Math.PI * waves) * amp * Math.min(1, t * 6);
    return { x: a.x + dx * t + nx * off, y: a.y + dy * t + ny * off };
  });
}
const SNAKE_PATHS = Object.fromEntries(Object.entries(SNAKES).map(([h, t], i) => [h, snakePoints(+h, t, i)]));

function snakeSvg(head, i) {
  const p = SNAKE_PATHS[head], [main, stripe] = SNAKE_COLORS[i % SNAKE_COLORS.length];
  const width = (k) => 17 * (1 - (k / (p.length - 1)) * 0.78);
  const side = (k, s) => {
    const a = p[Math.max(0, k - 1)], b = p[Math.min(p.length - 1, k + 1)];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    return `${(p[k].x - (b.y - a.y) / l * width(k) * s).toFixed(1)},${(p[k].y + (b.x - a.x) / l * width(k) * s).toFixed(1)}`;
  };
  const band = (from, to) => {
    const ks = []; for (let k = from; k <= to; k++) ks.push(k);
    return [...ks.map((k) => side(k, 1)), ...ks.reverse().map((k) => side(k, -1))].join(' ');
  };
  let stripes = '';
  for (let k = 5; k < p.length - 4; k += 7) stripes += `<polygon points="${band(k, k + 3)}" fill="${stripe}"/>`;
  const spine = p.map((q, k) => `${k ? 'L' : 'M'}${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join('');
  const ang = Math.atan2(p[0].y - p[3].y, p[0].x - p[3].x) * 180 / Math.PI;
  const end = p[p.length - 1];
  return `<g class="snake" data-head="${head}">
    <polygon points="${band(0, 60)}" transform="translate(6 9)" fill="#000" opacity=".25"/>
    <polygon points="${band(0, 60)}" fill="${main}" stroke="#2b1708" stroke-width="3.5" stroke-linejoin="round"/>
    <circle cx="${end.x}" cy="${end.y}" r="3.8" fill="${main}"/>${stripes}
    <path d="${spine}" fill="none" stroke="#fff" stroke-width="4" opacity=".28" stroke-linecap="round"/>
    <g transform="translate(${p[0].x} ${p[0].y}) rotate(${ang})">
      <path class="tongue" d="M24 0h20l9-7M44 0l9 7" fill="none" stroke="#e0113c" stroke-width="4" stroke-linecap="round"/>
      <ellipse cx="5" rx="29" ry="22" fill="${main}" stroke="#2b1708" stroke-width="3.5"/>
      <circle cx="9" cy="-11" r="9" fill="#fff" stroke="#2b1708" stroke-width="2"/><circle cx="9" cy="11" r="9" fill="#fff" stroke="#2b1708" stroke-width="2"/>
      <circle cx="12" cy="-10" r="4.5" fill="#111"/><circle cx="12" cy="10" r="4.5" fill="#111"/>
      <path d="M1-22l15 5M1 22l15-5" stroke="#2b1708" stroke-width="3.5" stroke-linecap="round"/>
      <circle cx="28" cy="-5" r="2" fill="#2b1708"/><circle cx="28" cy="5" r="2" fill="#2b1708"/>
    </g></g>`;
}

function ladderSvg(from, i) {
  const a = centre(+from), b = centre(LADDERS[from]);
  const len = Math.hypot(b.x - a.x, b.y - a.y), ang = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
  const color = LADDER_COLORS[i % LADDER_COLORS.length], w = 25;
  let rungs = '';
  for (let x = 22; x < len - 10; x += 34) {
    rungs += `<rect x="${x}" y="${-w}" width="11" height="${w * 2}" rx="4" fill="${color}" stroke="#3b2209" stroke-width="2.5"/><rect x="${x + 2}" y="${-w + 5}" width="3" height="${w * 2 - 10}" fill="#fff" opacity=".35"/>`;
  }
  const rail = (y) => `<rect x="-12" y="${y - 7}" width="${len + 24}" height="14" rx="7" fill="${color}" stroke="#3b2209" stroke-width="3"/><path d="M-4 ${y - 2.5}h${len + 8}" stroke="#fff" stroke-width="3" opacity=".4" stroke-linecap="round"/><path d="M8 ${y + 2}h${len * 0.3}M${len * 0.5} ${y + 3}h${len * 0.35}" stroke="#3b2209" stroke-width="1.4" opacity=".45"/>`;
  return `<g class="ladder" transform="translate(${a.x} ${a.y}) rotate(${ang})"><g transform="translate(4 6)" opacity=".22"><rect x="-12" y="${-w - 7}" width="${len + 24}" height="14" rx="7"/><rect x="-12" y="${w - 7}" width="${len + 24}" height="14" rx="7"/></g>${rungs}${rail(-w)}${rail(w)}</g>`;
}

function stones() {
  let out = '', seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const put = (x, y) => {
    const c = ['#8d7b68', '#a08d77', '#776654', '#94816a'][Math.floor(rnd() * 4)];
    const rx = 22 + rnd() * 7, ry = 15 + rnd() * 5, r = rnd() * 40 - 20;
    out += `<g transform="translate(${x} ${y}) rotate(${r})"><ellipse rx="${rx}" ry="${ry}" fill="${c}" stroke="#3f3327" stroke-width="3"/><ellipse cx="-5" cy="-5" rx="${rx * 0.45}" ry="${ry * 0.3}" fill="#fff" opacity=".22"/></g>`;
  };
  for (let v = -18; v <= 1018; v += 37) { put(v, -18); put(v, 1018); put(-18, v); put(1018, v); }
  return out;
}

function staticBoard() {
  let tiles = '', numbers = '';
  const fills = ['url(#tCream)', 'url(#tOrange)', 'url(#tCream)', 'url(#tYellow)'];
  for (let n = 1; n <= 100; n++) {
    const { col, row } = squareToCell(n), x = col * T, y = row * T;
    const fill = (col + row) % 2 ? 'url(#tOrange)' : fills[(col % 4 < 2) ? 0 : 3];
    tiles += n === 100
      ? `<g transform="translate(${x} ${y})"><rect x="2" y="2" width="96" height="96" rx="9" fill="url(#check)" stroke="#8a4b00" stroke-width="3"/><path d="M50 30l8 17 19 2-14 13 4 19-17-10-17 10 4-19-14-13 19-2z" fill="#fff" stroke="#8a4b00" stroke-width="3" stroke-linejoin="round"/></g>`
      : `<rect x="${x + 2}" y="${y + 2}" width="96" height="96" rx="9" fill="${fill}" stroke="#b96b00" stroke-width="2"/><path d="M${x + 9} ${y + 6}h82" stroke="#fff" stroke-width="4" opacity=".55" stroke-linecap="round"/>`;
    numbers += `<text x="${x + 8}" y="${y + 37}" class="num" data-square="${n}">${n}</text>`;
  }
  return { tiles, numbers };
}

export function createBoard(container) {
  const { tiles, numbers } = staticBoard();
  container.innerHTML = `<svg class="board" xmlns="${NS}" preserveAspectRatio="xMidYMid meet" aria-label="Snake and ladder board">
    <defs>
      <linearGradient id="tCream" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff9d9"/><stop offset="1" stop-color="#ffe9a3"/></linearGradient>
      <linearGradient id="tYellow" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ffe45c"/><stop offset="1" stop-color="#ffc41f"/></linearGradient>
      <linearGradient id="tOrange" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ffb23e"/><stop offset="1" stop-color="#f58a00"/></linearGradient>
      <pattern id="check" width="32" height="32" patternUnits="userSpaceOnUse"><rect width="32" height="32" fill="#ffd21f"/><path d="M0 0h16v16H0zM16 16h16v16H16z" fill="#e8590c"/></pattern>
    </defs>
    <g class="tray"></g>
    <rect x="-34" y="-34" width="1068" height="1068" rx="30" fill="#5d4a35"/>${stones()}
    <g>${tiles}</g>
    <g>${Object.keys(LADDERS).map(ladderSvg).join('')}</g>
    <g>${Object.keys(SNAKES).map(snakeSvg).join('')}</g>
    <g pointer-events="none">${numbers}</g>
    <g class="tokens"></g><g class="labels"></g>
  </svg>`;
  const svg = container.querySelector('svg');
  const tray = svg.querySelector('.tray'), tokenLayer = svg.querySelector('.tokens'), labelLayer = svg.querySelector('.labels');

  const state = { players: {}, shown: {}, turnUid: null, me: null };
  const tokens = new Map();
  let portrait = false;

  function layout() {
    const box = container.getBoundingClientRect();
    portrait = box.width / Math.max(1, box.height) < 1.02;
    const vb = portrait
      ? [-FRAME, -FRAME, 1000 + FRAME * 2, 1000 + FRAME * 2 + TRAY]
      : [-FRAME - TRAY, -FRAME, 1000 + FRAME * 2 + TRAY, 1000 + FRAME * 2];
    svg.setAttribute('viewBox', vb.join(' '));
    const r = portrait ? { x: -30, y: 1048, w: 1060, h: TRAY - 22 } : { x: -FRAME - TRAY + 6, y: -30, w: TRAY - 16, h: 1060 };
    tray.innerHTML = `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="40" fill="#18a9e6" stroke="#f26a1b" stroke-width="14"/><text class="traytitle" x="${portrait ? r.x + 66 : r.x + r.w / 2}" y="${portrait ? r.y + r.h / 2 + 10 : r.y + 52}">START</text>` + (portrait ? '' : `<text class="traybrand" transform="translate(${r.x + r.w / 2} 560) rotate(-90)">MakoyX</text>`);
    render();
  }

  const traySlot = (i) => portrait
    ? { x: 150 + (i % 6) * 155, y: 1085 + Math.floor(i / 6) * 80, s: 0.58 }
    : { x: -FRAME - TRAY + 6 + (TRAY - 16) / 2, y: 110 + i * 78, s: 0.56 };

  function token(uid) {
    const p = state.players[uid];
    let el = tokens.get(uid);
    const sig = p.character + p.color;
    if (!el) {
      el = document.createElementNS(NS, 'g');
      el.classList.add('token');
      el.dataset.uid = uid;
      tokenLayer.appendChild(el);
      tokens.set(uid, el);
    }
    if (el.dataset.sig !== sig) {
      el.dataset.sig = sig;
      el.innerHTML = `<g class="bob"><ellipse cy="46" rx="42" ry="13" fill="#000" opacity=".3"/><circle class="halo" r="62" fill="none" stroke="#fff" stroke-width="9"/><circle r="52" fill="${p.color}" stroke="#2b1708" stroke-width="4"/><circle r="43" fill="#fff6df"/><g transform="scale(.82) translate(0 3)">${characterArt(p.character)}</g></g>`;
    }
    return el;
  }
  const place = (el, x, y, s) => { el.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${s.toFixed(3)})`); el._pos = { x, y, s }; };

  function chip(x, y, uid, k) {
    const p = state.players[uid];
    const name = p.name.length > 12 ? `${p.name.slice(0, 11)}…` : p.name;
    const w = (name.length * 11 + 24) * k, h = 25 * k;
    const vb = svg.viewBox.baseVal;
    const cx = Math.max(vb.x + w / 2 + 2, Math.min(vb.x + vb.width - w / 2 - 2, x));
    return `<g class="chip${uid === state.me ? ' me' : ''}" opacity="${p.connected === false ? 0.5 : 1}"><rect x="${cx - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="${h / 2}" fill="${p.color}"/><text x="${cx}" y="${y + 6.5 * k}" font-size="${19 * k}">${escapeHtml(name)}</text></g>`;
  }

  function render(skip) {
    const ids = Object.keys(state.players).sort((a, b) => state.players[a].joinedAt - state.players[b].joinedAt);
    for (const [uid, el] of tokens) if (!state.players[uid]) { el.remove(); tokens.delete(uid); }
    const scale = svg.getScreenCTM()?.a || 0.7;
    const k = Math.max(1, Math.min(1.7, 0.62 / scale)); // enlarge labels on small screens
    const groups = {};
    ids.forEach((uid) => (groups[state.shown[uid] || 0] ||= []).push(uid));
    let labels = '';
    for (const [sq, list] of Object.entries(groups)) {
      list.forEach((uid, i) => {
        const el = token(uid);
        el.classList.toggle('turn', uid === state.turnUid);
        el.style.opacity = state.players[uid].connected === false ? 0.5 : 1;
        if (uid === skip) return;
        if (+sq === 0) {
          const t = traySlot(ids.indexOf(uid));
          place(el, t.x, t.y, t.s);
          labels += portrait ? '' : chip(t.x, t.y + 37, uid, Math.min(k, 1.2));
          return;
        }
        const c = centre(+sq), n = list.length;
        const cols = n === 1 ? 1 : n <= 4 ? 2 : n <= 9 ? 3 : 4, rows = Math.ceil(n / cols);
        const s = n === 1 ? 0.7 : n <= 4 ? 0.46 : n <= 9 ? 0.32 : 0.26;
        const x = c.x + ((i % cols) - (cols - 1) / 2) * (92 / cols);
        const y = c.y + 6 + (Math.floor(i / cols) - (rows - 1) / 2) * (88 / Math.max(rows, 2));
        place(el, x, y, s);
      });
      if (+sq > 0) { // one tidy stack of name badges above (or below) the square
        const c = centre(+sq), shown = list.filter((u) => u !== skip);
        const twoCols = shown.length > 4, perCol = twoCols ? Math.ceil(shown.length / 2) : shown.length;
        const dir = c.y - 50 - perCol * 26 * k < -30 ? 1 : -1;
        shown.forEach((uid, i) => {
          const colX = twoCols ? c.x + (i < perCol ? -68 : 68) * k : c.x;
          labels += chip(colX, c.y + dir * (52 + (i % perCol) * 26 * k), uid, k);
        });
      }
    }
    if (portrait && groups[0]) groups[0].forEach((uid) => { const t = traySlot(ids.indexOf(uid)); labels += chip(t.x, t.y + 37, uid, 1); });
    labelLayer.innerHTML = labels;
  }

  const tween = (ms, step) => new Promise((done) => {
    if (document.hidden) { step(1); return done(); }
    const t0 = performance.now();
    const frame = (now) => { const t = Math.min(1, (now - t0) / ms); step(t); t < 1 ? requestAnimationFrame(frame) : done(); };
    requestAnimationFrame(frame);
  });

  /** Animate one server-confirmed move square by square, then the ladder or snake. */
  async function animateMove(action, { onStep, onSpecial }) {
    const { uid, from, landed, final, kind } = action;
    if (!state.players[uid]) return;
    const el = token(uid);
    tokenLayer.appendChild(el);
    let cur = el._pos || traySlot(0);
    const go = async (to, ms, hop) => {
      const a = cur;
      await tween(ms, (t) => place(el, a.x + (to.x - a.x) * t, a.y + (to.y - a.y) * t - Math.sin(t * Math.PI) * hop, a.s + (0.72 - a.s) * t));
      cur = { ...to, s: 0.72 };
    };
    render(uid);
    for (let n = from + 1; n <= landed; n++) {
      state.shown[uid] = n;
      await go(centre(n), 200, 38);
      onStep?.();
    }
    if (final !== landed) {
      onSpecial?.(kind);
      if (kind === 'snake') {
        const snake = svg.querySelector(`.snake[data-head="${landed}"]`);
        snake?.classList.add('attack');
        const path = SNAKE_PATHS[landed];
        await tween(1300, (t) => { const q = path[Math.round(t * (path.length - 1))]; place(el, q.x, q.y, 0.72 - Math.sin(t * Math.PI) * 0.2); });
        snake?.classList.remove('attack');
      } else {
        const a = centre(landed), b = centre(final);
        await tween(1300, (t) => place(el, a.x + (b.x - a.x) * t + Math.sin(t * 38) * 5, a.y + (b.y - a.y) * t, 0.72 + Math.sin(t * Math.PI) * 0.15));
      }
    }
    state.shown[uid] = final;
    render();
  }

  const ro = new ResizeObserver(layout);
  ro.observe(container);
  layout();

  return {
    /** hold = uid whose token keeps its old square until its animation runs */
    sync({ players, turnUid, me }, hold = new Set()) {
      state.players = players;
      state.turnUid = turnUid;
      state.me = me;
      for (const [uid, p] of Object.entries(players)) if (!hold.has(uid)) state.shown[uid] = p.position;
      render();
    },
    animateMove,
    destroy() { ro.disconnect(); container.innerHTML = ''; },
  };
}
