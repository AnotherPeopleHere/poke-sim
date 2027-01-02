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
  return {
    impatto,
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
