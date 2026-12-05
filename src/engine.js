// The rules engine: apply(state, action, db) → { state, log } with a NEW state (the old one is never touched), or a
// RuleError (in Italian, ready to show) when the action breaks a rule. Everything that happens in a game is an action,
// so a game is just its starting setup plus the list of actions: replaying them rebuilds any moment exactly.
//
// What the engine enforces now (phase 1–2): setup with mulligans and prizes, turn order and the draw, 1 Energy and
// 1 Supporter per turn, no Supporter and no attack for the player going first on turn 1, evolution timing (not on your
// first turn, not on a Pokémon put into play or evolved this turn), Rare Candy, 1 Stadium per turn and not the same one,
// 1 Tool per Pokémon, retreat cost and once per turn, attack cost, Weakness and Resistance, special conditions and the
// checkup between turns, Knock Outs with the right number of prizes (ex 2, Mega ex 3), promoting a new Active Pokémon,
// and the three ways to win (prizes, no Pokémon in play, no card to draw).
// Card text effects are not automatic yet: they are done with the generic actions (move a card, draw, shuffle, put damage
// counters, switch...), each written in the log. Cards get their effects one by one in the next phases.
import * as R from './rng.js';
import { EFFECTS } from './effects.js';
import { ABILITIES, ATTACKS } from './pokemon.js';
import { isPokemon, isBasic, isEvolution, isStage2, isEnergy, isTrainer, trainerKind, prizeValue, energyProvides } from './cards.js';

export class RuleError extends Error {}
const no = msg => { throw new RuleError(msg); };

export const ZONES = ['deck', 'hand', 'discard', 'lost', 'prizes'];
const PRIZES = 6, HAND = 7, BENCH = 5;

/* ---------- the starting state ---------- */
// decks: [[card ids], [card ids]] (60 each), names: ['Tu', 'Avversario'], seed: a number
export function newState({ decks, names = ['Giocatore 1', 'Giocatore 2'], seed = 1 }) {
  const instances = {};
  const players = decks.map((ids, p) => {
    const deck = ids.map((id, i) => { const iid = `${'ab'[p]}${i + 1}`; instances[iid] = id; return iid; });
    return { name: names[p], deck, hand: [], prizes: [], discard: [], lost: [], active: null, bench: [], mulligans: 0, drawnExtra: 0,
      used: { energy: false, supporter: false, retreat: false, stadium: false } };
  });
  return { rng: seed >>> 0 || 1, turn: 0, phase: 'new', current: 0, first: 0, attacked: false, players, instances,
    stadium: null, pending: null, winner: null, reason: '' };
}

/* ---------- small helpers ---------- */
const clone = s => structuredClone(s);
const card = (s, db, iid) => db.get(s.instances[iid]);
const nm = (s, db, iid) => (card(s, db, iid) || { name: '?' }).name;
const other = p => 1 - p;
const slotTop = (s, db, slot) => card(s, db, slot.cards[slot.cards.length - 1]);
const isFirstTurnOf = (s, p) => s.players[p].turns === 1;   // this player's own first turn

// "0:active" or "1:bench:2" → the slot object, plus a readable name
export function slotAt(s, ref) {
  const [p, zone, i] = String(ref).split(':'), P = s.players[+p];
  if (!P) no('Pokémon non trovato');
  const slot = zone === 'active' ? P.active : zone === 'bench' ? P.bench[+i] : null;
  if (!slot) no(zone === 'active' ? 'Non c’è un Pokémon attivo' : 'In quel posto della panchina non c’è nessun Pokémon');
  return { slot, p: +p, zone, i: +i };
}
const refs = (s, p) => [...(s.players[p].active ? [`${p}:active`] : []), ...s.players[p].bench.map((_, i) => `${p}:bench:${i}`)];
const newSlot = (iid, turn, fromHand = false) => ({ cards: [iid], energy: [], tools: [], damage: 0, cond: { rot: '', poisoned: false, burned: false, paralyzedOn: 0 }, playedTurn: turn, evolvedTurn: 0, fromHand, fx: {}, ab: {} });
// moving to the Bench or evolving: special conditions and the effects of attacks on the Pokémon end
const clearFx = slot => { slot.cond = { rot: '', poisoned: false, burned: false, paralyzedOn: 0 }; slot.fx = {}; };
const ownerOf = (s, slot) => [0, 1].find(p => s.players[p].active === slot || s.players[p].bench.includes(slot));
// passive Abilities: is there a Pokémon with this name and Ability in play for player p?
const passive = (s, db, p, name) => [s.players[p].active, ...s.players[p].bench].filter(Boolean).some(sl => slotTop(s, db, sl).name === name);
// the Retreat Cost, with the Abilities that change it (Latias ex, Skyliner: Basic Pokémon retreat for free)
export function retreatCost(s, db, slot) {
  const t = slotTop(s, db, slot), p = ownerOf(s, slot);
  if (p != null && isBasic(t) && passive(s, db, p, 'Latias ex')) return 0;
  return t.retreat;
}
export const hpOf = (s, db, slot) => (slotTop(s, db, slot) || { hp: 0 }).hp;
function take(arr, iid, what = 'quella carta') { const i = arr.indexOf(iid); if (i < 0) no(`Non trovo ${what}`); arr.splice(i, 1); return iid; }
function draw(s, p, n, log, db) {
  const P = s.players[p]; let k = 0;
  for (; k < n && P.deck.length; k++) P.hand.push(P.deck.shift());
  return k;
}
const whoName = (s, p) => s.players[p].name;

