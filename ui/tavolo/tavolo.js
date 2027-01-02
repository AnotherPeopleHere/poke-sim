// The graphic table: another look for the same game. The rules, the bot, the menus, the sheets and every tap stay in ui/app.js, which
// draws its table as always: here that table becomes transparent, its buttons are laid exactly over the cards drawn in 3D
// (sopra), and what it lights up (what can be played, where a card can go) is copied on them (specchia).
// Every card is ONE element that stays on the page for the whole game and moves from place to place, so any move can be staged.
//   posti(s)      where each card goes in a state (pure geometry)
//   sistema(s)    brings every card to its place
//   mostra(...)   the direction: reads what changed (differenze.js) and plays it, in order
import { isPokemon, isEnergy } from '../../src/cards.js';
import { hpOf } from '../../src/engine.js';
import { differenze, posizioni, pokemonInGioco } from './differenze.js';
import { creaEffetti, COLORI } from './effetti.js';
import { creaColpi } from './colpi.js';
import { creaCampo } from './campo.js';
import { PEZZI } from './pezzi.js';
import { scenaDi } from './mosse.js';
import { ventaglio } from './ventaglio.js';
import { creaMusica, umore } from './musica.js';
import { CAMPI, VELOCITA, leggi, dorso, vistaHtml } from './aspetto.js';

const $ = q => document.querySelector(q), esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

