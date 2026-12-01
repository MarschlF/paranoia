// ─────────────────────────────────────────────────────────────
//  Spec-Effekte beim Hover über eine Roster-Karte (reine Optik)
//  · jede der 40 Specs hat einen eigenen Effekt nach einer typischen Fähigkeit
//  · alles auf einem Canvas, das nur existiert, solange die Maus auf der Karte ist
//  · der Bereich hinter Name/Spec wird abgedunkelt, damit der Text lesbar bleibt
//  · aus bei „Bewegung reduzieren“ und auf Touch-Geräten
// ─────────────────────────────────────────────────────────────
const COL = {
  DK:      { Blood: '#ff2a3d', Frost: '#7fd4ff', Unholy: '#7dff4f' },
  DH:      { Havoc: '#7dff4f', Vengeance: '#5cff3a', Devourer: '#b06bff' },
  Druid:   { Balance: '#c9a8ff', Feral: '#ff9a2e', Guardian: '#d39a5a', Restoration: '#7ee36b' },
  Evoker:  { Augmentation: '#e0b062', Devastation: '#ff6a2a', Preservation: '#4fe3c1' },
  Hunter:  { 'Beast Mastery': '#b8e36b', Marksmanship: '#ff5a4a', Survival: '#ff8a3a' },
  Mage:    { Arcane: '#d27dff', Fire: '#ff7a1a', Frost: '#9fe4ff' },
  Monk:    { Brewmaster: '#ffb02e', Mistweaver: '#5cf2c8', Windwalker: '#7dffb0' },
  Paladin: { Holy: '#ffe27a', Protection: '#ffd45c', Retribution: '#ffcf4a' },
  Priest:  { Discipline: '#fff2c2', Holy: '#ffe9a8', Shadow: '#a15cff' },
  Rogue:   { Assassination: '#8dff4f', Outlaw: '#ffd84a', Subtlety: '#9a8cff' },
  Shaman:  { Elemental: '#8fd0ff', Enhancement: '#a7d8ff', Restoration: '#5ab8ff' },
  Warlock: { Affliction: '#c07bff', Demonology: '#6dff3a', Destruction: '#9dff3a' },
  Warrior: { Arms: '#ffb45a', Fury: '#ff3a2a', Protection: '#b9c8e6' },
};

const key = (klasse, spec) => `${klasse}-${String(spec || '').replace(/\s+/g, '')}`;

/** → { type, color, layer } – type kommt als data-fx an die Karte, layer als erstes Kind hinein */
export function specFx(klasse, spec) {
  const color = COL[klasse]?.[spec];
  return { type: color ? key(klasse, spec) : 'glow', color: color || '', layer: '<span class="fx" aria-hidden="true"></span>' };
}

// ═════════════════════ Werkzeuge ═════════════════════
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches || matchMedia('(hover: none)').matches;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = k => 1 - Math.pow(1 - clamp(k), 3);
const lerp = (a, b, k) => a + (b - a) * k;
/** Zyklus: n = Durchlauf, k = Sekunden im Durchlauf */
const cyc = (t, T, off = 0) => ({ n: Math.floor((t + off) / T), k: (t + off) % T });
/** Glocke 0→1→0 zwischen a und b */
const bell = (k, a, b) => (k < a || k > b) ? 0 : Math.sin(Math.PI * (k - a) / (b - a));