/* ---------- energy cost ---------- */
// can these attached energies pay this cost? Typed symbols first, Colorless with whatever is left
export function canPay(s, db, energyIids, cost) {
  cost = cost.filter(t => t !== 'Free');   // a cost of 0 (the empty symbol)
  const pool = energyIids.map(iid => energyProvides(card(s, db, iid)));
  const need = cost.filter(t => t !== 'Colorless');
  const used = new Set();
  for (const t of need) {
    const i = pool.findIndex((pr, k) => !used.has(k) && pr.includes(t));
    if (i < 0) return false; used.add(i);
  }
  return pool.length - used.size >= cost.length - need.length;
}

/* ---------- damage ---------- */
// the base damage of an attack ("200", "20+", "30×" → 200, 20, 30), Weakness and Resistance of the Defending Pokémon
export function damageAgainst(s, db, attackerSlot, defenderSlot, base, opts = {}) {
  const a = slotTop(s, db, attackerSlot), d = slotTop(s, db, defenderSlot), ap = ownerOf(s, attackerSlot), dp = ownerOf(s, defenderSlot);
  let dmg = base, notes = [];
  const boost = (attackerSlot.fx || {}).boost;
  if (dmg > 0 && boost && boost.on === s.turn && boost.name === opts.attack) { dmg += boost.amount; notes.push(`+${boost.amount} dall’attacco precedente`); }
  // Weakness and Resistance only on the Active Pokémon (rulebook p. 14)
  const active = dp == null || s.players[dp].active === defenderSlot;
  let weak = d.weakness;
  // Lillie's Clefairy ex, Fairy Zone: the Weakness of the opponent's Dragon Pokémon is now Psychic (×2)
  if (d.types.includes('Dragon') && ap != null && passive(s, db, ap, "Lillie's Clefairy ex")) weak = [{ type: 'Psychic', mult: 2 }];
  if (dmg > 0 && active && !opts.noWR) for (const w of weak) if (a.types.includes(w.type)) { dmg = w.mult ? dmg * w.mult : dmg + w.add; notes.push(`debolezza ${w.mult ? '×' + w.mult : '+' + w.add}`); }
  if (dmg > 0 && active && !opts.noWR) for (const r of d.resistance) if (a.types.includes(r.type)) { dmg = Math.max(0, dmg + r.add); notes.push(`resistenza ${r.add}`); }
  const red = (defenderSlot.fx || {}).reduce;
  if (dmg > 0 && red && red.on === s.turn && !opts.ignoreEffects) { dmg = Math.max(0, dmg - red.amount); notes.push(`−${red.amount} per un effetto`); }
  // Tera Pokémon ex on the Bench: no damage from attacks (rulebook p. 28)
  if (dmg > 0 && !active && d.subtypes.includes('Tera')) { dmg = 0; notes.push('Tera in panchina: nessun danno'); }
  return { dmg, notes };
}
// put attack damage on a Pokémon (Crustle's Sturdy: from full HP it stays at 10 HP)
function dealDamage(s, db, attSlot, defSlot, base, log, opts = {}) {
  const { dmg, notes } = damageAgainst(s, db, attSlot, defSlot, base, opts), d = slotTop(s, db, defSlot), hp = hpOf(s, db, defSlot);
  let put = dmg;
  if (put >= hp && defSlot.damage === 0 && d.abilities.some(x => x.name === 'Sturdy')) { put = hp - 10; notes.push('Sturdy: resta a 10 PS'); }
  defSlot.damage += put;
  return { dmg: put, notes };
}

/* ---------- Knock Outs and the end of the game ---------- */
function checkKOs(s, db, log) {
  for (const p of [s.current, other(s.current)]) {
    const P = s.players[p];
    for (const ref of refs(s, p)) {
      const { slot, zone } = slotAt(s, ref);
      if (slot.damage < hpOf(s, db, slot)) continue;
      const top = slotTop(s, db, slot), prizes = prizeValue(top);
      P.discard.push(...slot.cards, ...slot.energy, ...slot.tools);
      if (zone === 'active') P.active = null; else P.bench.splice(P.bench.indexOf(slot), 1);
      P.koOn = s.turn;   // for “if any of your Pokémon were Knocked Out during your opponent's last turn”
      const O = s.players[other(p)], n = Math.min(prizes, O.prizes.length);
      O.hand.push(...O.prizes.splice(0, n));
      log.push(`${top.name} di ${whoName(s, p)} va KO: ${whoName(s, other(p))} prende ${n} ${n === 1 ? 'premio' : 'premi'}`);
      return checkKOs(s, db, log);   // the lists changed: look again from the start
    }
  }
  // winners: all prizes taken, or no Pokémon left in play
  // a player wins by taking the last prize and/or when the opponent has no Pokémon left in play. Both at once: who wins in
  // more ways wins, otherwise it is a tie and a tiebreaker game is played (rulebook p. 21)
  const ways = [0, 1].map(p => [s.players[p].prizes.length === 0 && s.phase === 'play' ? 'ha preso tutti i premi' : '',
    !s.players[other(p)].active && !s.players[other(p)].bench.length ? `${whoName(s, other(p))} non ha più Pokémon in gioco` : ''].filter(Boolean));
  const win = (p, why) => { s.phase = 'over'; s.winner = p; s.reason = why; s.pending = null; log.push(`${whoName(s, p)} vince: ${why}`); };
  if (ways[0].length && ways[1].length) {
    if (ways[0].length !== ways[1].length) { const p = ways[0].length > ways[1].length ? 0 : 1; return win(p, ways[p].join(' e ')); }
    s.phase = 'over'; s.winner = null; s.pending = null; s.reason = 'Vittoria contemporanea: si gioca uno spareggio (vince chi prende per primo un premio)';
    log.push(s.reason); return;
  }
  for (const p of [0, 1]) if (ways[p].length) return win(p, ways[p].join(' e '));
  // a Knocked Out Active Pokémon must be replaced from the Bench
  const need = [0, 1].filter(p => !s.players[p].active);
  s.pending = need.length ? { type: 'promote', players: need } : null;
}

