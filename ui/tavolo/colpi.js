// The looks of the attacks, drawn on the canvas of effetti.js: for each element what flies and how it breaks, for each gesture
// what is seen between the two cards. Sizes follow w, the width of a card on the screen.
import { COLORI } from './effetti.js';
const TAU = Math.PI * 2;
// what each element is made of. forma: the piece that flies; peso: how it falls (negative: it rises); n: how many
const FATTI = {
  Grass: { forma: 'foglia', peso: 160, n: 26 }, Fire: { forma: 'fiamma', peso: -420, n: 34 }, Water: { forma: 'goccia', peso: 900, n: 34 }, Lightning: { forma: 'saetta', peso: 0, n: 14 },
  Psychic: { forma: 'cerchio', peso: -40, n: 16 }, Fighting: { forma: 'sasso', peso: 1100, n: 22 }, Darkness: { forma: 'fumo', peso: -90, n: 20 }, Metal: { forma: 'scheggia', peso: 420, n: 30 },
  Dragon: { forma: 'stella', peso: -60, n: 24 }, Colorless: { forma: 'stella', peso: 200, n: 18 }, ghiaccio: { forma: 'cristallo', peso: 520, n: 26 }, veleno: { forma: 'bolla', peso: -160, n: 24 } };
const PIENE = new Set(['sasso', 'fumo', 'foglia']);   // drawn as solid things, not as light

