// The stadium around the table: a turf pitch, LED boards, two tiers of stands with the crowd, two big screens, floodlights.
// Everything is drawn here with the same camera as the table (the CSS perspective of #scena and the tilt of #tavolo), so the
// pitch lies exactly under the cards. It is drawn again only when the camera, the theme or the score change: at rest it
// costs nothing. An original drawing in the mood of the gyms of Galar: no picture or logo of the games.
import { next } from '../src/rng.js';

export const PROSPETTIVA = 1300, OCCHIO_Y = .4;   // the same numbers as #scena in style.css
// led: the two colours of the boards; folla: the colours of the crowd; cielo: behind the stands
export const STADI = {
  erba: { nome: 'Erba', led: ['#2fd06b', '#f5ffe8'], folla: ['#7ee08a', '#e9f7c9', '#2f9d57', '#ffe27a'], cielo: '#123d3a', simbolo: '#c9ffb0' },
  acqua: { nome: 'Acqua', led: ['#1f9bff', '#eafaff'], folla: ['#7cc8ff', '#e6f6ff', '#2c6fd1', '#ffd98a'], cielo: '#0f2f5c', simbolo: '#b5e6ff' },
  fuoco: { nome: 'Fuoco', led: ['#ff5226', '#fff0c9'], folla: ['#ff9a62', '#ffe9c4', '#d8412a', '#ffd23f'], cielo: '#4a1b2a', simbolo: '#ffd9a8' },
  folletto: { nome: 'Folletto', led: ['#ff5fb4', '#fff2fb'], folla: ['#ff9fd6', '#fff0fa', '#c65ad0', '#9fd8ff'], cielo: '#43205c', simbolo: '#ffd6f0' },
  finale: { nome: 'Finale', led: ['#e8174b', '#ffffff'], folla: ['#ff7f97', '#f4f0ff', '#5b6ee0', '#ffd45e'], cielo: '#2a1b52', simbolo: '#ffffff' },
};

// a point of the table (x right, y towards the player, z up) → the screen. v: { W0, H0, cy, rx, ry } with the angles in degrees
export function proietta(v, x, y, z) {
  const a = v.rx * Math.PI / 180, b = v.ry * Math.PI / 180, x1 = x * Math.cos(b) + z * Math.sin(b), z1 = z * Math.cos(b) - x * Math.sin(b);
  const y2 = y * Math.cos(a) - z1 * Math.sin(a), z2 = y * Math.sin(a) + z1 * Math.cos(a), k = PROSPETTIVA / Math.max(120, PROSPETTIVA - z2), ox = v.W0 / 2, oy = v.H0 * OCCHIO_Y;
  return [ox + x1 * k, oy + (v.cy + y2 - oy) * k, k];
}

const mescola = (a, b, k) => { const n = [a, b].map(c => parseInt(c.slice(1), 16)), m = s => Math.round((n[0] >> s & 255) * (1 - k) + (n[1] >> s & 255) * k); return `rgb(${m(16)},${m(8)},${m(0)})`; };
const BORDO = 20;   // the canvas is a little larger than the screen: the table shakes when it is hit