/* ---------- special conditions: the checkup between turns ---------- */
function checkup(s, db, log) {
  for (const p of [s.current, other(s.current)]) {
    const slot = s.players[p].active; if (!slot) continue;
    const c = slot.cond, name = slotTop(s, db, slot).name;
    if (c.poisoned) { slot.damage += 10; log.push(`${name} è avvelenato: 1 segnalino danno`); }
    if (c.burned) { slot.damage += 20; const h = R.coin(s); log.push(`${name} è bruciato: 2 segnalini danno · moneta: ${h ? 'testa, guarisce' : 'croce, resta bruciato'}`); if (h) c.burned = false; }
    if (c.rot === 'asleep') { const h = R.coin(s); log.push(`${name} è addormentato · moneta: ${h ? 'testa, si sveglia' : 'croce, continua a dormire'}`); if (h) c.rot = ''; }
    if (c.rot === 'paralyzed' && c.paralyzedOn && s.turn > c.paralyzedOn && p === s.current) { c.rot = ''; c.paralyzedOn = 0; log.push(`${name} non è più paralizzato`); }
  }
}

function startTurn(s, db, log) {
  const p = s.current, P = s.players[p];
  P.turns = (P.turns || 0) + 1;
  P.used = { energy: false, supporter: false, retreat: false, stadium: false };
  s.attacked = false;
  if (!P.deck.length) { s.phase = 'over'; s.winner = other(p); s.reason = `${P.name} non ha carte da pescare`; log.push(`${P.name} non può pescare: ${whoName(s, other(p))} vince`); return; }
  draw(s, p, 1);
  log.push(`Turno ${s.turn} · ${P.name} pesca 1 carta`);
}

/* ---------- the actions ---------- */
const H = {};

// Setup (rulebook, “Setting Up to Play” and “Full details of taking a mulligan”, p. 8 and 18):
// coin flip (the winner chooses who goes first), 7 cards each, mulligans: a player with no Basic Pokémon reveals the hand,
// shuffles it back and draws 7 again until there is one (if both have none, both reveal and start over). The opponent may then
// draw 1 card for each EXTRA mulligan (2 vs 5 mulligans → up to 3 cards).
H.start = (s, db, a, log) => {
  if (s.phase !== 'new') no('La partita è già iniziata');
  const h = R.coin(s); s.coinWinner = h ? 0 : 1;
  log.push(`Moneta: ${h ? 'testa' : 'croce'}, la vince ${whoName(s, s.coinWinner)} e sceglie chi inizia`);
  for (const p of [0, 1]) { R.shuffle(s, s.players[p].deck); draw(s, p, HAND); }
  for (let round = 0; ; round++) {
    const none = [0, 1].filter(p => !s.players[p].hand.some(iid => isBasic(card(s, db, iid))));
    if (!none.length) break;
    if (round > 60) no(`${none.map(p => whoName(s, p)).join(' e ')} non ha Pokémon Base nel mazzo`);
    if (none.length === 2) log.push('Nessuno dei due ha un Pokémon Base: mostrano la mano e ricominciano');
    for (const p of none) {
      const P = s.players[p];
      P.mulligans++;
      log.push(`${P.name}: nessun Pokémon Base, mulligan ${P.mulligans} · mostra ${P.hand.map(i => nm(s, db, i)).join(', ')}`);
      P.deck.push(...P.hand.splice(0)); R.shuffle(s, P.deck); draw(s, p, HAND);
    }
  }
  s.first = a.first === 0 || a.first === 1 ? a.first : s.coinWinner;
  s.phase = 'setup';
  const extra = [0, 1].map(p => Math.max(0, s.players[other(p)].mulligans - s.players[p].mulligans));
  log.push(`Ognuno pesca 7 carte${extra.some(Boolean) ? ` · ${[0, 1].filter(p => extra[p]).map(p => `${whoName(s, p)} può pescare fino a ${extra[p]} ${extra[p] === 1 ? 'carta' : 'carte'} in più`).join(', ')}` : ''}`);
};
// who goes first: chosen by the winner of the coin flip, during setup
H.chooseFirst = (s, db, a, log) => {
  if (s.phase !== 'setup') no('Chi inizia si sceglie durante la preparazione');
  s.first = a.player;
  log.push(`${whoName(s, s.coinWinner)} sceglie: inizia ${whoName(s, a.player)}`);
};

// setup: an extra card for each extra mulligan of the opponent (the player chooses how many, Basic Pokémon may go to the Bench)
H.mulliganDraw = (s, db, a, log) => {
  if (s.phase !== 'setup') no('Le carte extra per i mulligan si pescano durante la preparazione');
  const P = s.players[a.player], max = Math.max(0, s.players[other(a.player)].mulligans - P.mulligans) - P.drawnExtra, n = Math.min(a.n || 1, max);
  if (n <= 0) no('Non ci sono carte extra da pescare');
  draw(s, a.player, n); P.drawnExtra += n; log.push(`${P.name} pesca ${n} ${n === 1 ? 'carta' : 'carte'} per i mulligan dell’avversario`);
};