export function creaColpi({ cx, metti, scintilla, anello, lampo, punto, caso }) {
  const col = e => COLORI[e] || COLORI.Colorless, alfa = a => { cx.globalAlpha = Math.max(0, Math.min(1, a)); };
  const pieno = f => { cx.globalCompositeOperation = 'source-over'; f(); cx.globalCompositeOperation = 'lighter'; };
  const traccia = (P, chiusa) => { cx.beginPath(); P.forEach(([x, y], i) => i ? cx.lineTo(x, y) : cx.moveTo(x, y)); if (chiusa) cx.closePath(); };
  // one piece of an element: r its size, g its turn
  function pezzo(forma, x, y, r, g, a, [c1, c2]) {
    if (forma === 'fiamma') { punto(c2, x, y, r * 1.5, a * .8); punto(c1, x, y + r * .2, r * .7, a); return; }
    cx.save(); cx.translate(x, y); cx.rotate(g); alfa(a); cx.fillStyle = c2; cx.strokeStyle = c1; cx.lineWidth = Math.max(1, r * .14);
    const disegna = () => {
      if (forma === 'foglia') { cx.beginPath(); cx.moveTo(-r, 0); cx.quadraticCurveTo(0, -r * .8, r, 0); cx.quadraticCurveTo(0, r * .8, -r, 0); cx.fill(); cx.beginPath(); cx.moveTo(-r, 0); cx.lineTo(r, 0); cx.stroke(); }
      else if (forma === 'goccia') { cx.fillStyle = c1; cx.beginPath(); cx.ellipse(0, 0, r * .8, r * .36, 0, 0, TAU); cx.fill(); }
      else if (forma === 'sasso') { traccia([[-1, -.2], [-.3, -.9], [.7, -.6], [1, .3], [.2, .9], [-.7, .6]].map(([p, q]) => [p * r, q * r]), true); cx.fillStyle = '#6d4a35'; cx.fill(); traccia([[-1, -.2], [-.3, -.9], [.7, -.6], [.1, -.1]].map(([p, q]) => [p * r, q * r]), true); cx.fillStyle = '#a77a57'; cx.fill(); }
      else if (forma === 'scheggia' || forma === 'cristallo') { const s = forma === 'cristallo' ? .34 : .12; traccia([[-r * 1.2, 0], [0, -r * s], [r * 1.2, 0], [0, r * s]], true); cx.fill(); cx.fillStyle = c1; traccia([[-r, 0], [0, -r * s * .6], [r, 0]], true); cx.fill(); }
      else if (forma === 'stella') { traccia(Array.from({ length: 8 }, (_, i) => { const q = i % 2 ? r * .28 : r, b = i * TAU / 8; return [Math.cos(b) * q, Math.sin(b) * q]; }), true); cx.fill(); cx.fillStyle = c1; cx.beginPath(); cx.arc(0, 0, r * .3, 0, TAU); cx.fill(); }
      else if (forma === 'bolla' || forma === 'cerchio') { cx.strokeStyle = forma === 'bolla' ? c2 : c1; cx.beginPath(); cx.arc(0, 0, r * .8, 0, TAU); cx.stroke(); alfa(a * .3); cx.fill(); }
      else if (forma === 'fumo') { const d = cx.createRadialGradient(0, 0, 0, 0, 0, r * 2); d.addColorStop(0, '#120a24'); d.addColorStop(.6, '#1d1436aa'); d.addColorStop(1, '#1d143600'); cx.fillStyle = d; cx.beginPath(); cx.arc(0, 0, r * 2, 0, TAU); cx.fill(); }
      else if (forma === 'saetta') { cx.strokeStyle = c1; cx.lineWidth = Math.max(1.5, r * .2); traccia([[-r, 0], [-r * .2, -r * .4], [r * .1, r * .3], [r, -r * .1]]); cx.stroke(); } };
    if (PIENE.has(forma)) pieno(disegna); else disegna();
    cx.restore();
  }
  function vola(e, x, y, r, { v, ang, vita = caso(.45, .95), peso = FATTI[e].peso, freno = 1.8, t = 0 }) {
    const giro = caso(0, TAU), quanto = caso(-9, 9), { forma } = FATTI[e], dritta = /goccia|scheggia|saetta/.test(forma); let vx = Math.cos(ang) * v, vy = Math.sin(ang) * v;
    metti({ x, y, vita, t: -t, passo(s, k, dt) { const f = Math.exp(-freno * dt); vx *= f; vy = vy * f + peso * dt; s.x += vx * dt; s.y += vy * dt;
      pezzo(forma, s.x, s.y, r * (forma === 'fumo' ? .6 + k : 1 - k * .5), dritta ? Math.atan2(vy, vx) : giro + quanto * s.t, 1 - k * k, col(e)); } });
  }
  // a broken line from a point to another, drawn again many times a second
  function saetta(da, a, c, { vita = .3, largo = 4, rami = 2, scarto = 1 } = {}) {
    let P = [], R = [], prossimo = 0; const d = Math.hypot(a.x - da.x, a.y - da.y), nx = -(a.y - da.y) / d, ny = (a.x - da.x) / d, n = Math.max(4, Math.round(d / 26));
    const fai = () => { P = Array.from({ length: n + 1 }, (_, i) => { const k = i / n, q = i && i < n ? caso(-1, 1) * d * .07 * scarto : 0; return [da.x + (a.x - da.x) * k + nx * q, da.y + (a.y - da.y) * k + ny * q]; });
      R = Array.from({ length: rami }, () => { const i = Math.floor(caso(1, n - 1)), g = Math.atan2(a.y - da.y, a.x - da.x) + caso(-1, 1), l = d * caso(.1, .22), [x, y] = P[i]; return [[x, y], [x + Math.cos(g) * l * .5 + caso(-8, 8), y + Math.sin(g) * l * .5 + caso(-8, 8)], [x + Math.cos(g) * l, y + Math.sin(g) * l]]; }); };
    metti({ vita, passo(s, k) { if (s.t >= prossimo) { fai(); prossimo = s.t + .05; } cx.lineJoin = 'round'; const f = k < .7 ? 1 : (1 - k) / .3;
      for (const [L, t] of [[P, 1], ...R.map(r => [r, .45])]) for (const [g, cc, al] of [[5, c[1], .25], [2.2, c[1], .7], [.9, '#ffffff', 1]]) { alfa(al * f); cx.strokeStyle = cc; cx.lineWidth = largo * g * t; traccia(L); cx.stroke(); } } });
  }
  const verso = (p, q) => Math.atan2(q.y - p.y, q.x - p.x), lungo = (p, q, k) => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });

  // the blow that lands, different for each element; ang: where it comes from
  function impatto(e, x, y, w, f = 1, ang = null) {
    const [c1, c2] = col(e), F = FATTI[e], u = w / 120;
    lampo(x, y, c1, 130 * f * u); anello(x, y, c2, 150 * f * u);
    for (let i = 0; i < F.n * f; i++) vola(e, x + caso(-.25, .25) * w, y + caso(-.25, .25) * w, caso(8, 19) * u * (.7 + f * .4), { v: caso(140, 720) * f * u, ang: ang == null || i % 3 === 0 ? caso(0, TAU) : ang + caso(-.9, .9) });
    for (let i = 0; i < 26 * f; i++) scintilla(x, y, i % 2 ? c1 : c2, { v: caso(80, 640) * f * u, r: caso(3, 8) * u });
    if (e === 'Lightning') for (let i = 0; i < 5 * f; i++) { const g = caso(0, TAU), l = w * caso(.7, 1.3) * f; saetta({ x, y }, { x: x + Math.cos(g) * l, y: y + Math.sin(g) * l }, col(e), { vita: caso(.2, .4), largo: 2 * u, rami: 1, scarto: 1.6 }); }
    if (e === 'Psychic') for (let i = 0; i < 3; i++) metti({ t: -i * .09, vita: .6, passo(s, k) { alfa(1 - k); cx.strokeStyle = i % 2 ? c1 : c2; cx.lineWidth = 5 * u * (1 - k) + 1; cx.beginPath(); for (let j = 0; j <= 48; j++) { const g = j / 48 * TAU, r = w * f * (.25 + k) * (1 + .09 * Math.sin(g * 6 + k * 12)); cx.lineTo(x + Math.cos(g) * r, y + Math.sin(g) * r * .8); } cx.stroke(); } });
    if (e === 'Water') for (let i = 0; i < 2; i++) metti({ t: -i * .1, vita: .6, passo(s, k) { alfa((1 - k) * .9); cx.strokeStyle = c1; cx.lineWidth = 7 * u * (1 - k) + 1; cx.beginPath(); cx.ellipse(x, y + w * .3, w * f * k * 1.5, w * f * k * .55, 0, 0, TAU); cx.stroke(); } });
    if (e === 'Dragon') for (let i = 0; i < 2; i++) metti({ vita: .6, passo(s, k) { for (let j = 0; j < 14; j++) { const q = Math.max(0, k - j * .018), g = i * Math.PI + q * 9, r = w * f * 1.3 * q; punto(i ? c1 : c2, x + Math.cos(g) * r, y + Math.sin(g) * r * .8, 13 * u * (1 - j / 16), 1 - k); } } });
  }
  /* ---------- the mark of a type ---------- */
  // a point on the edge of a card, u from 0 to 1 around it
  const bordo = (r, u) => { const d = ((u % 1 + 1) % 1) * 2 * (r.width + r.height); return d < r.width ? [r.left + d, r.top] : d < r.width + r.height ? [r.right, r.top + d - r.width] : d < 2 * r.width + r.height ? [r.right - (d - r.width - r.height), r.bottom] : [r.left, r.bottom - (d - 2 * r.width - r.height)]; };
  const mezzo = r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  const vivo = (k, da = .15, a = .7) => k < da ? k / da : k > a ? (1 - k) / (1 - a) : 1;   // it comes, stays, goes
  const linea = (P, strati, a) => { cx.lineJoin = cx.lineCap = 'round'; for (const [l, c, q] of strati) { alfa(a * q); cx.strokeStyle = c; cx.lineWidth = l; traccia(P); cx.stroke(); } };
  const ogni = sec => { let d = 0; return (dt, f) => { d += dt; while (d > sec) { d -= sec; f(); } }; };
  // what is peculiar of each element, all around a card, for as long as it lasts. dove(): where the card is now, so the mark follows it
  const FIRME = {
    // the card burns: tongues of fire from its edges, and embers
    Fire(dove, w, sec, f) { const q = ogni(.012 / f); metti({ vita: sec, passo(s, k, dt) { const r = dove(), a = vivo(k), c = col('Fire'); punto(c[1], r.left + r.width / 2, r.bottom, w * 1.1 * a, .45 * a);
      for (let i = 0; i < 15; i++) { const u = i / 14, x = r.left + u * r.width, h = w * (.34 + .24 * Math.sin(s.t * 13 + i * 2.1) + .14 * Math.sin(s.t * 29 + i)) * a * f, b = r.bottom + w * .05, o = Math.sin(s.t * 11 + i) * w * .07, l = w * .1; for (const [t, cc, A] of [[1.5, c[1], .5], [1, '#ff9a2e', .7], [.5, c[0], .9]]) { alfa(A * a); cx.fillStyle = cc; cx.beginPath(); cx.moveTo(x - l * t, b); cx.quadraticCurveTo(x - l * t, b - h * t * .6, x + o, b - h * t - h * .5); cx.quadraticCurveTo(x + l * t, b - h * t * .6, x + l * t, b); cx.fill(); } }
      if (k < .8) q(dt, () => { const [x, y] = bordo(r, caso()); vola('Fire', x, y, w * caso(.05, .12), { v: caso(20, 90), ang: -1.57 + caso(-.5, .5), vita: caso(.3, .65) }); }); } }); },
    // water that turns around the card in two rings and falls in drops
    Water(dove, w, sec, f) { const q = ogni(.025); metti({ vita: sec, passo(s, k, dt) { const r = dove(), a = vivo(k), m = mezzo(r), c = col('Water');
      for (const j of [0, 1, 2]) { const y = m.y + r.height * (.42 - j * .4) + Math.sin(s.t * 5 + j) * w * .06, P = []; for (let i = 0; i <= 34; i++) { const g = s.t * (j % 2 ? -7 : 7) + i / 34 * 4.9; P.push([m.x + Math.cos(g) * r.width * .78, y + Math.sin(g) * r.height * .15 + Math.sin(g * 4 + s.t * 9) * w * .035]); } linea(P, [[w * .17 * f, c[1], .35], [w * .09 * f, '#56b8ff', .8], [w * .03, '#ffffff', .95]], a); }
      if (k < .8) q(dt, () => { const g = caso(0, TAU); vola('Water', m.x + Math.cos(g) * r.width * .75, m.y + caso(-.4, .4) * r.height, w * caso(.05, .09), { v: caso(40, 170), ang: g, vita: caso(.3, .55) }); }); } }); },
    // vines that grow along the card, with leaves, and flowers that open at the end
    Grass(dove, w, sec, f) { const V = Array.from({ length: 6 }, (_, i) => [i / 6 + caso(-.03, .03), i % 2 ? 1 : -1, caso(0, 9)]); metti({ vita: sec, passo(s, k) { const r = dove(), a = k > .8 ? (1 - k) / .2 : 1, g = Math.min(1, k / .45);
      pieno(() => { for (const [u0, v, z] of V) { const P = [], n = 22, m = mezzo(r); for (let i = 0; i <= n * g; i++) { const [x, y] = bordo(r, u0 + v * i / n * .27), o = Math.sin(i * .9 + z) * w * .07; P.push([x + (x - m.x) * .06 + o, y + (y - m.y) * .06 + o * .6]); } if (P.length < 2) continue; linea(P, [[w * .075 * f, '#1d5a2a', 1], [w * .035, '#6fcf5d', 1]], a);
        for (let i = 2; i < P.length; i += 3) pezzo('foglia', P[i][0], P[i][1], w * .1 * Math.min(1, (P.length - i) / 5) * f, i * 1.7 + z, a, ['#d8ffb0', '#49b04f']);
        if (g === 1) { const [x, y] = P.at(-1), R = w * .075 * Math.min(1, (k - .45) / .15); alfa(a); for (let i = 0; i < 5; i++) { cx.fillStyle = z > 4.5 ? '#ff9ccb' : '#fff3f9'; cx.beginPath(); cx.arc(x + Math.cos(i * TAU / 5 + z) * R, y + Math.sin(i * TAU / 5 + z) * R, R * .75, 0, TAU); cx.fill(); } cx.fillStyle = '#ffd24a'; cx.beginPath(); cx.arc(x, y, R * .6, 0, TAU); cx.fill(); } } }); } }); },
    // electricity that jumps from an edge of the card to another
    Lightning(dove, w, sec, f) { const q = ogni(.05 / f); metti({ vita: sec, passo(s, k, dt) { const r = dove(), a = vivo(k), c = col('Lightning'), m = mezzo(r); punto(c[1], m.x, m.y, w * (1 + .25 * Math.sin(s.t * 70)) * a, .4 * a);
      if (k < .88) q(dt, () => { const u = caso(), [x, y] = bordo(r, u), [x2, y2] = bordo(r, u + caso(.1, .3)); saetta({ x, y }, { x: x2, y: y2 }, c, { vita: .14, largo: w * .022, rami: 1, scarto: 2.2 }); if (caso() > .5) { const g = Math.atan2(y - m.y, x - m.x); saetta({ x, y }, { x: x + Math.cos(g) * w * .6 * f, y: y + Math.sin(g) * w * .6 * f }, c, { vita: .12, largo: w * .014, rami: 1, scarto: 2 }); } }); } }); },
    // the card splits in its own echoes, under an eye that opens
    Psychic(dove, w, sec, f) { metti({ vita: sec, passo(s, k) { const r = dove(), a = vivo(k), m = mezzo(r), c = col('Psychic');
      for (let j = 0; j < 5; j++) { const q = (s.t * 1.5 + j / 5) % 1, z = 1 + q * .8 * f, o = Math.sin(s.t * 7 + j * 2) * w * .07; alfa(a * (1 - q)); cx.strokeStyle = c[j % 2]; cx.lineWidth = w * .045 * (1 - q) + 1; cx.strokeRect(m.x - r.width * z / 2 + o, m.y - r.height * z / 2, r.width * z, r.height * z); }
      for (let i = 0; i < 8; i++) { const g = s.t * 3.6 + i * TAU / 8; pezzo('cerchio', m.x + Math.cos(g) * r.width, m.y + Math.sin(g) * r.height * .62, w * .09, 0, a, c); punto(c[1], m.x + Math.cos(g) * r.width, m.y + Math.sin(g) * r.height * .62, w * .15, .8 * a); } } }); },
    // the ground breaks around the card and its stones rise
    Fighting(dove, w, sec, f) { const C = Array.from({ length: 11 }, (_, i) => { const g = i / 11 * TAU + caso(-.2, .2), P = [[0, 0]]; let x = 0, y = 0, h = g; for (let j = 0; j < 6; j++) { h = g + (j % 2 ? 1 : -1) * caso(.35, 1); const l = caso(.08, .2); x += Math.cos(h) * l; y += Math.sin(h) * l; P.push([x, y]); } return [g, P]; }), fermo = dove(), R = Array.from({ length: 12 }, () => [caso(), caso(.2, .6), caso(.06, .13), caso(0, 6)]);
      metti({ vita: sec, passo(s, k) { const r = fermo, a = k > .75 ? (1 - k) / .25 : 1, g = Math.min(1, k / .2), m = mezzo(r);   // the ground does not follow the card
        for (const [h, P] of C) { const x = m.x + Math.cos(h) * r.width * .5, y = m.y + Math.sin(h) * r.height * .5, L = P.slice(0, 2 + Math.floor(g * 5)).map(([p, q]) => [x + p * w * .8 * f, y + q * w * .8 * f]); for (let i = 1; i < L.length; i++) { const z = w * .1 * (1 - i / 7.5); pieno(() => linea([L[i - 1], L[i]], [[z, '#24110a', .95]], a)); linea([L[i - 1], L[i]], [[z * .35, '#ff7a2e', 1]], a * (1 - k)); } }
        for (const [u, al, t, z] of R) { const [x, y] = bordo(r, u); pezzo('sasso', x + (x - m.x) * .3, y + (y - m.y) * .2 - w * al * Math.sin(Math.min(1, k * 1.5) * 1.57) * f, w * t, z + s.t * 2, a, col('Fighting')); } } }); },
    // a pool of shadow with long arms that close on the card
    Darkness(dove, w, sec, f) { const q = ogni(.03), T = Array.from({ length: 9 }, (_, i) => [i / 9, caso(0, 6), caso(.8, 1.2)]); metti({ vita: sec, passo(s, k, dt) { const r = dove(), a = vivo(k), m = mezzo(r);
      pieno(() => { const R = w * 1.35 * f, d = cx.createRadialGradient(m.x, m.y, w * .35, m.x, m.y, R); d.addColorStop(0, '#08041a00'); d.addColorStop(.35, '#08041ae0'); d.addColorStop(1, '#08041a00'); alfa(a); cx.fillStyle = d; cx.fillRect(m.x - R, m.y - R, R * 2, R * 2);
        for (const [u, z, l] of T) { const [x, y] = bordo(r, u + s.t * .05), g = Math.atan2(y - m.y, x - m.x), P = []; for (let i = 0; i <= 12; i++) { const e = i / 12, h = g + Math.sin(e * 4 + s.t * 6 + z) * .5 * e, D = w * l * .85 * f * e * a; P.push([x + Math.cos(h) * D, y + Math.sin(h) * D]); } for (let i = 0; i < 12; i++) linea(P.slice(i, i + 2), [[w * .13 * (1 - i / 12) + 1, '#0d0722', 1]], a); } });
      for (const [u, z, l] of T) { const [x, y] = bordo(r, u + s.t * .05); punto('#7b3cff', x, y, w * .13, .6 * a * (.6 + .4 * Math.sin(s.t * 9 + z))); }
      if (k < .8) q(dt, () => { const [x, y] = bordo(r, caso()); vola('Darkness', x, y, w * caso(.08, .15), { v: caso(20, 90), ang: caso(0, TAU), vita: caso(.3, .6) }); }); } }); },
    // plates of steel that lock around the card, and a light that runs over them
    Metal(dove, w, sec, f) { const q = ogni(.04); let fatto = false; metti({ vita: sec, passo(s, k, dt) { const r = dove(), a = k > .8 ? (1 - k) / .2 : 1, g = Math.min(1, k / .3), m = mezzo(r), o = w * (.9 * (1 - g * g) + .06), l = w * .34 * f;
      if (g === 1 && !fatto) { fatto = true; for (const [x, y] of [[r.left, r.top], [r.right, r.top], [r.left, r.bottom], [r.right, r.bottom]]) { lampo(x, y, '#ffffff', w * .4, .2); for (let i = 0; i < 8; i++) scintilla(x, y, '#ffe9b0', { v: caso(100, 420), r: caso(2, 5) }); } }
      pieno(() => { for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const x = m.x + sx * (r.width / 2 + o), y = m.y + sy * (r.height / 2 + o), P = [[x, y - sy * l * 1.5], [x, y], [x - sx * l * 1.5, y], [x - sx * l * 1.2, y + sy * l * .3], [x + sx * l * .3, y + sy * l * .3], [x + sx * l * .3, y - sy * l * 1.2]], d = cx.createLinearGradient(x - l, y - l, x + l, y + l); d.addColorStop(0, '#5c6a7e'); d.addColorStop(.45, '#f7faff'); d.addColorStop(.55, '#aab6c8'); d.addColorStop(1, '#465368'); alfa(a); traccia(P, true); cx.fillStyle = d; cx.fill(); cx.strokeStyle = '#26303f'; cx.lineWidth = w * .02; cx.stroke(); } });
      cx.save(); cx.beginPath(); cx.rect(r.left, r.top, r.width, r.height); cx.clip(); const z = r.left - r.width + ((s.t * 1.9) % 1) * r.width * 3; alfa(.75 * a); cx.fillStyle = '#ffffff'; traccia([[z, r.bottom], [z + w * .2, r.bottom], [z + w * .75, r.top], [z + w * .55, r.top]], true); cx.fill(); cx.restore();
      if (g === 1 && k < .8) q(dt, () => { const [x, y] = bordo(r, caso()); scintilla(x, y, '#fff6d8', { v: caso(60, 260), r: caso(1.5, 4), vita: caso(.15, .35) }); }); } }); },
    // two dragons of energy, gold and violet, that climb around the card
    Dragon(dove, w, sec, f) { metti({ vita: sec, passo(s, k) { const r = dove(), a = vivo(k), m = mezzo(r), c = col('Dragon'); for (const j of [0, 1]) for (let i = 26; i >= 0; i--) { const t = s.t * 1.5 - i * .022, g = t * 8 + j * Math.PI, y = m.y + r.height * (.62 - ((t * .9 % 1.3) + 1.3) % 1.3), R = r.width * (.74 + .1 * Math.sin(t * 5)), x = m.x + Math.cos(g) * R; if (t < 0) continue; const e = 1 - i / 27; punto(j ? c[1] : '#ffb52e', x, y + Math.sin(g) * w * .16, w * .2 * e * f, a * e); if (i < 1) { punto('#ffffff', x, y + Math.sin(g) * w * .16, w * .2 * f, a); pezzo('stella', x, y + Math.sin(g) * w * .16, w * .2, s.t * 9, a, c); } } } }); },
    // a whirl of wind, with feathers
    Colorless(dove, w, sec, f) { const q = ogni(.06); metti({ vita: sec, passo(s, k, dt) { const r = dove(), a = vivo(k), m = mezzo(r); for (let j = 0; j < 7; j++) { const g = s.t * (8 + j % 3) + j * 2.4, y = m.y + r.height * (.5 - j / 6.5), P = []; for (let i = 0; i <= 18; i++) { const h = g + i / 18 * 2.3; P.push([m.x + Math.cos(h) * r.width * (.66 + .05 * j), y + Math.sin(h) * r.height * .12]); } linea(P, [[w * .07 * f, '#c9d6ea', .4], [w * .025, '#ffffff', .95]], a); }
      if (k < .8) q(dt, () => { const [x, y] = bordo(r, caso()); vola('Colorless', x, y, w * caso(.05, .1), { v: caso(60, 240), ang: caso(0, TAU), vita: caso(.3, .6), peso: 0 }); }); } }); },
    // ice that grows on the edges of the card until it holds it
    ghiaccio(dove, w, sec, f) { const G = Array.from({ length: 24 }, (_, i) => [i / 24 + caso(-.015, .015), caso(.28, .6), caso(-.45, .45), caso(.07, .12), caso(0, .18)]); metti({ vita: sec, passo(s, k) { const r = dove(), m = mezzo(r), a = k > .82 ? (1 - k) / .18 : 1; pieno(() => { alfa(.3 * a * Math.min(1, k * 4)); cx.fillStyle = '#bdf1ff'; cx.fillRect(r.left, r.top, r.width, r.height); });
      for (const [u, l, h, t, z] of G) { const g0 = Math.max(0, Math.min(1, (k - z) / .16)); if (!g0) continue; const [x, y] = bordo(r, u), g = Math.atan2(y - m.y, x - m.x) + h, L = w * l * g0 * f, n = [-Math.sin(g) * w * t, Math.cos(g) * w * t], b = [x - Math.cos(g) * w * .12, y - Math.sin(g) * w * .12], p = [x + Math.cos(g) * L, y + Math.sin(g) * L]; pieno(() => { alfa(.92 * a); traccia([[b[0] - n[0], b[1] - n[1]], p, [b[0] + n[0], b[1] + n[1]]], true); cx.fillStyle = '#5fc4e8'; cx.fill(); traccia([[b[0] - n[0], b[1] - n[1]], p, b], true); cx.fillStyle = '#e8fbff'; cx.fill(); }); } } }); },
    // a poison that boils under the card and drips from it
    veleno(dove, w, sec, f) { const q = ogni(.022), D = Array.from({ length: 9 }, (_, i) => [(i + .5) / 9, caso(.25, .7), caso(0, .25)]); metti({ vita: sec, passo(s, k, dt) { const r = dove(), a = vivo(k); pieno(() => { alfa(.35 * a); cx.fillStyle = '#6a1fa8'; cx.fillRect(r.left, r.top, r.width, r.height); for (const [u, l, z] of D) { const x = r.left + u * r.width, L = r.height * l * Math.max(0, Math.min(1, (k - z) * 2.2)); linea([[x, r.top], [x, r.top + L]], [[w * .09, '#54148c', 1], [w * .045, '#b04ff0', 1]], a); cx.fillStyle = '#b04ff0'; cx.beginPath(); cx.arc(x, r.top + L, w * .055, 0, TAU); cx.fill(); } });
      if (k < .8) q(dt, () => vola('veleno', r.left + caso(-.1, 1.1) * r.width, r.bottom - caso(0, .4) * r.height, w * caso(.05, .13) * f, { v: caso(20, 110), ang: -1.57 + caso(-.4, .4), vita: caso(.35, .7) })); } }); },
  };
  // the symbol of the type, that lights up over who attacks: [x, y] of its outline, or a function that draws it, within a circle of radius 1
  const poli = P => () => traccia(P, true);
  const SIMBOLI = {
    Fire: () => { cx.beginPath(); cx.moveTo(.05, -1); cx.bezierCurveTo(.2, -.4, .75, -.2, .65, .4); cx.bezierCurveTo(.55, .95, -.55, .95, -.65, .4); cx.bezierCurveTo(-.7, .05, -.4, -.1, -.38, -.45); cx.bezierCurveTo(-.2, -.3, -.15, -.2, -.1, -.1); cx.bezierCurveTo(.05, -.35, .1, -.6, .05, -1); },
    Water: () => { cx.beginPath(); cx.moveTo(0, -1); cx.bezierCurveTo(.35, -.35, .68, 0, .68, .32); cx.bezierCurveTo(.68, 1.05, -.68, 1.05, -.68, .32); cx.bezierCurveTo(-.68, 0, -.35, -.35, 0, -1); },
    Grass: () => { cx.beginPath(); cx.moveTo(-.75, .75); cx.bezierCurveTo(-1, -.5, .1, -.95, .85, -.8); cx.bezierCurveTo(.95, .1, .4, 1, -.55, .62); cx.lineTo(.3, -.28); cx.lineTo(-.75, .75); },
    Lightning: poli([[.25, -1], [-.6, .15], [-.05, .15], [-.3, 1], [.62, -.25], [.08, -.25]]),
    Psychic: () => { cx.beginPath(); cx.moveTo(-1, 0); cx.quadraticCurveTo(0, -1.05, 1, 0); cx.quadraticCurveTo(0, 1.05, -1, 0); cx.moveTo(.36, 0); cx.arc(0, 0, .36, 0, TAU, true); },
    // a fist: four fingers side by side and the thumb across them
    Fighting: () => { cx.beginPath(); const R = (x, y, w, h, r) => cx.roundRect(x, y, w, h, r); R(-.86, -.72, .4, .92, .18); R(-.42, -.84, .4, 1.04, .18); R(.02, -.84, .4, 1.04, .18); R(.46, -.72, .4, .92, .18); R(-.86, .26, 1.3, .34, .17); R(-.6, .66, 1.28, .32, .08); },
    Darkness: () => { cx.beginPath(); cx.arc(0, 0, .9, .7, TAU - .7 + .2, false); cx.arc(.42, 0, .62, TAU - 1, 1, true); cx.closePath(); },
    Metal: () => { cx.beginPath(); for (let i = 0; i < 6; i++) { const g = i * TAU / 6; cx.lineTo(Math.cos(g) * .95, Math.sin(g) * .95); } cx.closePath(); cx.moveTo(.42, 0); cx.arc(0, 0, .42, 0, TAU, true); },
    Dragon: () => { cx.beginPath(); for (const x of [-.55, 0, .55]) { const t = x ? .12 : -.12; cx.moveTo(x - .17, -.95 + t); cx.quadraticCurveTo(x + .62, 0, x - .16, .95 - t); cx.quadraticCurveTo(x + .02, 0, x - .17, -.95 + t); } },
    Colorless: poli(Array.from({ length: 12 }, (_, i) => { const r = i % 2 ? .45 : 1, g = i * TAU / 12 - TAU / 4; return [Math.cos(g) * r, Math.sin(g) * r]; })),
  };
  return {
    impatto, vola,
    firma(e, dove, w, sec = 1, f = 1) { (FIRME[e] || FIRME.Colorless)(dove, w, sec, f); },
    marchio(e, dove, w, sec = .8) { const c = col(e), S = SIMBOLI[e] || SIMBOLI.Colorless;
      metti({ vita: sec, passo(s, k) { const r = dove(), m = mezzo(r), q = Math.min(1, k / .25), e3 = 1 - (1 - q) ** 3, z = w * .42 * (k < .7 ? 1.5 - .5 * e3 : 1 + (k - .7) * 4), a = k < .7 ? q : (1 - k) / .3;
        punto(c[1], m.x, m.y, z * 2.1, a * .8); alfa(a); cx.strokeStyle = c[0]; cx.lineWidth = w * .03; cx.beginPath(); cx.arc(m.x, m.y, z * 1.35, -1.57, -1.57 + TAU * q); cx.stroke();
        cx.save(); cx.translate(m.x, m.y); cx.scale(z, z); S(); cx.lineJoin = 'round'; cx.globalCompositeOperation = 'source-over'; cx.strokeStyle = c[1]; cx.lineWidth = .22; cx.stroke(); cx.fillStyle = '#ffffff'; cx.fill('evenodd'); cx.restore(); cx.globalCompositeOperation = 'lighter'; } }); },
    // claws: three cuts across the card, one right after the other
    artigli(e, x, y, w, f = 1) { const [c1, c2] = col(e), l = w * (1.05 + .3 * f);
      for (let i = 0; i < 3; i++) metti({ t: -i * .06, vita: .5, passo(s, k) { const q = Math.min(1, k / .35), ox = (i - 1) * w * .36, a = { x: x + ox + l * .5, y: y - l * .75 }, b = { x: x + ox - l * .5, y: y + l * .75 }, p = lungo(a, b, q), m = { x: (a.x + p.x) / 2 - w * .12 * q, y: (a.y + p.y) / 2 - w * .08 * q }, g = w * .1 * (1 - Math.max(0, (k - .35) / .65));
        for (const [t, c, al] of [[2.4, c2, .6], [1, '#ffffff', 1]]) { alfa(al * (k < .5 ? 1 : 2 - 2 * k)); cx.fillStyle = c; cx.beginPath(); cx.moveTo(a.x, a.y); cx.quadraticCurveTo(m.x - g * t, m.y - g * t, p.x, p.y); cx.quadraticCurveTo(m.x + g * t, m.y + g * t, a.x, a.y); cx.fill(); } } });
      for (let i = 0; i < 16; i++) scintilla(x + caso(-.4, .4) * w, y + caso(-.5, .5) * w, c1, { v: caso(100, 420), ang: 2.2 + caso(-.4, .4), r: caso(2, 6) }); },
    // jaws that close on the card: two rows of teeth on an arc, shut at a third of the way
    morso(e, x, y, w, f = 1) { const [, c2] = col(e), l = w * (1.25 + .25 * f), n = 6;
      metti({ vita: .55, passo(s, k) { const q = Math.min(1, k / .3), ap = w * 1.05 * (1 - q * q), al = k < .55 ? Math.min(1, k * 9) : (1 - k) / .45;
        for (const v of [-1, 1]) for (let i = 0; i < n; i++) { const t = (i + .5) / n * 2 - 1, arco = t * t * w * .3, lato = l / n * .47, lungo = w * (Math.abs(t) > .5 && Math.abs(t) < .8 ? .72 : .46), cx0 = x + t * l / 2, base = y + v * (ap + lungo * .8 - arco * .6), punta = y + v * (ap - lungo * .2 - arco * .6);
          const dente = () => { cx.beginPath(); cx.moveTo(cx0 - lato, base); cx.quadraticCurveTo(cx0 - lato * .5, (base + punta) / 2, cx0, punta); cx.quadraticCurveTo(cx0 + lato * .5, (base + punta) / 2, cx0 + lato, base); cx.quadraticCurveTo(cx0, base + v * lato * .7, cx0 - lato, base); };
          pieno(() => { const g = cx.createLinearGradient(0, punta, 0, base); g.addColorStop(0, '#ffffff'); g.addColorStop(.45, '#f3efff'); g.addColorStop(1, c2); dente(); alfa(al); cx.strokeStyle = c2; cx.lineWidth = w * .05; cx.lineJoin = 'round'; cx.stroke(); cx.fillStyle = g; cx.fill(); }); } } }); },
    // a fist: a star with many points and the lines of speed of a comic
    pugno(e, x, y, w, f = 1) { const [c1, c2] = col(e), R = Array.from({ length: 22 }, (_, i) => i % 2 ? caso(.38, .5) : caso(.8, 1.15)), L = Array.from({ length: 16 }, () => [caso(0, TAU), caso(.9, 1.2), caso(.3, .9)]);
      metti({ vita: .34, passo(s, k) { const q = w * f * (.5 + .7 * Math.min(1, k * 4)), al = k < .4 ? 1 : (1 - k) / .6;
        for (const [t, c] of [[1, c2], [.62, '#ffffff']]) { alfa(al); cx.fillStyle = c; traccia(R.map((r, i) => [x + Math.cos(i / 22 * TAU) * r * q * t, y + Math.sin(i / 22 * TAU) * r * q * t]), true); pieno(() => cx.fill()); }
        cx.strokeStyle = c1; cx.lineWidth = w * .025; for (const [g, a, b] of L) { alfa(al); const d = w * f * (a + k * .9); cx.beginPath(); cx.moveTo(x + Math.cos(g) * d, y + Math.sin(g) * d); cx.lineTo(x + Math.cos(g) * (d + w * b * (1 - k)), y + Math.sin(g) * (d + w * b * (1 - k))); cx.stroke(); } } }); },
    // what is left behind by a card that runs or falls
    scia(e, da, a, w, sec = .25) { const n = 16; for (let i = 0; i < n; i++) { const p = lungo(da, a, i / n); vola(e, p.x + caso(-.35, .35) * w, p.y + caso(-.2, .2) * w, caso(4, 9) * w / 120, { v: caso(10, 90), ang: verso(a, da) + caso(-.5, .5), t: sec * i / n, vita: caso(.25, .5) }); } },
    // a beam that reaches the target in `arriva` seconds and lasts `sec`; electricity falls from the sky instead
    raggio(e, da, a, w, f = 1, sec = .6, arriva = .14) { const [c1, c2] = col(e), g = verso(da, a), nx = -Math.sin(g), ny = Math.cos(g);
      if (e === 'Lightning') { for (let i = 0; i < 2 + 2 * f; i++) metti({ t: -i * .11, vita: .01, passo() { saetta({ x: a.x + caso(-1.2, 1.2) * w, y: -20 }, { x: a.x + caso(-.2, .2) * w, y: a.y }, col(e), { vita: .24, largo: w * .035 * f, rami: 4 }); lampo(a.x, a.y, c1, w * f, .2); } }); saetta(da, a, col(e), { vita: sec * .8, largo: w * .02 }); return; }
      const liquido = e === 'Water' ? .05 : e === 'Fire' ? .07 : e === 'Darkness' || e === 'Dragon' ? .06 : .012, apre = e === 'Fire' ? 1.1 : .25;
      metti({ vita: sec, passo(s, k) { const q = Math.min(1, s.t / arriva), al = k < .72 ? 1 : (1 - k) / .28, n = 24, lar = w * .2 * f * (.9 + .1 * Math.sin(s.t * 60)) * (.35 + .65 * al);
        for (const [t, c, A] of [[2.1, c2, .28], [1.25, c2, .7], [.72, c1, .85], [.34, '#ffffff', 1]]) { const S = [], D = []; for (let i = 0; i <= n; i++) { const u = i / n * q, p = lungo(da, a, u), o = Math.sin(u * 11 - s.t * 34) * w * liquido * 2 * u, l = lar * t * (.5 + u * (.5 + apre)) * (i === n ? .8 : 1); S.push([p.x + nx * (o + l), p.y + ny * (o + l)]); D.unshift([p.x + nx * (o - l), p.y + ny * (o - l)]); }
          alfa(A * al); cx.fillStyle = c; traccia([...S, ...D], true); cx.fill(); }
        punto(c1, da.x, da.y, w * .45 * f * al, al); if (q >= 1) punto(c1, a.x, a.y, w * .75 * f * al, al * .9);
        if (al === 1) for (let i = 0; i < 2; i++) { const p = lungo(da, a, caso(0, q)); vola(e, p.x, p.y, caso(4, 10) * w / 120, { v: caso(40, 260), ang: g + caso(-.8, .8), vita: caso(.25, .5) }); } } }); },
    // n pieces thrown one after the other; arrivato(i) when each one lands
    proiettili(e, da, a, w, n, sec = .34, ogni = .07, arrivato = () => { }) { const F = FATTI[e];
      for (let i = 0; i < n; i++) { const b = { x: a.x + caso(-.3, .3) * w, y: a.y + caso(-.35, .35) * w }, m = { x: (da.x + b.x) / 2 + (i % 2 ? 1 : -1) * caso(.3, 1.1) * w, y: (da.y + b.y) / 2 - caso(.1, .6) * w }, r = w * caso(.19, .27); let fatto = false, prima = da;
        metti({ t: -i * ogni, vita: sec + .03, passo(s) { const k = Math.min(1, s.t / sec), q = 1 - k, p = { x: q * q * da.x + 2 * q * k * m.x + k * k * b.x, y: q * q * da.y + 2 * q * k * m.y + k * k * b.y };
          if (k < 1) { punto(col(e)[1], p.x, p.y, r * 2.1, .55); pezzo(F.forma, p.x, p.y, r, /saetta|scheggia|cristallo|goccia/.test(F.forma) ? verso(prima, p) : s.t * 16, 1, col(e)); scintilla(p.x, p.y, col(e)[i % 2], { v: caso(5, 50), vita: caso(.15, .35), r: caso(3, 7), peso: 0 }); prima = p; }
          else if (!fatto) { fatto = true; lampo(b.x, b.y, col(e)[0], w * .5, .2); for (let j = 0; j < 5; j++) vola(e, b.x, b.y, r * .5, { v: caso(80, 320), ang: caso(0, TAU), vita: caso(.25, .5) }); arrivato(i); } } }); } },
    // a front that goes from the attacker to the other side of the table, as wide as the Bench
    onda(e, da, a, w, f = 1, sec = .5) { const g = verso(da, a), d = Math.hypot(a.x - da.x, a.y - da.y) * 1.35, [c1, c2] = col(e);
      for (let j = 0; j < 3; j++) metti({ t: -j * .09, vita: sec, passo(s, k) { const r = d * (.15 + .85 * k), ap = .5 + .25 * f, al = Math.min(1, (1 - k) * 2.2);
        for (const [l, c, A] of [[.34, c2, .25], [.15, c2, .7], [.05, c1, 1]]) { alfa(A * al); cx.strokeStyle = c; cx.lineWidth = w * l * f * (1 - j * .2); cx.beginPath(); for (let i = 0; i <= 26; i++) { const q = g + (i / 26 * 2 - 1) * ap, R = r + Math.sin(i * 1.3 + s.t * 22 + j) * w * .05; cx.lineTo(da.x + Math.cos(q) * R, da.y + Math.sin(q) * R); } cx.stroke(); }
        if (k < .8) for (let i = 0; i < 2; i++) { const q = g + caso(-ap, ap); vola(e, da.x + Math.cos(q) * r, da.y + Math.sin(q) * r, caso(5, 12) * w / 120, { v: caso(100, 320), ang: q, vita: caso(.3, .6) }); } } }); },
    // rings that travel to the target and close around it
    mente(e, da, a, w, f = 1, sec = .6) { const [c1, c2] = col(e);
      for (let j = 0; j < 6; j++) metti({ t: -j * .07, vita: sec, passo(s, k) { const q = Math.min(1, k / .55), p = lungo(da, a, 1 - (1 - q) ** 2), r = k < .55 ? w * (.2 + .6 * q) * f : w * .8 * f * (1 - (k - .55) / .45); alfa(.95 - j * .1); cx.strokeStyle = j % 2 ? c1 : c2; cx.lineWidth = w * .06; cx.beginPath(); for (let i = 0; i <= 40; i++) { const g = i / 40 * TAU, R = r * (1 + .07 * Math.sin(g * 5 + s.t * 14 + j)); cx.lineTo(p.x + Math.cos(g) * R, p.y + Math.sin(g) * R * .8); } cx.stroke(); alfa(.25); cx.lineWidth = w * .18; cx.stroke(); } }); },
    // light that rises around a card: an attack that helps its own side
    aiuto(e, r, w) { const [c1, c2] = col(e), x = r.left + r.width / 2;
      for (let j = 0; j < 3; j++) metti({ t: -j * .16, vita: .7, passo(s, k) { alfa(Math.sin(k * Math.PI)); cx.strokeStyle = j % 2 ? c2 : c1; cx.lineWidth = w * .04 * (1 - k) + 1; cx.beginPath(); cx.ellipse(x, r.bottom - r.height * 1.1 * k, r.width * .72, r.width * .2, 0, 0, TAU); cx.stroke(); } });
      for (let i = 0; i < 18; i++) vola(e, r.left + caso(0, r.width), r.bottom - caso(0, r.height * .6), caso(4, 9) * w / 120, { v: caso(40, 160), ang: -1.57 + caso(-.3, .3), peso: -60, t: caso(0, .4) }); },
  };
}