// db: the cards; icona(card): the html of an Energy symbol; tuo(name): this player is “Tu”
export function creaTavolo({ db, icona, tuo }) {
const casa = document.createElement('div'); casa.id = 'grafico';
casa.innerHTML = '<div id="scena"><div id="campo"></div><div id="aria"></div><div id="tavolo"></div></div><div id="tinta"></div><div id="buio"></div><div id="avviso"></div><canvas id="effetti"></canvas>';
casa.setAttribute('aria-hidden', 'true'); document.body.prepend(casa);
const scena = casa.firstChild, tavolo = scena.lastChild, fx = creaEffetti(casa.lastChild), colpi = creaColpi(fx.pennello), musica = creaMusica();
const calmo = matchMedia('(prefers-reduced-motion: reduce)');
const campo = creaCampo(() => calmo.matches);
let scelto = leggi(), g = null, nodo = -1, stato = null, sotto = 0, vel = 1;   // stato: what the cards on the table show; sotto: who sits at the bottom
const carta = iid => db.get(stato.instances[iid]);
const tipoDi = c => c.types[0] || c.name.replace(' Energy', '');
const colori = c => COLORI[tipoDi(c)] || COLORI.Colorless;

/* ---------- time: everything can be skipped ---------- */
// what is moving now: to skip, every animation goes to its end and every wait is over
let salta = false; const vive = new Set(), attese = new Set();
function anima(el, fr, { duration, delay = 0, ...o }) {
  const a = el.animate(fr, { duration: salta ? 1 : duration / vel, delay: salta ? 0 : delay / vel, ...o }); vive.add(a);
  return a.finished.catch(() => { }).then(() => { vive.delete(a); return a; });
}
const aspetta = ms => salta ? Promise.resolve() : new Promise(r => { const f = () => { clearTimeout(t); attese.delete(f); r(); }, t = setTimeout(f, ms / vel); attese.add(f); });
function veloce() { if (!corre) return; salta = true; for (const a of [...vive]) try { a.finish(); } catch (e) { } for (const f of [...attese]) f(); }

/* ---------- the cards ---------- */
const carte = new Map();   // iid → { el, pos }
function creaCarta(iid) {
  const el = document.createElement('div'); el.className = `carta g${iid[0] === 'a' ? 0 : 1}`; el.dataset.iid = iid; el.innerHTML = '<div class="faccia"></div><div class="dorso"></div>';
  tavolo.append(el); const k = { el, pos: null, disegnata: false }; carte.set(iid, k); return k;
}
// the front is written the first time the card is face up: of 120 cards only a few need a picture
function scopri(iid) {
  const k = carte.get(iid); if (k.disegnata) return; k.disegnata = true;
  const c = carta(iid), f = k.el.firstChild, [c1, c2] = colori(c), pk = isPokemon(c);
  f.style.setProperty('--c1', pk || isEnergy(c) ? c1 : '#dfe5f2'); f.style.setProperty('--c2', pk || isEnergy(c) ? c2 : '#7f8db0');
  k.el.classList.toggle('lucida', c.subtypes.includes('ex'));
  const arte = pk && c.dex ? `<img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${c.dex}.png" alt="">` : isEnergy(c) ? '●' : '★';
  f.innerHTML = `<div class="finta"><b><span>${esc(c.name)}</span>${pk ? `<span>${c.hp}</span>` : ''}</b><div class="arte">${arte}</div>${c.attacks.map(a => `<p><span>${esc(a.name)}</span><span>${esc(a.damage)}</span></p>`).join('')}</div>
    ${c.image ? `<img class="vera" alt="${esc(c.name)}" src="${esc(M.W * devicePixelRatio > 250 && c.imageBig || c.image)}">` : ''}`;
  f.querySelectorAll('img').forEach(i => { i.onerror = () => i.remove(); if (i.className === 'vera') i.onload = () => i.classList.add('ok'); });
}

/* ---------- where everything goes ---------- */
// the camera of the images: size, horizon of the perspective, tilt, centre of the field, height of an Active card (in their pixels)
const QUADRO = { w: 1344, h: 756, prospettiva: 1300, occhio: 302.4, piega: 30, centro: 364, carta: 132.2 };
let M = {};   // the measures of the table for this screen
// on a phone the bars of the simulator take a strip at the top and one at the bottom: the table stays between them
const FASCIA = { su: 88, giu: 106, da: 150, a: 752 };
function misure() {
  // the image fits the screen, and the cards follow it: everything is measured on QUADRO and then enlarged by k
  const W0 = innerWidth, H0 = innerHeight, largo = W0 > H0 * 1.15, alto = H0 - FASCIA.su - FASCIA.giu, pezzo = FASCIA.a - FASCIA.da;
  const k = largo ? Math.min(W0 / 1190, H0 / QUADRO.h) : Math.min(W0 / 410, alto / pezzo), h = QUADRO.carta * k, W = h / 1.397;
  const x0 = (W0 - QUADRO.w * k) / 2, y0 = largo ? (H0 - QUADRO.h * k) / 2 : FASCIA.su + (alto - pezzo * k) / 2 - FASCIA.da * k;
  M = { W, h, largo, k, x0, y0, W0, H0, piega: QUADRO.piega, cy: y0 + QUADRO.centro * k, att: h * .56, pan: h * 1.52, mano: h * (largo ? 2.46 : 2.42), lato: largo ? W * 4 : W0 / 2 - W * .62,
    angolo: H0 > 500 ? 375 : 215 };   // angolo: on a wide screen the corners at the bottom belong to the bars
  document.documentElement.style.setProperty('--W', W + 'px'); document.body.classList.toggle('largo', largo); tavolo.style.top = M.cy + 'px';
  tavolo.querySelectorAll('.posto').forEach(e => e.remove());
  for (const p of [0, 1]) {
    const posto = (x, y, w, h, c = '') => { const e = document.createElement('div'); e.className = 'posto ' + c; Object.assign(e.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' }); tavolo.append(e); };
    if (!p) { posto(0, M.att, W, h, 'meta attivo'); posto(0, M.pan, Math.min(W * 5.5, W0 - 12), h * .84, 'meta panchina'); }   // where a card of the hand can go: seen only then
    if (largo) continue;   // on a wide screen the places are already painted in the image
    for (const z of ['deck', 'discard']) { const d = pila(p ? 1 - sotto : sotto, z); posto(d.x, d.y, W * d.s, h * d.s); } }
  inquadra();
}
const pila = (p, z) => { const v = p === sotto ? 1 : -1, { W, h, lato, att, largo } = M;
  return largo ? { x: v * (lato + (z === 'deck' ? .42 : -.42) * W), y: v * att, s: .76 } : { x: v * (lato + .18 * W), y: v * (att + (z === 'deck' ? .24 : -.27) * h), s: .46 }; };
const gradi = iid => (parseInt(iid.slice(1), 10) * 37 % 11) - 5;   // a small turn, always the same for a card
function posti(s) {
  const { W, h, lato, att, pan, mano, piega, W0, largo } = M, out = new Map();
  for (const [iid, d] of posizioni(s)) {
    const v = d.p === sotto ? 1 : -1; let q = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, s: 1, vedi: true };
    if (d.z === 'slot') {
      const P = s.players[d.p], n = P.bench.length, att0 = d.posto === 'active', sc = att0 ? 1 : .74, passo = largo ? Math.min(W * 1.05, W * 6.1 / n) : Math.min(W * .84, (W0 - 20) / Math.max(5, n));
      q.x = att0 ? 0 : (d.b - (n - 1) / 2) * passo; q.y = v * (att0 ? att : pan); q.s = sc; q.z = 2;
      if (d.parte === 'cards') { q.z += d.i * .5; q.vedi = d.top; }
      else { q.y += .3 * h * sc * (d.parte === 'tools' ? -1 : 1); q.z = 1; q.s = sc * .4; q.vedi = false; }   // seen only while it flies there: then its symbol is on the Pokémon (segni)
    } else if (d.z === 'hand') {
      const mia = d.p === sotto, sc = mia ? (largo ? .84 : .8) : .42, spazio = mia ? (largo ? Math.min((W0 - 2 * M.angolo) / 1.15, W * 8) : W0 * .85) : W * (largo && scelto.campo === 'stadio' ? 2.5 : 4),   /* between the two screens of the stadium */ passo = Math.min(W * sc * .86, (spazio - W * sc) / Math.max(1, d.n - 1));
      // who sits opposite holds the fan from the other side: it opens towards them. It follows the plane of the cards, or they would cut into each other
      const f = ventaglio(d.i, d.n, passo, mia ? 2.2 : 2.6), giu = v * f.giu;
      q = { ...q, x: f.x, y: v * (mano + (mia ? 0 : -.02 * h)) + giu, z: 22 + d.i * 1.6 - giu * Math.tan(piega * Math.PI / 180), rx: -piega, ry: mia ? 0 : 180, rz: f.gradi, s: sc };
    } else if (d.z === 'deck') { const b = pila(d.p, 'deck'); q = { ...q, ...b, z: 1 + (d.n - d.i) * (largo ? .42 : .2), ry: 180, vedi: d.i === 0 || d.i === d.n - 1 || d.i % 5 === 0 };
    } else if (d.z === 'prizes') { const sc = largo ? .4 : .33, c = d.i % 2, r = Math.floor(d.i / 2);
      q = { ...q, x: -v * (lato + (c - .5) * W * sc * 1.12 * v), y: v * (att + (r - 1) * h * sc * 1.06), z: 1 + r * .8, ry: 180, s: sc };
    } else if (d.z === 'discard') { const b = pila(d.p, 'discard'); q = { ...q, ...b, z: 1 + d.i * .42, rz: gradi(iid), vedi: d.i >= d.n - 3 };
    } else if (d.z === 'stadium') q = { ...q, x: -W * (largo ? 1.25 : .98), rz: 90, s: largo ? .6 : .46 };
    else q = { ...q, ...pila(d.p, 'discard'), vedi: false };
    out.set(iid, q);
  }
  return out;
}
// the rectangle of the screen that holds a card (w and h: its size, if it is not one card)
function schermo(q, w = M.W, h = M.h) {
  const g = Math.PI / 180, P = QUADRO.prospettiva * M.k, oy = M.y0 + QUADRO.occhio * M.k, c = Math.cos(M.piega * g), n = Math.sin(M.piega * g), X = [], Y = [];
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const x1 = a * w / 2 * q.s, y1 = b * h / 2 * q.s, r = q.rz * g, x = x1 * Math.cos(r) - y1 * Math.sin(r), y2 = x1 * Math.sin(r) + y1 * Math.cos(r), e = q.rx * g;
    const y = q.y + y2 * Math.cos(e), z = q.z + y2 * Math.sin(e), f = P / (P - (y * n + z * c)); X.push(M.W0 / 2 + (q.x + x) * f); Y.push(oy + (M.cy + y * c - z * n - oy) * f);
  }
  const l = Math.min(...X), t = Math.min(...Y); return { left: l, top: t, width: Math.max(...X) - l, height: Math.max(...Y) - t };
}

/* ---------- movement ---------- */
const tr = q => `translate3d(${q.x.toFixed(2)}px,${q.y.toFixed(2)}px,${q.z.toFixed(2)}px) rotateX(${q.rx}deg) rotateY(${q.ry}deg) rotateZ(${q.rz.toFixed(2)}deg) scale(${q.s.toFixed(4)})`;
const uguali = (a, b) => a && ['x', 'y', 'z', 'rx', 'ry', 'rz', 's'].every(k => Math.abs(a[k] - b[k]) < .01);
function metti(iid, q) { const k = carte.get(iid) || creaCarta(iid); if (Math.abs(q.ry) < 90) scopri(iid); k.pos = q; k.el.style.transform = tr(q); k.el.classList.toggle('nascosta', !q.vedi); }
// a card to a place, along an arc as high as `arco`
async function muovi(iid, q, { ms = 480, ritardo = 0, arco = 60, curva = 'cubic-bezier(.3,.05,.2,1)' } = {}) {
  const k = carte.get(iid), da = k.pos; if (Math.abs(q.ry) < 90) scopri(iid);
  k.pos = q; k.el.style.transform = tr(q); if (da.vedi || q.vedi) k.el.classList.remove('nascosta');
  const meta = {}; for (const c of ['x', 'y', 'rx', 'ry', 'rz', 's']) meta[c] = (da[c] + q[c]) / 2; meta.z = Math.max(da.z, q.z) + arco;
  const fr = arco ? [{ transform: tr(da), easing: 'cubic-bezier(.4,0,.75,.6)' }, { transform: tr(meta), easing: 'cubic-bezier(.25,.4,.3,1)' }, { transform: tr(q) }] : [{ transform: tr(da), easing: curva }, { transform: tr(q) }];
  await anima(k.el, fr, { duration: ms, delay: ritardo, fill: 'backwards' });
  k.el.classList.toggle('nascosta', !k.pos.vedi);
}
function sistema(s, { ms = 420, scarto = 35, tranne = new Set(), subito = false, arco = 50 } = {}) {
  const todo = []; let n = 0;
  for (const [iid, q] of posti(s)) { if (tranne.has(iid)) continue; const k = carte.get(iid);
    if (!k || subito) { metti(iid, q); continue; }
    if (uguali(k.pos, q) || (!k.pos.vedi && !q.vedi)) { metti(iid, q); continue; }
    const lontano = Math.hypot(k.pos.x - q.x, k.pos.y - q.y) > M.W * .9;
    todo.push(muovi(iid, q, { ms, ritardo: lontano ? scarto * n++ : 0, arco: lontano ? arco : 0 })); }
  return Promise.all(todo);
}
// a gesture of some cards together (a Pokémon with its Energy), from their places and back: frames of {dx,dy,dz,drx,drz,offset,easing}
const gesto = (iids, fr, ms) => Promise.all(iids.map(i => { const { el, pos } = carte.get(i);
  return anima(el, fr.map(f => ({ transform: tr({ ...pos, x: pos.x + (f.dx || 0), y: pos.y + (f.dy || 0), z: pos.z + (f.dz || 0), rx: pos.rx + (f.drx || 0), rz: pos.rz + (f.drz || 0) }), offset: f.offset, easing: f.easing })), { duration: ms }); }));
const rett = iid => carte.get(iid).el.firstChild.getBoundingClientRect();
const centro = iid => { const r = rett(iid); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r }; };
const gruppo = (s, key) => { const { slot } = pokemonInGioco(s).get(key); return { tutte: [...slot.cards, ...slot.energy, ...slot.tools], cima: slot.cards.at(-1), slot }; };