// put a Basic Pokémon from the hand as Active (setup) or on the Bench (setup or your turn)
H.setActive = (s, db, a, log) => {
  if (s.phase !== 'setup') no('Il Pokémon attivo si sceglie durante la preparazione; dopo, usa “Promuovi” o “Ritirata”');
  const P = s.players[a.player], c = card(s, db, a.card);
  if (!P.hand.includes(a.card)) no('Quella carta non è nella mano');
  if (!isBasic(c)) no(`${c.name} non è un Pokémon Base`);
  if (P.active) P.hand.push(...P.active.cards);   // change of mind during setup
  take(P.hand, a.card); P.active = newSlot(a.card, 0);
  log.push(`${P.name} sceglie ${c.name} come Pokémon attivo`);
};
H.bench = (s, db, a, log) => {
  const p = a.player ?? s.current, P = s.players[p], c = card(s, db, a.card);
  if (s.phase === 'play') { main(s, a); } else if (s.phase !== 'setup') no('Ora non si possono giocare Pokémon');
  if (s.phase === 'setup' && !P.active) no('Prima scegli il Pokémon attivo: la panchina si riempie dopo');
  if (!P.hand.includes(a.card)) no('Quella carta non è nella mano');
  if (!isBasic(c)) no(isPokemon(c) ? `${c.name} non è un Pokémon Base: si gioca evolvendo un Pokémon in gioco` : `${c.name} non è un Pokémon`);
  if (P.bench.length >= BENCH) no('La panchina è piena (massimo 5 Pokémon)');
  take(P.hand, a.card); P.bench.push(newSlot(a.card, s.turn, s.phase === 'play'));
  log.push(`${P.name} mette ${c.name} in panchina`);
};
H.ready = (s, db, a, log) => {
  if (s.phase !== 'setup') no('La preparazione è già finita');
  for (const P of s.players) if (!P.active) no(`${P.name} deve ancora scegliere il Pokémon attivo`);
  for (const P of s.players) P.prizes = P.deck.splice(0, PRIZES);
  s.phase = 'play'; s.turn = 1; s.current = s.first;
  log.push('Si mettono da parte 6 carte premio a testa. Si gioca!');
  startTurn(s, db, log);
};

function mustBeTurn(s, p) { if (s.phase !== 'play') no(s.phase === 'over' ? 'La partita è finita' : 'La partita non è ancora iniziata'); if (p !== s.current) no(`Ora è il turno di ${whoName(s, s.current)}`); }
function noPending(s) { if (s.pending && s.pending.type === 'choice') no(`Prima completa l’effetto di ${s.effect ? s.effect.name : 'una carta'}: ${s.pending.prompt}`);
  if (s.pending && s.pending.type === 'promote') no(`Prima ${s.pending.players.map(p => whoName(s, p)).join(' e ')} deve scegliere il nuovo Pokémon attivo`); }
const mine = (s, a) => { const p = a.player ?? s.current; mustBeTurn(s, p); noPending(s); return p; };
// main-phase actions: not after the attack (attacking ends the turn, rulebook p. 13)
const main = (s, a) => { const p = mine(s, a); if (s.attacked) no('Hai già attaccato: il turno è finito. Fai gli effetti dell’attacco, poi “Fine turno”'); return p; };

H.attachEnergy = (s, db, a, log) => {
  const p = main(s, a), P = s.players[p], c = card(s, db, a.card), { slot, p: owner } = slotAt(s, a.target);
  if (owner !== p) no('Puoi assegnare Energia solo ai tuoi Pokémon');
  if (!P.hand.includes(a.card)) no('Quella carta non è nella mano');
  if (!isEnergy(c)) no(`${c.name} non è un’Energia`);
  if (P.used.energy) no('Hai già assegnato un’Energia dalla mano in questo turno');
  take(P.hand, a.card); slot.energy.push(a.card); P.used.energy = true;
  log.push(`${P.name} assegna ${c.name} a ${slotTop(s, db, slot).name}`);
};

function evolveChecks(s, p, slot, what) {
  if (isFirstTurnOf(s, p)) no('Non puoi evolvere i Pokémon durante il tuo primo turno');
  if (slot.playedTurn === s.turn) no(`Non puoi evolvere un Pokémon messo in gioco in questo turno`);
  if (slot.evolvedTurn === s.turn) no(`${what} si è già evoluto in questo turno`);
}
H.evolve = (s, db, a, log) => {
  const p = main(s, a), P = s.players[p], c = card(s, db, a.card), { slot, p: owner } = slotAt(s, a.target);
  if (owner !== p) no('Puoi evolvere solo i tuoi Pokémon');
  if (!P.hand.includes(a.card)) no('Quella carta non è nella mano');
  const top = slotTop(s, db, slot);
  if (!isEvolution(c) || c.evolvesFrom !== top.name) no(`${c.name} non si evolve da ${top.name}`);
  evolveChecks(s, p, slot, top.name);
  take(P.hand, a.card); slot.cards.push(a.card); slot.evolvedTurn = s.turn; clearFx(slot);
  log.push(`${P.name} evolve ${top.name} in ${c.name}`);
};
// Rare Candy: a Stage 2 straight onto its Basic
H.rareCandy = (s, db, a, log) => {
  const p = main(s, a), P = s.players[p], candy = card(s, db, a.candy), c = card(s, db, a.card), { slot, p: owner } = slotAt(s, a.target);
  if (owner !== p) no('Puoi usare Rare Candy solo sui tuoi Pokémon');
  if (!P.hand.includes(a.candy) || candy.name !== 'Rare Candy') no('Rare Candy non è nella mano');
  if (!P.hand.includes(a.card)) no('Quella carta non è nella mano');
  const top = slotTop(s, db, slot), mid = db.byName(c.evolvesFrom);
  if (!isBasic(top)) no('Rare Candy si usa su un Pokémon Base');
  if (!isStage2(c) || !mid || mid.evolvesFrom !== top.name) no(`${c.name} non è una Fase 2 che si evolve da ${top.name}`);
  evolveChecks(s, p, slot, top.name);
  take(P.hand, a.candy); P.discard.push(a.candy); take(P.hand, a.card); slot.cards.push(a.card); slot.evolvedTurn = s.turn;
  clearFx(slot);
  log.push(`${P.name} gioca Rare Candy: ${top.name} diventa ${c.name}`);
};

