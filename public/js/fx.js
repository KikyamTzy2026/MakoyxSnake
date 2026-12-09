// Dice, confetti, announcements and the grass-and-flowers backdrop.
const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
const FACE_ROT = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] };

export function createDice(el) {
  el.innerHTML = `<div class="cube">${[1, 2, 3, 4, 5, 6].map((n) =>
    `<div class="face f${n}">${Array.from({ length: 9 }, (_, i) => `<i class="${PIPS[n].includes(i + 1) ? 'pip' : ''}"></i>`).join('')}</div>`).join('')}</div>`;
  const cube = el.firstChild;
  let turns = 0;
  const show = (n) => {
    const [x, y] = FACE_ROT[n];
    cube.style.transform = `rotateX(${x + turns * 360}deg) rotateY(${y + turns * 360}deg)`;
    el.dataset.value = n;
  };
  show(1);
  return {
    show,
    spin() { el.classList.add('rolling'); },
    stop() { el.classList.remove('rolling'); },
    roll(n) {
      return new Promise((res) => {
        el.classList.add('rolling');
        setTimeout(() => { el.classList.remove('rolling'); turns += 2; show(n); setTimeout(res, 450); }, 500);
      });
    },
  };
}

export function confetti(ms = 4500) {
  const c = document.createElement('canvas');
  c.className = 'confetti';
  document.body.appendChild(c);
  const g = c.getContext('2d');
  c.width = innerWidth; c.height = innerHeight;
  const colors = ['#ff4d6d', '#ffd60a', '#4cc9f0', '#80ed99', '#b5179e', '#fb8500'];
  const bits = Array.from({ length: 180 }, (_, i) => ({ x: Math.random() * c.width, y: -Math.random() * c.height, v: 2 + Math.random() * 4, a: Math.random() * 6, s: 6 + Math.random() * 8, c: colors[i % 6] }));
  const t0 = performance.now();
  (function frame(now) {
    g.clearRect(0, 0, c.width, c.height);
    for (const b of bits) {
      b.y += b.v; b.a += 0.1; b.x += Math.sin(b.a) * 1.5;
      if (b.y > c.height) b.y = -20;
      g.save(); g.translate(b.x, b.y); g.rotate(b.a); g.fillStyle = b.c; g.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2); g.restore();
    }
    now - t0 < ms ? requestAnimationFrame(frame) : c.remove();
  })(t0);
}

let announceTimer;
export function announce(text, tone = 'info') {
  const el = document.getElementById('announce');
  el.textContent = text;
  el.className = `announce show ${tone}`;
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => el.classList.remove('show'), 1900);
}
export function toast(text) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = text;
  document.getElementById('toasts').appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

/** Paint the meadow once into a canvas behind the whole app. */
export function paintScenery() {
  const c = document.getElementById('scenery');
  const w = (c.width = innerWidth), h = (c.height = innerHeight);
  const g = c.getContext('2d');
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const grad = g.createRadialGradient(w / 2, h / 2, 50, w / 2, h / 2, Math.max(w, h));
  grad.addColorStop(0, '#6fae2c'); grad.addColorStop(1, '#2f6417');
  g.fillStyle = grad; g.fillRect(0, 0, w, h);
  const dot = (x, y, r, col) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  const blades = Math.min(9000, (w * h) / 220);
  for (let i = 0; i < blades; i++) {
    const x = rnd() * w, y = rnd() * h;
    g.strokeStyle = ['#8cc63f', '#4f8f1f', '#a4d65e', '#3d7a1a'][(rnd() * 4) | 0];
    g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + rnd() * 8 - 4, y - 7, x + rnd() * 14 - 7, y - 11 - rnd() * 6); g.stroke();
  }
  const edge = () => (rnd() < 0.5 ? [rnd() < 0.5 ? rnd() * w * 0.12 : w - rnd() * w * 0.12, rnd() * h] : [rnd() * w, rnd() < 0.5 ? rnd() * h * 0.1 : h - rnd() * h * 0.1]);
  for (let i = 0; i < 26; i++) { // bushes
    const [x, y] = edge();
    for (let j = 0; j < 7; j++) dot(x + rnd() * 44 - 22, y + rnd() * 26 - 13, 10 + rnd() * 12, ['#2e6b1c', '#3f8a24', '#56a52e'][(rnd() * 3) | 0]);
  }
  for (let i = 0; i < 40; i++) { // stones
    const [x, y] = edge(), r = 6 + rnd() * 11;
    g.fillStyle = '#6f6a60'; g.beginPath(); g.ellipse(x, y + 2, r * 1.4, r, 0, 0, 7); g.fill();
    g.fillStyle = '#aaa395'; g.beginPath(); g.ellipse(x - 2, y - 1, r * 1.1, r * 0.7, 0, 0, 7); g.fill();
  }
  for (let i = 0; i < 90; i++) { // flowers
    const [x, y] = i % 3 ? edge() : [rnd() * w, rnd() * h];
    const col = ['#fff', '#ffe14d', '#ff9ecb', '#ffb347', '#c9a7ff'][(rnd() * 5) | 0];
    for (let p = 0; p < 5; p++) dot(x + Math.cos(p * 1.257) * 5, y + Math.sin(p * 1.257) * 5, 3.8, col);
    dot(x, y, 3, '#f59f00');
  }
}