/* ---------- HP, numbers, words ---------- */
function ps(s, finiti = new Set()) {
  const vivi = new Set();
  for (const [key, { slot }] of pokemonInGioco(s)) { const top = slot.cards.at(-1), max = hpOf(s, db, slot), r = finiti.has(key) ? 0 : Math.max(0, max - slot.damage); vivi.add(top); scriviPs(top, r, max); }
  for (const [iid, k] of carte) if (!vivi.has(iid)) k.el.querySelectorAll('.ps,.segni').forEach(x => x.remove());
}
// what is on a Pokémon: its Energy, its Pokémon Tool, its Special Conditions
function segni(s) {
  for (const { slot } of pokemonInGioco(s).values()) {
    const c = slot.cond || {}, el = carte.get(slot.cards.at(-1)).el, cond = [c.rot && { asleep: 'Sonno', confused: 'Confuso', paralyzed: 'Paralisi' }[c.rot], c.poisoned && 'Veleno', c.burned && 'Brucia'].filter(Boolean);
    const h = `${slot.tools.map(i => `<b class="og">${esc(carta(i).name)}</b>`).join('')}${cond.length ? `<span class="co">${cond.map(x => `<b>${x}</b>`).join('')}</span>` : ''}<span class="en">${slot.energy.map(i => `<u style="--c:${colori(carta(i))[1]}">${icona(carta(i))}</u>`).join('')}</span>`;
    let e = el.querySelector('.segni'); if (!e) { e = document.createElement('div'); e.className = 'segni'; el.append(e); } if (e._h !== h) e.innerHTML = e._h = h;
  }
}
function scriviPs(iid, r, max) {
  const el = carte.get(iid).el; let b = el.querySelector('.ps');
  if (!b) { b = document.createElement('div'); b.className = 'ps'; b.innerHTML = '<i></i><b></b>'; el.append(b); }
  const v = r / max; b.style.setProperty('--v', v); b.style.setProperty('--pc', v > .5 ? '#2fbf71' : v > .25 ? '#f0a818' : '#ee3f4d'); b.lastChild.textContent = r;
}
function numero(x, y, t, piccolo) {
  const e = document.createElement('div'); e.className = 'numero' + (piccolo ? ' piccolo' : ''); e.textContent = t; casa.append(e);
  const p = (dy, s) => `translate(${x}px,${y + dy}px) translate(-50%,-50%) scale(${s})`;
  anima(e, [{ transform: p(0, .2), opacity: 0 }, { transform: p(-14, 1.35), opacity: 1, offset: .16 }, { transform: p(-20, 1), opacity: 1, offset: .32 }, { transform: p(-34, 1), opacity: 1, offset: .72 }, { transform: p(-80, .9), opacity: 0 }],
    { duration: piccolo ? 800 : 1250, easing: 'ease-out' }).then(() => e.remove());
}
function avviso(t, c, sotto = '') { const e = $('#avviso'); e.textContent = t; if (sotto) { const x = document.createElement('small'); x.textContent = sotto; e.append(x); } e.style.setProperty('--c', c);
  return anima(e, [{ opacity: 0, transform: 'translateX(-18%) skewX(-8deg)' }, { opacity: 1, transform: 'none', offset: .2, easing: 'linear' }, { opacity: 1, transform: 'translateX(1.5%)', offset: .75, easing: 'ease-in' }, { opacity: 0, transform: 'translateX(18%) skewX(-8deg)' }], { duration: 1200, easing: 'cubic-bezier(.1,.8,.2,1)' }); }
const scossa = f => anima(scena, [0, 1, -.8, .6, -.4, .2, 0].map((k, i) => ({ transform: `translate(${k * f}px,${(i % 2 ? -1 : 1) * k * f * .6}px)` })), { duration: 360 });
function colpo(iid) { const el = carte.get(iid).el; el.classList.add('colpita'); setTimeout(() => el.classList.remove('colpita'), 110 / vel); }