// a Trainer from the hand. Items and Supporters go to the discard pile (their effect is done with the generic actions
// for now), a Stadium goes into play, a Tool onto a Pokémon.
H.playTrainer = (s, db, a, log) => {
  const p = main(s, a), P = s.players[p], c = card(s, db, a.card);
  if (!P.hand.includes(a.card)) no('Quella carta non è nella mano');
  if (!isTrainer(c)) no(`${c.name} non è una carta Allenatore`);
  const kind = trainerKind(c);
  if (kind === 'Item' && P.noItemsOn === s.turn) no('In questo turno non puoi giocare carte Strumento dalla mano (effetto di un attacco)');
  const fx = (kind === 'Supporter' || kind === 'Item') && EFFECTS[c.name];
  if (fx && fx.can) { const w = fx.can(s, db, p, X); if (w) no(w); }
  if (kind === 'Supporter') {
    if (P.used.supporter) no('Hai già giocato una carta Aiuto in questo turno');
    if (p === s.first && isFirstTurnOf(s, p)) no('Chi inizia non può giocare carte Aiuto nel primo turno');
    take(P.hand, a.card); P.discard.push(a.card); P.used.supporter = true;
    log.push(`${P.name} gioca ${c.name} (Aiuto)`);
  } else if (kind === 'Stadium') {
    if (P.used.stadium) no('Hai già giocato uno Stadio in questo turno');
    if (s.stadium && card(s, db, s.stadium.card).name === c.name) no(`${c.name} è già in gioco`);
    if (s.stadium) { s.players[s.stadium.owner].discard.push(s.stadium.card, ...(s.stadium.half ? [s.stadium.half] : [])); log.push(`${card(s, db, s.stadium.card).name} viene scartato`); }
    let half = null;
    if (/^Legendary /.test(c.name)) {   // both halves at the same time, treated as one card while in play
      half = P.hand.find(i => i !== a.card && nm(s, db, i) === c.name && s.instances[i] !== s.instances[a.card]);
      if (!half) no(`${c.name} è uno Stadio Leggendario: servono in mano entrambe le metà`);
      take(P.hand, half);
    }
    take(P.hand, a.card); s.stadium = { card: a.card, owner: p, ...(half ? { half } : {}) }; P.used.stadium = true;
    log.push(`${P.name} gioca lo Stadio ${c.name}`);
  } else if (kind === 'Pokémon Tool') {
    const { slot, p: owner } = slotAt(s, a.target);
    if (owner !== p) no('Puoi assegnare un Oggetto Pokémon solo ai tuoi Pokémon');
    if (slot.tools.length) no(`${slotTop(s, db, slot).name} ha già un Oggetto Pokémon`);
    take(P.hand, a.card); slot.tools.push(a.card);
    log.push(`${P.name} assegna ${c.name} a ${slotTop(s, db, slot).name}`);
  } else {
    take(P.hand, a.card); P.discard.push(a.card);
    log.push(`${P.name} gioca ${c.name}`);
  }
  if (fx) { s.effect = { kind: 'trainer', name: c.name, player: p, card: a.card, i: 0, vars: {} }; runEffect(s, db, log); }
};

/* ---------- automatic card effects (effects.js): run the steps, stop at each choice, go on with H.choose ---------- */
export const X = {
  card: (s, db, iid) => card(s, db, iid), nm: (s, db, iid) => nm(s, db, iid), take, draw: (s, p, n) => draw(s, p, n),
  shuffle: (s, arr) => R.shuffle(s, arr), coin: s => R.coin(s), refs, slot: (s, ref) => slotAt(s, ref).slot,
  top: (s, db, slot) => slotTop(s, db, slot), newSlot, clearFx, hpOf: (s, db, slot) => hpOf(s, db, slot), ownerOf,
  dealDamage: (s, db, a, d, n, log, o) => dealDamage(s, db, a, d, n, log, o), useAttackOf: (s, db, e, c, n, log) => useAttackOf(s, db, e, c, n, log), checkKOs: (s, db, log) => checkKOs(s, db, log),
  canPay: (s, db, e, c) => canPay(s, db, e, c), passive: (s, db, p, n) => passive(s, db, p, n),
};
const stepsOf = e => (e.kind === 'ability' ? ABILITIES : e.kind === 'attack' ? ATTACKS : EFFECTS)[e.name].steps;
// a step may hand over to another effect (an attack that uses another Pokémon's attack): then go on with that one
function runEffect(s, db, log) {
  for (;;) {
    const e = s.effect; if (!e) break;
    const steps = stepsOf(e);
    if (e.i >= steps.length) { s.effect = null; break; }
    const st = steps[e.i];
    if (st.when && !st.when(s, e)) { e.i++; continue; }
    if (st.ask) {
      const q = st.ask(s, db, e, X);
      if (!q) { e.i++; continue; }
      if (!q.options.length) { e.vars[st.id] = []; e.i++; if (q.min) log.push('Non c’è niente da scegliere: l’effetto non fa nulla'); continue; }   // nothing to choose (no fitting card, no Energy to discard…)
      s.pending = { type: 'choice', step: e.i, ...q, card: e.card };
      return;
    }
    st.do(s, db, e, X, log);
    if (s.effect === e) e.i++;
  }
  checkKOs(s, db, log);
}
// use an attack of another card as this attack (Night Joker, Seek Inspiration): its damage and its effects, done by the
// Pokémon that is attacking (its type for Weakness, “this Pokémon” is the attacker); the cost of the copied attack is not paid
function useAttackOf(s, db, e, srcCard, attackName, log) {
  const atk = srcCard.attacks.find(a => a.name === attackName); if (!atk) return;
  const key = `${srcCard.name}|${atk.name}`, fx = ATTACKS[key], P = s.players[e.player], O = s.players[other(e.player)], act = slotAt(s, e.ref).slot;
  const ne = { kind: 'attack', name: key, player: e.player, ref: e.ref, card: e.card, i: 0, vars: {} };
  log.push(`${P.name} usa ${atk.name} di ${srcCard.name}`);
  const base = fx && fx.damage ? fx.damage(s, db, ne, X, log) : parseInt(atk.damage, 10) || 0;
  if (O.active && base > 0) { const { dmg, notes } = dealDamage(s, db, act, O.active, base, log, { attack: atk.name, ignoreEffects: fx && fx.ignoreEffects }); log.push(`${dmg} danni a ${slotTop(s, db, O.active).name}${notes.length ? ` (${notes.join(', ')})` : ''}`); }
  if (!fx && atk.text) log.push(`Effetto di ${atk.name} da fare a mano: ${atk.text}`);
  s.effect = fx && fx.steps ? ne : null;
}
H.choose = (s, db, a, log) => {
  const q = s.pending; if (!q || q.type !== 'choice' || !s.effect) no('Non c’è nessuna scelta da fare');
  const picks = q.kind === 'spread' ? [...(a.picks || [])] : [...new Set(a.picks || [])];
  if (picks.some(x => !q.options.includes(x))) no('Questa scelta non è tra quelle possibili');
  if (q.kind === 'spread' && picks.length !== q.total) no(`Distribuisci tutti i ${q.total} segnalini`);
  if (q.kind !== 'spread' && (picks.length < q.min || picks.length > q.max)) no(q.min === q.max ? `Scegli ${q.min === 1 ? '1 elemento' : q.min + ' elementi'}` : `Scegli da ${q.min} a ${q.max} elementi`);
  const st = stepsOf(s.effect)[q.step];
  if (st.check) { const w = st.check(picks, s, db, X); if (w) no(w); }
  s.effect.vars[st.id] = picks; s.pending = null; s.effect.i++;
  runEffect(s, db, log);
};