/** Leuchtpunkt-Sprite pro Farbe vorrendern (schnell + weiches Glühen) */
const sprites = new Map();
function glowSprite(color) {
  if (/^#[0-9a-f]{3}$/i.test(color)) color = '#' + [...color.slice(1)].map(c => c + c).join('');
  if (sprites.has(color)) return sprites.get(color);
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.16, color); gr.addColorStop(0.42, color + '66'); gr.addColorStop(1, color + '00');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  sprites.set(color, c); return c;
}
function dot(ctx, color, x, y, r, a = 1) {
  if (a <= 0 || r <= 0) return;
  ctx.globalAlpha = clamp(a);
  ctx.drawImage(glowSprite(color), x - r, y - r, r * 2, r * 2);
}
function mix(a, b, t) {
  const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * clamp(t)).toString(16).padStart(2, '0')).join('');
}
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${clamp(a)})`; };

/** Partikel: x,y,vx,vy,ax,ay,drag,l(ebensdauer),s(größe),c(farbe),d(zeichnen) */
function pool() {
  const ps = [];
  return {
    ps,
    add(o) { ps.push({ x: 0, y: 0, vx: 0, vy: 0, ax: 0, ay: 0, drag: 0, a: 0, l: 1, s: 3, c: '#ffffff', r: 0, vr: 0, ...o }); },
    run(ctx, dt) {
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i]; p.a += dt;
        if (p.a >= p.l || p.dead) { ps.splice(i, 1); continue; }
        p.vx += p.ax * dt; p.vy += p.ay * dt;
        if (p.drag) { const f = Math.exp(-p.drag * dt); p.vx *= f; p.vy *= f; }
        if (p.seek) { const dx = p.seek[0] - p.x, dy = p.seek[1] - p.y, d = Math.hypot(dx, dy) || 1, sp = p.sp || 220;
          p.vx += (dx / d * sp - p.vx) * Math.min(1, dt * (p.turn || 4)); p.vy += (dy / d * sp - p.vy) * Math.min(1, dt * (p.turn || 4));
          if (d < (p.reach || 10)) { p.dead = true; p.onReach?.(p); } }
        p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
        const k = p.a / p.l, al = Math.min(1, k * 8) * (1 - k) * (p.al ?? 1);
        if (p.d) p.d(ctx, p, k, al); else dot(ctx, p.c, p.x, p.y, p.s * (p.grow ? 1 + k * p.grow : 1), al);
      }
    },
  };
}
/** gleichmäßiges Ausstoßen: em(rate pro Sekunde, dt, fn) */
function emitter() { let acc = Math.random(); return (rate, dt, fn) => { acc += rate * dt; while (acc >= 1) { acc -= 1; fn(); } }; }

/** Partikel-Zeichner */
const streak = len => (ctx, p, k, al) => {
  const sp = Math.hypot(p.vx, p.vy) || 1, L = len ?? Math.min(26, sp * 0.06);
  ctx.globalAlpha = clamp(al); ctx.strokeStyle = p.c; ctx.lineWidth = p.s; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx / sp * L, p.y - p.vy / sp * L); ctx.stroke();
};
const ring = (w = 1.5) => (ctx, p, k, al) => {
  ctx.globalAlpha = clamp(al); ctx.strokeStyle = p.c; ctx.lineWidth = w * (1 - k * 0.6);
  ctx.beginPath(); ctx.ellipse(p.x, p.y, p.s * (0.3 + k * (p.grow ?? 3)), p.s * (0.3 + k * (p.grow ?? 3)) * (p.flat ?? 1), 0, 0, TAU); ctx.stroke();
};
const shape = (fn) => (ctx, p, k, al) => { ctx.save(); ctx.globalAlpha = clamp(al); ctx.translate(p.x, p.y); ctx.rotate(p.r); fn(ctx, p, k); ctx.restore(); };

/** Blitz zwischen zwei Punkten (Mittelpunkt-Verschiebung) */
function bolt(ctx, x1, y1, x2, y2, col, width = 2, disp = 18, a = 1) {
  const pts = [[x1, y1], [x2, y2]];
  for (let d = disp; d > 1.5; d /= 2) {
    for (let i = pts.length - 1; i > 0; i--) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      pts.splice(i, 0, [(ax + bx) / 2 + rnd(-d, d), (ay + by) / 2 + rnd(-d, d)]);
    }
  }
  const path = () => { ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); };
  ctx.globalAlpha = clamp(a); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.shadowColor = col; ctx.shadowBlur = 12;
  ctx.strokeStyle = col; ctx.lineWidth = width * 2.2; path(); ctx.stroke();
  ctx.shadowBlur = 0; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = width * 0.8; path(); ctx.stroke();
  return pts;
}

// ── kleine Formen ──
function skull(ctx, s, col) {
  ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, -s * 0.15, s * 0.5, Math.PI * 0.9, Math.PI * 2.1); ctx.lineTo(s * 0.32, s * 0.45); ctx.lineTo(-s * 0.32, s * 0.45); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#0b1408'; ctx.beginPath(); ctx.arc(-s * 0.18, -s * 0.08, s * 0.13, 0, TAU); ctx.arc(s * 0.18, -s * 0.08, s * 0.13, 0, TAU); ctx.fill();
  ctx.fillRect(-s * 0.04, s * 0.12, s * 0.08, s * 0.12);
}
function leaf(ctx, s, col) {
  ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(-s, 0); ctx.quadraticCurveTo(0, -s * 0.7, s, 0); ctx.quadraticCurveTo(0, s * 0.7, -s, 0); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(-s * 0.8, 0); ctx.lineTo(s * 0.8, 0); ctx.stroke();
}
function star4(ctx, s, col) {
  ctx.fillStyle = col; ctx.beginPath();
  for (let i = 0; i < 8; i++) { const r = i % 2 ? s * 0.28 : s, a = i * Math.PI / 4; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  ctx.fill();
}
function shuriken(ctx, s, col) {
  ctx.fillStyle = col; ctx.beginPath();
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a - 0.35) * s * 0.35, Math.sin(a - 0.35) * s * 0.35); ctx.lineTo(Math.cos(a) * s, Math.sin(a) * s); ctx.lineTo(Math.cos(a + 0.5) * s * 0.3, Math.sin(a + 0.5) * s * 0.3); }
  ctx.fill(); ctx.fillStyle = '#0b0b14'; ctx.beginPath(); ctx.arc(0, 0, s * 0.14, 0, TAU); ctx.fill();
}
function paw(ctx, s, col) {
  ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(0, s * 0.25, s * 0.42, s * 0.36, 0, 0, TAU); ctx.fill();
  [[-0.48, -0.2], [-0.17, -0.5], [0.17, -0.5], [0.48, -0.2]].forEach(([x, y]) => { ctx.beginPath(); ctx.ellipse(x * s, y * s, s * 0.15, s * 0.19, x * 0.6, 0, TAU); ctx.fill(); });
}
function feather(ctx, s, col) {
  ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, -s); ctx.quadraticCurveTo(s * 0.45, -s * 0.2, 0, s); ctx.quadraticCurveTo(-s * 0.45, -s * 0.2, 0, -s); ctx.fill();
  ctx.strokeStyle = 'rgba(160,120,40,.6)'; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.moveTo(0, -s * 0.9); ctx.lineTo(0, s * 1.15); ctx.stroke();
}
function die(ctx, s, face, col = '#fff7e0') {
  ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(-s / 2, -s / 2, s, s, s * 0.2); ctx.fill();
  ctx.fillStyle = '#c0182a';
  const P = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] }[face];
  P.forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x * s * 0.26, y * s * 0.26, s * 0.09, 0, TAU); ctx.fill(); });
}
function coin(ctx, s, k) {
  const sx = Math.abs(Math.cos(k * 14)) * s + 0.5;
  ctx.fillStyle = '#ffd84a'; ctx.beginPath(); ctx.ellipse(0, 0, sx, s, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#a8781a'; ctx.lineWidth = 1; ctx.stroke();
}
function roundShield(ctx, s, col) {
  const g = ctx.createRadialGradient(-s * 0.3, -s * 0.3, 1, 0, 0, s);
  g.addColorStop(0, '#fffbe6'); g.addColorStop(0.55, col); g.addColorStop(1, '#8a6010');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, s, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#fff6cc'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(-s * 0.55, 0); ctx.lineTo(s * 0.55, 0); ctx.moveTo(0, -s * 0.55); ctx.lineTo(0, s * 0.55); ctx.stroke();
}
function heater(ctx, s, col) {   // Ritterschild
  ctx.beginPath(); ctx.moveTo(-s * 0.7, -s * 0.8); ctx.lineTo(s * 0.7, -s * 0.8); ctx.lineTo(s * 0.7, -s * 0.1);
  ctx.quadraticCurveTo(s * 0.6, s * 0.7, 0, s); ctx.quadraticCurveTo(-s * 0.6, s * 0.7, -s * 0.7, -s * 0.1); ctx.closePath();
  const g = ctx.createLinearGradient(-s, -s, s, s); g.addColorStop(0, '#f4f8ff'); g.addColorStop(0.5, col); g.addColorStop(1, '#4a5670');
  ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = '#eef3ff'; ctx.lineWidth = 1.4; ctx.stroke();
}
function rune(ctx, x, y, r, rot, col, a, n = 8, flat = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(1, flat); ctx.rotate(rot); ctx.globalAlpha = clamp(a);
  ctx.strokeStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 10; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
  ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, r * 0.72, 0, TAU); ctx.stroke();
  for (let i = 0; i < n; i++) {
    const an = i * TAU / n; ctx.save(); ctx.rotate(an); ctx.translate(r * 0.86, 0);
    ctx.beginPath(); ctx.moveTo(-2, -3); ctx.lineTo(2, 0); ctx.lineTo(-2, 3); if (i % 2) { ctx.moveTo(-3, 0); ctx.lineTo(1, 0); } ctx.stroke(); ctx.restore();
  }
  ctx.restore();
}

// ═════════════════════ Effekte ═════════════════════
// Jeder Effekt bekommt env = { ctx, w, h, ix, iy, col, tx } und gibt frame(t, dt) zurück.
// ix/iy = Mitte des Spec-Icons, tx = rechter Rand des Textes (dort wird nicht abgedunkelt)
const R = {};

/* ── Death Knight ── */
// Blood: Herzschlag-Linie unten, bei jedem Schlag wird Blut aus der Karte ins Icon gesogen (Death Strike)
R['DK-Blood'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), base = h - 13, SP = 120, BEAT = 96;
  const ecg = x => { const ph = ((x % BEAT) + BEAT) % BEAT / BEAT;
    if (ph > .38 && ph < .44) return -3 * Math.sin((ph - .38) / .06 * Math.PI);
    if (ph > .5 && ph < .53) return (ph - .5) / .03 * 4;
    if (ph > .53 && ph < .57) return 4 - (ph - .53) / .04 * 26;
    if (ph > .57 && ph < .61) return -22 + (ph - .57) / .04 * 30;
    if (ph > .61 && ph < .64) return 8 - (ph - .61) / .03 * 8;
    return 0; };
  let lastBeat = -1, pulse = 0; const LOOP = (w + 170) / SP;
  return (t, dt) => {
    const lap = Math.floor(t / LOOP), head = (t % LOOP) * SP - 20;
    ctx.globalCompositeOperation = 'lighter'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    for (let x = Math.max(0, head - 150); x < head; x += 3) {
      ctx.globalAlpha = clamp((x - (head - 150)) / 150) * 0.9; ctx.strokeStyle = col;
      ctx.beginPath(); ctx.moveTo(x, base + ecg(x)); ctx.lineTo(x + 3, base + ecg(x + 3)); ctx.stroke();
    }
    dot(ctx, col, head, base + ecg(head), 9, 1);
    const beat = lap * 100 + Math.floor((head - 0.55 * BEAT) / BEAT);
    if (beat !== lastBeat && head > 0.55 * BEAT && head < w) { lastBeat = beat; pulse = 1;
      for (let i = 0; i < 14; i++) { const sx = rnd(w * .5, w - 8), sy = rnd(8, h - 20);
        P.add({ x: sx, y: sy, vx: rnd(-40, 40), vy: rnd(-60, 20), l: 2.2, s: rnd(3, 4.5), c: col, seek: [ix, iy], sp: rnd(160, 230), turn: 2.6, reach: 16, d: (ctx, p, k, al) => { streak(10)(ctx, p, k, al); dot(ctx, col, p.x, p.y, 7, al * .8); },
          onReach: () => { pulse = Math.max(pulse, .6); } }); } }
    pulse = Math.max(0, pulse - dt * 2.2);
    dot(ctx, col, ix, iy, 30 + pulse * 18, 0.35 + pulse * 0.5);
    P.run(ctx, dt);
  };
};
// Frost DK: Eiskristalle wachsen von den Rändern, Remorseless Winter wirbelt ums Icon
R['DK-Frost'] = ({ ctx, w, h, ix, iy, col }) => {
  const br = [];
  const grow = (x, y, a, len, depth, t0) => {
    const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len; br.push({ x, y, x2, y2, t0, w: depth * 0.6 + 0.5 });
    if (depth > 0) { grow(x2, y2, a + rnd(.3, .6), len * .62, depth - 1, t0 + .18); grow(x2, y2, a - rnd(.3, .6), len * .62, depth - 1, t0 + .18); if (Math.random() < .6) grow(x2, y2, a + rnd(-.1, .1), len * .7, depth - 1, t0 + .15); }
  };
  for (let i = 0; i < 4; i++) grow(rnd(w * .45, w - 10), h + 2, -Math.PI / 2 + rnd(-.5, .5), rnd(16, 22), 3, i * .15);
  for (let i = 0; i < 3; i++) grow(w + 2, rnd(8, h - 8), Math.PI + rnd(-.4, .4), rnd(15, 20), 3, .2 + i * .15);
  const snow = Array.from({ length: 26 }, () => ({ a: rnd(0, TAU), r: rnd(24, 46), s: rnd(1.4, 2.6), v: rnd(1.6, 2.6), y: rnd(-.2, .2) }));
  return (t, dt) => {
    ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    br.forEach(b => { const k = clamp((t - b.t0) / .25); if (!k) return;
      ctx.globalAlpha = 0.75; ctx.strokeStyle = mix(col, '#ffffff', .35); ctx.lineWidth = b.w; ctx.shadowColor = col; ctx.shadowBlur = 6;
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(lerp(b.x, b.x2, k), lerp(b.y, b.y2, k)); ctx.stroke();
      if (k === 1 && b.w < 1) dot(ctx, '#e8f8ff', b.x2, b.y2, 3 + Math.sin(t * 6 + b.x) * 1.5, 0.6); });
    ctx.shadowBlur = 0;
    snow.forEach(s => { s.a += s.v * dt; const x = ix + Math.cos(s.a) * s.r, y = iy + Math.sin(s.a) * s.r * .55 + s.y * s.r;
      dot(ctx, '#ffffff', x, y, s.s * 2.2, .55 + .35 * Math.sin(s.a * 3)); });
    dot(ctx, col, ix, iy, 34, 0.3 + 0.1 * Math.sin(t * 3));
  };
};
// Unholy: Seuchenbrühe am Boden, platzende Blasen, aufsteigende Totenköpfe
R['DK-Unholy'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter(), em2 = emitter();
  return (t, dt) => {
    const rise = ease(t / .6), lvl = h - 15 * rise;
    const g = ctx.createLinearGradient(0, lvl - 8, 0, h); g.addColorStop(0, rgba(col, 0)); g.addColorStop(.4, rgba(col, .35)); g.addColorStop(1, rgba('#1d4d10', .7));
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(0, h); for (let x = 0; x <= w; x += 6) ctx.lineTo(x, lvl + Math.sin(x * .08 + t * 3) * 2.2); ctx.lineTo(w, h); ctx.fill();
    ctx.globalCompositeOperation = 'lighter';
    em(9, dt, () => { const x = rnd(8, w - 8); P.add({ x, y: lvl + 4, vy: rnd(-26, -12), vx: rnd(-4, 4), l: rnd(.5, 1.1), s: rnd(2.5, 5), c: col,
      d: (ctx, p, k, al) => { ctx.globalAlpha = al; ctx.strokeStyle = mix(col, '#ffffff', .3); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, TAU); ctx.stroke(); if (k > .9) dot(ctx, col, p.x, p.y, p.s * 3, .6); } }); });
    em2(1.3, dt, () => P.add({ x: rnd(w * .3, w - 14), y: h + 4, vy: rnd(-34, -24), vx: rnd(-6, 6), l: 2.4, s: rnd(9, 13), r: rnd(-.3, .3), vr: rnd(-.6, .6), al: .9,
      d: shape((ctx, p, k) => { ctx.shadowColor = col; ctx.shadowBlur = 10; skull(ctx, p.s, mix(col, '#e8ffd8', .55)); }) }));
    P.run(ctx, dt);
    dot(ctx, col, ix, iy, 32, 0.3 + 0.12 * Math.sin(t * 4));
  };
};

/* ── Demon Hunter ── */
// Havoc: Eye Beam – Aufladen, dann grüner Strahl vom Icon quer über die Karte
R['DH-Havoc'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter();
  return (t, dt) => {
    const { k } = cyc(t, 2.4);
    ctx.globalCompositeOperation = 'lighter';
    if (k < .45) em(40, dt, () => { const a = rnd(0, TAU), r = rnd(26, 44); P.add({ x: ix + Math.cos(a) * r, y: iy + Math.sin(a) * r, seek: [ix + 6, iy - 4], sp: 120, turn: 8, reach: 6, l: .6, s: 2.4, c: col }); });
    const on = bell(k, .45, 1.75);
    if (on > 0) {
      const sweep = Math.sin((k - .45) * 2.2) * 7, ex = w + 10, ey = h - 12 + sweep, th = 5 + on * 7 + Math.sin(t * 50) * 1.5;
      const g = ctx.createLinearGradient(ix, 0, ex, 0); g.addColorStop(0, rgba(col, .95)); g.addColorStop(1, rgba(col, .55));
      ctx.globalAlpha = on; ctx.strokeStyle = g; ctx.lineCap = 'round'; ctx.shadowColor = col; ctx.shadowBlur = 18;
      ctx.lineWidth = th * 2; ctx.beginPath(); ctx.moveTo(ix + 10, iy + 4); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.shadowBlur = 0; ctx.strokeStyle = '#f2ffe8'; ctx.lineWidth = th * .55; ctx.beginPath(); ctx.moveTo(ix + 10, iy + 4); ctx.lineTo(ex, ey); ctx.stroke();
      em(70 * on, dt, () => { const f = rnd(.15, 1), x = lerp(ix + 10, ex, f), y = lerp(iy + 4, ey, f); P.add({ x, y, vx: rnd(-30, 80), vy: rnd(-90, 90), drag: 3, l: rnd(.25, .5), s: rnd(1.2, 2), c: col, d: streak(7) }); });
      dot(ctx, col, ix + 8, iy + 4, 22, on);
    }
    P.run(ctx, dt);
  };
};
// Vengeance: Sigil of Flame – Rune leuchtet am Boden auf, dann schießen Teufelsflammen hoch
R['DH-Vengeance'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter(); let fired = -1;
  return (t, dt) => {
    const { n, k } = cyc(t, 2.3), x = w * .74, y = h * .7;
    ctx.globalCompositeOperation = 'lighter';
    const appear = ease(k / .5), fade = 1 - clamp((k - 1.3) / .6);
    dot(ctx, col, x, y, 46, appear * fade * .45); rune(ctx, x, y, 34 * appear, t * .8, col, appear * fade, 6, .4); rune(ctx, x, y, 20 * appear, -t * 1.3, '#d6ff8a', appear * fade * .7, 4, .4);
    if (k > .85 && fired !== n) { fired = n;
      for (let i = 0; i < 46; i++) { const a = rnd(0, TAU), r = rnd(0, 24); P.add({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r * .34, vx: rnd(-14, 14), vy: rnd(-150, -60), ay: 60, drag: 1.2, l: rnd(.5, .9), s: rnd(3, 6), c: pick([col, '#d6ff8a', col]) }); } }
    if (k > .85 && k < 1.4) em(50, dt, () => P.add({ x: x + rnd(-22, 22), y: y + rnd(-4, 4), vy: rnd(-80, -40), l: rnd(.4, .7), s: rnd(3, 5), c: col, grow: -.5 }));
    if (k > .85 && k < 1.2) dot(ctx, col, x, y, 50, bell(k, .85, 1.2) * .7);
    P.run(ctx, dt);
    dot(ctx, col, ix, iy, 30, .25);
  };
};
// Devourer: Seelensplitter werden aus der Karte ins Icon gezogen, Leere-Wirbel ums Icon
R['DH-Devourer'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter(); let pulse = 0;
  return (t, dt) => {
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const r = 28 + i * 7, a0 = t * (1.6 - i * .3) + i * 2;
      ctx.globalAlpha = .45 - i * .1; ctx.strokeStyle = col; ctx.lineWidth = 2 - i * .4; ctx.shadowColor = col; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.ellipse(ix, iy, r, r * .8, 0, a0, a0 + 2.2); ctx.stroke();
    }
    ctx.shadowBlur = 0;
    em(5, dt, () => { const y = rnd(10, h - 10); P.add({ x: w + 6, y, vx: -rnd(40, 80), vy: rnd(-30, 30), l: 3, s: 6, c: mix(col, '#ffffff', .25), seek: [ix, iy], sp: rnd(130, 180), turn: 1.8, reach: 14,
      tr: [], d: (ctx, p, k, al) => { p.tr.push([p.x, p.y]); if (p.tr.length > 14) p.tr.shift(); p.tr.forEach(([x, y], i) => dot(ctx, col, x, y, 3 + i * .5, al * i / 14 * .9)); dot(ctx, col, p.x, p.y, p.s * 3, al * .8); dot(ctx, '#f1e2ff', p.x, p.y, p.s * 1.6, al); },
      onReach: () => { pulse = 1; } }); });
    P.run(ctx, dt);
    pulse = Math.max(0, pulse - dt * 2.5);
    dot(ctx, col, ix, iy, 30 + pulse * 16, .3 + pulse * .5);
  };
};

/* ── Druid ── */
// Balance: Starfall – Sterne mit Schweif fallen schräg, rechts eine Sonnen-/Mondfinsternis
R['Druid-Balance'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter(), SOL = '#ffcf5a';
  return (t, dt) => {
    ctx.globalCompositeOperation = 'lighter';
    const sol = Math.sin(t * 1.3) * .5 + .5, ox = w - 30, oy = 22, c2 = mix(col, SOL, sol);
    dot(ctx, c2, ox, oy, 34, .55); ctx.globalAlpha = .95; ctx.fillStyle = mix('#efe6ff', '#fff3c4', sol); ctx.beginPath(); ctx.arc(ox, oy, 9, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#120f22'; ctx.globalAlpha = .9; ctx.beginPath(); ctx.arc(ox + lerp(-7, 7, sol), oy - 2, 8.4, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'lighter';
    em(7, dt, () => { const x = rnd(w * .2, w + 30); P.add({ x, y: -8, vx: -70, vy: 110, l: rnd(.7, 1), s: rnd(5, 8), c: pick([col, col, SOL]), r: 0, vr: 4,
      d: (ctx, p, k, al) => { ctx.globalAlpha = al * .7; ctx.strokeStyle = p.c; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + 22, p.y - 34); ctx.stroke();
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.globalAlpha = al; ctx.shadowColor = p.c; ctx.shadowBlur = 10; star4(ctx, p.s, '#ffffff'); ctx.restore();
        if (p.y > h - 6 && !p.hit) { p.hit = 1; p.dead = 1; for (let i = 0; i < 6; i++) P.add({ x: p.x, y: h - 4, vx: rnd(-60, 60), vy: rnd(-70, -20), ay: 160, l: .4, s: 2, c: p.c }); } } }); });
    P.run(ctx, dt);
    dot(ctx, col, ix, iy, 30, .3);
  };
};
// Feral: Krallenhiebe reißen drei Spuren in die Karte, die nachbluten
R['Druid-Feral'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(); const marks = []; let last = -1;
  return (t, dt) => {
    const { n, k } = cyc(t, 1.25);
    if (n !== last) { last = n; const x0 = rnd(w * .5, w * .7), tilt = rnd(-.25, .15);
      marks.push({ t0: t, pts: [0, 1, 2].map(i => ({ x: x0 + i * 13, tilt })) }); if (marks.length > 2) marks.shift(); }
    ctx.globalCompositeOperation = 'lighter';
    marks.forEach(m => { const age = t - m.t0, draw = ease(age / .14), fade = 1 - clamp((age - .5) / .8);
      m.pts.forEach((p, i) => { const x1 = p.x + 18, y1 = 6 + i * 2, x2 = p.x - 14, y2 = h - 8 - i * 3, mx = lerp(x1, x2, draw), my = lerp(y1, y2, draw);
        ctx.globalAlpha = fade; ctx.lineCap = 'round'; ctx.shadowColor = col; ctx.shadowBlur = 10;
        ctx.strokeStyle = col; ctx.lineWidth = 4.5 * (1 - age * .4); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.quadraticCurveTo((x1 + mx) / 2 + 6, (y1 + my) / 2, mx, my); ctx.stroke();
        ctx.shadowBlur = 0; ctx.strokeStyle = '#fff1d6'; ctx.lineWidth = 1.4; ctx.stroke();
        if (age > .15 && age < .9 && Math.random() < dt * 5) P.add({ x: lerp(x1, x2, rnd(.2, .9)), y: lerp(y1, y2, rnd(.2, .9)), vy: 10, ay: 90, l: .7, s: 2.2, c: '#ff3a2a', d: streak(5) }); }); });
    P.run(ctx, dt);
    dot(ctx, col, ix, iy, 30, .3 + bell(k, 0, .3) * .4);
  };
};
// Resto Druid: Efflorescence-Blüte am Boden, treibende Blätter, Lifebloom am Icon
R['Druid-Restoration'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter(), em2 = emitter();
  return (t, dt) => {
    const x = w * .7, y = h * .74, op = ease(t / .7);
    ctx.globalCompositeOperation = 'lighter';
    ctx.save(); ctx.translate(x, y); ctx.scale(1, .34); ctx.rotate(t * .5); ctx.globalAlpha = .95 * op; ctx.shadowColor = col; ctx.shadowBlur = 14;
    for (let i = 0; i < 8; i++) { ctx.rotate(TAU / 8); ctx.fillStyle = rgba(col, .75); ctx.beginPath(); ctx.ellipse(22 * op, 0, 15 * op, 6 * op, 0, 0, TAU); ctx.fill(); }
    ctx.restore(); ctx.shadowBlur = 0;
    dot(ctx, col, x, y, 50, .35 * op);
    em(18, dt, () => P.add({ x: x + rnd(-30, 30), y: y + rnd(-4, 4), vy: rnd(-46, -24), vx: rnd(-6, 6), l: rnd(.8, 1.3), s: rnd(2.6, 4.2), c: pick([col, '#e8ffd0']) }));
    em2(4, dt, () => P.add({ x: -10, y: rnd(6, h - 10), vx: rnd(60, 90), vy: rnd(-6, 6), l: 4, s: rnd(5, 7), r: rnd(0, 3), vr: rnd(-3, 3), al: .85, w0: rnd(0, 6),
      d: shape((ctx, p, k) => { p.y += Math.sin(p.a * 3 + p.w0) * .4; ctx.shadowColor = col; ctx.shadowBlur = 6; leaf(ctx, p.s, mix('#5fd85a', col, .5)); }) }));
    P.run(ctx, dt);
    const lb = .5 + .5 * Math.sin(t * 2.4);
    ctx.save(); ctx.translate(ix + 18, iy - 17); ctx.rotate(t); ctx.globalAlpha = .85;
    for (let i = 0; i < 5; i++) { ctx.rotate(TAU / 5); ctx.fillStyle = mix(col, '#ffffff', .3); ctx.beginPath(); ctx.ellipse(4 + lb * 2, 0, 4 + lb, 2, 0, 0, TAU); ctx.fill(); }
    ctx.restore();
    dot(ctx, col, ix, iy, 30, .3);
  };
};

/* ── Evoker ── */
// Augmentation: Bronzener Zeitsand fließt in einer Welle aus dem Icon, Sanduhr dreht sich
R['Evoker-Augmentation'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter();
  return (t, dt) => {
    ctx.globalCompositeOperation = 'lighter';
    em(120, dt, () => { const ph = rnd(0, TAU); P.add({ x: ix + 18, y: iy, vx: rnd(90, 140), l: rnd(1.4, 2.2), s: rnd(1.6, 2.8), c: pick([col, '#fff0c0', '#c78a3a']), ph, amp: rnd(8, 18),
      d: (ctx, p, k, al) => { const y = iy + Math.sin(p.x * .045 - t * 3 + p.ph * .3) * p.amp * Math.min(1, (p.x - ix) / 60); dot(ctx, p.c, p.x, y, p.s * 2.2, al); } }); });
    P.run(ctx, dt);
    const hx = w - 26, hy = h / 2, rot = (Math.floor(t / 1.6) + ease((t % 1.6) / .5)) * Math.PI;
    ctx.save(); ctx.translate(hx, hy); ctx.rotate(rot); ctx.globalAlpha = .9; ctx.strokeStyle = col; ctx.lineWidth = 1.8; ctx.shadowColor = col; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.moveTo(-8, -12); ctx.lineTo(8, -12); ctx.lineTo(-8, 12); ctx.lineTo(8, 12); ctx.closePath(); ctx.stroke();
    const sand = (t % 1.6) / 1.6; ctx.fillStyle = rgba(col, .8);
    ctx.beginPath(); ctx.moveTo(-6 * (1 - sand), -10 + 10 * sand); ctx.lineTo(6 * (1 - sand), -10 + 10 * sand); ctx.lineTo(0, 0); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, 12 - 10 * sand); ctx.lineTo(-6 * sand, 11); ctx.lineTo(6 * sand, 11); ctx.fill();
    ctx.restore(); ctx.shadowBlur = 0;
    dot(ctx, col, ix, iy, 32, .35 + .1 * Math.sin(t * 3));
  };
};
// Devastation: Fire Breath – Aufladen in Stufen, dann Feuerkegel aus dem Icon
R['Evoker-Devastation'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter();
  return (t, dt) => {
    const { k } = cyc(t, 2.4);
    ctx.globalCompositeOperation = 'lighter';
    if (k < .7) { for (let i = 0; i < 3; i++) { const kk = (k - i * .22) / .22; if (kk > 0 && kk < 1) { ctx.globalAlpha = 1 - kk; ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(ix, iy, 40 * (1 - kk) + 22, 0, TAU); ctx.stroke(); } }
      dot(ctx, col, ix + 12, iy, 14 + k * 20, .4 + k * .6); }
    const on = k > .7 && k < 1.7;
    if (on) em(160, dt, () => { const a = rnd(-.28, .28), sp = rnd(170, 260); P.add({ x: ix + 16, y: iy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: .8, l: rnd(.5, .8), s: rnd(4, 8), grow: 1.6,
      d: (ctx, p, k2, al) => dot(ctx, k2 < .25 ? '#fff0a0' : k2 < .5 ? '#ffb02e' : k2 < .75 ? col : '#8a1a0a', p.x, p.y, p.s * (1 + k2 * 1.6), al * (k2 > .75 ? .5 : 1)) }); });
    P.run(ctx, dt);
    dot(ctx, col, ix, iy, 30, .3 + (on ? .4 : 0));
  };
};
// Preservation: Rewind – Ziffernblatt läuft rückwärts, Teilchen spiralen ins Icon, Echos
R['Evoker-Preservation'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter(), em2 = emitter();
  return (t, dt) => {
    ctx.globalCompositeOperation = 'lighter';
    const r = 30; ctx.globalAlpha = .8; ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.shadowColor = col; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.arc(ix, iy, r, 0, TAU); ctx.stroke();
    for (let i = 0; i < 12; i++) { const a = i * TAU / 12; ctx.beginPath(); ctx.moveTo(ix + Math.cos(a) * (r - 4), iy + Math.sin(a) * (r - 4)); ctx.lineTo(ix + Math.cos(a) * r, iy + Math.sin(a) * r); ctx.stroke(); }
    const ha = -t * 3.2; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(ix, iy); ctx.lineTo(ix + Math.cos(ha) * (r + 4), iy + Math.sin(ha) * (r + 4)); ctx.stroke();
    ctx.shadowBlur = 0;
    em(26, dt, () => { const a = rnd(0, TAU), d = rnd(60, 130); P.add({ x: ix + Math.cos(a) * d, y: iy + Math.sin(a) * d * .6, l: 1.4, s: rnd(1.6, 2.8), c: pick([col, '#e6fff8', '#7cffb0']), a0: a, d0: d,
      d: (ctx, p, k, al) => { const dd = p.d0 * (1 - ease(k)), aa = p.a0 - k * 4; p.x = ix + Math.cos(aa) * dd; p.y = iy + Math.sin(aa) * dd * .6; dot(ctx, p.c, p.x, p.y, p.s * 2.2, al); } }); });
    em2(1.1, dt, () => { const x = rnd(w * .45, w - 16), y = rnd(14, h - 14); for (let i = 0; i < 14; i++) { const a = i * TAU / 14; P.add({ x, y, vx: Math.cos(a) * 50, vy: Math.sin(a) * 50, drag: 3, l: .7, s: 2.4, c: '#7cffb0' }); } P.add({ x, y, l: .6, s: 4, grow: 4, c: col, d: ring(1.6) }); });
    P.run(ctx, dt);
  };
};

/* ── Hunter ── */
// Beast Mastery: Pfotenspuren laufen über die Karte, Staub, Kill-Command-Hieb rechts
R['Hunter-BeastMastery'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(); let step = -1, last = -1;
  return (t, dt) => {
    const st = Math.floor(t / .22);
    if (st !== step) { step = st; const x = 50 + (st % 14) * ((w - 40) / 14), y = h - 12 - (st % 2) * 10;
      P.add({ x, y, l: 1.6, s: 8, r: Math.PI / 2, c: col, d: shape((ctx, p) => { ctx.shadowColor = col; ctx.shadowBlur = 8; paw(ctx, p.s, p.c); }) });
      for (let i = 0; i < 3; i++) P.add({ x: x + rnd(-4, 4), y: y + 4, vx: rnd(-14, 14), vy: rnd(-12, -4), drag: 2, l: .6, s: rnd(4, 6), grow: 1, c: '#7a6a48', al: .35 }); }
    const { n, k } = cyc(t, 2.2);
    if (n !== last && k > 1.6) { last = n;
      [0, 1, 2].forEach(i => P.add({ x: w - 40 + i * 8, y: 10, vx: -30, vy: 120, l: .3, s: 3, c: '#ffffff', d: streak(20) })); P.add({ x: w - 36, y: h * .5, l: .5, s: 4, grow: 5, c: col, d: ring(2) }); }
    ctx.globalCompositeOperation = 'lighter';
    P.run(ctx, dt);
    dot(ctx, col, ix, iy, 30, .3 + .25 * bell(k, 0, .4));
  };
};
// Marksmanship: Fadenkreuz rastet auf ein Ziel ein, Aimed Shot fliegt, Einschlag
R['Hunter-Marksmanship'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(); let last = -1;
  return (t, dt) => {
    const { n, k } = cyc(t, 2), tx = w - 34, ty = h / 2;
    ctx.globalCompositeOperation = 'lighter';
    const lock = ease(k / .8), r = lerp(30, 12, lock), rot = (1 - lock) * 2;
    ctx.save(); ctx.translate(tx, ty); ctx.rotate(rot); ctx.globalAlpha = k < 1.3 ? .95 : clamp(1 - (k - 1.3) * 3); ctx.strokeStyle = lock === 1 && k < 1.05 ? '#ffffff' : col; ctx.lineWidth = 1.6; ctx.shadowColor = col; ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
    for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); ctx.beginPath(); ctx.moveTo(r - 5, 0); ctx.lineTo(r + 6, 0); ctx.stroke(); }
    ctx.restore(); ctx.shadowBlur = 0;
    const f = clamp((k - .85) / .14);
    if (f > 0 && f < 1) { const x = lerp(ix + 20, tx, f), y = lerp(iy, ty, f);
      ctx.globalAlpha = 1; ctx.strokeStyle = '#fff4e0'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 18, y); ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(x + 5, y); ctx.lineTo(x - 2, y - 3.5); ctx.lineTo(x - 2, y + 3.5); ctx.fill();
      for (let i = 0; i < 3; i++) P.add({ x: x - 10, y: y + rnd(-2, 2), vx: rnd(-60, -20), vy: rnd(-10, 10), l: .35, s: 2, c: col }); }
    if (k >= .99 && n !== last) { last = n; for (let i = 0; i < 24; i++) { const a = rnd(0, TAU), sp = rnd(50, 170); P.add({ x: tx, y: ty, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 4, l: rnd(.3, .6), s: 1.8, c: pick([col, '#ffffff']), d: streak(6) }); }
      P.add({ x: tx, y: ty, l: .5, s: 6, grow: 4, c: '#ffffff', d: ring(2) }); }
    if (k > .99 && k < 1.3) dot(ctx, col, tx, ty, 30, bell(k, .99, 1.3));
    P.run(ctx, dt);
    dot(ctx, col, ix, iy, 30, .28);
  };
};
// Survival: Wildfire Bomb – Bombe fliegt im Bogen, Zündschnur sprüht, Explosion
R['Hunter-Survival'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(); let last = -1;
  return (t, dt) => {
    const { n, k } = cyc(t, 2), tx = w - 46, ty = h - 14, f = clamp(k / .75);
    ctx.globalCompositeOperation = 'lighter';
    if (k < .75) { const x = lerp(ix + 16, tx, f), y = lerp(iy, ty, f) - Math.sin(f * Math.PI) * 30;
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.fillStyle = '#3a2a1a'; ctx.beginPath(); ctx.arc(x, y, 6, 0, TAU); ctx.fill(); ctx.strokeStyle = '#a57a3a'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.globalCompositeOperation = 'lighter'; dot(ctx, '#ffd070', x + 4, y - 6, 6, .9);
      P.add({ x: x + 4, y: y - 6, vx: rnd(-40, 40), vy: rnd(-40, 10), l: .3, s: 1.6, c: '#ffd070' }); }
    if (k >= .75 && n !== last) { last = n;
      for (let i = 0; i < 40; i++) { const a = rnd(Math.PI, TAU), sp = rnd(40, 190); P.add({ x: tx, y: ty, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * .8, ay: 120, drag: 1.5, l: rnd(.4, .9), s: rnd(3, 6), grow: .8,
        d: (ctx, p, k2, al) => dot(ctx, k2 < .3 ? '#fff0a0' : k2 < .6 ? col : '#a8301a', p.x, p.y, p.s, al) }); }
      for (let i = 0; i < 8; i++) P.add({ x: tx + rnd(-10, 10), y: ty - 6, vx: rnd(-30, 30), vy: rnd(-40, -15), drag: 1, l: 1.2, s: 9, grow: 1.5, c: '#5a4a40', al: .4 });
      P.add({ x: tx, y: ty, l: .5, s: 8, grow: 5, flat: .5, c: col, d: ring(2.5) }); }
    if (k > .75 && k < 1.05) dot(ctx, '#ffcf70', tx, ty - 6, 50, bell(k, .75, 1.05));
    P.run(ctx, dt);
    dot(ctx, col, ix, iy, 30, .28);
  };
};

/* ── Mage ── */
// Arcane: Runenkreis ums Icon, Arcane Missiles fliegen geschwungen nach rechts
R['Mage-Arcane'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(); let last = -1;
  return (t, dt) => {
    ctx.globalCompositeOperation = 'lighter';
    rune(ctx, ix, iy, 32, t * .9, col, .75, 10);
    rune(ctx, ix, iy, 24, -t * 1.4, '#ff9cf0', .45, 6);
    const { n, k } = cyc(t, 1.9);
    if (n !== last) { last = n; const tx = w - 26, ty = rnd(16, h - 16);
      for (let i = 0; i < 5; i++) setTimeout(() => P.add({ x: ix + 18, y: iy, vx: rnd(60, 120), vy: rnd(-160, 160), l: 1.6, s: 3, c: col, seek: [tx, ty], sp: 300, turn: 3.2, reach: 8,
        tr: [], d: (ctx, p, k2, al) => { p.tr.push([p.x, p.y]); if (p.tr.length > 10) p.tr.shift(); p.tr.forEach(([x, y], j) => dot(ctx, col, x, y, 2 + j * .5, al * j / 10)); dot(ctx, '#ffffff', p.x, p.y, 6, al); },
        onReach: p => { for (let j = 0; j < 8; j++) { const a = rnd(0, TAU); P.add({ x: p.x, y: p.y, vx: Math.cos(a) * 80, vy: Math.sin(a) * 80, drag: 4, l: .4, s: 2, c: '#ff9cf0' }); } } }), i * 110); }
    P.run(ctx, dt);
    dot(ctx, col, ix, iy, 32, .3 + .15 * Math.sin(t * 5));
  };
};
// Fire: Pyroblast – Feuerball lädt am Icon, fliegt mit Flammenschweif, große Explosion
R['Mage-Fire'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter(); let last = -1;
  const fire = k => k < .2 ? '#fff4b0' : k < .45 ? '#ffc23a' : k < .7 ? col : '#9a2a0a';
  return (t, dt) => {
    const { n, k } = cyc(t, 2.1), tx = w - 30, ty = h / 2;
    ctx.globalCompositeOperation = 'lighter';
    if (k < .6) { const s = 6 + k * 16; dot(ctx, col, ix + 20, iy, s * 2.2, .9); dot(ctx, '#fff4b0', ix + 20, iy, s, 1);
      em(40, dt, () => { const a = rnd(0, TAU); P.add({ x: ix + 20 + Math.cos(a) * 30, y: iy + Math.sin(a) * 30, seek: [ix + 20, iy], sp: 120, turn: 6, reach: 6, l: .5, s: 2, c: '#ffc23a' }); }); }
    else if (k < .95) { const f = (k - .6) / .35, x = lerp(ix + 20, tx, f * f), y = ty + Math.sin(f * 6) * 2;
      dot(ctx, col, x, y, 26, 1); dot(ctx, '#fff4b0', x, y, 10, 1);
      em(140, dt, () => P.add({ x: x + rnd(-4, 4), y: y + rnd(-5, 5), vx: rnd(-90, -30), vy: rnd(-25, 25), l: rnd(.3, .6), s: rnd(3, 6), grow: 1, d: (ctx, p, k2, al) => dot(ctx, fire(k2), p.x, p.y, p.s * (1 + k2), al) })); }
    if (k >= .95 && n !== last) { last = n;
      for (let i = 0; i < 60; i++) { const a = rnd(0, TAU), sp = rnd(30, 210); P.add({ x: tx, y: ty, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 2.5, ay: 30, l: rnd(.5, 1), s: rnd(3, 7), d: (ctx, p, k2, al) => dot(ctx, fire(k2), p.x, p.y, p.s * (1 + k2 * .8), al) }); }
      P.add({ x: tx, y: ty, l: .5, s: 8, grow: 5, c: '#ffe08a', d: ring(3) }); }
    if (k > .95 && k < 1.35) dot(ctx, '#ffd070', tx, ty, 70, bell(k, .95, 1.35) * .9);
    P.run(ctx, dt);
  };
};
// Frost Mage: Frozen Orb rollt über die Karte und verschießt Eissplitter
R['Mage-Frost'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter();
  return (t, dt) => {
    const { k } = cyc(t, 3), f = clamp(k / 2.6), x = lerp(ix + 20, w + 30, f), y = iy + Math.sin(f * 7) * 4;
    ctx.globalCompositeOperation = 'lighter';
    const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .3, w / 2, h / 2, w * .7); vg.addColorStop(0, rgba(col, 0)); vg.addColorStop(1, rgba(col, .22));
    ctx.globalAlpha = 1; ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);
    if (k < 2.6) { dot(ctx, col, x, y, 28, .9); dot(ctx, '#ffffff', x, y, 9, 1);
      ctx.save(); ctx.translate(x, y); ctx.rotate(t * 5); ctx.strokeStyle = '#e8fbff'; ctx.globalAlpha = .8; ctx.lineWidth = 1.2;
      for (let i = 0; i < 6; i++) { ctx.rotate(TAU / 6); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(13, 0); ctx.moveTo(8, 0); ctx.lineTo(11, -3); ctx.moveTo(8, 0); ctx.lineTo(11, 3); ctx.stroke(); }
      ctx.restore();
      em(24, dt, () => { const a = t * 6 + rnd(-.2, .2) + Math.floor(rnd(0, 6)) * TAU / 6, sp = rnd(90, 150); P.add({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 1, l: rnd(.35, .6), s: 1.6, c: '#dff7ff', d: streak(9) }); }); }
    P.run(ctx, dt);
    dot(ctx, col, ix, iy, 30, .3);
  };
};

/* ── Monk ── */
// Brewmaster: Keg Smash – Fass fliegt, zerplatzt, Bier spritzt, Schaumblasen
R['Monk-Brewmaster'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(); let last = -1;
  return (t, dt) => {
    const { n, k } = cyc(t, 2), tx = w * .72, ty = h - 14, f = clamp(k / .7);
    ctx.globalCompositeOperation = 'source-over';
    if (k < .7) { const x = lerp(ix + 14, tx, f), y = lerp(iy, ty, f) - Math.sin(f * Math.PI) * 32;
      ctx.save(); ctx.translate(x, y); ctx.rotate(f * 8); ctx.globalAlpha = 1;
      ctx.fillStyle = '#7a4a22'; ctx.beginPath(); ctx.ellipse(0, 0, 8, 10, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#c9a060'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-8, -4); ctx.lineTo(8, -4); ctx.moveTo(-8, 4); ctx.lineTo(8, 4); ctx.stroke(); ctx.restore(); }
    if (k >= .7 && n !== last) { last = n;
      for (let i = 0; i < 40; i++) { const a = rnd(Math.PI * 1.05, Math.PI * 1.95), sp = rnd(60, 200); P.add({ x: tx, y: ty, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, ay: 380, l: rnd(.5, .9), s: rnd(2, 4), c: pick([col, '#ffd27a', '#fff5dc']) }); }
      for (let i = 0; i < 6; i++) P.add({ x: tx + rnd(-8, 8), y: ty, vx: rnd(-60, 60), vy: rnd(-80, -30), ay: 300, l: .7, s: 3, r: rnd(0, 3), vr: rnd(-10, 10), d: shape((ctx, p) => { ctx.fillStyle = '#7a4a22'; ctx.fillRect(-4, -1.5, 8, 3); }) }); }
    ctx.globalCompositeOperation = 'lighter';
    if (k > .7) { const fill = ease((k - .7) / .4) * (1 - clamp((k - 1.6) / .4)); ctx.globalAlpha = .45 * fill; ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(tx, ty + 6, 44 * fill, 7 * fill, 0, 0, TAU); ctx.fill();
      if (Math.random() < dt * 30 * fill) P.add({ x: tx + rnd(-36, 36) * fill, y: ty + 4, vy: rnd(-24, -10), l: .7, s: rnd(1.5, 3), c: '#fff5dc', d: (ctx, p, k2, al) => { ctx.globalAlpha = al; ctx.strokeStyle = '#fff5dc'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, TAU); ctx.stroke(); } }); }
    P.run(ctx, dt);
    dot(ctx, col, ix, iy, 30, .3);
  };
};
// Mistweaver: Jadeschlange gleitet als leuchtendes Band über die Karte, Heil-Nebel
R['Monk-Mistweaver'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter();
  return (t, dt) => {
    const { k } = cyc(t, 2.6), head = lerp(-20, w + 120, k / 2.6), body = 110;
    ctx.globalCompositeOperation = 'lighter';
    const yAt = x => h / 2 + Math.sin(x * .05 - t * 4) * 16 * Math.sin(clamp((x + 20) / (w + 40)) * Math.PI);
    for (let i = 0; i < body; i += 2) { const x = head - i; if (x < -10 || x > w + 10) continue; const th = (1 - i / body) * 7 + 1.5;
      dot(ctx, i % 12 < 6 ? col : mix(col, '#ffffff', .4), x, yAt(x), th * 1.6, (1 - i / body) * .9); }
    if (head > 0 && head < w + 10) { dot(ctx, '#ffffff', head, yAt(head), 8, 1); em(30, dt, () => P.add({ x: head - rnd(0, 60), y: yAt(head) + rnd(-6, 6), vx: rnd(-10, 10), vy: rnd(-16, 16), drag: 1, l: rnd(.8, 1.4), s: rnd(5, 9), grow: 1.4, c: col, al: .35 })); }
    P.run(ctx, dt);
    dot(ctx, col, ix, iy, 32, .3 + .1 * Math.sin(t * 3));
  };
};

/* ── Paladin ── */
// Retribution: Final Verdict – Hammer kracht von oben herab, Lichtsäule; Divine Storm ums Icon
R['Paladin-Retribution'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(); let last = -1;
  return (t, dt) => {
    const { n, k } = cyc(t, 2.1), tx = w * .74, ty = h - 10, f = clamp((k - .5) / .22);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) { const a = t * 5 + i * TAU / 3; ctx.globalAlpha = .55; ctx.strokeStyle = col; ctx.lineWidth = 2.4; ctx.shadowColor = col; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.arc(ix, iy, 31, a, a + 1.1); ctx.stroke(); }
    ctx.shadowBlur = 0;
    if (k > .5 && k < .72) { const y = lerp(-30, ty - 14, f * f);
      ctx.globalCompositeOperation = 'source-over'; ctx.save(); ctx.translate(tx, y); ctx.rotate(.15); ctx.shadowColor = col; ctx.shadowBlur = 16; ctx.globalAlpha = 1;
      ctx.fillStyle = '#9a6a24'; ctx.fillRect(-2.5, -26, 5, 26);
      const g = ctx.createLinearGradient(-14, 0, 14, 0); g.addColorStop(0, '#fff6c8'); g.addColorStop(.5, col); g.addColorStop(1, '#b07a1a'); ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(-14, -2, 28, 14, 3); ctx.fill();
      ctx.restore(); ctx.shadowBlur = 0; ctx.globalCompositeOperation = 'lighter'; }
    if (k >= .72 && n !== last) { last = n;
      for (let i = 0; i < 36; i++) { const a = rnd(Math.PI, TAU), sp = rnd(40, 200); P.add({ x: tx, y: ty, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * .7, drag: 2.5, l: rnd(.4, .8), s: rnd(2, 3.5), c: pick([col, '#ffffff']) }); }
      P.add({ x: tx, y: ty, l: .6, s: 10, grow: 5, flat: .3, c: col, d: ring(3) }); }
    const beam = bell(k, .7, 1.25);
    if (beam > 0) { const g = ctx.createLinearGradient(tx - 16, 0, tx + 16, 0); g.addColorStop(0, rgba(col, 0)); g.addColorStop(.5, rgba('#fff6cc', .8 * beam)); g.addColorStop(1, rgba(col, 0)); ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(tx - 16, 0, 32, h); dot(ctx, col, tx, ty, 44, beam * .8); }
    P.run(ctx, dt);
    dot(ctx, col, ix, iy, 30, .32);
  };
};

/* ── Priest ── */
// Holy Priest: Halo – goldener Ring breitet sich aus, Engelsfedern schweben herab
R['Priest-Holy'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter(); let last = -1;
  return (t, dt) => {
    const { n, k } = cyc(t, 2);
    ctx.globalCompositeOperation = 'lighter';
    if (n !== last) { last = n; for (let i = 0; i < 40; i++) { const a = i * TAU / 40; P.add({ x: ix, y: iy, vx: Math.cos(a) * 150, vy: Math.sin(a) * 150, l: 1.3, s: 2.2, c: '#fff6d8' }); } }
    const r = ease(k / 1.3) * (w * .9), a = 1 - clamp(k / 1.3);
    ctx.globalAlpha = a; ctx.strokeStyle = col; ctx.lineWidth = 6 * a + 1; ctx.shadowColor = col; ctx.shadowBlur = 18; ctx.beginPath(); ctx.arc(ix, iy, r, 0, TAU); ctx.stroke();
    ctx.shadowBlur = 0; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5 * a; ctx.stroke();
    em(2.2, dt, () => P.add({ x: rnd(w * .3, w - 10), y: -8, vy: rnd(16, 26), l: 4, s: rnd(5, 7), r: rnd(-.6, .6), w0: rnd(0, 6), al: .9,
      d: shape((ctx, p) => { p.x += Math.sin(p.a * 2.4 + p.w0) * .5; p.r = Math.sin(p.a * 2.4 + p.w0) * .5; ctx.shadowColor = col; ctx.shadowBlur = 8; feather(ctx, p.s, '#fffaf0'); }) }));
    P.run(ctx, dt);
    ctx.globalAlpha = .9; ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.shadowColor = col; ctx.shadowBlur = 10; ctx.beginPath(); ctx.ellipse(ix, iy - 25, 13, 3.5, 0, 0, TAU); ctx.stroke(); ctx.shadowBlur = 0;
    dot(ctx, col, ix, iy, 32, .35);
  };
};
// Shadow: Leere-Tentakel winden sich aus dem Boden, Schattenkugeln kreisen ums Icon
R['Priest-Shadow'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter(), tent = Array.from({ length: 5 }, (_, i) => ({ x: w * (.42 + i * .13) + rnd(-8, 8), ph: rnd(0, TAU), hgt: rnd(.5, .85), d: rnd(0, .4) }));
  return (t, dt) => {
    const vg = ctx.createLinearGradient(0, h, 0, 0); vg.addColorStop(0, rgba('#1a0530', .75)); vg.addColorStop(1, rgba('#1a0530', 0));
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = ease(t / .5); ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);
    tent.forEach(tn => { const g = ease((t - tn.d) / .7); if (!g) return; const L = h * tn.hgt * g, seg = 14;
      ctx.beginPath(); for (let i = 0; i <= seg; i++) { const f = i / seg, y = h + 4 - L * f, x = tn.x + Math.sin(t * 2.6 + tn.ph + f * 3.6) * 9 * f; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.globalAlpha = .95; ctx.lineCap = 'round'; ctx.shadowColor = col; ctx.shadowBlur = 12; ctx.strokeStyle = '#2a0a48'; ctx.lineWidth = 7; ctx.stroke();
      ctx.shadowBlur = 0; ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke(); });
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) { const a = t * 2 + i * TAU / 3; dot(ctx, col, ix + Math.cos(a) * 31, iy + Math.sin(a) * 22, 8, .9); dot(ctx, '#e8d0ff', ix + Math.cos(a) * 31, iy + Math.sin(a) * 22, 3, 1); }
    em(16, dt, () => P.add({ x: rnd(0, w), y: h + 4, vy: rnd(-40, -20), vx: rnd(-8, 8), l: 1.4, s: rnd(5, 9), grow: 1, c: col, al: .35 }));
    P.run(ctx, dt);
    dot(ctx, col, ix, iy, 32, .35);
  };
};

/* ── Rogue ── */
// Assassination: Doppelhieb mit Dolchen, dann tropft Gift von oben und spritzt
R['Rogue-Assassination'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter(); let last = -1;
  return (t, dt) => {
    const { n, k } = cyc(t, 1.6);
    ctx.globalCompositeOperation = 'lighter';
    if (n !== last) { last = n; const cx = w * .7 + rnd(-10, 10), cy = h / 2;
      [[-1, -1], [1, -1]].forEach(([sx], i) => P.add({ x: cx, y: cy, l: .35, s: 0, t0: i * .08, sx, c: '#ffffff', d: (ctx, p, kk, al) => { const f = ease(clamp((p.a - p.t0) / .12)); if (!f) return; ctx.globalAlpha = al; ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.shadowColor = col; ctx.shadowBlur = 10;
        ctx.beginPath(); ctx.moveTo(p.x - 26 * p.sx, p.y - 24); ctx.lineTo(lerp(p.x - 26 * p.sx, p.x + 26 * p.sx, f), lerp(p.y - 24, p.y + 24, f)); ctx.stroke(); ctx.shadowBlur = 0; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1; ctx.stroke(); } })); }
    em(5, dt, () => { const x = rnd(w * .3, w - 10); P.add({ x, y: -4, vy: 0, ay: rnd(160, 220), l: 1.2, s: rnd(2.5, 3.5), c: col,
      d: (ctx, p, kk, al) => { ctx.globalAlpha = al; ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 8; ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, Math.PI); ctx.lineTo(p.x, p.y - p.s * 2.6); ctx.fill(); ctx.shadowBlur = 0;
        if (p.y > h - 4) { p.dead = 1; for (let i = 0; i < 5; i++) P.add({ x: p.x, y: h - 3, vx: rnd(-40, 40), vy: rnd(-60, -20), ay: 200, l: .35, s: 1.6, c: col }); P.add({ x: p.x, y: h - 3, l: .5, s: 3, grow: 3, flat: .3, c: col, d: ring(1.2) }); } } }); });
    P.run(ctx, dt);
    dot(ctx, col, ix, iy, 30, .3);
  };
};
// Outlaw: Würfel rollen (Roll the Bones), Pistolenschuss mit Mündungsfeuer, Münzen
R['Rogue-Outlaw'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(); let last = -1, shot = -1, faces = [6, 6];
  return (t, dt) => {
    const { n, k } = cyc(t, 2.6);
    if (n !== last) { last = n; faces = [Math.ceil(rnd(0, 6)), Math.ceil(rnd(0, 6))]; }
    ctx.globalCompositeOperation = 'source-over';
    [0, 1].forEach(i => { const f = ease(clamp((k - i * .1) / 1.1)), x = lerp(w + 20, w * .58 + i * 26, f), bounce = Math.abs(Math.sin(f * Math.PI * 3)) * (1 - f) * 20, y = h - 14 - bounce;
      ctx.save(); ctx.translate(x, y); ctx.rotate((1 - f) * 9 + i); ctx.shadowColor = col; ctx.shadowBlur = f === 1 ? 12 : 4; ctx.globalAlpha = 1 - clamp((k - 2.2) / .4);
      die(ctx, 15, f < 1 ? Math.ceil(((k * 20) % 6) + .01) : faces[i]); ctx.restore(); });
    ctx.shadowBlur = 0; ctx.globalCompositeOperation = 'lighter';
    if (k > 1.3 && shot !== n) { shot = n; P.add({ x: ix + 20, y: iy - 4, vx: 900, l: .3, s: 2, c: '#fff4c0', d: streak(30) });
      for (let i = 0; i < 10; i++) { const a = rnd(-.5, .5); P.add({ x: ix + 22, y: iy - 4, vx: Math.cos(a) * 160, vy: Math.sin(a) * 160, drag: 6, l: .25, s: 2, c: '#ffcf6a' }); }
      for (let i = 0; i < 6; i++) P.add({ x: rnd(w * .5, w - 20), y: -6, vy: rnd(40, 80), ay: 160, l: 1, s: 4, r: 0, c: col, d: shape((ctx, p, kk) => coin(ctx, p.s, kk)) }); }
    if (k > 1.3 && k < 1.45) dot(ctx, '#ffd070', ix + 22, iy - 4, 20, bell(k, 1.3, 1.45));
    P.run(ctx, dt);
    dot(ctx, col, ix, iy, 30, .28);
  };
};
// Subtlety: Shuriken wirbeln durch die Karte, Schattenschritt-Rauchwolken
R['Rogue-Subtlety'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter(), em2 = emitter();
  return (t, dt) => {
    const vg = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * .7); vg.addColorStop(0, rgba('#05040c', 0)); vg.addColorStop(1, rgba('#05040c', .6));
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = ease(t / .4); ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);
    em(3.4, dt, () => { const y = rnd(10, h - 10); P.add({ x: -12, y, vx: rnd(260, 340), vy: rnd(-30, 30), l: 1.4, s: 9, r: 0, vr: 22, c: '#d8dcf0',
      d: shape((ctx, p) => { ctx.shadowColor = col; ctx.shadowBlur = 8; shuriken(ctx, p.s, '#e6e9f8'); }) }); });
    em2(1.2, dt, () => { const x = rnd(w * .45, w - 20), y = rnd(14, h - 14);
      for (let i = 0; i < 10; i++) { const a = rnd(0, TAU); P.add({ x, y, vx: Math.cos(a) * rnd(10, 40), vy: Math.sin(a) * rnd(10, 30), drag: 1.5, l: rnd(.8, 1.2), s: rnd(9, 14), grow: 1, c: '#6a52c0', al: .55 }); }
      P.add({ x, y, l: .45, s: 5, grow: 4, c: col, d: ring(2.2) }); });
    ctx.globalCompositeOperation = 'lighter';
    P.run(ctx, dt);
    dot(ctx, col, ix, iy, 30, .3);
  };
};

/* ── Shaman ── */
// Elemental: Chain Lightning springt vom Icon über drei Ziele
R['Shaman-Elemental'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(); let last = -1, targets = [];
  return (t, dt) => {
    const { n, k } = cyc(t, 1.7);
    if (n !== last) { last = n; targets = [[w * .52 + rnd(-8, 8), rnd(12, h - 12)], [w * .72 + rnd(-8, 8), rnd(12, h - 12)], [w - 18, rnd(12, h - 12)]];
      targets.forEach(([x, y], i) => setTimeout(() => { for (let j = 0; j < 10; j++) { const a = rnd(0, TAU); P.add({ x, y, vx: Math.cos(a) * 100, vy: Math.sin(a) * 100, drag: 5, l: .35, s: 1.6, c: '#ffffff', d: streak(5) }); } }, i * 90)); }
    ctx.globalCompositeOperation = 'lighter';
    const pts = [[ix + 18, iy], ...targets];
    for (let i = 0; i < 3; i++) { const on = k > i * .09 && k < .4 + i * .09; if (!on) continue; const a = 1 - clamp((k - i * .09) / .4);
      bolt(ctx, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], col, 1.8, 14, a); dot(ctx, col, pts[i + 1][0], pts[i + 1][1], 18, a); }
    ctx.shadowBlur = 0;
    if (k < .5) { const fl = ctx.createLinearGradient(0, 0, w, 0); fl.addColorStop(0, rgba(col, 0)); fl.addColorStop(1, rgba(col, .15 * (1 - k * 2))); ctx.globalAlpha = 1; ctx.fillStyle = fl; ctx.fillRect(0, 0, w, h); }
    P.run(ctx, dt);
    dot(ctx, col, ix, iy, 30, .3 + (k < .3 ? .3 : 0));
  };
};
// Enhancement: Windfury – Windwirbel ums Icon, knisternde Blitze, Stormstrike-Doppelhieb
R['Shaman-Enhancement'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter(); let last = -1;
  return (t, dt) => {
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) { const a = t * (5 + i) + i * 1.6, r = 26 + i * 5;
      ctx.globalAlpha = .85; ctx.strokeStyle = i % 2 ? col : '#eaf6ff'; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.shadowColor = col; ctx.shadowBlur = 8; ctx.beginPath(); ctx.ellipse(ix, iy, r, r * .55, -.3, a, a + 1.4); ctx.stroke(); }
    ctx.shadowBlur = 0;
    em(22, dt, () => P.add({ x: w + 8, y: rnd(6, h - 6), vx: -rnd(200, 300), vy: rnd(-20, 20), l: .9, s: 1.8, c: '#dff1ff', al: .8, d: streak(30) }));
    if (Math.random() < dt * 8) { const a = rnd(0, TAU); bolt(ctx, ix, iy, ix + Math.cos(a) * 34, iy + Math.sin(a) * 26, col, 1, 6, .9); ctx.shadowBlur = 0; }
    const { n, k } = cyc(t, 1.4);
    if (n !== last) { last = n; const cx = w * .72;
      [0, 1].forEach(i => setTimeout(() => { const y0 = 8 + i * 8; P.add({ x: cx + i * 14, y: y0, l: .3, s: 0, c: col, d: (ctx, p, kk, al) => { bolt(ctx, p.x + 16, 4, p.x - 16, h - 6, col, 1.6, 8, al); ctx.shadowBlur = 0; } }); P.add({ x: cx + i * 14, y: h / 2, l: .35, s: 4, grow: 4, c: col, d: ring(1.8) }); }, i * 120)); }
    P.run(ctx, dt);
    dot(ctx, col, ix, iy, 30, .32);
  };
};
// Resto Shaman: Healing Rain mit Wellen am Boden, Totem mit Heil-Puls
R['Shaman-Restoration'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter(); let last = -1;
  return (t, dt) => {
    ctx.globalCompositeOperation = 'lighter';
    for (let x = w * .38; x < w + 20; x += 18) dot(ctx, col, x, 2 + Math.sin(x + t * 2) * 2, 20, .22 * ease(t / .5));
    em(40, dt, () => { const x = rnd(w * .3, w + 10); P.add({ x, y: rnd(-6, 6), vx: -20, vy: rnd(200, 260), l: 1, s: 1.2, c: '#cfeaff', al: .8, d: (ctx, p, k, al) => { streak(9)(ctx, p, k, al);
      if (p.y > h - 8) { p.dead = 1; P.add({ x: p.x, y: h - 6, l: .5, s: 2, grow: 4, flat: .3, c: col, d: ring(1) }); } } }); });
    const tx = w * .9, ty = h - 8;
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.fillStyle = '#4a3a2a'; ctx.fillRect(tx - 4, ty - 26, 8, 26); ctx.fillStyle = col; ctx.fillRect(tx - 6, ty - 30, 12, 6); ctx.fillStyle = '#ffffff'; ctx.fillRect(tx - 2, ty - 20, 4, 4);
    ctx.globalCompositeOperation = 'lighter';
    const { n } = cyc(t, 1.2); if (n !== last) { last = n; P.add({ x: tx, y: ty - 26, l: 1, s: 6, grow: 8, c: col, d: ring(2) }); }
    dot(ctx, col, tx, ty - 27, 14, .6 + .3 * Math.sin(t * 5));
    P.run(ctx, dt);
    dot(ctx, col, ix, iy, 30, .3);
  };
};

/* ── Warlock ── */
// Affliction: Drain Soul – Seelenfäden fließen ins Icon, Fluch-Runen glimmen auf
R['Warlock-Affliction'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter(), em2 = emitter(), GREEN = '#8dff6a';
  return (t, dt) => {
    ctx.globalCompositeOperation = 'lighter';
    const src = [w * .82, h * .5];
    for (let s = 0; s < 3; s++) { ctx.beginPath(); for (let i = 0; i <= 30; i++) { const f = i / 30, x = lerp(src[0], ix + 14, f), y = lerp(src[1], iy, f) + Math.sin(f * 9 + t * 5 + s * 2) * 9 * Math.sin(f * Math.PI); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.globalAlpha = .55; ctx.strokeStyle = s === 1 ? GREEN : col; ctx.lineWidth = 1.6; ctx.shadowColor = col; ctx.shadowBlur = 8; ctx.stroke(); }
    ctx.shadowBlur = 0;
    em(22, dt, () => P.add({ x: src[0], y: src[1], l: 1.2, s: rnd(2, 3), c: pick([col, GREEN]), off: rnd(0, TAU), d: (ctx, p, k, al) => { const f = ease(k), x = lerp(src[0], ix + 14, f), y = lerp(src[1], iy, f) + Math.sin(f * 9 + t * 5 + p.off) * 9 * Math.sin(f * Math.PI); dot(ctx, p.c, x, y, p.s * 2, al); } }));
    dot(ctx, col, src[0], src[1], 18, .6 + .3 * Math.sin(t * 6));
    em2(1.4, dt, () => P.add({ x: rnd(w * .5, w - 14), y: rnd(12, h - 12), l: 1.4, s: rnd(8, 11), r: rnd(0, 3), vr: rnd(-1, 1), c: col, d: (ctx, p, k, al) => rune(ctx, p.x, p.y, p.s, p.r, p.c, al * .8, 5) }));
    P.run(ctx, dt);
    dot(ctx, col, ix, iy, 30, .32);
  };
};
// Demonology: Beschwörungskreis mit Teufelsfeuer, Wichtel hüpfen heraus
R['Warlock-Demonology'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter(), em2 = emitter();
  return (t, dt) => {
    const x = w * .74, y = h * .7, op = ease(t / .6);
    ctx.globalCompositeOperation = 'lighter';
    rune(ctx, x, y, 38 * op, t * .7, col, op, 5, .38);
    ctx.save(); ctx.translate(x, y); ctx.scale(1, .38); ctx.rotate(-t * .7); ctx.globalAlpha = op; ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.shadowColor = col; ctx.shadowBlur = 10;
    ctx.beginPath(); for (let i = 0; i <= 5; i++) { const a = i * 2 * TAU / 5 - Math.PI / 2; ctx.lineTo(Math.cos(a) * 28 * op, Math.sin(a) * 28 * op); } ctx.stroke(); ctx.restore(); ctx.shadowBlur = 0;
    em(40, dt, () => { const a = rnd(0, TAU); P.add({ x: x + Math.cos(a) * 38, y: y + Math.sin(a) * 14, vy: rnd(-50, -24), l: rnd(.35, .7), s: rnd(3, 5), c: pick([col, '#d6ff8a']) }); });
    em2(1.5, dt, () => { const dir = Math.random() < .5 ? -1 : 1; P.add({ x, y, vx: dir * rnd(40, 70), vy: -rnd(90, 120), ay: 300, l: 1, s: 6, c: col,
      d: (ctx, p, k, al) => { if (p.y > y && p.vy > 0) { p.vy = -p.vy * .6; } ctx.globalAlpha = al; ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#2a5a12'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 6.5, 7, 0, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.moveTo(p.x - 4, p.y - 3); ctx.lineTo(p.x - 6, p.y - 8); ctx.lineTo(p.x - 1, p.y - 4); ctx.moveTo(p.x + 4, p.y - 3); ctx.lineTo(p.x + 6, p.y - 8); ctx.lineTo(p.x + 1, p.y - 4); ctx.fill();
        ctx.globalCompositeOperation = 'lighter'; dot(ctx, '#d6ff8a', p.x - 2, p.y - 1, 2.4, al); dot(ctx, '#d6ff8a', p.x + 2, p.y - 1, 2.4, al); } }); });
    P.run(ctx, dt);
    dot(ctx, col, x, y, 40, .4 * op);
    dot(ctx, col, ix, iy, 30, .3);
  };
};
// Destruction: Chaos Bolt – Aufladen, mächtiges Geschoss mit Blitzen, gewaltige Explosion
R['Warlock-Destruction'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter(); let last = -1; const PUR = '#c060ff';
  return (t, dt) => {
    const { n, k } = cyc(t, 2.4), tx = w - 30, ty = h / 2;
    ctx.globalCompositeOperation = 'lighter';
    if (k < .7) { dot(ctx, col, ix + 18, iy, 10 + k * 24, .5 + k * .6); dot(ctx, PUR, ix + 18, iy, 6 + k * 10, .7);
      if (Math.random() < dt * 14) { const a = rnd(0, TAU); bolt(ctx, ix + 18, iy, ix + 18 + Math.cos(a) * 26, iy + Math.sin(a) * 20, col, .9, 5, .9); ctx.shadowBlur = 0; } }
    else if (k < 1.15) { const f = (k - .7) / .45, x = lerp(ix + 18, tx, f), y = ty + Math.sin(f * 10) * 3;
      dot(ctx, col, x, y, 32, 1); dot(ctx, PUR, x, y, 16, 1); dot(ctx, '#ffffff', x, y, 6, 1);
      em(90, dt, () => P.add({ x: x + rnd(-4, 4), y: y + rnd(-6, 6), vx: rnd(-80, -30), vy: rnd(-30, 30), l: rnd(.3, .6), s: rnd(3, 6), c: pick([col, PUR, '#1a3a0a']) }));
      if (Math.random() < dt * 20) { bolt(ctx, x, y, x - rnd(20, 50), y + rnd(-18, 18), PUR, 1, 6, .9); ctx.shadowBlur = 0; } }
    if (k >= 1.15 && n !== last) { last = n;
      for (let i = 0; i < 70; i++) { const a = rnd(0, TAU), sp = rnd(30, 240); P.add({ x: tx, y: ty, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 2.5, l: rnd(.5, 1), s: rnd(3, 7), c: pick([col, col, PUR, '#ffffff']) }); }
      P.add({ x: tx, y: ty, l: .6, s: 10, grow: 6, c: col, d: ring(3) }); P.add({ x: tx, y: ty, l: .5, s: 8, grow: 4, c: PUR, d: ring(2) }); }
    if (k > 1.15 && k < 1.6) dot(ctx, col, tx, ty, 80, bell(k, 1.15, 1.6) * .9);
    P.run(ctx, dt);
  };
};

/* ── Warrior ── */
// Prot Warrior: Schildwall – großer Schild baut sich auf, Geschosse prallen funkensprühend ab
R['Warrior-Protection'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter();
  return (t, dt) => {
    const sx = w * .72, sy = h / 2, up = ease(t / .4);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = .5 * up; ctx.strokeStyle = col; ctx.lineWidth = 1.5;
    for (let i = 0; i < 2; i++) { const r = 30 + ((t * 30 + i * 18) % 36); ctx.globalAlpha = .45 * up * (1 - (r - 30) / 36); ctx.beginPath(); ctx.arc(sx, sy, r, -1, 1); ctx.stroke(); }
    ctx.globalCompositeOperation = 'source-over';
    ctx.save(); ctx.translate(sx, sy); ctx.scale(up, up); ctx.shadowColor = col; ctx.shadowBlur = 16; ctx.globalAlpha = 1; heater(ctx, 24, col);
    ctx.shadowBlur = 0; ctx.save(); ctx.clip(); const shx = ((t * 1.1) % 1.8) * 70 - 50; ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.beginPath(); ctx.moveTo(shx, -30); ctx.lineTo(shx + 10, -30); ctx.lineTo(shx - 10, 30); ctx.lineTo(shx - 20, 30); ctx.fill(); ctx.restore(); ctx.restore();
    ctx.globalCompositeOperation = 'lighter';
    em(2.2, dt, () => { const y = rnd(10, h - 10); P.add({ x: w + 10, y, vx: -260, vy: (sy - y) * .6, l: 1, s: 2.4, c: '#ff8a5a', d: (ctx, p, k, al) => { streak(14)(ctx, p, k, al);
      if (p.x < sx + 22) { p.dead = 1; for (let i = 0; i < 12; i++) { const a = rnd(-1.2, 1.2); P.add({ x: p.x, y: p.y, vx: Math.cos(a) * rnd(80, 180), vy: Math.sin(a) * rnd(80, 180), drag: 4, ay: 120, l: .45, s: 1.8, c: pick(['#ffe0a0', '#ffffff', col]), d: streak(6) }); } P.add({ x: sx + 18, y: p.y, l: .3, s: 16, c: '#ffffff', d: (ctx, q, kk, aa) => dot(ctx, col, q.x, q.y, q.s, aa) }); } } }); });
    P.run(ctx, dt);
    dot(ctx, col, ix, iy, 30, .3);
  };
};

/* ── Neu gestaltet (Runde 2) ── */
// Guardian: Gebrüll – Schallwellen rollen über die Karte, Thrash-Krallen kreisen ums Icon, Staub
R['Druid-Guardian'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter(); let last = -1, shake = 0;
  return (t, dt) => {
    const { n, k } = cyc(t, 1.8);
    if (n !== last) { last = n; shake = 1;
      for (let i = 0; i < 3; i++) P.add({ x: ix + 10, y: iy, l: 1.1, t0: i * .12, c: col, d: (ctx, p, kk, al) => {
        const f = clamp((p.a - p.t0) / .9); if (!f) return; const r = 20 + f * (w * .85), a = (1 - f) * .9;
        ctx.globalAlpha = a; ctx.strokeStyle = col; ctx.lineWidth = 4 * (1 - f) + 1.5; ctx.shadowColor = col; ctx.shadowBlur = 14;
        ctx.beginPath(); ctx.arc(p.x, p.y, r, -.75, .75); ctx.stroke(); ctx.shadowBlur = 0; } });
      for (let i = 0; i < 14; i++) P.add({ x: rnd(ix + 30, w), y: h - 4, vx: rnd(10, 60), vy: rnd(-40, -10), drag: 1.5, l: rnd(.8, 1.2), s: rnd(6, 10), grow: 1.2, c: '#8a6a48', al: .45 }); }
    shake = Math.max(0, shake - dt * 4);
    ctx.save(); ctx.translate(rnd(-1, 1) * shake * 2, 0);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) { const a = -t * 3.2 + i * TAU / 3;
      for (let j = 0; j < 3; j++) { const r = 28 + j * 3.5; ctx.globalAlpha = .85; ctx.strokeStyle = j === 1 ? '#fff0d8' : col; ctx.lineWidth = j === 1 ? 1.2 : 2.4; ctx.lineCap = 'round';
        ctx.shadowColor = col; ctx.shadowBlur = 8; ctx.beginPath(); ctx.arc(ix, iy, r, a + j * .06, a + .7 + j * .06); ctx.stroke(); } }
    ctx.shadowBlur = 0;
    P.run(ctx, dt);
    ctx.restore();
    em(6, dt, () => P.add({ x: ix + rnd(-26, 26), y: iy + rnd(-20, 20), vx: rnd(-40, 40), vy: rnd(-40, 40), drag: 3, l: .5, s: 2, c: '#ffd8a8' }));
    dot(ctx, col, ix, iy, 34 + bell(k, 0, .35) * 14, .35 + bell(k, 0, .35) * .45);
  };
};

// Windwalker: Storm, Earth and Fire – drei Geister kreisen um ein Ziel und schlagen gemeinsam zu
R['Monk-Windwalker'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter(); let last = -1;
  const SP = [['#ff6a2a', 0], ['#7dc8ff', TAU / 3], ['#d9b070', TAU * 2 / 3]];
  return (t, dt) => {
    const { n, k } = cyc(t, 2.2), tx = w * .74, ty = h / 2;
    ctx.globalCompositeOperation = 'lighter';
    const orbit = k < 1.1, strike = k >= 1.1 && k < 1.35;
    SP.forEach(([c, off], i) => {
      let x, y;
      if (orbit) { const r = lerp(46, 22, ease(k / 1.1)), a = t * 5 + off; x = tx + Math.cos(a) * r * 1.3; y = ty + Math.sin(a) * r * .6; }
      else if (strike) { const f = ease((k - 1.1) / .25), a = 5 * 1.1 + off; x = lerp(tx + Math.cos(a) * 28, tx, f); y = lerp(ty + Math.sin(a) * 13, ty, f); }
      else return;
      em(40, dt / 3, () => P.add({ x, y, l: .35, s: 4, c, grow: -.6 }));
      dot(ctx, c, x, y, 24, 1); dot(ctx, '#ffffff', x, y, 7, 1);
    });
    if (k >= 1.35 && n !== last) { last = n;
      P.add({ x: tx, y: ty, l: .5, s: 6, grow: 5, c: col, d: ring(3) });
      SP.forEach(([c]) => { for (let i = 0; i < 12; i++) { const a = rnd(0, TAU), sp = rnd(60, 180); P.add({ x: tx, y: ty, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 4, l: rnd(.3, .6), s: 2, c, d: streak(7) }); } }); }
    if (k > 1.35 && k < 1.7) dot(ctx, col, tx, ty, 46, bell(k, 1.35, 1.7));
    em(10, dt, () => P.add({ x: w + 8, y: rnd(6, h - 6), vx: -rnd(240, 320), l: .8, s: 1.4, c: '#e8fff2', al: .6, d: streak(28) }));
    P.run(ctx, dt);
    dot(ctx, col, ix, iy, 32, .35 + .1 * Math.sin(t * 5));
  };
};

// Holy Pala: Light of Dawn – goldene Lichtwelle fächert sich vom Icon nach rechts auf, Leuchtfeuer über einem Verbündeten
R['Paladin-Holy'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter(); let last = -1;
  return (t, dt) => {
    const { n, k } = cyc(t, 2.2);
    ctx.globalCompositeOperation = 'lighter';
    if (n !== last) { last = n; for (let i = 0; i < 26; i++) { const a = rnd(-.7, .7), sp = rnd(110, 190); P.add({ x: ix + 16, y: iy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 1.2, l: rnd(.6, .9), s: rnd(2, 3), c: pick([col, '#ffffff']) }); } }
    const f = clamp(k / 1.3), r = 24 + (1 - Math.pow(1 - f, 2)) * (w - ix + 10), a = Math.min(1, k * 6) * (1 - f);
    if (a > 0) {
      const g = ctx.createRadialGradient(ix, iy, Math.max(1, r - 44), ix, iy, r); g.addColorStop(0, rgba(col, 0)); g.addColorStop(.7, rgba(col, .7 * a)); g.addColorStop(.92, rgba('#fff6d0', .9 * a)); g.addColorStop(1, rgba('#ffffff', 0));
      ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(ix, iy); ctx.arc(ix, iy, r, -.75, .75); ctx.closePath(); ctx.fill();
      ctx.shadowColor = col; ctx.shadowBlur = 14; ctx.strokeStyle = rgba('#fffbe8', a); ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(ix, iy, r - 3, -.7, .7); ctx.stroke(); ctx.shadowBlur = 0; }
    const bx = w - 26, by = h * .62;
    const bg = ctx.createLinearGradient(bx - 10, 0, bx + 10, 0); bg.addColorStop(0, rgba(col, 0)); bg.addColorStop(.5, rgba(col, .5 + .2 * Math.sin(t * 4))); bg.addColorStop(1, rgba(col, 0));
    ctx.globalAlpha = ease(t / .5); ctx.fillStyle = bg; ctx.fillRect(bx - 10, 0, 20, by);
    dot(ctx, col, bx, by, 16, .9); dot(ctx, '#ffffff', bx, by, 5, 1);
    em(8, dt, () => P.add({ x: bx + rnd(-6, 6), y: by, vy: rnd(-50, -30), l: .9, s: 1.8, c: '#fff6d0' }));
    P.run(ctx, dt);
    dot(ctx, col, ix, iy, 34, .4 + bell(k, 0, .3) * .4);
  };
};

// Prot Pala: Blessed Hammer – drei Hämmer kreisen spiralförmig nach außen, Weihe glüht am Boden
R['Paladin-Protection'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter();
  const hammer = (ctx, s) => { ctx.fillStyle = '#9a6a24'; ctx.fillRect(-1.5, -2, 3, s * 1.4);
    const g = ctx.createLinearGradient(-s, -s, s, 0); g.addColorStop(0, '#fff6c8'); g.addColorStop(.5, col); g.addColorStop(1, '#a8701a');
    ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(-s, -s * .9, s * 2, s * .9, 2); ctx.fill(); };
  return (t, dt) => {
    ctx.globalCompositeOperation = 'lighter';
    const up = ease(t / .5), cy = h - 10;
    const cg = ctx.createRadialGradient(w * .62, cy, 4, w * .62, cy, w * .5); cg.addColorStop(0, rgba(col, .55 * up)); cg.addColorStop(1, rgba(col, 0));
    ctx.globalAlpha = 1; ctx.fillStyle = cg; ctx.beginPath(); ctx.ellipse(w * .62, cy, w * .5, 16, 0, 0, TAU); ctx.fill();
    for (let i = 0; i < 5; i++) { const x = w * (.3 + i * .15), g = .5 + .5 * Math.sin(t * 3 + i); ctx.globalAlpha = .6 * up * g; ctx.strokeStyle = '#fff3c0'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(x - 4, cy); ctx.lineTo(x, cy - 5); ctx.lineTo(x + 4, cy); ctx.moveTo(x, cy - 5); ctx.lineTo(x, cy + 2); ctx.stroke(); }
    for (let i = 0; i < 3; i++) { const life = ((t + i * .8) % 2.4) / 2.4, a = life * 8 + i * TAU / 3, r = 30 + life * (w * .4);
      const x = ix + 40 + life * (w * .3) + Math.cos(a) * r * .55, y = iy + Math.sin(a) * Math.min(r * .5, h * .38), al = Math.min(1, life * 6) * (1 - life);
      em(30, dt / 3, () => P.add({ x, y, l: .4, s: 5, c: col, grow: -.6, al: al }));
      ctx.save(); ctx.translate(x, y); ctx.rotate(t * 12 + i); ctx.globalAlpha = al; ctx.globalCompositeOperation = 'source-over'; ctx.shadowColor = col; ctx.shadowBlur = 16; hammer(ctx, 9); ctx.restore();
      ctx.globalCompositeOperation = 'lighter'; ctx.shadowBlur = 0; }
    P.run(ctx, dt);
    dot(ctx, col, ix, iy, 34, .4 + .1 * Math.sin(t * 3));
  };
};

// Discipline: Power Word: Barrier – leuchtende Kuppel mit Wabenmuster baut sich auf, Lichtpunkte steigen darin auf
R['Priest-Discipline'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter();
  return (t, dt) => {
    const cx = w * .8, cy = h + 6, R0 = Math.min(w * .22, h * .95), up = ease(t / .7), r = R0 * up;
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(cx, cy, r * .5, cx, cy, r); g.addColorStop(0, rgba(col, .05)); g.addColorStop(.85, rgba(col, .35)); g.addColorStop(1, rgba('#ffffff', .6));
    ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI, TAU); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI, TAU); ctx.clip();
    ctx.strokeStyle = rgba(col, .4); ctx.lineWidth = 1;
    for (let y = -6; y < 1; y++) for (let x = -7; x < 8; x++) { const hx = cx + x * 13 + (y % 2 ? 6.5 : 0), hy = cy + y * 11, d = Math.hypot(hx - cx, hy - cy) / r;
      ctx.globalAlpha = (.35 + .4 * Math.sin(t * 3 - d * 6)) * up; ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + Math.PI / 6; ctx.lineTo(hx + Math.cos(a) * 6.5, hy + Math.sin(a) * 6.5); } ctx.closePath(); ctx.stroke(); }
    const sh = ((t * .6) % 1.4) - .2; ctx.globalAlpha = .4; ctx.fillStyle = '#ffffff'; ctx.fillRect(cx - r + sh * 2 * r, cy - r, 6, r); ctx.restore();
    ctx.globalAlpha = .9 * up; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.shadowColor = col; ctx.shadowBlur = 14; ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI, TAU); ctx.stroke(); ctx.shadowBlur = 0;
    em(14, dt, () => { const a = rnd(Math.PI * 1.1, Math.PI * 1.9), rr = rnd(0, r * .9); P.add({ x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr * .5, vy: rnd(-30, -16), l: 1, s: rnd(1.6, 2.6), c: pick([col, '#ffffff']) }); });
    P.run(ctx, dt);
    ctx.globalAlpha = .8; ctx.strokeStyle = col; ctx.lineWidth = 1.4; ctx.setLineDash([3, 4]); ctx.lineDashOffset = -t * 20; ctx.beginPath(); ctx.moveTo(ix + 22, iy); ctx.quadraticCurveTo((ix + cx) / 2, iy - 18, cx - r * .6, cy - r * .7); ctx.stroke(); ctx.setLineDash([]);
    dot(ctx, col, ix, iy, 34, .4 + .1 * Math.sin(t * 3));
  };
};

// Arms: Bladestorm – Klingenwirbel zieht über die Karte, Funken und Staub fliegen
R['Warrior-Arms'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(), em = emitter(), em2 = emitter();
  return (t, dt) => {
    const { k } = cyc(t, 3), f = clamp(k / 2.6), x = lerp(ix + 10, w + 40, f), y = h / 2 + Math.sin(f * 9) * 5;
    ctx.globalCompositeOperation = 'lighter';
    if (k < 2.6) {
      const rot = t * 18;
      for (let i = 0; i < 2; i++) { const a = rot + i * Math.PI;
        for (let j = 0; j < 6; j++) { const aa = a - j * .14; ctx.globalAlpha = (1 - j / 6) * .8; ctx.strokeStyle = j ? col : '#ffffff'; ctx.lineWidth = j ? 3 : 2; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(x + Math.cos(aa) * 6, y + Math.sin(aa) * 4); ctx.lineTo(x + Math.cos(aa) * 30, y + Math.sin(aa) * 18); ctx.stroke(); } }
      ctx.globalAlpha = .5; ctx.strokeStyle = '#ffe8c8'; ctx.lineWidth = 1.2;
      for (let i = 0; i < 3; i++) { const a = -t * 9 + i * 2; ctx.beginPath(); ctx.ellipse(x, y, 34 - i * 6, 20 - i * 3, 0, a, a + 2); ctx.stroke(); }
      dot(ctx, col, x, y, 34, .45);
      em(40, dt, () => { const a = rnd(0, TAU); P.add({ x: x + Math.cos(a) * 26, y: y + Math.sin(a) * 15, vx: Math.cos(a + 1.5) * 160, vy: Math.sin(a + 1.5) * 100, drag: 3, l: .35, s: 1.6, c: pick(['#ffe0a0', '#ffffff', col]), d: streak(6) }); });
      em2(14, dt, () => P.add({ x: x + rnd(-20, 20), y: h - 3, vx: rnd(-40, 20), vy: rnd(-30, -10), drag: 2, l: .7, s: rnd(6, 9), grow: 1.2, c: '#7a6a58', al: .4 })); }
    P.run(ctx, dt);
    dot(ctx, col, ix, iy, 30, .3);
  };
};

// Fury: Rampage mit zwei Äxten – Äxte schlagen abwechselnd von links und rechts ein, Funken und Blut
R['Warrior-Fury'] = ({ ctx, w, h, ix, iy, col }) => {
  const P = pool(); let hitN = -1;
  const axe = (ctx) => { ctx.fillStyle = '#5a3a1a'; ctx.fillRect(-2, -4, 4, 34);
    const g = ctx.createLinearGradient(-14, -6, 4, -6); g.addColorStop(0, '#f4f6ff'); g.addColorStop(1, '#8a92a8'); ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(2, -4); ctx.quadraticCurveTo(-16, -14, -16, 4); ctx.quadraticCurveTo(-10, 4, 2, 10); ctx.closePath(); ctx.fill();
    ctx.fillStyle = col; ctx.fillRect(-2, 20, 4, 3); };
  return (t, dt) => {
    const { k } = cyc(t, 1.6), hn = Math.floor(k / .22), tx = w * .76, ty = h * .55;
    ctx.globalCompositeOperation = 'lighter';
    if (k < .88) { const side = hn % 2 ? 1 : -1, sk = (k % .22) / .22, sw = ease(clamp(sk / .55));
      ctx.save(); ctx.globalCompositeOperation = 'source-over'; ctx.translate(tx + side * 26, ty + 26); ctx.scale(-side, 1); ctx.rotate(lerp(-1.6, .35, sw)); ctx.globalAlpha = 1 - clamp((sk - .7) / .3);
      ctx.shadowColor = col; ctx.shadowBlur = 12; ctx.translate(0, -34); ctx.scale(1.45, 1.45); axe(ctx); ctx.restore(); ctx.shadowBlur = 0;
      if (hn !== hitN && sk > .5) { hitN = hn;
        for (let i = 0; i < 12; i++) { const a = rnd(-Math.PI, 0), sp = rnd(70, 170); P.add({ x: tx, y: ty, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 3, l: .35, s: 1.8, c: '#ffe0a0', d: streak(6) }); }
        for (let i = 0; i < 8; i++) P.add({ x: tx, y: ty, vx: rnd(-90, 90), vy: rnd(-120, -30), ay: 300, l: .6, s: rnd(2, 3), c: '#d4142a' });
        P.add({ x: tx, y: ty, l: .3, s: 5, grow: 4, c: col, d: ring(2.5) }); } }
    if (k >= .88) hitN = -1;
    P.run(ctx, dt);
    const beat = Math.pow(Math.abs(Math.sin(t * 3.4)), 8);
    dot(ctx, col, ix, iy, 34 + beat * 10, .4 + beat * .4);
  };
};

// Fallback: sanftes Leuchten ums Icon
R.glow = ({ ctx, ix, iy, col }) => t => { ctx.globalCompositeOperation = 'lighter'; dot(ctx, col, ix, iy, 34, .35 + .15 * Math.sin(t * 3)); };

/** Direkt hinter Name und Spec abdunkeln (weiche Kanten), damit der Text immer lesbar bleibt */
function textGuard(ctx, rects) {
  ctx.globalCompositeOperation = 'destination-out'; ctx.globalAlpha = 1; ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(0,0,0,.15)';
  rects.forEach(([x, y, w, h]) => { for (let i = 0; i < 4; i++) { const d = i * 2.5; ctx.fillRect(x - 8 + d, y - 4 + d, w + 16 - d * 2, h + 8 - d * 2); } });
}

export function attachFx(card) {
  const type = card.dataset.fx;
  if (!R[type] || card.dataset.fxBound) return;
  card.dataset.fxBound = '1';
  let raf = 0, cv = null, stop = null;
  card.addEventListener('mouseenter', () => {
    if (reduce()) return;
    stop?.(true);
    const layer = card.querySelector('.fx'); if (!layer) return;
    const r = card.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    cv = document.createElement('canvas'); cv.className = 'fx-canvas';
    cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
    layer.appendChild(cv);
    const ctx = cv.getContext('2d'); ctx.scale(dpr, dpr);
    const icon = card.querySelector('.class-icon')?.getBoundingClientRect();
    const ix = icon ? icon.left - r.left + icon.width / 2 : 41, iy = icon ? icon.top - r.top + icon.height / 2 : r.height / 2;
    // Textzeilen (Name, Spec) – dahinter wird abgedunkelt
    const rects = [...card.querySelectorAll('.player-name, .player-spec')].map(el => { const rg = document.createRange(); rg.selectNodeContents(el); const b = rg.getBoundingClientRect(); return [b.left - r.left, b.top - r.top, b.width, b.height]; });
    const tx1 = Math.max(0, ...rects.map(([x, , w]) => x + w));
    const color = getComputedStyle(card).getPropertyValue('--fx').trim() || '#b07cff';
    const frame = R[type]({ ctx, w: r.width, h: r.height, ix, iy, col: color, tx: tx1 });
    let t0 = performance.now(), last = t0, fading = 0;
    const loop = now => {
      const dt = Math.min(0.05, (now - last) / 1000); last = Math.max(last, now);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.shadowBlur = 0; ctx.setLineDash([]);
      ctx.clearRect(0, 0, r.width, r.height);
      ctx.save(); frame(Math.max(0, (now - t0) / 1000), Math.max(0, dt)); ctx.restore();
      textGuard(ctx, rects);
      if (fading) { cv.style.opacity = String(Math.max(0, 1 - (now - fading) / 300)); if (now - fading > 300) return stop(true); }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const mine = cv;
    stop = (now) => { if (now || !mine.isConnected) { cancelAnimationFrame(raf); mine.remove(); stop = null; } else fading = performance.now(); };
  });
  card.addEventListener('mouseleave', () => stop?.(false));
}