/* ---------- the direction of a move ---------- */
// giu: who sits at the bottom when it is over (with two players on one device the table turns with the turn)
async function mostra(prima, dopo, azione, giu) {
  const d = differenze(prima, dopo), finiti = new Set(d.ko.map(k => k.key)), fuoco = ['#ffe3a8', '#ff5a3c'];
  const mio = prima.players[prima.current].active, altro = prima.players[1 - prima.current].active;
  const giocata = azione.type === 'playTrainer' && d.mosse.find(m => m.iid === azione.card);
  // the long scenes: a tap on the table skips them (app.js waits for the end before it asks something)
  document.body.classList.toggle('in-scena', !!(giocata || d.ko.length || d.premi.length || azione.type === 'attack'));

  if (giocata) await leggiCarta(azione.card, prima.current === sotto);
  if (azione.type === 'ability') await abilita(prima, azione);
  if (azione.type === 'attack' && mio && altro) await attacco(prima, dopo, azione, mio, altro, d, finiti);
  else if (d.danni.length && azione.type === 'choose' && mio && prima.pending?.kind === 'spread') await segnalini(prima, d, mio);
  else if (d.danni.length && azione.type === 'choose' && prima.effect?.kind === 'attack') await seguito(prima, dopo, d, finiti);
  else if (d.danni.length || d.ko.length) { ps(dopo, finiti); for (const x of d.danni) { const c = centro(gruppo(prima, x.key).cima); if (x.n > 0) { colpo(gruppo(prima, x.key).cima); fx.scoppio(c.x, c.y, fuoco, Math.min(.9, .25 + x.n / 250)); } numero(c.x, c.y, (x.n > 0 ? '' : '+') + Math.abs(x.n), x.n < 50); } await aspetta(260); }

  if (d.ko.length) await Promise.all(d.ko.map(k => cade(prima, k)));
  const visti = new Set(d.ko.flatMap(k => k.carte)), arrivo = posti(dopo);
  if (visti.size) await Promise.all([...visti].map((iid, i) => { const q = arrivo.get(iid); return q && muovi(iid, q, { ms: 460, ritardo: i * 60, arco: 90 }); }));
  for (const p of [0, 1]) { const suoi = d.premi.filter(x => x.p === p).map(x => x.iid); if (suoi.length) await prendePremi(dopo, p, suoi, arrivo, p === sotto && giu === sotto); }
  const passa = dopo.phase === 'play' && (prima.phase !== 'play' || prima.turn !== dopo.turn || prima.current !== dopo.current);
  if (passa) { const n = dopo.players[dopo.current].name; avviso(tuo(n) ? 'Tocca a te' : `Turno di ${n}`, dopo.current ? '#ff5d6c' : '#4a9df4').catch(() => { }); await aspetta(420); }
  // the cards drawn by who sits at the bottom are turned in front of everyone, then go to the hand
  const mia = m => m.a.z === 'hand' && m.a.p === sotto && giu === sotto, pesca = prima.phase === 'play' ? d.mosse.filter(m => m.da.z === 'deck' && mia(m)).map(m => m.iid) : [], mie = pesca.slice(0, 7);
  const resto = sistema(dopo, { tranne: new Set([...mie, ...visti, ...d.premi.map(x => x.iid)]) });
  if (mie.length) await mostraCarte(mie, arrivo);
  await resto; ps(dopo); segni(dopo); tabellone(dopo);
  const su = new Set(); for (const m of d.mosse) if (m.a.z === 'slot' && m.da.z !== 'slot' && m.a.p != null && !su.has(m.a.key) && prima.phase === 'play') su.add(m.a.key);
  await Promise.all([...su].map(key => { const x = gruppo(dopo, key), c = centro(x.cima), e = d.mosse.find(m => m.a.key === key && m.a.parte === 'energy' && m.da.z !== 'slot'), col = colori(carta(e ? e.iid : x.cima));
    fx.luccichio(c.r, col, 30); if (e) fx.scoppio(c.x, c.y, col, .32); return gesto(x.tutte, [{}, { dz: 26, easing: 'ease-out' }, {}], 320); }));
}
// a Trainer card that is played: large in the middle, long enough to read its name, then it goes on
async function leggiCarta(iid, mia) {
  const q = { x: 0, y: M.largo ? 0 : M.h * .3, z: 150, rx: -M.piega, ry: 0, rz: 0, s: Math.min(2, M.W0 * .5 / M.W), vedi: true };
  await muovi(iid, q, { ms: 420, arco: 20 }); const c = centro(iid); fx.luccichio(c.r, ['#ffffff', '#ffd76a'], 26); await aspetta(mia ? 380 : 900);
}
async function abilita(s, az) {
  const key = az.target && [...pokemonInGioco(s)].find(([, x]) => x.ref === az.target)?.[0]; if (!key) return;
  const x = gruppo(s, key), c = centro(x.cima), col = colori(carta(x.cima)); fx.carica(c.x, c.y, c.r.width, col, .45); avviso(az.name, col[1]).catch(() => { });
  await gesto(x.tutte, [{}, { dz: 50, offset: .5, easing: 'ease-out' }, {}], 620);
}