// retreat: pay the cost with attached Energy (chosen), once per turn, not while Asleep or Paralyzed
H.retreat = (s, db, a, log) => {
  const p = main(s, a), P = s.players[p], act = P.active, to = P.bench[a.bench];
  if (!act) no('Non c’è un Pokémon attivo'); if (!to) no('Scegli un Pokémon della panchina');
  if (P.used.retreat) no('Ti sei già ritirato in questo turno');
  if (act.cond.rot === 'asleep' || act.cond.rot === 'paralyzed') no(`${slotTop(s, db, act).name} è ${act.cond.rot === 'asleep' ? 'addormentato' : 'paralizzato'} e non può ritirarsi`);
  if ((act.fx || {}).noRetreatOn === s.turn) no(`${slotTop(s, db, act).name} non può ritirarsi in questo turno (effetto di un attacco)`);
  const pay = a.energies || [], cost = retreatCost(s, db, act);
  for (const e of pay) if (!act.energy.includes(e)) no('Puoi scartare solo Energie assegnate al Pokémon attivo');
  if (pay.length < cost && !a.free) no(`Per ritirarti servono ${cost} Energie (ne hai scelte ${pay.length})`);
  for (const e of pay) { take(act.energy, e); P.discard.push(e); }
  clearFx(act);
  P.bench[a.bench] = act; P.active = to; P.used.retreat = true;
  log.push(`${P.name} ritira ${slotTop(s, db, act).name}${pay.length ? ` (scarta ${pay.map(e => nm(s, db, e)).join(', ')})` : ''}: attivo ${slotTop(s, db, to).name}`);
};

// switching by an effect (Switch, Boss's Orders, Pokémon Catcher...): any player's Active with one of their Benched
H.switch = (s, db, a, log) => {
  if (s.phase !== 'play') no('Ora non si può');
  const P = s.players[a.player], act = P.active, to = P.bench[a.bench];
  if (!to) no('Scegli un Pokémon della panchina');
  if (act) { clearFx(act); P.bench[a.bench] = act; } else P.bench.splice(a.bench, 1);
  P.active = to;
  log.push(`${P.name}: ${slotTop(s, db, to).name} diventa il Pokémon attivo${act ? ` al posto di ${slotTop(s, db, act).name}` : ''}`);
};

// after a Knock Out: a new Active from the Bench
H.promote = (s, db, a, log) => {
  if (!s.pending || s.pending.type !== 'promote' || !s.pending.players.includes(a.player)) no('Non c’è un Pokémon da sostituire');
  const P = s.players[a.player], to = P.bench[a.bench];
  if (!to) no('Scegli un Pokémon della panchina');
  P.bench.splice(a.bench, 1); P.active = to;
  s.pending.players = s.pending.players.filter(p => p !== a.player); if (!s.pending.players.length) s.pending = null;
  log.push(`${P.name} promuove ${slotTop(s, db, to).name} a Pokémon attivo`);
};

