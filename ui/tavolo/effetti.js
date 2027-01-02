// The effects drawn over the table: sparks, rings, flying spirits, on one canvas that covers the screen. Positions are in
// pixels of the page. The canvas stops drawing when there is nothing left to show, so at rest it costs nothing.
// Only looks here (never the game), so Math.random would be harmless: a small generator is used anyway, as in the engine.
import { next } from '../../src/rng.js';
let seme = 7; const caso = (a = 0, b = 1) => { const r = next(seme); seme = r.seed; return a + r.value * (b - a); };

export const COLORI = { Grass: ['#b6ff8a', '#3fae49'], Fire: ['#ffe08a', '#ff5a1f'], Water: ['#b8ecff', '#2a8cff'], Lightning: ['#fff6a8', '#ffc400'], Psychic: ['#ffc1f6', '#b13cff'],
  Fighting: ['#ffd1a1', '#c4562a'], Darkness: ['#9ad7e8', '#27415e'], Metal: ['#f4f8ff', '#8fa0b5'], Dragon: ['#ffe9a3', '#8a5cff'], Colorless: ['#ffffff', '#b9c0cf'],
  ghiaccio: ['#f2fdff', '#6fd6f5'], veleno: ['#e3a8ff', '#8e2fd0'] };   // not types: the attacks that freeze or poison

export function creaEffetti(canvas) {
  const cx = canvas.getContext('2d'); let vivi = [], gira = false, prima = 0, dpr = 1, vel = 1;
  const misura = () => { dpr = Math.min(2, devicePixelRatio || 1); canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr; };
  misura(); addEventListener('resize', misura);
  // a soft dot for each colour, drawn once: much cheaper than a gradient or a shadow for every spark
  const punti = new Map();
  const punto = c => { if (punti.has(c)) return punti.get(c);
    const k = document.createElement('canvas'); k.width = k.height = 64; const x = k.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, '#fff'); g.addColorStop(.22, c); g.addColorStop(.5, c + '66'); g.addColorStop(1, c + '00'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); punti.set(c, k); return k; };
  const disegna = (c, x, y, r, a) => { cx.globalAlpha = Math.max(0, Math.min(1, a)); cx.drawImage(punto(c), x - r, y - r, 2 * r, 2 * r); };
  function giro(t) {
    const dt = Math.min(.05, (t - prima) / 1000) * vel; prima = t;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, innerWidth, innerHeight); cx.globalCompositeOperation = 'lighter';
    vivi = vivi.filter(v => (v.t += dt) < v.vita); for (const v of vivi) if (v.t >= 0) v.passo(v, v.t / v.vita, dt);
    cx.globalAlpha = 1; if (vivi.length) requestAnimationFrame(giro); else { cx.clearRect(0, 0, innerWidth, innerHeight); gira = false; }
  }
  const metti = v => { vivi.push({ t: 0, ...v }); if (!gira) { gira = true; prima = performance.now(); requestAnimationFrame(giro); } };

  function scintilla(x, y, c, { v = 300, ang = caso(0, 6.283), r = caso(3, 9), vita = caso(.35, .9), peso = 260, freno = 2.2 } = {}) {
    metti({ x, y, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, vita, passo(s, k, dt) {
      const f = Math.exp(-freno * dt); s.vx *= f; s.vy = s.vy * f + peso * dt; s.x += s.vx * dt; s.y += s.vy * dt; disegna(c, s.x, s.y, r * (1 - k * .6), 1 - k * k); } });
  }
  const anello = (x, y, c, raggio, vita = .5) => metti({ vita, passo(s, k) { const e = 1 - (1 - k) ** 3; cx.globalAlpha = 1 - k; cx.strokeStyle = c; cx.lineWidth = 14 * (1 - k) + 1; cx.beginPath(); cx.arc(x, y, raggio * e, 0, 7); cx.stroke(); } });
  const lampo = (x, y, c, raggio, vita = .32) => metti({ vita, passo(s, k) { disegna(c, x, y, raggio * (.6 + k * .7), (1 - k) * .95); } });

  return {
    pennello: { cx, metti, scintilla, anello, lampo, caso, punto: disegna },   // for colpi.js
    velocita(k) { vel = k; },
    scoppio(x, y, colori, forza = 1) {
      lampo(x, y, colori[0], 150 * forza); anello(x, y, colori[1], 170 * forza); anello(x, y, colori[0], 110 * forza, .38);
      for (let i = 0; i < 70 * forza; i++) scintilla(x, y, colori[i % colori.length], { v: caso(80, 720) * forza });
    },
    luccichio(rett, colori, n = 26) { for (let i = 0; i < n; i++) scintilla(caso(rett.left, rett.right), caso(rett.top, rett.bottom), colori[i % colori.length], { v: caso(10, 60), ang: -1.57 + caso(-.5, .5), peso: -50, vita: caso(.5, 1.2), r: caso(2, 6) }); },
    // energy that gathers around a card before the blow
    carica(x, y, raggio, colori, sec = .6) { for (let i = 0; i < 60; i++) { const a = caso(0, 6.283), d = raggio * caso(.9, 1.9), c = colori[i % colori.length], r = caso(3, 8);
      metti({ t: -caso(0, sec * .6), vita: sec * .45, passo(s, k) { const e = k * k, q = d * (1 - e), b = a + e * 1.6; disegna(c, x + Math.cos(b) * q, y + Math.sin(b) * q, r, .2 + k); } }); } },
    // a spirit that flies from a point to another along a curve, leaving a trail; resolves when it arrives
    spirito(da, a, colori, sec = .6) { return new Promise(fatto => {
      const mx = (da.x + a.x) / 2 + caso(-150, 150), my = Math.min(da.y, a.y) - caso(20, 130);
      metti({ vita: sec, passo(s, k) { const q = 1 - k, x = q * q * da.x + 2 * q * k * mx + k * k * a.x, y = q * q * da.y + 2 * q * k * my + k * k * a.y;
        disegna(colori[1], x, y, 30, .9); disegna(colori[0], x, y, 14, 1); for (let i = 0; i < 2; i++) scintilla(x, y, colori[1], { v: caso(5, 50), vita: caso(.2, .5), r: caso(3, 9), peso: 0 }); } });
      setTimeout(fatto, sec * 1000 / vel); }); },
    // a card that turns to dust, from the bottom up
    polvere(rett, colori) { for (let i = 0; i < 190; i++) { const h = caso(); const c = colori[i % colori.length], x = caso(rett.left, rett.right), y = rett.bottom - h * rett.height, v = caso(20, 130), b = caso(-.9, .9), r = caso(2, 7);
      metti({ t: -h * .55, vita: caso(.5, 1.1), x, y, passo(s, k, dt) { s.y -= v * dt; s.x += Math.sin(k * 6 + b * 5) * 40 * dt; disegna(c, s.x, s.y, r * (1 - k * .5), 1 - k); } }); } },
  };
}
