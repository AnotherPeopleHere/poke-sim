// Graphic prototype of the table. The rules are those of the real engine (../src); here there is only how a move looks.
// The idea to try: every card is ONE element that stays on the page for the whole game and moves from place to place,
// while the simulator (ui/app.js) writes the table again at every move. So any move can be staged: lift, turn, hit, fall.
//   posti(s)      where each card goes in a state (pure geometry)
//   sistema(s)    brings every card to its place
//   mostra(...)   the direction: reads what changed (differenze.js) and plays it, in order
// Nothing is saved: the game of the simulator, in localStorage, is never read nor written.
import { createDb, isPokemon, isEnergy } from '../src/cards.js';
import { hpOf } from '../src/engine.js';
import { creaScena } from './scena.js';
import { differenze, posizioni, pokemonInGioco } from './differenze.js';
import { creaEffetti, COLORI } from './effetti.js';
import { creaStadio, STADI } from './stadio.js';
import { leggi, salva, MOTIVI, TINTE } from './bustine.js';

const $ = q => document.querySelector(q), esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const tavolo = $('#tavolo'), scena = $('#scena'), fx = creaEffetti($('#effetti')), stadio = creaStadio($('#stadio')), scelto = leggi();
const calmo = matchMedia('(prefers-reduced-motion: reduce)');
let db, g, inizio, passi, vel = 1, occupato = false, auto = false, scelte = [], conte = [], messaggio = '';
const S = () => g.state, carta = iid => db.get(S().instances[iid]);
const aspetta = ms => new Promise(r => setTimeout(r, ms / vel));
const tipoDi = c => c.types[0] || c.name.replace(' Energy', '');
const colori = c => COLORI[tipoDi(c)] || COLORI.Colorless;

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
    ${c.image ? `<img class="vera" alt="${esc(c.name)}" src="${esc(c.imageBig || c.image)}">` : ''}`;
  f.querySelectorAll('img').forEach(i => { i.onerror = () => i.remove(); if (i.className === 'vera') i.onload = () => i.classList.add('ok'); });
}

/* ---------- where everything goes ---------- */
let M = {};   // the measures of the table for this screen
function misure() {
  const W0 = innerWidth, largo = W0 > 760, alto = 46, basso = largo ? 16 : 128, H = innerHeight - alto - basso;
  const W = Math.max(52, Math.min(H / (largo ? 5.25 : 5.3) / 1.397, W0 / 4.2)), h = W * 1.397;
  M = { W, h, largo, piega: largo ? 30 : 18, cy: alto + H / 2 - (largo ? .22 * h : 0), att: h * .56, pan: h * (largo ? 1.52 : 1.56), mano: h * (largo ? 2.46 : 2.5),
    lato: largo ? Math.min(W0 * .31, W * 4) : W0 / 2 - W * .62, W0 };
  document.documentElement.style.setProperty('--W', W + 'px'); tavolo.style.top = M.cy + 'px';
  stadio.prepara({ a: largo ? M.lato + W * 1.75 : W0 * .6, b: h * (largo ? 2.2 : 2.16), h, mezzo: largo ? W * 2.75 : W0 / 2 - 14 });
  tavolo.querySelectorAll('.posto,.etichetta').forEach(e => e.remove());
  for (const p of [0, 1]) { const v = p ? -1 : 1;
    const posto = (x, y, s) => { const e = document.createElement('div'); e.className = 'posto'; Object.assign(e.style, { left: x + 'px', top: y + 'px', width: W * s + 'px', height: h * s + 'px' }); tavolo.append(e); };
    posto(0, v * M.att, 1); const d = pila(p, 'deck'), x = pila(p, 'discard'); posto(d.x, d.y, d.s); posto(x.x, x.y, x.s); }
  sguardo.x = sguardo.y = 0; inclina(0, 0); lampi();
}
const pila = (p, z) => { const v = p ? -1 : 1, { W, h, lato, att, largo } = M;
  return largo ? { x: v * (lato + (z === 'deck' ? .42 : -.42) * W), y: v * att, s: .76 } : { x: v * (lato + .18 * W), y: v * (att + (z === 'deck' ? .27 : -.27) * h), s: .48 }; };
const gradi = iid => (parseInt(iid.slice(1), 10) * 37 % 11) - 5;   // a small turn, always the same for a card
function posti(s) {
  const { W, h, lato, att, pan, mano, piega, W0, largo } = M, out = new Map();
  for (const [iid, d] of posizioni(s)) {
    const v = d.p ? -1 : 1; let q = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, s: 1, vedi: true };
    if (d.z === 'slot') {
      const P = s.players[d.p], n = P.bench.length, att0 = d.posto === 'active', sc = att0 ? 1 : .74, passo = Math.min(W * (largo ? 1.05 : .84), (W0 - 20) / Math.max(5, n));
      q.x = att0 ? 0 : (d.b - (n - 1) / 2) * passo; q.y = v * (att0 ? att : pan); q.s = sc; q.z = 2;
      if (d.parte === 'cards') { q.z += d.i * .5; q.vedi = d.top; }
      else { q.x += (-.34 + d.i * .24) * W * sc; q.y += .36 * h * sc; q.z = 7 + d.i; q.s = sc * .25; if (d.parte === 'tools') { q.y -= .5 * h * sc; } }
    } else if (d.z === 'hand') {
      const mia = d.p === 0, sc = mia ? (largo ? .84 : .8) : .42, spazio = mia ? Math.min(W0 * .94, W * 9) : W * 4, passo = Math.min(W * sc * .86, (spazio - W * sc) / Math.max(1, d.n - 1)), t = d.i - (d.n - 1) / 2;
      q = { ...q, x: t * passo, y: v * (mano + (mia ? 0 : -.02 * h)) + (mia ? Math.abs(t) ** 1.7 * 2.2 : 0), z: 22 + d.i * 1.2, rx: -piega, ry: mia ? 0 : 180, rz: mia ? t * 2.2 : -t * 2, s: sc };
    } else if (d.z === 'deck') { const b = pila(d.p, 'deck'); q = { ...q, ...b, z: 1 + (d.n - d.i) * .42, ry: 180, vedi: d.i === 0 || d.i === d.n - 1 || d.i % 5 === 0 };
    } else if (d.z === 'prizes') { const sc = largo ? .4 : .33, c = d.i % 2, r = Math.floor(d.i / 2);
      q = { ...q, x: -v * (lato + (c - .5) * W * sc * 1.12 * v), y: v * (att + (r - 1) * h * sc * 1.06), z: 1 + r * .8, ry: 180, s: sc };
    } else if (d.z === 'discard') { const b = pila(d.p, 'discard'); q = { ...q, ...b, z: 1 + d.i * .42, rz: gradi(iid), vedi: d.i >= d.n - 3 };
    } else if (d.z === 'stadium') q = { ...q, x: -W * 1.15, rz: 90, s: .6 };
    else q = { ...q, ...pila(d.p, 'discard'), vedi: false };
    out.set(iid, q);
  }
  return out;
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
  await k.el.animate(fr, { duration: ms / vel, delay: ritardo / vel, fill: 'backwards' }).finished;
  k.el.classList.toggle('nascosta', !k.pos.vedi);
}
function sistema(s, { ms = 420, scarto = 35, tranne = new Set(), subito = false, arco = 50 } = {}) {
  const todo = []; let n = 0;
  for (const [iid, q] of posti(s)) { if (tranne.has(iid)) continue; const k = carte.get(iid);
    if (!k || subito) { metti(iid, q); continue; }
    if (uguali(k.pos, q)) { metti(iid, q); continue; }
    const lontano = Math.hypot(k.pos.x - q.x, k.pos.y - q.y) > M.W * .9;
    todo.push(muovi(iid, q, { ms, ritardo: lontano ? scarto * n++ : 0, arco: lontano ? arco : 0 })); }
  return Promise.all(todo);
}
// a gesture of some cards together (a Pokémon with its Energy), from their places and back: frames of {dx,dy,dz,drx,drz,offset,easing}
const gesto = (iids, fr, ms) => Promise.all(iids.map(i => { const { el, pos } = carte.get(i);
  return el.animate(fr.map(f => ({ transform: tr({ ...pos, x: pos.x + (f.dx || 0), y: pos.y + (f.dy || 0), z: pos.z + (f.dz || 0), rx: pos.rx + (f.drx || 0), rz: pos.rz + (f.drz || 0) }), offset: f.offset, easing: f.easing })), { duration: ms / vel }).finished; }));
const rett = iid => carte.get(iid).el.firstChild.getBoundingClientRect();
const centro = iid => { const r = rett(iid); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r }; };
const gruppo = (s, key) => { const { slot } = pokemonInGioco(s).get(key); return { tutte: [...slot.cards, ...slot.energy, ...slot.tools], cima: slot.cards.at(-1), slot }; };

/* ---------- HP, numbers, words ---------- */
function ps(s, finiti = new Set()) {
  const vivi = new Set();
  for (const [key, { slot }] of pokemonInGioco(s)) { const top = slot.cards.at(-1), max = hpOf(s, db, slot), r = finiti.has(key) ? 0 : Math.max(0, max - slot.damage); vivi.add(top); scriviPs(top, r, max); }
  for (const [iid, k] of carte) if (!vivi.has(iid)) k.el.querySelector('.ps')?.remove();
}
function scriviPs(iid, r, max) {
  const el = carte.get(iid).el; let b = el.querySelector('.ps');
  if (!b) { b = document.createElement('div'); b.className = 'ps'; b.innerHTML = '<i></i><b></b>'; el.append(b); }
  const v = r / max; b.style.setProperty('--v', v); b.style.setProperty('--pc', v > .5 ? '#2fbf71' : v > .25 ? '#f0a818' : '#ee3f4d'); b.lastChild.textContent = r;
}
function numero(x, y, t, piccolo) {
  const e = document.createElement('div'); e.className = 'numero' + (piccolo ? ' piccolo' : ''); e.textContent = t; document.body.append(e);
  const p = (dy, s) => `translate(${x}px,${y + dy}px) translate(-50%,-50%) scale(${s})`;
  e.animate([{ transform: p(0, .2), opacity: 0 }, { transform: p(-14, 1.35), opacity: 1, offset: .16 }, { transform: p(-20, 1), opacity: 1, offset: .32 }, { transform: p(-34, 1), opacity: 1, offset: .72 }, { transform: p(-80, .9), opacity: 0 }],
    { duration: (piccolo ? 800 : 1250) / vel, easing: 'ease-out' }).finished.then(() => e.remove());
}
function avviso(t, c) { const e = $('#avviso'); e.textContent = t; e.style.setProperty('--c', c);
  return e.animate([{ opacity: 0, transform: 'translateX(-18%) skewX(-8deg)' }, { opacity: 1, transform: 'none', offset: .2, easing: 'linear' }, { opacity: 1, transform: 'translateX(1.5%)', offset: .75, easing: 'ease-in' }, { opacity: 0, transform: 'translateX(18%) skewX(-8deg)' }], { duration: 1200 / vel, easing: 'cubic-bezier(.1,.8,.2,1)' }).finished; }
const scossa = f => scena.animate([0, 1, -.8, .6, -.4, .2, 0].map((k, i) => ({ transform: `translate(${k * f}px,${(i % 2 ? -1 : 1) * k * f * .6}px)` })), { duration: 360 / vel });
function colpo(iid) { const el = carte.get(iid).el; el.classList.add('colpita'); setTimeout(() => el.classList.remove('colpita'), 110 / vel); }

/* ---------- the direction of a move ---------- */
async function mostra(prima, dopo, azione) {
  const d = differenze(prima, dopo), finiti = new Set(d.ko.map(k => k.key));
  if (calmo.matches) { sistema(dopo, { subito: true }); ps(dopo); tabellone(); return; }
  const mio = prima.players[prima.current].active, altro = prima.players[1 - prima.current].active;

  if (azione.type === 'attack' && mio && altro) await attacco(prima, dopo, azione, mio, altro, d, finiti);
  else if (azione.type === 'choose' && mio && d.danni.length) await segnalini(prima, d, mio);
  else if (d.danni.length) { ps(dopo); for (const x of d.danni) { const c = centro(gruppo(dopo, x.key).cima); numero(c.x, c.y, (x.n > 0 ? '−' : '+') + Math.abs(x.n)); } }

  if (d.ko.length) { await Promise.all(d.ko.map(k => cade(prima, k))); }
  const visti = new Set(d.ko.flatMap(k => k.carte)), arrivo = posti(dopo);
  if (d.ko.length) await Promise.all([...visti].map((iid, i) => { const q = arrivo.get(iid); return q && muovi(iid, q, { ms: 460, ritardo: i * 60, arco: 90 }); }));
  // drawn and prize cards of the player are turned in front of everyone, then go to the hand
  const pesca = d.mosse.filter(m => m.da.z === 'deck' && m.a.z === 'hand' && m.a.p === 0).map(m => m.iid), premi = d.premi.filter(x => x.p === 0).map(x => x.iid), mie = [...premi, ...pesca].slice(0, 7);
  const resto = sistema(dopo, { tranne: new Set([...mie, ...visti]) });
  if (mie.length) await mostraCarte(mie, arrivo, premi.length > 0);
  await resto; ps(dopo); tabellone();
  for (const m of d.mosse) if (m.a.z === 'slot' && m.a.parte === 'energy' && m.da.z !== 'slot') { const top = gruppo(dopo, m.a.key); fx.luccichio(rett(top.cima), colori(carta(m.iid)), 46); const c = centro(m.iid); fx.scoppio(c.x, c.y, colori(carta(m.iid)), .35); await gesto(top.tutte, [{}, { dz: 26, easing: 'ease-out' }, {}], 340); }
  sistema(dopo, { subito: true });
}

async function attacco(prima, dopo, az, mio, altro, d, finiti) {
  const A = gruppo(prima, mio.cards[0]), B = gruppo(prima, altro.cards[0]), verso = prima.current ? 1 : -1;
  const energie = A.slot.energy.map(i => colori(carta(i))).flat(), c = energie.length ? energie : colori(carta(A.cima)), ca = centro(A.cima);
  fx.carica(ca.x, ca.y, ca.r.width, c, .85);
  const nome = avviso(az.name, c[1]);
  await gesto(A.tutte, [{}, { dz: 70, dy: -verso * 14, drx: -verso * 6, offset: .5, easing: 'ease-out' }, { dz: 74, dy: -verso * 18, drx: -verso * 8 }], 760);
  const dy = carte.get(B.cima).pos.y - carte.get(A.cima).pos.y, su = { dz: 74, dy: -verso * 18, drx: -verso * 8 };
  const salto = gesto(A.tutte, [{ ...su, easing: 'cubic-bezier(.6,0,1,.6)' }, { dz: 60, dy: dy * .66, drx: verso * 10, offset: .32, easing: 'cubic-bezier(.1,.7,.3,1)' }, { dz: 46, dy: dy * .5, offset: .5, easing: 'ease-in-out' }, {}], 760);
  await aspetta(760 * .32);
  const x = d.danni.find(x => x.key === altro.cards[0]), n = x ? x.n : 0, cb = centro(B.cima);
  ps(finiti.has(altro.cards[0]) ? prima : dopo, finiti);
  if (n || finiti.has(altro.cards[0])) { const f = Math.min(1.25, .6 + n / 300); colpo(B.cima); fx.scoppio(cb.x, cb.y, c, f); scossa(7 + n / 22); if (n) numero(cb.x, cb.y, n);
    await Promise.all([salto, gesto(B.tutte, [{}, { dy: verso * 24, dz: 10, drz: 7, drx: verso * 14, offset: .16, easing: 'ease-out' }, { dy: verso * 8, drz: -4, offset: .42 }, { drz: 2, offset: .68 }, {}], 620)]);
  } else await salto;
  await nome; if (!d.ko.length) await aspetta(120);
}
// the counters of an attack: a spirit for each one, from the attacker to the Pokémon that gets it
async function segnalini(prima, d, mio) {
  const c = centro(gruppo(prima, mio.cards[0]).cima), tocchi = [];
  for (const x of d.danni) { const { slot, cima } = gruppo(prima, x.key); for (let i = 1; i <= x.n / 10; i++) tocchi.push({ cima, r: hpOf(prima, db, slot) - slot.damage - 10 * i, max: hpOf(prima, db, slot), i }); }
  tocchi.sort((a, b) => a.i - b.i);
  await Promise.all(tocchi.map(async (t, k) => { await aspetta(k * 110); const a = centro(t.cima); await fx.spirito(c, a, ['#e9d0ff', '#8f4dff'], .62);
    colpo(t.cima); fx.scoppio(a.x, a.y, ['#e9d0ff', '#8f4dff'], .3); numero(a.x + (t.i % 2 ? -14 : 14), a.y - 10, '10', true); scriviPs(t.cima, Math.max(0, t.r), t.max); scossa(3); }));
  await aspetta(260);
}
async function cade(prima, k) {
  const { tutte, cima } = gruppo(prima, k.key), el = carte.get(cima).el;
  el.classList.add('ko'); el.querySelector('.ps')?.remove(); scossa(5);
  const ko = avviso('KO', '#ff4052'); tifo();
  await gesto(tutte, [{}, { drz: -3, dz: 14 }, { drz: 3, dz: 20 }, { drz: -3, dz: 24 }, { drz: 0, dz: 26 }], 520);
  fx.polvere(rett(cima), [...colori(carta(cima)), '#ffffff']);
  const via = tutte.flatMap(i => [...carte.get(i).el.querySelectorAll('.faccia')]).map(f => f.animate([{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 0 100% 0)' }], { duration: 620 / vel, easing: 'ease-in', fill: 'forwards' }));
  await Promise.all(via.map(a => a.finished)); await ko;
  el.classList.remove('ko'); via.forEach(a => a.cancel());
}
async function mostraCarte(iids, arrivo, oro) {
  const n = iids.length, { W, W0, piega, largo } = M, sc = Math.min(n > 2 ? 1.2 : largo ? 1.75 : 1.6, (W0 - 24) / (n * W * 1.25)), passo = W * sc * 1.1;
  await Promise.all(iids.map(async (iid, i) => {
    const su = { x: (i - (n - 1) / 2) * passo, y: M.h * .25, z: 170, rx: -piega, rz: 0, s: sc, vedi: true };
    if (oro) { const c = centro(iid); fx.luccichio(c.r, ['#fff4b8', '#ffcb05'], 18); }
    await muovi(iid, { ...su, ry: 180 }, { ms: 460, ritardo: i * 130, arco: 20 });
    await muovi(iid, { ...su, ry: 0 }, { ms: 420, arco: 30 });
    const c = centro(iid); fx.luccichio(c.r, oro ? ['#fff4b8', '#ffcb05'] : ['#ffffff', '#4a9df4'], oro ? 50 : 24); if (oro) fx.scoppio(c.x, c.y, ['#fff4b8', '#ffcb05'], .5);
    await aspetta(620 + (n - 1 - i) * 130);
    await muovi(iid, arrivo.get(iid), { ms: 460, ritardo: i * 90, arco: 10 }); }));
}

/* ---------- the buttons ---------- */
const aPasso = () => g.line().past.length - 1 - profondita, GUIDA = [
  'Tocca a Blu. Ogni carta è un oggetto che resta sul tavolo e si sposta.', 'Dragapult ex ha bisogno di un’Energia Fuoco per attaccare.', 'Phantom Dive: 200 danni, e a N’s Zoroark ex restano 200 PS.',
  'Tocca i Pokémon in panchina di Rosso per mettere 6 segnalini danno, oppure lascia fare a me.', 'Rosso sceglie il nuovo Pokémon attivo: tocca un Pokémon della sua panchina.'];
let profondita = 0;
function tasti() {
  const i = aPasso(), fine = i >= passi.length, q = S().pending;
  $('#avanti').textContent = fine ? 'Ricomincia' : i === 3 && scelte.length ? `Completa per me (${scelte.length} di 6)` : passi[i].nome;
  $('#avanti').disabled = occupato || auto; $('#indietro').disabled = occupato || auto || i <= 0; $('#tutto').disabled = occupato && !auto; $('#tutto').textContent = auto ? 'Ferma' : 'Guarda tutto';
  $('#riga').textContent = messaggio || (fine ? 'Fine della sequenza.' : GUIDA[i]);
  const ok = new Set(occupato || auto || !q ? [] : q.type === 'choice' ? q.options : q.type === 'promote' ? S().players[q.players[0]].bench.map((_, b) => `${q.players[0]}:bench:${b}`) : []);
  const cime = new Map([...pokemonInGioco(S()).values()].filter(x => ok.has(x.ref)).map(x => [x.slot.cards.at(-1), x.ref]));
  for (const [iid, { el }] of carte) { const r = cime.get(iid); el.classList.toggle('scelta', !!r); if (r) { el.dataset.ref = r; el.tabIndex = 0; el.setAttribute('role', 'button'); el.setAttribute('aria-label', carta(iid).name); } else if (el.dataset.ref) { delete el.dataset.ref; for (const a of ['tabindex', 'role', 'aria-label']) el.removeAttribute(a); } }
  conte.forEach(e => e.remove()); conte = [];
  for (const [iid, r] of cime) { const n = scelte.filter(x => x === r).length; if (!n) continue; const c = centro(iid), e = document.createElement('div'); e.className = 'conta'; e.textContent = `+${n * 10}`; e.style.transform = `translate(${c.x}px,${c.y}px) translate(-50%,-50%)`; document.body.append(e); conte.push(e); }
}
async function gioca(azione) {
  if (occupato) return; occupato = true; messaggio = '';
  try {
    const prima = S(), r = g.do(azione); scelte = []; $('#riga').textContent = ''; tasti(); messaggio = r.log.join(' · '); $('#riga').textContent = messaggio;
    await mostra(prima, r.state, azione);
  } catch (e) { messaggio = e.message; sistema(S(), { subito: true }); ps(S()); console.error(e); }
  occupato = false; if (!auto && aPasso() < passi.length) messaggio = ''; tasti();
}
function passo() {
  const i = aPasso(); if (i >= passi.length) return ricomincia();
  const a = passi[i].azione(); if (a.type === 'choose') a.picks = [...scelte, ...a.picks].slice(0, 6);
  return gioca(a);
}
async function vai(id) { occupato = true; g.goto(id); scelte = []; messaggio = ''; tasti(); ps(S()); tabellone(); await sistema(S(), { ms: 360, scarto: 12 }); occupato = false; tasti(); }
const ricomincia = () => vai(inizio);
$('#avanti').onclick = passo;
$('#indietro').onclick = () => vai(g.nodes[g.cursor].parent);
$('#tutto').onclick = async () => {
  if (auto) { auto = false; return tasti(); }
  auto = true; tasti(); if (aPasso() >= passi.length) await ricomincia();
  while (auto && aPasso() < passi.length) { await passo(); if (auto) await aspetta(700); }
  auto = false; tasti();
};
$('#vel').onchange = e => { vel = +e.target.value; fx.velocita(vel); };
function tocca(el) {
  const r = el?.dataset.ref, q = S().pending; if (!r || occupato || auto || !q) return;
  if (q.type === 'promote') return gioca({ type: 'promote', player: q.players[0], bench: +r.split(':')[2] });
  scelte.push(r); const c = centro(el.dataset.iid); fx.scoppio(c.x, c.y, ['#e9d0ff', '#8f4dff'], .22);
  if (scelte.length === q.total) return gioca({ type: 'choose', picks: scelte });
  tasti();
}
tavolo.addEventListener('click', e => tocca(e.target.closest('.scelta')));
tavolo.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tocca(e.target.closest('.scelta')); } });

// the camera: the table leans a little towards the mouse, and the stadium with it; the light runs on the shiny cards
const sguardo = { x: 0, y: 0, ax: 0, ay: 0, va: false };
const vista = () => ({ W0: innerWidth, H0: innerHeight, cy: M.cy, rx: M.piega - sguardo.y * 2.5, ry: sguardo.x * 4 });
function inclina(mx, my) { sguardo.ax = mx; sguardo.ay = my; if (!sguardo.va) { sguardo.va = true; seguiSguardo(); } }
function seguiSguardo() {
  const g = sguardo; g.x += (g.ax - g.x) * .16; g.y += (g.ay - g.y) * .16; const ferma = Math.abs(g.ax - g.x) + Math.abs(g.ay - g.y) < .004; if (ferma) { g.x = g.ax; g.y = g.ay; }
  const v = vista(); tavolo.style.transform = `rotateX(${v.rx}deg) rotateY(${v.ry}deg)`; tavolo.style.setProperty('--hx', `${50 + g.x * 90}%`); tavolo.style.setProperty('--hy', `${50 + g.y * 90}%`); stadio.disegna(v);
  if (ferma) g.va = false; else requestAnimationFrame(seguiSguardo);
}
// the cameras of the crowd: a few lights that blink on the far stand
function lampi() { $('#lampi').innerHTML = stadio.tribuna(vista(), 16).map(([x, y], i) => `<i style="left:${x.toFixed(0)}px;top:${y.toFixed(0)}px;animation-delay:${(i * 1.37 % 6).toFixed(2)}s"></i>`).join(''); }
// the crowd cheers at a Knock Out
const tifo = () => { const c = STADI[scelto.stadio].led; stadio.tribuna(vista(), 46).forEach(([x, y], i) => setTimeout(() => fx.luccichio({ left: x - 6, right: x + 6, top: y - 6, bottom: y + 6 }, [c[0], '#ffffff', '#ffd53d'], 3), i * 14 / vel)); };
function tabellone() { const s = S(); stadio.tabellone({ nomi: s.players.map(P => P.name), premi: s.players.map(P => P.prizes.length) }); stadio.disegna(vista()); }

/* ---------- the look: stadium and sleeves ---------- */
let lato = 0;
function veste() {
  stadio.tema(scelto.stadio);
  scelto.bustine.forEach((b, p) => { const d = document.documentElement; d.style.setProperty(`--a${p}`, b.c1); d.style.setProperty(`--b${p}`, b.c2); d.dataset[`motivo${p}`] = b.motivo; });
}
function pannello() {
  const b = scelto.bustine[lato], tasto = (k, v, t, su, x = '') => `<button type="button" data-${k}="${v}" aria-pressed="${su}" ${x}>${t}</button>`;
  $('#aspetto .dentro').innerHTML = `<h2>Stadio</h2><div class="scelte">${Object.entries(STADI).map(([k, x]) => tasto('stadio', k, `<i style="background:linear-gradient(135deg,${x.led[0]} 55%,${x.led[1]} 55%)"></i>${x.nome}`, k === scelto.stadio)).join('')}</div>
    <h2>Bustine</h2><div class="scelte lati">${tasto('lato', 0, 'Le tue', !lato)}${tasto('lato', 1, 'Avversario', !!lato)}</div>
    <div class="bust"><div class="prova g${lato}"><div class="dorso"></div></div><div>
      <div class="scelte">${Object.entries(MOTIVI).map(([k, t]) => tasto('motivo', k, t, k === b.motivo)).join('')}</div>
      <div class="tinte">${TINTE.map(([t, c]) => tasto('tinta', c, '', c === b.c1, `style="background:${c}" aria-label="${t}" title="${t}"`)).join('')}</div>
      <label>Colore <input type="color" data-c="c1" value="${b.c1}"></label><label>Secondo colore <input type="color" data-c="c2" value="${b.c2}" ${b.motivo === 'tinta' ? 'disabled' : ''}></label></div></div>`;
}
const apri = su => { $('#aspetto').hidden = !su; $('#apri').setAttribute('aria-expanded', su); if (su) pannello(); else $('#apri').focus(); };
$('#apri').onclick = () => apri($('#aspetto').hidden);
$('#chiudi').onclick = () => apri(false);
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#aspetto').hidden) apri(false); });
$('#aspetto').addEventListener('click', e => {
  const t = e.target.closest('button'), d = t?.dataset, b = scelto.bustine[lato]; if (!t || t.id === 'chiudi') return;
  if (d.stadio) scelto.stadio = d.stadio; else if (d.lato) lato = +d.lato; else if (d.motivo) b.motivo = d.motivo; else if (d.tinta) b.c1 = d.tinta;
  const [k, v] = Object.entries(d)[0]; salva(scelto); veste(); if (g) stadio.disegna(vista()); pannello(); $(`#aspetto [data-${k}="${v}"]`)?.focus();
});
$('#aspetto').addEventListener('input', e => { const k = e.target.dataset.c; if (!k) return; scelto.bustine[lato][k] = e.target.value; salva(scelto); veste(); });

addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !occupato && db && !calmo.matches) inclina(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1); });
addEventListener('resize', () => { if (!g) return; misure(); sistema(S(), { subito: true }); tasti(); });

try {
  const r = await fetch('../data/cards.json'); if (!r.ok) throw new Error('Non riesco a caricare le carte');
  db = createDb(await r.json()); ({ g, inizio, passi } = creaScena(db)); profondita = g.line().past.length - 1;
  await Promise.race([document.fonts.load('900 64px Outfit').catch(() => 0), aspetta(1500)]);   // the big screens write with this font
  veste(); misure(); sistema(S(), { subito: true }); ps(S()); tabellone(); tasti();
} catch (e) { console.error(e); $('#riga').textContent = 'Non riesco ad aprire il prototipo: ' + e.message; }