// Abilities: the ones in pokemon.js are done by the engine (with their limits), the others are only written in the log
H.ability = (s, db, a, log) => {
  const p = main(s, a), P = s.players[p];
  let slot = null, top;
  if (a.card) { if (!P.hand.includes(a.card)) no('Quella carta non è nella mano'); top = card(s, db, a.card); }   // an Ability used from the hand
  else { const at = slotAt(s, a.target); if (at.p !== p) no('Puoi usare solo le Abilità dei tuoi Pokémon'); slot = at.slot; top = slotTop(s, db, slot); }
  const ab = top.abilities.find(x => x.name === a.name); if (!ab) no(`${top.name} non ha l’abilità ${a.name}`);
  const key = `${top.name}|${ab.name}`, fx = ABILITIES[key];
  if (!fx) { log.push(`${P.name} usa l’abilità ${ab.name} di ${top.name}`); return; }
  if (fx.passive) no(`${ab.name} è sempre attiva: non si usa`);
  if (fx.active && !(slot && P.active === slot)) no(`${ab.name} si usa solo quando ${top.name} è il Pokémon attivo`);
  if (fx.trigger === 'benchFromHand' && !(slot && slot.fromHand && slot.playedTurn === s.turn && slot.cards.length === 1)) no(`${ab.name} si usa solo nel turno in cui metti ${top.name} in panchina dalla mano`);
  if (fx.trigger === 'evolveFromHand' && !(slot && slot.evolvedTurn === s.turn && s.instances[slot.cards[slot.cards.length - 1]] === top.id)) no(`${ab.name} si usa solo nel turno in cui ${top.name} evolve un tuo Pokémon dalla mano`);
  if (fx.trigger === 'fromHand' && !a.card) no(`${ab.name} si usa quando ${top.name} è nella mano`);
  const used = slot ? (slot.ab || (slot.ab = {})) : {};
  if (fx.once === 'self' && used[ab.name] === s.turn) no(`Hai già usato ${ab.name} di questo Pokémon in questo turno`);
  const group = fx.group || (fx.once === 'player' ? ab.name : null);
  if (group && (P.abGroup || {})[group] === s.turn) no(`In questo turno hai già usato un’abilità “${group}”`);
  if (fx.can) { const w = fx.can(s, db, p, X, slot ? a.target : null); if (w) no(w); }
  if (fx.once === 'self') used[ab.name] = s.turn;
  if (group) (P.abGroup || (P.abGroup = {}))[group] = s.turn;
  log.push(`${P.name} usa l’abilità ${ab.name} di ${top.name}`);
  s.effect = { kind: 'ability', name: key, player: p, ref: a.target || null, card: a.card || slot.cards[slot.cards.length - 1], i: 0, vars: {} };
  runEffect(s, db, log);
};

// attack with the Active Pokémon: cost, Weakness/Resistance, Confusion. a.damage overrides the printed base damage
// (for "+" and "×" attacks the player counts it); effects of the text are done with the generic actions afterwards.
H.attack = (s, db, a, log) => {
  const p = mine(s, a), P = s.players[p], O = s.players[other(p)], act = P.active;
  if (s.attacked) no('Hai già attaccato in questo turno');
  if (p === s.first && isFirstTurnOf(s, p)) no('Chi inizia non può attaccare nel primo turno');
  if (!act) no('Non c’è un Pokémon attivo');
  const top = slotTop(s, db, act), atk = top.attacks.find(x => x.name === a.name);
  if (!atk) no(`${top.name} non ha l’attacco ${a.name}`);
  if (act.cond.rot === 'asleep' || act.cond.rot === 'paralyzed') no(`${top.name} è ${act.cond.rot === 'asleep' ? 'addormentato' : 'paralizzato'} e non può attaccare`);
  if (!a.force && !canPay(s, db, act.energy, atk.cost)) no(`${top.name} non ha le Energie per ${atk.name}`);
  const fxs = act.fx || {};
  if (fxs.noAttackOn === s.turn) no(`${top.name} non può attaccare in questo turno (effetto del suo attacco precedente)`);
  if (fxs.lock && fxs.lock.on === s.turn && fxs.lock.name === atk.name) no(`${top.name} non può usare ${atk.name} in questo turno`);
  s.attacked = true;
  if (act.cond.rot === 'confused') {
    const h = R.coin(s);
    if (!h) { act.damage += 30; log.push(`${top.name} è confuso · moneta: croce, l’attacco fallisce e si fa 3 segnalini danno`); checkKOs(s, db, log); return; }
    log.push(`${top.name} è confuso · moneta: testa, attacca`);
  }
  const key = `${top.name}|${atk.name}`, fx = ATTACKS[key];
  const e = { kind: 'attack', name: key, player: p, ref: `${p}:active`, card: act.cards[act.cards.length - 1], i: 0, vars: {} };
  log.push(`${P.name}: ${top.name} usa ${atk.name}`);
  const base = a.damage != null ? +a.damage : fx && fx.damage ? fx.damage(s, db, e, X, log) : parseInt(atk.damage, 10) || 0;
  if (O.active && base > 0) {
    const { dmg, notes } = dealDamage(s, db, act, O.active, base, log, { attack: atk.name, ignoreEffects: fx && fx.ignoreEffects });
    log.push(`${dmg} danni a ${slotTop(s, db, O.active).name}${notes.length ? ` (${notes.join(', ')})` : ''}`);
  }
  if (fx && fx.steps) { s.effect = e; runEffect(s, db, log); } else checkKOs(s, db, log);
};