// An attack: the Pokémon gathers its strength, makes the gesture that fits the attack (mosse.js), and the blow lands with the looks
// of its element (colpi.js). A great blow darkens the table and brings it closer.
async function attacco(prima, dopo, az, mio, altro, d, finiti) {
  const A = gruppo(prima, mio.cards[0]), B = gruppo(prima, altro.cards[0]), v = prima.current === sotto ? 1 : -1, ko = finiti.has(altro.cards[0]);
  const x = d.danni.find(x => x.key === altro.cards[0]), n = x ? x.n : 0, S = scenaDi(carta(A.cima), az.name, n, ko), c = COLORI[S.elemento] || COLORI.Colorless, { elemento: e, forza: f } = S;
  const ca = centro(A.cima), cb = centro(B.cima), w = Math.max(ca.r.width, cb.r.width), preso = n > 0 || ko, su = { dz: 74, dy: v * 18, drx: v * 8 }, vicino = { x: cb.x, y: cb.y };
  const posa = ms => gesto(A.tutte, [{}, { dz: 70, dy: su.dy * .8, drx: v * 6, offset: .6, easing: 'ease-out' }, su], ms), torna = () => gesto(A.tutte, [su, { dz: 84, dy: su.dy + v * 18, drx: v * 12, offset: .2, easing: 'ease-out' }, su, {}], 720);
  const buio = S.grande && !salta ? [anima($('#buio'), [{ opacity: 0 }, { opacity: 1, offset: .25 }, { opacity: 1, offset: .75 }, { opacity: 0 }], { duration: 1900 }), anima(scena, [{ scale: 1 }, { scale: 1.06, offset: .42, easing: 'ease-in' }, { scale: 1.1, offset: .5, easing: 'ease-out' }, { scale: 1 }], { duration: 1900 })] : [];
  const nome = avviso(az.name, c[1]);
  // the type of who attacks: its symbol, its mark that follows the card in all it does, its colour over the whole table. The Pokémon
  // that is hit then carries for a moment the mark of the element of the blow
  const tinta = $('#tinta'); tinta.style.setProperty('--c', COLORI[S.tipo]?.[1] || COLORI.Colorless[1]); tinta.classList.toggle('scura', S.tipo === 'Darkness');
  const colora = anima(tinta, [{ opacity: 0 }, { opacity: 1, offset: .3 }, { opacity: 1, offset: .7 }, { opacity: 0 }], { duration: 1900 });
  if (!salta) { colpi.marchio(S.tipo, () => rett(A.cima), w, .75); colpi.firma(S.tipo, () => rett(A.cima), w, S.gesto === 'aiuto' ? 1.1 : 1.35, .8 + f * .25); }
  // where the blow lands: the HP, the number, the card that is thrown back
  const arriva = async () => {
    ps(ko ? prima : dopo, finiti); const altri = aiFianchi(prima, d, altro.cards[0], e, w);
    if (preso) { colpo(B.cima); if (!salta) { colpi.impatto(e, cb.x, cb.y, w, f, v > 0 ? -1.57 : 1.57); colpi.firma(e, () => rett(B.cima), w, .8 + f * .35, .7 + f * .35); } scossa((S.grande ? 12 : 6) + n / 24); urto(ko ? Math.max(n, 160) : n, ko); if (n) aspetta(170).then(() => numero(cb.x, cb.y - (S.grande ? .1 : .3) * cb.r.height, n > 0 ? n : `+${-n}`)); 
      await gesto(B.tutte, [{}, { dy: -v * 24 * f, dz: 10, drz: 7 * f, drx: -v * 14, offset: .16, easing: 'ease-out' }, { dy: -v * 8, drz: -4, offset: .42 }, { drz: 2, offset: .68 }, {}], 620); }
    await altri; };

  if (S.gesto === 'aiuto' || S.gesto === 'disturbo') {
    salta || (S.gesto === 'aiuto' ? colpi.aiuto(e, ca.r, w) : fx.carica(ca.x, ca.y, ca.r.width, c, .3)); await posa(520);
    if (S.gesto === 'disturbo') { salta || colpi.mente(e, ca, vicino, w, .9, .62); await aspetta(380); colpo(B.cima); }
    await Promise.all([gesto(A.tutte, [su, {}], 420), arriva(), S.gesto === 'disturbo' && gesto(B.tutte, [{}, { drz: 3, dz: 8 }, { drz: -3, dz: 8 }, { drz: 2, dz: 4 }, {}], 480)]);
  } else if (S.tocca) {
    salta || fx.carica(ca.x, ca.y, ca.r.width, c, .6);
    await posa(S.gesto === 'tuffo' ? 560 : 680);
    const dy = carte.get(B.cima).pos.y - carte.get(A.cima).pos.y, dx = carte.get(B.cima).pos.x - carte.get(A.cima).pos.x; let fine, ms;
    if (S.gesto === 'tuffo') { ms = 980; fine = .5;   // up, a moment in the air over the other, and down
      salta || setTimeout(() => salta || colpi.scia(e, { x: cb.x, y: cb.y - w * 1.6 }, cb, w, .1), ms * .42 / vel);
      fine = gesto(A.tutte, [{ ...su, easing: 'cubic-bezier(.2,.7,.3,1)' }, { dz: 300, dy: dy * .5, dx: dx * .5, drx: 0, drz: -6, offset: .3, easing: 'ease-in-out' }, { dz: 320, dy: dy * .82, dx, drz: 4, offset: .4, easing: 'cubic-bezier(.8,0,1,.8)' }, { dz: 34, dy: dy * .8, dx, offset: .5, easing: 'cubic-bezier(.1,.7,.3,1)' }, { dz: 70, dy: dy * .5, offset: .66, easing: 'ease-in-out' }, {}], ms);
      await aspetta(ms * .5);
    } else { ms = 760; const storto = { artigli: 14, pugno: -12, carica: 0, morso: 0 }[S.gesto];
      salta || colpi.scia(e, ca, lungoVia(ca, cb, .7), w, .2);
      fine = gesto(A.tutte, [{ ...su, easing: 'cubic-bezier(.6,0,1,.6)' }, { dz: 60, dy: dy * .66, dx: dx * .66, drx: -v * 10, drz: storto, offset: .32, easing: 'cubic-bezier(.1,.7,.3,1)' }, { dz: 46, dy: dy * .5, drz: -storto * .6, offset: .5, easing: 'ease-in-out' }, {}], ms);
      if (S.gesto === 'morso') { await aspetta(90); salta || colpi.morso(e, cb.x, cb.y, w, f); await aspetta(160); } else await aspetta(ms * .32); }
    if (!salta && preso) { if (S.gesto === 'artigli') colpi.artigli(e, cb.x, cb.y, w, f); if (S.gesto === 'pugno') colpi.pugno(e, cb.x, cb.y, w, f); if (S.gesto === 'tuffo') fx.pennello.anello(cb.x, cb.y, c[0], w * 2.2 * f, .6); }
    await Promise.all([fine, arriva()]);
  } else {
    salta || fx.carica(ca.x, ca.y + v * ca.r.height * .2, ca.r.width, c, .75); su.dy = v * M.h * .42; await posa(680); const fine = torna(), bocca = { x: ca.x, y: ca.y + v * ca.r.height * .12 };
    if (S.gesto === 'raggio') { salta || colpi.raggio(e, bocca, vicino, w, f, .62); await aspetta(e === 'Lightning' ? 60 : 150); }
    else if (S.gesto === 'proiettili') { const q = Math.round(3 + 4 * f); salta || colpi.proiettili(e, bocca, vicino, w, q); await aspetta(340 + (q - 1) * 35); }   // it lands on the middle one: the last ones still hit
    else if (S.gesto === 'onda') { salta || colpi.onda(e, bocca, vicino, w, f); await aspetta(300); }
    else { salta || colpi.mente(e, bocca, vicino, w, f); await aspetta(560); }
    await Promise.all([fine, arriva()]);
  }
  await Promise.all([nome, colora, ...buio]); if (!d.ko.length) await aspetta(100);
}
const lungoVia = (p, q, k) => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });
// the other Pokémon that an attack touches: the Bench, or who attacks and hurts itself; HP that come back are a light, not a blow
const aiFianchi = (prima, d, tranne, e, w) => Promise.all(d.danni.filter(x => x.key !== tranne).map(async (x, i) => { await aspetta(90 + i * 70); const { cima } = gruppo(prima, x.key), c = centro(cima);
  if (x.n > 0) { colpo(cima); salta || colpi.impatto(e, c.x, c.y, w * .7, .55); } else salta || fx.luccichio(c.r, ['#d9ffe2', '#3ddc76'], 26); numero(c.x, c.y, (x.n > 0 ? '' : '+') + Math.abs(x.n), true); await aspetta(320); }));
