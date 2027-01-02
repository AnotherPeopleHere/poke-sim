// The stadium: a turf pitch, LED boards, two tiers of stands with the crowd, two big screens, floodlights. An original drawing
// in the mood of the gyms of Galar: no picture or logo of the games.
import { next } from '../../src/rng.js';
import { mescola, punto as orloDi, BORDO } from '../campo.js';

// led: the two colours of the boards; folla: the colours of the crowd; cielo: behind the stands
const TEMI = {
  erba: { nome: 'Erba', led: ['#2fd06b', '#f5ffe8'], folla: ['#7ee08a', '#e9f7c9', '#2f9d57', '#ffe27a'], cielo: '#123d3a' },
  acqua: { nome: 'Acqua', led: ['#1f9bff', '#eafaff'], folla: ['#7cc8ff', '#e6f6ff', '#2c6fd1', '#ffd98a'], cielo: '#0f2f5c' },
  fuoco: { nome: 'Fuoco', led: ['#ff5226', '#fff0c9'], folla: ['#ff9a62', '#ffe9c4', '#d8412a', '#ffd23f'], cielo: '#4a1b2a' },
  folletto: { nome: 'Folletto', led: ['#ff5fb4', '#fff2fb'], folla: ['#ff9fd6', '#fff0fa', '#c65ad0', '#9fd8ff'], cielo: '#43205c' },
  finale: { nome: 'Finale', led: ['#e8174b', '#ffffff'], folla: ['#ff7f97', '#f4f0ff', '#5b6ee0', '#ffd45e'], cielo: '#2a1b52' },
};

let posti = [], giro = [], pronta = null;
const G = (da, a, n) => Array.from({ length: n }, (_, i) => da + (a - da) * i / (n - 1));
// the seats are chosen once for each screen
function prepara(m) {
  if (pronta === m) return; pronta = m; const h = m.h, punto = (t, d) => orloDi(m, t, d);
  // equal steps along the edge, not equal angles: the seats are as close at the corners as on the straight sides
  const P = [], N = 2400; let L = 0, q = punto(0, h); const lung = [0];
  for (let i = 1; i <= N; i++) { const r = punto(i / N * 2 * Math.PI, h); L += Math.hypot(r[0] - q[0], r[1] - q[1]); lung.push(L); q = r; }
  for (let i = 0, j = 0; i < 168; i++) { const z = L * i / 168; while (lung[j] < z) j++; P.push(j / N * 2 * Math.PI); } giro = P;
  let seme = 11; const caso = () => { const r = next(seme); seme = r.seed; return r.value; };
  posti = []; const passo = Math.max(7, h * .075);
  const file = [...G(.2, 1.3, 11).map(d => [d, .3 + (d - .2) * .62]), ...G(1.62, 3.0, 12).map(d => [d, 1.32 + (d - 1.62) * .9])];
  for (const [d, z] of file) for (let s = 0, j = 0; s < L * (1 + d * .1); s += passo) { const u = s / (1 + d * .1); while (lung[j] < u && j < N) j++;
    const sett = u / L * 28 % 1; if (sett < .07 || caso() < .05) continue;   // the stairs between the sectors, a few empty seats
    const [x, y] = punto(j / N * 2 * Math.PI, d * h); posti.push({ x: x + (caso() - .5) * 2, y, z: z * h + caso() * 2.5, c: Math.floor(caso() ** 1.25 * 4), l: caso() }); }
}