/* generic actions, for card effects done by hand (always written in the log) */
// damage counters on any Pokémon (amount in HP: 10 = 1 counter; negative heals), no Weakness/Resistance
H.damage = (s, db, a, log) => {
  if (s.phase !== 'play') no('Ora non si può');
  const { slot, p } = slotAt(s, a.target), name = slotTop(s, db, slot).name, n = +a.amount;
  if (!n || n % 10) no('I danni vanno a multipli di 10');
  slot.damage = Math.max(0, slot.damage + n);
  log.push(n > 0 ? `${n / 10} ${n === 10 ? 'segnalino' : 'segnalini'} danno su ${name} di ${whoName(s, p)}` : `${name} di ${whoName(s, p)} cura ${-n} danni`);
  checkKOs(s, db, log);
};
H.condition = (s, db, a, log) => {
  const { slot, p, zone } = slotAt(s, a.target), name = slotTop(s, db, slot).name, c = slot.cond;
  if (zone !== 'active') no('Le condizioni speciali riguardano solo il Pokémon attivo');
  const IT = { asleep: 'addormentato', confused: 'confuso', paralyzed: 'paralizzato', poisoned: 'avvelenato', burned: 'bruciato' };
  if (!IT[a.cond]) no('Condizione sconosciuta');
  const on = a.on !== false;
  if (a.cond === 'poisoned' || a.cond === 'burned') c[a.cond] = on;
  else { c.rot = on ? a.cond : (c.rot === a.cond ? '' : c.rot); c.paralyzedOn = on && a.cond === 'paralyzed' ? s.turn : c.paralyzedOn; }
  log.push(`${name} di ${whoName(s, p)} ${on ? 'è ora' : 'non è più'} ${IT[a.cond]}`);
};
// move a card between hand, deck (top or bottom), discard pile, Lost Zone, prizes; or take it off a Pokémon
H.move = (s, db, a, log) => {
  const P = s.players[a.player], iid = a.card, c = card(s, db, iid); let from = a.from;
  if (from === 'attached') {
    const { slot } = slotAt(s, a.target);
    const list = slot.energy.includes(iid) ? slot.energy : slot.tools.includes(iid) ? slot.tools : null;
    if (!list) no('Quella carta non è assegnata a quel Pokémon');
    take(list, iid);
  } else if (from === 'stadium') { if (!s.stadium || s.stadium.card !== iid) no('Quello Stadio non è in gioco'); if (s.stadium.half) P[a.to === 'deckBottom' ? 'deck' : ZONES.includes(a.to) ? a.to : 'discard'].push(s.stadium.half); s.stadium = null; }
  else { if (!ZONES.includes(from)) no('Zona sconosciuta'); take(P[from], iid); }
  const to = a.to;
  if (to === 'deckBottom') P.deck.push(iid); else if (to === 'deck') P.deck.unshift(iid);
  else if (ZONES.includes(to)) P[to].push(iid);
  else if (to === 'attached') { const { slot } = slotAt(s, a.toTarget); (isEnergy(c) ? slot.energy : slot.tools).push(iid); }
  else no('Destinazione sconosciuta');
  const IT = { deck: 'in cima al mazzo', deckBottom: 'in fondo al mazzo', hand: 'in mano', discard: 'negli scarti', lost: 'nella Lost Zone', prizes: 'tra i premi', attached: 'su un Pokémon' };
  const FROM = { deck: 'dal mazzo', hand: 'dalla mano', discard: 'dagli scarti', lost: 'dalla Lost Zone', prizes: 'dai premi', attached: 'da un Pokémon', stadium: 'dal gioco' };
  log.push(`${P.name} sposta ${c.name} ${FROM[from]} ${IT[to]}${a.why ? ` (${a.why})` : ''}`);
};
// a Pokémon from the hand/discard/deck straight onto the Bench (Buddy-Buddy Poffin, Nest Ball...)
H.toBench = (s, db, a, log) => {
  const P = s.players[a.player], c = card(s, db, a.card);
  if (!isBasic(c)) no(`${c.name} non è un Pokémon Base`);
  if (P.bench.length >= BENCH) no('La panchina è piena (massimo 5 Pokémon)');
  take(P[a.from || 'hand'], a.card); P.bench.push(newSlot(a.card, s.turn));
  log.push(`${P.name} mette ${c.name} in panchina${a.from && a.from !== 'hand' ? ` ${{ deck: 'dal mazzo', discard: 'dagli scarti' }[a.from] || ''}` : ''}${a.why ? ` (${a.why})` : ''}`);
};
H.drawCards = (s, db, a, log) => { const n = draw(s, a.player, a.n || 1); log.push(`${whoName(s, a.player)} pesca ${n} ${n === 1 ? 'carta' : 'carte'}${a.why ? ` (${a.why})` : ''}`); };
H.shuffle = (s, db, a, log) => { R.shuffle(s, s.players[a.player].deck); log.push(`${whoName(s, a.player)} rimescola il mazzo`); };
H.shuffleHandIntoDeck = (s, db, a, log) => { const P = s.players[a.player], n = P.hand.length; P.deck.push(...P.hand.splice(0)); R.shuffle(s, P.deck); log.push(`${P.name} rimescola ${n} carte della mano nel mazzo`); };
H.coin = (s, db, a, log) => { const h = R.coin(s); log.push(`Moneta${a.why ? ` (${a.why})` : ''}: ${h ? 'testa' : 'croce'}`); };
H.takePrize = (s, db, a, log) => { const P = s.players[a.player], n = Math.min(a.n || 1, P.prizes.length); P.hand.push(...P.prizes.splice(0, n)); log.push(`${P.name} prende ${n} ${n === 1 ? 'premio' : 'premi'}${a.why ? ` (${a.why})` : ''}`); checkKOs(s, db, log); };

H.endTurn = (s, db, a, log) => {
  const p = mine(s, a);
  log.push(`${s.players[p].name} termina il turno`);
  checkup(s, db, log); checkKOs(s, db, log);
  if (s.phase === 'over') return;
  s.current = other(p); s.turn++;
  startTurn(s, db, log);
};
H.concede = (s, db, a, log) => { if (s.phase === 'over') no('La partita è già finita'); s.phase = 'over'; s.winner = other(a.player); s.reason = `${whoName(s, a.player)} si arrende`; log.push(s.reason); };

export const ACTIONS = Object.keys(H);

export function apply(state, action, db) {
  const h = H[action && action.type]; if (!h) no(`Azione sconosciuta: ${action && action.type}`);
  const s = clone(state), log = [];
  h(s, db, action, log);
  return { state: s, log };
}