export function creaStadio(canvas) {
  const cx = canvas.getContext('2d'); let posti = [], giro = [], misura = null, tema = STADI.finale, tab = { nomi: ['', ''], premi: [6, 6], turno: 0 };
  const punto = (t, d) => { const e = 2 / 3.4, c = Math.cos(t), s = Math.sin(t); return [(misura.a + d) * Math.sign(c) * Math.abs(c) ** e, (misura.b + d) * Math.sign(s) * Math.abs(s) ** e]; };
  const G = (da, a, n) => Array.from({ length: n }, (_, i) => da + (a - da) * i / (n - 1));

  // m: { a, b, h }: half width, half height of the pitch, height of a card. The seats are chosen here, once for each screen
  function prepara(m) {
    misura = m; const h = m.h;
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

  function disegna(v) {
    const dpr = Math.min(2, devicePixelRatio || 1), LW = v.W0 + 2 * BORDO, LH = v.H0 + 2 * BORDO, h = misura.h;
    if (canvas.width !== Math.round(LW * dpr) || canvas.height !== Math.round(LH * dpr)) { canvas.width = Math.round(LW * dpr); canvas.height = Math.round(LH * dpr); }
    const base = () => cx.setTransform(dpr, 0, 0, dpr, BORDO * dpr, BORDO * dpr); base();
    const p = (x, y, z = 0) => proietta(v, x, y, z), via = pts => { cx.beginPath(); pts.forEach((q, i) => i ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1])); };
    const sfondo = cx.createLinearGradient(0, 0, 0, v.H0); sfondo.addColorStop(0, tema.cielo); sfondo.addColorStop(1, '#0a0c18'); cx.fillStyle = sfondo; cx.fillRect(-BORDO, -BORDO, LW, LH);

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
    prato(v, p, via);
    schermo(v, p, -1); schermo(v, p, 1); base();

    // floodlights: two beams from the top, and darker corners so that the eye stays on the cards
    cx.globalCompositeOperation = 'lighter';
    for (const s of [-1, 1]) { const x0 = v.W0 / 2 + s * v.W0 * .46, f = cx.createRadialGradient(x0, -30, 0, x0, -30, v.H0 * .85); f.addColorStop(0, '#fff6dc70'); f.addColorStop(.12, '#dfe6ff2c'); f.addColorStop(1, '#dfe6ff00'); cx.fillStyle = f;
      via([[x0 - 40, -30], [x0 + 40, -30], [v.W0 / 2 + s * -v.W0 * .02, v.H0 * .9], [v.W0 / 2 - s * v.W0 * .42, v.H0 * .72]]); cx.fill(); }
    cx.globalCompositeOperation = 'source-over';
    const om = cx.createRadialGradient(v.W0 / 2, v.cy, Math.min(v.W0, v.H0) * .35, v.W0 / 2, v.cy, Math.hypot(v.W0, v.H0) * .62); om.addColorStop(0, '#05081400'); om.addColorStop(1, '#050814b0'); cx.fillStyle = om; cx.fillRect(-BORDO, -BORDO, LW, LH);
  }

  function prato(v, p, via) {
    const { a, b, h, mezzo } = misura, orlo = (d, n = 200) => Array.from({ length: n }, (_, i) => p(...punto(i / n * 2 * Math.PI, d)));
    cx.save(); via(orlo(0)); cx.closePath(); cx.fillStyle = '#2f8d4a'; cx.fill(); cx.clip();
    // the grass cut in bands, lighter and darker
    const larg = h * .62; for (let i = Math.floor(-a / larg) - 1; i * larg < a; i++) { if (i & 1) continue; via([p(i * larg, -b), p((i + 1) * larg, -b), p((i + 1) * larg, b), p(i * larg, b)]); cx.fillStyle = '#3ba55a'; cx.fill(); }
    // a light of the colour of each side: the opponent far, the player near
    for (const [s, c] of [[-1, '#ff2f4e'], [1, '#1f7bff']]) { const A = p(0, s * b), B = p(0, 0), g = cx.createLinearGradient(0, A[1], 0, B[1]); g.addColorStop(0, c + (s < 0 ? '3c' : '4a')); g.addColorStop(1, c + '0c'); cx.fillStyle = g; cx.fillRect(-BORDO, Math.min(A[1], B[1]) - (s < 0 ? 80 : 0), v.W0 + 2 * BORDO, Math.abs(A[1] - B[1]) + 80); }
    // the white lines, as on a real pitch: thicker where they are nearer
    const linea = (pts, sp = 3.4, al = .82, chiusa) => { const q = pts.map(t => p(...t)); via(q); if (chiusa) cx.closePath(); cx.globalAlpha = al; cx.lineWidth = sp * q[0][2]; cx.strokeStyle = '#fff'; cx.lineJoin = 'round'; cx.stroke(); cx.globalAlpha = 1; };
    const arco = (x, y, r, da = 0, al = 2 * Math.PI) => Array.from({ length: 73 }, (_, i) => { const t = da + (al - da) * i / 72; return [x + r * Math.cos(t), y + r * Math.sin(t)]; });
    linea(Array.from({ length: 200 }, (_, i) => punto(i / 200 * 2 * Math.PI, -h * .12)), 3.4, .82, true);
    const R = h * 1.02, r = h * .3; linea([[-a, 0], [-r, 0]]); linea([[r, 0], [a, 0]]);
    via(arco(0, 0, R).map(t => p(...t))); cx.fillStyle = '#ffffff14'; cx.fill(); linea(arco(0, 0, R), 5); linea(arco(0, 0, R * .9), 2, .5); linea(arco(0, 0, r), 5);
    for (const s of [-1, 1]) { const w = mezzo, y0 = s * h * 1.13, y1 = s * h * 1.98;   // the area of each Bench
      linea([[-w, y0], [w, y0], [w, y1], [-w, y1]], 2.4, .5, true); linea(arco(s * (a - h * .12), 0, h * .5, s > 0 ? Math.PI / 2 : -Math.PI / 2, s > 0 ? Math.PI * 1.5 : Math.PI / 2), 3, .6); }
    cx.restore();
  }

  // a big screen on the far stand, left (the opponent) or right (the player): name, Prize cards left
  function schermo(v, p, s) {
    const { h, b } = misura, stretto = v.W0 <= 760, w = stretto ? v.W0 * .245 : Math.min(h * 1.6, v.W0 * .19), x = s * (stretto ? v.W0 * .395 : h * .75 + w * .62), y = -(b + h * .3), z0 = h * (stretto ? .3 : .2), alt = w * .44, A = p(x - w / 2, y, z0 + alt), B = p(x + w / 2, y, z0 + alt), D = p(x - w / 2, y, z0), W = 400, H = 176, q = s < 0 ? 1 : 0;
    const dpr = canvas.width / (v.W0 + 2 * BORDO), larga = Math.hypot(B[0] - A[0], B[1] - A[1]) / W, O = [(A[0] + D[0]) / 2, (A[1] + D[1]) / 2];
    cx.setTransform(dpr * larga, dpr * (B[1] - A[1]) / W, 0, dpr * larga, (BORDO + O[0]) * dpr, (BORDO + O[1] - larga * H / 2) * dpr);
    const c = q ? '#e8304a' : '#2379ea'; cx.fillStyle = '#080a14'; cx.beginPath(); cx.roundRect(-10, -10, W + 20, H + 20, 14); cx.fill();
    const g = cx.createLinearGradient(0, 0, W, H); g.addColorStop(0, c); g.addColorStop(1, mescola(c, '#0a0c1c', .6)); cx.fillStyle = g; cx.fillRect(0, 0, W, H);
    cx.fillStyle = '#ffffff1c'; via2([[250, 0], [330, 0], [230, H], [150, H]]); via2([[350, 0], [380, 0], [280, H], [250, H]]);
    cx.fillStyle = '#fff'; cx.textBaseline = 'middle'; cx.font = '900 64px Outfit, sans-serif'; cx.fillText(tab.nomi[q].toUpperCase(), 24, 62, W - 48);
    for (let i = 0; i < 6; i++) { cx.beginPath(); cx.arc(42 + i * 48, 130, 16, 0, 7); cx.fillStyle = i < tab.premi[q] ? '#ffd53d' : '#00000055'; cx.fill(); }
    cx.font = '900 54px Outfit, sans-serif'; cx.fillStyle = '#fff'; cx.textAlign = 'right'; cx.fillText(tab.premi[q], W - 22, 132); cx.textAlign = 'left';
  }
  const via2 = l => { cx.beginPath(); l.forEach((q, i) => i ? cx.lineTo(...q) : cx.moveTo(...q)); cx.fill(); };

  return { prepara, disegna, tema(k) { tema = STADI[k] || STADI.finale; }, tabellone(t) { tab = t; },
    // some seats of the far stand that can be seen: for the camera flashes and the cheering
    tribuna(v, n) { const l = posti.filter(s => s.y < 0).map(s => proietta(v, s.x, s.y, s.z)).filter(q => q[0] > 4 && q[0] < v.W0 - 4 && q[1] > 50 && q[1] < v.cy); return Array.from({ length: Math.min(n, l.length) }, (_, i) => l[Math.floor((i + .5) * l.length / n * 7.3) % l.length]); } };
}