// an attack that asks where to strike: after the choice, its pieces fly to the Pokémon chosen
async function seguito(prima, dopo, d, finiti) {
  const E = prima.effect, io = [...pokemonInGioco(prima)].find(([, x]) => x.ref === E.ref), B = d.danni.filter(x => x.n > 0 && x.key !== io?.[0]);
  if (io && B.length) { const a = centro(gruppo(prima, io[0]).cima), S = scenaDi(carta(gruppo(prima, io[0]).cima), E.name.split('|')[1], B[0].n);
    await Promise.all(B.map(async (x, i) => { await aspetta(i * 90); const { cima, tutte } = gruppo(prima, x.key), b = centro(cima), w = a.r.width; salta || colpi.proiettili(S.elemento, a, b, w * .9, 3, .4, .05); await aspetta(420);
      colpo(cima); salta || colpi.impatto(S.elemento, b.x, b.y, w * .85, S.forza); scossa(5); numero(b.x, b.y, x.n); await gesto(tutte, [{}, { drz: 6, dz: 10 }, { drz: -4 }, {}], 420); })); }
  ps(dopo, finiti); await aiFianchiResto(prima, d, B); await aspetta(160);
}
const aiFianchiResto = (prima, d, fatti) => aiFianchi(prima, { danni: d.danni.filter(x => !fatti.includes(x)) }, null, 'Colorless', M.W);
// the counters of an attack: a spirit for each one, from the attacker to the Pokémon that gets it
async function segnalini(prima, d, mio) {
  const c = centro(gruppo(prima, mio.cards[0]).cima), tocchi = [];
  for (const x of d.danni) { const { slot, cima } = gruppo(prima, x.key); if (x.n < 0) { const q = centro(cima); numero(q.x, q.y, `+${-x.n}`, true); } for (let i = 1; i <= x.n / 10; i++) tocchi.push({ cima, r: hpOf(prima, db, slot) - slot.damage - 10 * i, max: hpOf(prima, db, slot), i }); }
  tocchi.sort((a, b) => a.i - b.i);
  await Promise.all(tocchi.map(async (t, k) => { await aspetta(k * 110); const a = centro(t.cima); await Promise.race([fx.spirito(c, a, ['#e9d0ff', '#8f4dff'], .62), aspetta(620)]);
    colpo(t.cima); fx.scoppio(a.x, a.y, ['#e9d0ff', '#8f4dff'], .3); numero(a.x + (t.i % 2 ? -14 : 14), a.y - 10, '10', true); scriviPs(t.cima, Math.max(0, t.r), t.max); scossa(3); }));
  await aspetta(260);
}
async function cade(prima, k) {
  const { tutte, cima } = gruppo(prima, k.key), el = carte.get(cima).el;
  el.classList.add('ko'); el.querySelectorAll('.ps,.segni').forEach(x => x.remove()); scossa(5);
  const ko = avviso('KO', '#ff4052'); tifo();
  await gesto(tutte, [{}, { drz: -3, dz: 14 }, { drz: 3, dz: 20 }, { drz: -3, dz: 24 }, { drz: 0, dz: 26 }], 520);
  fx.polvere(rett(cima), [...colori(carta(cima)), '#ffffff']);
  const via = await Promise.all(tutte.map(i => anima(carte.get(i).el.firstChild, [{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 0 100% 0)' }], { duration: 620, easing: 'ease-in', fill: 'forwards' }))); await ko;
  el.classList.remove('ko'); via.forEach(a => a.cancel());
}
// Prize cards: they light up where they lie, rise, and go to the hand of who takes them, by way of the middle of the table. Whose
// they are turns them for everyone to see; the ones of who sits opposite stay face down
async function prendePremi(s, p, iids, arrivo, scoperti) {
  const ORO = ['#fff4b8', '#ffcb05'], n = iids.length, nome = s.players[p].name, resta = s.players[p].prizes.length, { W, W0, piega, largo } = M;
  const quanti = n === 1 ? 'un Premio' : `${n} Premi`;
  avviso(tuo(nome) ? `Prendi ${quanti}` : `${nome} prende ${quanti}`, ORO[1], !resta ? 'era l’ultimo!' : resta === 1 ? 'ne manca 1' : `ne mancano ${resta}`).catch(() => { });
  await Promise.all(iids.map(async (iid, i) => { const k = carte.get(iid), c = centro(iid); salta || fx.carica(c.x, c.y, c.r.width, ORO, .45);
    await muovi(iid, { ...k.pos, z: k.pos.z + 46, s: k.pos.s * 1.18 }, { ms: 460, ritardo: i * 90, arco: 0 }); const d = centro(iid); salta || fx.luccichio(d.r, ORO, 22); }));
  tabellone(s);
  if (scoperti) return mostraCarte(iids, arrivo, true);
  const sc = Math.min(largo ? 1.05 : .95, (W0 - 24) / (n * W * 1.25)), v = p === sotto ? 1 : -1;
  await Promise.all(iids.map(async (iid, i) => {
    await muovi(iid, { x: (i - (n - 1) / 2) * W * sc * 1.12, y: v * M.h * .5, z: 150, rx: -piega, ry: 180, rz: 0, s: sc, vedi: true }, { ms: 520, ritardo: i * 110, arco: 30 });
    const c = centro(iid); if (!salta) { fx.scoppio(c.x, c.y, ORO, .55); fx.luccichio(c.r, ORO, 34); }
    await aspetta(420 + (n - 1 - i) * 110); await muovi(iid, arrivo.get(iid), { ms: 460, ritardo: i * 80, arco: 20 }); }));
}
async function mostraCarte(iids, arrivo, oro) {
  const n = iids.length, { W, W0, piega, largo } = M, sc = Math.min(n > 2 ? 1.2 : largo ? 1.75 : 1.6, (W0 - 24) / (n * W * 1.25)), passo = W * sc * 1.1;
  await Promise.all(iids.map(async (iid, i) => {
    const su = { x: (i - (n - 1) / 2) * passo, y: M.h * .25, z: 170, rx: -piega, rz: 0, s: sc, vedi: true };
    if (oro) { const c = centro(iid); fx.luccichio(c.r, ['#fff4b8', '#ffcb05'], 18); }
    await muovi(iid, { ...su, ry: 180 }, { ms: 460, ritardo: i * 130, arco: 20 });
    await muovi(iid, { ...su, ry: 0 }, { ms: 420, arco: 30 });
    const c = centro(iid); fx.luccichio(c.r, oro ? ['#fff4b8', '#ffcb05'] : ['#ffffff', '#4a9df4'], oro ? 50 : 24); if (oro) fx.scoppio(c.x, c.y, ['#fff4b8', '#ffcb05'], .5);
    await aspetta((oro ? 620 : 380) + (n - 1 - i) * 130);
    await muovi(iid, arrivo.get(iid), { ms: 460, ritardo: i * 90, arco: 10 }); }));
}

/* ---------- the place ---------- */
// the whole place feels a blow of n damage: what is in the picture moves (campo.js), and if it was strong something falls or flies
function urto(n, ko) {
  if (salta || n <= 0) return; const f = Math.min(1.25, .12 + n / 220); campo.urto(f, ko); if (n < 90) return;
  const { vola } = colpi, { scintilla, metti, caso, cx } = fx.pennello, k = M.k, D = PEZZI[scelto.campo], q = Math.round(26 * f);
  const su = ([, x, y, rx, ry]) => [M.x0 + (x + caso(-.8, .8) * rx) * k, M.y0 + (y + caso(-.8, .5) * ry) * k], visibile = ([x]) => x > -30 && x < innerWidth + 30;
  const posti = D.pezzi.filter(z => visibile(su(z))), dove = () => posti.length > 2 ? su(posti[Math.floor(caso(0, posti.length))]) : [caso(0, innerWidth), M.y0 + caso(0, 110) * k], lento = () => caso(.1, .55), giu = 1.57;
  const riva = (a, b) => [caso(0, innerWidth), M.y0 + caso(a, b) * k], bordo = () => { const g = caso(0, 6.283), x = 672 + Math.cos(g) * 625, y = 372 + Math.sin(g) * 335; return [M.x0 + x * k, M.y0 + y * k]; };
  const CADE = {
    foglie: () => { const [x, y] = dove(); vola('Grass', x, y, caso(8, 15) * k, { v: caso(30, 150), ang: giu + caso(-1.4, 1.4), peso: 90, vita: caso(1.1, 2.1), t: lento() }); },
    neve: () => { const [x, y] = dove(); for (let i = 0; i < 4; i++) scintilla(x, y, '#ffffff', { v: caso(20, 130), ang: giu + caso(-1, 1), peso: 220, r: caso(3, 8) * k, vita: caso(.6, 1.4) }); if (caso() > .7) vola('Fighting', x, y, caso(4, 8) * k, { v: caso(40, 140), ang: giu + caso(-1, 1), t: lento() }); },
    spruzzi: () => { const [x, y] = riva(40, 92); vola('Water', x, y, caso(7, 15) * k, { v: caso(160, 430) * f * k, ang: -1.57 + caso(-.5, .5), peso: 700, vita: caso(.7, 1.1), t: lento() }); const [a, b] = bordo(); scintilla(a, b, '#f3d58f', { v: caso(50, 190), ang: -1.57 + caso(-.7, .7), r: caso(2, 6) * k, peso: 420, vita: caso(.4, .9) }); },
    lava: () => { const [x, y] = bordo(); vola('Fire', x, y, caso(6, 14) * k, { v: caso(190, 520) * f * k, ang: -1.57 + caso(-.45, .45), peso: 620, vita: caso(.7, 1.2), t: lento() }); },
    azzurre: () => { const [x, y] = bordo(); for (let i = 0; i < 3; i++) scintilla(x, y, i ? '#38c6ff' : '#d8f6ff', { v: caso(120, 430) * f * k, ang: -1.57 + caso(-.5, .5), peso: 260, r: caso(4, 11) * k, vita: caso(.6, 1.2) }); },
    schegge: () => { const [x, y] = dove(); vola('ghiaccio', x, y, caso(6, 13) * k, { v: caso(80, 300) * f, ang: caso(0, 6.283), peso: 260, vita: caso(.6, 1.2), t: lento() }); scintilla(x, y, '#9fe8ff', { v: caso(30, 160), vita: caso(.5, 1.1), peso: 30 }); },
    sassi: () => { const [x, y] = [caso(0, innerWidth), M.y0 + caso(-10, 120) * k]; vola('Fighting', x, y, caso(4, 10) * k, { v: caso(20, 90), ang: giu, peso: 760, vita: caso(.6, 1.1), t: lento() }); scintilla(x, y, '#a9b59a', { v: caso(10, 80), ang: giu, peso: 160, r: caso(3, 8) * k, vita: caso(.6, 1.3) }); },
    luccichii: () => { const [x, y] = dove(); scintilla(x, y, '#ffe6a8', { v: caso(40, 180), ang: -1.57 + caso(-1, 1), peso: 320, r: caso(2, 6) * k, vita: caso(.4, .8) }); },
    coriandoli: () => { const c = ['#ff4f74', '#ffd53d', '#3aa0ff', '#4be08a', '#ffffff'][Math.floor(caso(0, 5))], x0 = caso(0, innerWidth), v = caso(90, 200), z = caso(0, 6), l = caso(5, 9) * k; metti({ t: -lento(), vita: caso(1.4, 2.4), passo(s, e) { cx.globalCompositeOperation = 'source-over'; cx.globalAlpha = Math.min(1, (1 - e) * 3); cx.fillStyle = c; cx.save(); cx.translate(x0 + Math.sin(s.t * 3 + z) * 22, M.y0 - 10 + v * s.t); cx.rotate(s.t * 4 + z); cx.scale(1, Math.cos(s.t * 9 + z)); cx.fillRect(-l, -l * .6, l * 2, l * 1.2); cx.restore(); cx.globalCompositeOperation = 'lighter'; } }); },
  };
  if (D.cade === 'coriandoli') { if (ko) for (let i = 0; i < 70; i++) CADE.coriandoli(); return; }   // confetti only for a Knock Out
  for (let i = 0; i < q; i++) CADE[D.cade]();
}
// the place: its image, as large as the camera wants it, and behind it the same image blurred, for the screens of another shape
function veste() {
  scelto = leggi(); vel = VELOCITA[scelto.vel][1]; musica.volume(scelto.musica); fx.velocita(vel); const { campo: luogo, ora } = scelto, d = document.documentElement.style;
  scelto.bustine.forEach((b, p) => { d.setProperty(`--a${p}`, b.c1); d.setProperty(`--m${p}`, dorso(b)); });
  scena.firstChild.innerHTML = `<div class="dietro">${vistaHtml(luogo, ora, true)}</div><div class="quadro">${vistaHtml(luogo, ora)}</div>${luogo === 'stadio' ? [1, 0].map(p => `<div class="schermo s${p}"><b></b><span></span><em></em></div>`).join('') : ''}`;
  campo.vesti($('.quadro'), luogo);
}
function inquadra() {
  const { k, x0, y0 } = M; scena.style.perspective = `${QUADRO.prospettiva * k}px`; scena.style.perspectiveOrigin = `50% ${y0 + QUADRO.occhio * k}px`; tavolo.style.transform = `rotateX(${QUADRO.piega}deg)`;
  const q = $('.quadro'); Object.assign(q.style, { left: x0 + 'px', top: y0 + 'px', width: QUADRO.w * k + 'px', height: QUADRO.h * k + 'px' }); q.classList.toggle('lati', x0 > 1); q.classList.toggle('sopra', y0 > 1 || y0 + QUADRO.h * k < innerHeight - 1);
  scena.firstChild.style.setProperty('--k', k); campo.misura(q); aria();
}
// some seats of the far stand of the stadium
const tribuna = n => Array.from({ length: n }, (_, i) => [M.x0 + (90 + (i * .618034 % 1) * 1160) * M.k, M.y0 + (8 + (i * .3819 % 1) * 86) * M.k]).filter(([x]) => x > 0 && x < innerWidth);
// what moves in the air: flashes in the stands, snow, fireflies, embers (each one a class in style.css)
function aria() {
  const c = CAMPI[scelto.campo], tipo = (scelto.ora === 'notte' && c.notte) || c.aria || '', e = $('#aria'); e.className = tipo;
  e.innerHTML = !tipo ? '' : (tipo === 'flash' ? tribuna(16) : Array.from({ length: innerWidth > 760 ? 42 : 24 }, (_, i) => [(i * .618034 % 1) * innerWidth, (i * .3819 % 1) * innerHeight])).map(([x, y], i) => `<i style="left:${x.toFixed(0)}px;top:${y.toFixed(0)}px;--k:${(i * .7548 % 1).toFixed(2)}"></i>`).join('');
}
// the crowd of the stadium cheers at a Knock Out
function tifo() { if (scelto.campo === 'stadio') tribuna(46).forEach(([x, y], i) => setTimeout(() => salta || fx.luccichio({ left: x - 6, right: x + 6, top: y - 6, bottom: y + 6 }, ['#ff4f74', '#ffffff', '#ffd53d'], 3), i * 14 / vel)); }
// the big screens of the stadium: who plays, and the Prize cards left
function tabellone(s) { s.players.forEach((P, p) => { const e = $(`.schermo.s${p}`); if (!e) return; e.children[0].textContent = P.name; e.children[1].innerHTML = Array.from({ length: 6 }, (_, i) => `<i class="${i < P.prizes.length ? 'su' : ''}"></i>`).join(''); e.children[2].textContent = P.prizes.length; }); }

/* ---------- the table of the simulator, laid over this one ---------- */
const metteSu = (e, r) => Object.assign(e.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
function sopra(s) {
  const P = posti(s), T = $('#app .table'); if (!T) return;
  const primi = [0, 1].map(p => { const sc = M.largo ? .4 : .33, v = p === sotto ? 1 : -1; return schermo({ x: -v * M.lato, y: v * M.att, z: 1, rx: 0, rz: 0, s: 1 }, M.W * sc * 2.2, M.h * sc * 3.2); });
  T.querySelectorAll('.slot[data-ref]').forEach(e => metteSu(e, schermo(P.get(e.dataset.k.slice(1)) && P.get(cimaDi(s, e.dataset.ref)))));
  T.querySelectorAll('.hand [data-card]').forEach(e => metteSu(e, schermo(P.get(e.dataset.card))));
  T.querySelectorAll('.desk[data-zone],.desk [data-zone]').forEach(e => { const [p, z] = e.dataset.zone.split(':'); metteSu(e, z === 'prizes' ? primi[p] : schermo({ rx: 0, rz: 0, z: 1, ...pila(+p, z) })); });
  // the empty places of who plays: one target as large as the Bench, one for the Active Spot
  const base = { x: 0, z: 0, rx: 0, rz: 0, s: 1 }, vuoti = [...T.querySelectorAll('.half.bottom .bench .slot:not([data-ref])')];
  vuoti.forEach((e, i) => { e.hidden = i > 0; if (!i) metteSu(e, schermo({ ...base, y: M.pan }, Math.min(M.W * 5.5, M.W0 - 12), M.h * .84)); });
  T.querySelectorAll('.half.bottom .slot.big.empty').forEach(e => metteSu(e, schermo({ ...base, y: M.att })));
  if (s.stadium) { const e = document.createElement('button'); e.type = 'button'; e.className = 'st-su'; e.dataset.stadium = 1; e.setAttribute('aria-label', carta(s.stadium.card).name); metteSu(e, schermo(P.get(s.stadium.card))); T.querySelector('.field-all').append(e); }
  const mano = T.querySelector('.handwrap'), h = schermo({ ...base, y: M.mano, z: 22, rx: -M.piega, s: M.largo ? .84 : .8 }); mano.style.top = h.top + 'px';
  document.body.style.setProperty('--tb', T.querySelector('.tb').offsetHeight + 'px'); document.body.style.setProperty('--su', T.querySelector('.half.top .bar').offsetHeight + 'px'); document.body.style.setProperty('--mid', T.querySelector('.mid').offsetHeight + 'px');
  specchia();
}
const cimaDi = (s, ref) => { const [p, z, i] = ref.split(':'), sl = z === 'active' ? s.players[p].active : s.players[p].bench[i]; return sl.cards.at(-1); };
// what the simulator lights up, copied on the cards: it changes its classes at many moments, so they are watched
const SPIE = { can: 'usabile', 'aim-t': 'meta-qui', 'aim-s': 'presa', 'aim-c': 'presa', sel: 'su' };
function specchia() {
  const T = $('#app .table'); if (!T || !g) return; const s = g.state, scelta = T.classList.contains('picking'), mira = T.classList.contains('aim-d');
  const su = (iid, e, spenta) => { const k = carte.get(iid); if (!k) return; const c = k.el.classList; for (const n of new Set(Object.values(SPIE))) c.toggle(n, Object.keys(SPIE).some(x => SPIE[x] === n && e.classList.contains(x))); c.toggle('spenta', spenta); viste.add(iid); };
  const viste = new Set();
  T.querySelectorAll('.slot[data-ref]').forEach(e => su(cimaDi(s, e.dataset.ref), e, !e.classList.contains('aim-t') && (scelta || mira && !!e.closest('.half.bottom'))));
  T.querySelectorAll('.hand [data-card]').forEach(e => { su(e.dataset.card, e, scelta); carte.get(e.dataset.card)?.el.classList.toggle('alza', e.classList.contains('can')); });
  const st = T.querySelector('.stad-chip'); if (st && s.stadium) su(s.stadium.card, st, false);
  for (const [iid, k] of carte) if (!viste.has(iid)) k.el.classList.remove('spenta', 'alza', ...Object.values(SPIE));
  const acceso = q => !!T.querySelector(q); tavolo.querySelector('.meta.attivo')?.classList.toggle('accesa', acceso('.slot.big.empty.aim-t')); tavolo.querySelector('.meta.panchina')?.classList.toggle('accesa', acceso('.bench .slot.aim-t:not([data-ref])'));
}
let presto = 0; new MutationObserver(() => { if (!attivo() || presto) return; presto = requestAnimationFrame(() => { presto = 0; specchia(); }); }).observe($('#app'), { subtree: true, attributes: true, attributeFilter: ['class'] });
const attivo = () => document.body.classList.contains('grafico');

/* ---------- from the simulator ---------- */
let fila = Promise.resolve(), corre = 0, ultimo = null;   // ultimo: the last state asked for, even if the cards are still on their way
// one thing at a time: a new one brings the one before to its end
function inFila(f) {
  veloce(); corre++;
  fila = fila.then(async () => { salta = corre > 1; try { await f(); } catch (e) { console.warn('tavolo grafico', e); } })
    .then(() => { corre--; if (corre) return; salta = false; document.body.classList.remove('in-scena'); ferma(); });
}
// every card exactly where it must be
function ferma() { if (!g) return; stato = g.state; sistema(stato, { subito: true }); ps(stato); segni(stato); tabellone(stato);
  const io = stato.players.findIndex(P => tuo(P.name)); musica.per(umore(stato, io < 0 ? null : io)); }
function disegna(G, giu) {
  const s = G.state, nuovo = G !== g, prima = ultimo, da = nodo; ultimo = s; document.body.classList.add('grafico');
  if (nuovo) { veloce(); g = G; for (const { el } of carte.values()) el.remove(); carte.clear(); stato = s; sotto = giu; veste(); misure();
    nodo = G.cursor;
    const inizio = G.line().past.length <= 2 && s.phase === 'setup' && !calmo.matches;
    if (inizio) { const P = posti(s); for (const [iid] of P) metti(iid, { ...pila(iid[0] === 'a' ? 0 : 1, 'deck'), z: 8, rx: 0, ry: 180, rz: 0, vedi: true }); inFila(async () => { tabellone(s); await aspetta(200); await sistema(s, { ms: 420, scarto: 45 }); }); }
    else inFila(async () => { }); }
  else if (G.cursor !== nodo) {
    nodo = G.cursor; const n = G.nodes[nodo];
    inFila(async () => {
      stato = s; if (calmo.matches) { sotto = giu; return; }
      if (n.parent === da && n.action) await mostra(prima, s, n.action, giu);
      if (giu !== sotto) { sotto = giu; }
      ps(s); segni(s); await sistema(s, { ms: 380, scarto: 0 });
    });
  }
  const era = sotto; sotto = giu; sopra(s); sotto = era;   // the buttons are at once where the cards are going
}
addEventListener('pointermove', e => { if (attivo() && e.pointerType === 'mouse' && !calmo.matches) { tavolo.style.setProperty('--hx', `${e.clientX / innerWidth * 180 - 40}%`); tavolo.style.setProperty('--hy', `${e.clientY / innerHeight * 180 - 40}%`); } });   // the light runs on the shiny cards
// the mouse over a card of the hand lifts it
document.addEventListener('pointerover', e => { if (!attivo() || e.pointerType !== 'mouse') return; const x = e.target.closest?.('.hand [data-card]'); for (const [iid, k] of carte) k.el.classList.toggle('sotto-mouse', !!x && x.dataset.card === iid); });
document.addEventListener('click', e => { if (!attivo() || !document.body.classList.contains('in-scena') || !e.target.closest('.table')) return; veloce(); if (!e.target.closest('.tb,.bar,.mid,.recap')) { e.stopPropagation(); e.preventDefault(); } }, true);

return {
  disegna,
  // after the last thing shown (at once if nothing moves)
  fermo: async () => { while (corre) await fila; },
  // the choices of “Aspetto” have changed
  vesti() { if (!g || !attivo()) return; veste(); misure(); tabellone(g.state); },
  misura() { if (!g || !attivo()) return; misure(); veloce(); ferma(); },
  via() { document.body.classList.remove('grafico', 'largo', 'in-scena'); veloce(); musica.per(null); campo.via(); g = null; nodo = -1; },
  musica: musica.stato, campo: campo.stato, urto,
};
}