function disegna(K, tema) {
  const { cx, v, p, via, m } = K, h = m.h, punto = (t, d) => orloDi(m, t, d); prepara(m); K.sfondo(tema.cielo, '#0a0c18');
  // a strip of the bowl between two lines (distance from the pitch and height, in cards), one colour for each piece
  const fascia = (d0, z0, d1, z1, colore) => giro.forEach((t, i) => { const u = giro[(i + 1) % giro.length] || 0;
    const A = p(...punto(t, d0 * h), z0 * h), B = p(...punto(u, d0 * h), z0 * h), C = p(...punto(u, d1 * h), z1 * h), D = p(...punto(t, d1 * h), z1 * h);
    if (Math.max(A[0], B[0], C[0], D[0]) < -BORDO || Math.min(A[0], B[0], C[0], D[0]) > v.W0 + BORDO || Math.max(A[1], B[1], C[1], D[1]) < -BORDO || Math.min(A[1], B[1], C[1], D[1]) > v.H0 + BORDO) return;
    via([A, B, C, D]); cx.closePath(); cx.fillStyle = cx.strokeStyle = colore(i); cx.lineWidth = .8; cx.fill(); cx.stroke(); });
  const scuro = mescola(tema.cielo, '#05060f', .5), settore = i => Math.floor(i / 6) % 2 ? mescola(tema.led[0], '#0b0d1c', .74) : mescola(tema.led[0], '#0b0d1c', .82);
  fascia(3.05, 2.65, 4.2, 3.2, () => scuro);
  fascia(1.5, 1.2, 3.05, 2.65, settore);
  fascia(1.38, 1.02, 1.5, 1.28, i => i % 6 < 3 ? tema.led[0] : mescola(tema.led[0], '#14162a', .6));
  fascia(.1, .22, 1.38, 1.02, settore);
  fascia(0, .2, .1, .22, () => '#d9deea');

  // the crowd: shoulders and head, brighter towards the pitch. Grouped by colour: the canvas changes colour a few times only
  const gruppi = new Map();
  for (const s of posti) { const q = p(s.x, s.y, s.z); if (q[0] < -BORDO || q[0] > v.W0 + BORDO || q[1] < -BORDO || q[1] > v.H0 + BORDO) continue;
    const k = s.c * 3 + Math.floor(s.l * 3); if (!gruppi.has(k)) gruppi.set(k, []); gruppi.get(k).push(q); }
  const r = h * .021;
  for (const [k, l] of gruppi) { cx.fillStyle = mescola(tema.folla[Math.floor(k / 3)], '#12142a', .34 + k % 3 * .16); for (const q of l) cx.fillRect(q[0] - r * q[2], q[1] - r * q[2], 2 * r * q[2], 2.3 * r * q[2]);
    cx.fillStyle = ['#f0c9a6', '#a9714b', '#e2b18c'][k % 3]; for (const q of l) cx.fillRect(q[0] - r * .6 * q[2], q[1] - r * 2.1 * q[2], 1.2 * r * q[2], 1.2 * r * q[2]); }

  // the LED boards at the edge of the pitch: arrows that run towards the middle
  fascia(0, 0, 0, .2, i => i % 4 === 3 ? tema.led[1] : i % 4 === 2 ? mescola(tema.led[0], tema.led[1], .45) : tema.led[0]);
  prato(K); schermo(K, -1); schermo(K, 1); K.base();
  // floodlights: two beams from the top, and darker corners so that the eye stays on the cards
  cx.globalCompositeOperation = 'lighter';
  for (const s of [-1, 1]) { const x0 = v.W0 / 2 + s * v.W0 * .46, f = cx.createRadialGradient(x0, -30, 0, x0, -30, v.H0 * .85); f.addColorStop(0, '#fff6dc70'); f.addColorStop(.12, '#dfe6ff2c'); f.addColorStop(1, '#dfe6ff00'); cx.fillStyle = f;
    via([[x0 - 40, -30], [x0 + 40, -30], [v.W0 / 2 + s * -v.W0 * .02, v.H0 * .9], [v.W0 / 2 - s * v.W0 * .42, v.H0 * .72]]); cx.fill(); }
  cx.globalCompositeOperation = 'source-over';
}

function prato(K) {
  const { cx, v, p, via, m } = K, { a, b, h } = m;
  cx.save(); K.poligono(K.orlo(0), '#2f8d4a'); cx.clip();
  // the grass cut in bands, lighter and darker
  const larg = h * .62; for (let i = Math.floor(-a / larg) - 1; i * larg < a; i++) { if (i & 1) continue; via([p(i * larg, -b), p((i + 1) * larg, -b), p((i + 1) * larg, b), p(i * larg, b)]); cx.fillStyle = '#3ba55a'; cx.fill(); }
  // a light of the colour of each side: the opponent far, the player near
  for (const [s, c] of [[-1, '#ff2f4e'], [1, '#1f7bff']]) { const A = p(0, s * b), B = p(0, 0), g = cx.createLinearGradient(0, A[1], 0, B[1]); g.addColorStop(0, c + (s < 0 ? '3c' : '4a')); g.addColorStop(1, c + '0c'); cx.fillStyle = g; cx.fillRect(-BORDO, Math.min(A[1], B[1]) - (s < 0 ? 80 : 0), v.W0 + 2 * BORDO, Math.abs(A[1] - B[1]) + 80); }
  K.segni({ colore: '#fff', porte: true }); cx.restore();
}

// a big screen on the far stand, left (the opponent) or right (the player): name, Prize cards left
function schermo({ cx, v, p, m, dpr, tab }, s) {
  const { h, b } = m, stretto = v.W0 <= 760, w = stretto ? v.W0 * .245 : Math.min(h * 1.6, v.W0 * .19), x = s * (stretto ? v.W0 * .395 : h * .75 + w * .62), y = -(b + h * .3), z0 = h * (stretto ? .3 : .2), alt = w * .44, A = p(x - w / 2, y, z0 + alt), B = p(x + w / 2, y, z0 + alt), D = p(x - w / 2, y, z0), W = 400, H = 176, q = s < 0 ? 1 : 0;
  const larga = Math.hypot(B[0] - A[0], B[1] - A[1]) / W, O = [(A[0] + D[0]) / 2, (A[1] + D[1]) / 2];
  cx.setTransform(dpr * larga, dpr * (B[1] - A[1]) / W, 0, dpr * larga, (BORDO + O[0]) * dpr, (BORDO + O[1] - larga * H / 2) * dpr);
  const c = q ? '#e8304a' : '#2379ea'; cx.fillStyle = '#080a14'; cx.beginPath(); cx.roundRect(-10, -10, W + 20, H + 20, 14); cx.fill();
  const g = cx.createLinearGradient(0, 0, W, H); g.addColorStop(0, c); g.addColorStop(1, mescola(c, '#0a0c1c', .6)); cx.fillStyle = g; cx.fillRect(0, 0, W, H);
  cx.fillStyle = '#ffffff1c'; for (const l of [[250, 330, 230, 150], [350, 380, 280, 250]]) { cx.beginPath(); cx.moveTo(l[0], 0); cx.lineTo(l[1], 0); cx.lineTo(l[2], H); cx.lineTo(l[3], H); cx.fill(); }
  cx.fillStyle = '#fff'; cx.textBaseline = 'middle'; cx.font = '900 64px Outfit, sans-serif'; cx.fillText(tab.nomi[q].toUpperCase(), 24, 62, W - 48);
  for (let i = 0; i < 6; i++) { cx.beginPath(); cx.arc(42 + i * 48, 130, 16, 0, 7); cx.fillStyle = i < tab.premi[q] ? '#ffd53d' : '#00000055'; cx.fill(); }
  cx.font = '900 54px Outfit, sans-serif'; cx.fillStyle = '#fff'; cx.textAlign = 'right'; cx.fillText(tab.premi[q], W - 22, 132); cx.textAlign = 'left';
}

export default { nome: 'Stadio', varianti: TEMI, disegna, aria: 'flash', ombra: '#050814b0', festa: t => [t.led[0], '#ffffff', '#ffd53d'],
  // some seats of the far stand that can be seen: for the camera flashes and the cheering
  punti(v, n, proietta) { const l = posti.filter(s => s.y < 0).map(s => proietta(v, s.x, s.y, s.z)).filter(q => q[0] > 4 && q[0] < v.W0 - 4 && q[1] > 50 && q[1] < v.cy); return Array.from({ length: Math.min(n, l.length) }, (_, i) => l[Math.floor((i + .5) * l.length / n * 7.3) % l.length]); } };
