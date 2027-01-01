// Card effects that the engine does by itself. Each card is a list of steps:
//   { ask(s, db, e, X) → a choice to make (or null to skip) }   the player picks cards or Pokémon, the answer is kept in e.vars[id]
//   { do(s, db, e, X, log) }                                     what happens, using the answers
// and optionally can(s, db, p, X) → a reason why the card cannot be played now (its “You can use this card only if…”).
// Steps are code, the game state only keeps the card name, the step reached and the answers, so it stays plain data
// (saved, replayed and rewound like everything else). X is the engine's toolbox (see engine.js, runEffect).
//
// Searching the deck for a card of a given kind may find nothing (min 0), as in the real game where the deck is hidden.

import { isPokemon, isBasic, isEvolution, isStage2, isEnergy, isBasicEnergy, isTrainer, trainerKind, energyProvides } from './cards.js';

/* ---------- what cards are ---------- */
const ruleBox = c => isPokemon(c) && (c.subtypes.some(t => ['ex', 'V', 'VSTAR', 'VMAX', 'GX', 'MEGA', 'Radiant'].includes(t)) || /\bex$/.test(c.name));
const isEx = c => isPokemon(c) && (c.subtypes.includes('ex') || /\bex$/.test(c.name));
const stage1 = c => isPokemon(c) && c.subtypes.includes('Stage 1');
const typeOf = (c, t) => c.types.includes(t);
const basicEnergyOf = t => c => isBasicEnergy(c) && energyProvides(c)[0] === t;

/* ---------- the vocabulary ---------- */
// choose cards from a zone of the player who plays the card (or of the opponent with who:'opp')
function pickCards(id, { zone, filter = () => true, min = 0, max = 1, prompt, who = 'self', from }) {
  return { id, ask: (s, db, e, X) => {
    const p = who === 'opp' ? 1 - e.player : e.player, P = s.players[p];
    const pool = from ? from(s, db, e, X) : P[zone];
    const options = pool.filter(i => filter(X.card(s, db, i), s, db, e));
    // the whole revealed hand of the opponent (Eri) or the cards looked at (the top cards of the deck): shown, the fitting ones chosen
    const shown = ((who === 'opp' && zone === 'hand') || (from && zone === 'deck')) && pool.length > options.length ? [...pool] : undefined;
    return { kind: 'cards', player: e.player, owner: p, zone, options, ...(shown ? { shown } : {}), min: Math.min(min, options.length), max, prompt };   // fewer cards than asked: all of them
  } };
}
// choose Pokémon in play
function pickSlots(id, { side = 'own', where = 'any', filter = () => true, min = 1, max = 1, prompt, except }) {
  return { id, ask: (s, db, e, X) => {
    const p = side === 'opp' ? 1 - e.player : e.player;
    let refs = X.refs(s, p).filter(r => where === 'any' || (where === 'bench') === r.includes('bench'));
    if (except) { const ex = except(s, e, X); refs = refs.filter(r => !ex.includes(r)); }
    refs = refs.filter(r => filter(X.top(s, db, X.slot(s, r)), X.slot(s, r), s, db));
    return { kind: 'slots', player: e.player, owner: p, options: refs, min: Math.min(min, refs.length), max, prompt };
  } };
}
const reveal = (s, db, X, ids) => ids.map(i => X.nm(s, db, i)).join(', ');
// move the chosen cards of e.vars[id] to the hand (from the deck: revealed)
const toHand = (id, zone) => ({ do: (s, db, e, X, log) => {
  const P = s.players[e.player], ids = e.vars[id] || [];
  ids.forEach(i => { X.take(P[zone], i); P.hand.push(i); });
  log.push(ids.length ? `${P.name} mette in mano ${reveal(s, db, X, ids)}${zone === 'deck' ? ' dal mazzo' : zone === 'discard' ? ' dagli scarti' : ''}` : `${P.name} non prende nessuna carta`);
} });
const shuffleDeck = (who = 'self') => ({ do: (s, db, e, X, log) => { const p = who === 'opp' ? 1 - e.player : e.player; X.shuffle(s, s.players[p].deck); log.push(`${s.players[p].name} rimescola il mazzo`); } });
const discardFromHand = id => ({ do: (s, db, e, X, log) => {
  const P = s.players[e.player], ids = e.vars[id] || [];
  ids.forEach(i => { X.take(P.hand, i); P.discard.push(i); });
  log.push(`${P.name} scarta ${reveal(s, db, X, ids)}`);
} });
const drawN = (n, who = 'self') => ({ do: (s, db, e, X, log) => { const p = who === 'opp' ? 1 - e.player : e.player, k = X.draw(s, p, typeof n === 'function' ? n(s, e) : n); log.push(`${s.players[p].name} pesca ${k} ${k === 1 ? 'carta' : 'carte'}`); } });
const handIntoDeck = (who = 'self') => ({ do: (s, db, e, X, log) => {
  const p = who === 'opp' ? 1 - e.player : e.player, P = s.players[p], n = P.hand.length;
  P.deck.push(...P.hand.splice(0)); X.shuffle(s, P.deck); log.push(`${P.name} rimescola la mano (${n} ${n === 1 ? 'carta' : 'carte'}) nel mazzo`);
} });
// switch: the chosen Benched Pokémon becomes Active (special conditions of the old Active end)
const switchIn = (id, who = 'self') => ({ do: (s, db, e, X, log) => {
  const ref = (e.vars[id] || [])[0]; if (!ref) return;
  const p = who === 'opp' ? 1 - e.player : e.player, P = s.players[p], i = +ref.split(':')[2], to = P.bench[i], act = P.active;
  if (act) { act.cond = { rot: '', poisoned: false, burned: false, paralyzedOn: 0 }; X.clearFx(act); P.bench[i] = act; } else P.bench.splice(i, 1);
  P.active = to; to.cameOn = s.turn;
  log.push(`${P.name}: ${X.top(s, db, to).name} diventa il Pokémon attivo${act ? ` al posto di ${X.top(s, db, act).name}` : ''}`);
} });
const coin = id => ({ do: (s, db, e, X, log) => { const h = X.coin(s); e.vars[id] = h; log.push(`Moneta: ${h ? 'testa' : 'croce'}`); } });
const hasBench = (side = 'own') => (s, db, p) => s.players[side === 'opp' ? 1 - p : p].bench.length ? null : side === 'opp' ? 'L’avversario non ha Pokémon in panchina' : 'Non hai Pokémon in panchina';
// a deck search: the chosen cards are revealed and go to the hand, then the deck is shuffled
const search = (id, filter, max, prompt) => [pickCards(id, { zone: 'deck', filter, max, prompt }), toHand(id, 'deck')];
// shuffle the chosen cards of e.vars[id] (from the discard pile) into the deck
const intoDeck = id => ({ do: (s, db, e, X, log) => { const P = s.players[e.player], ids = e.vars[id] || []; ids.forEach(i => { X.take(P.discard, i); P.deck.push(i); }); X.shuffle(s, P.deck);
  log.push(`${P.name} rimescola nel mazzo ${reveal(s, db, X, ids) || 'niente'}`); } });
// attach the chosen Energy of e.vars[en] (from the discard pile) to the chosen Pokémon of e.vars[to], in order (the last Pokémon takes the rest)
const attachInOrder = (en, to) => ({ do: (s, db, e, X, log) => { const P = s.players[e.player], ids = e.vars[en] || [], refs = e.vars[to] || [];
  ids.forEach((i, k) => { const sl = X.slot(s, refs[Math.min(k, refs.length - 1)]); X.take(P.discard, i); sl.energy.push(i); log.push(`${P.name} assegna ${X.nm(s, db, i)} dagli scarti a ${X.top(s, db, sl).name}`); }); } });
// a deck search for Pokémon that go straight onto the Bench (as many as there is room for)
const toBench = (id, filter, max, prompt) => [
  { id, ask(s, db, e, X) { const q = pickCards(id, { zone: 'deck', filter, max, prompt }).ask(s, db, e, X); q.max = Math.max(0, Math.min(max, X.benchMax(s, db, e.player) - s.players[e.player].bench.length)); return q.max ? q : null; } },
  { do: (s, db, e, X, log) => { const P = s.players[e.player], ids = e.vars[id] || [];
    log.push(ids.length ? `${P.name} mette in panchina ${reveal(s, db, X, ids)}` : `${P.name} non mette Pokémon in panchina`);
    ids.forEach(i => { X.take(P.deck, i); X.bench(s, db, e.player, i, log); }); } }];

// the vocabulary is shared with the Pokémon (pokemon.js)
// the Pokémon in play that holds this attached card (Energy or Tool), and its owner
const holding = (s, X, iid) => { for (const p of [0, 1]) for (const r of X.refs(s, p)) { const sl = X.slot(s, r); if (sl.energy.includes(iid) || sl.tools.includes(iid)) return { sl, p, list: sl.energy.includes(iid) ? sl.energy : sl.tools }; } return null; };
const isSpecialEnergy = c => c.supertype === 'Energy' && !isBasicEnergy(c);
// discard attached cards (Energy or Tools, of any player) chosen in e.vars[id]
const discardAttached = id => ({ do: (s, db, e, X, log) => { for (const i of e.vars[id] || []) { if (s.stadium && s.stadium.card === i) { X.discardStadium(s, db, log); continue; }
  const h = holding(s, X, i); if (!h) continue; X.take(h.list, i); s.players[h.p].discard.push(i); log.push(`${X.nm(s, db, i)} di ${X.top(s, db, h.sl).name} viene scartato`); } } });
// a player discards from the hand until n cards are left (the player chooses)
const discardDownTo = (n, who) => [
  { id: 'dd' + who, ask: (s, db, e) => { const p = who === 'opp' ? 1 - e.player : e.player, P = s.players[p], k = P.hand.length - n;
    return k > 0 ? { kind: 'cards', player: p, owner: p, zone: 'hand', options: [...P.hand], min: k, max: k, prompt: `${P.name}: scarta ${k} ${k === 1 ? 'carta' : 'carte'} (ne restano ${n})` } : null; } },
  { do: (s, db, e, X, log) => { const p = who === 'opp' ? 1 - e.player : e.player, P = s.players[p], d = e.vars['dd' + who] || []; d.forEach(i => { X.take(P.hand, i); P.discard.push(i); }); if (d.length) log.push(`${P.name} scarta ${reveal(s, db, X, d)}`); } }];

export { holding, isSpecialEnergy, ruleBox, isEx, stage1, typeOf, basicEnergyOf, pickCards, pickSlots, reveal, toHand, shuffleDeck, discardFromHand, drawN, handIntoDeck, switchIn, coin, search, toBench, intoDeck };

/* ---------- the cards ---------- */
export const EFFECTS = {
  "Lillie's Determination": { steps: [handIntoDeck(), drawN((s, e) => s.players[e.player].prizes.length === 6 ? 8 : 6)] },
  'Ultra Ball': {
    can: (s, db, p) => s.players[p].hand.length >= 3 ? null : 'Per usare Ultra Ball devi scartare 2 altre carte dalla mano',   // 2 besides Ultra Ball itself
    steps: [pickCards('cost', { zone: 'hand', min: 2, max: 2, prompt: 'Scegli le 2 carte da scartare' }), discardFromHand('cost'),
      ...search('get', isPokemon, 1, 'Cerca nel mazzo un Pokémon'), shuffleDeck()] },
  'Poké Pad': { steps: [...search('get', c => isPokemon(c) && !ruleBox(c), 1, 'Cerca un Pokémon senza Regola (niente ex, V…)'), shuffleDeck()] },
  "Boss's Orders": { can: hasBench('opp'), steps: [pickSlots('t', { side: 'opp', where: 'bench', prompt: 'Scegli il Pokémon in panchina dell’avversario da mandare in attivo' }), switchIn('t', 'opp')] },
  'Prime Catcher': { can: hasBench('opp'), steps: [
    pickSlots('t', { side: 'opp', where: 'bench', prompt: 'Scegli il Pokémon in panchina dell’avversario da mandare in attivo' }), switchIn('t', 'opp'),
    pickSlots('m', { where: 'bench', min: 1, prompt: 'Scegli il tuo Pokémon in panchina che diventa attivo' }), switchIn('m')] },
  'Pokémon Catcher': { can: hasBench('opp'), steps: [coin('h'),
    { ...pickSlots('t', { side: 'opp', where: 'bench', prompt: 'Testa: scegli il Pokémon in panchina dell’avversario' }), when: (s, e) => e.vars.h }, switchIn('t', 'opp')] },
  'Switch': { can: hasBench(), steps: [pickSlots('m', { where: 'bench', prompt: 'Scegli il Pokémon in panchina che diventa attivo' }), switchIn('m')] },
  // AZ's Tranquility: switch, and if the Pokémon that went to the Bench is a Pokémon ex, heal 80 from it
  "AZ's Tranquility": { can: hasBench(), steps: [pickSlots('m', { where: 'bench', prompt: 'Scegli il Pokémon in panchina che diventa attivo' }),
    { do: (s, db, e) => { e.vars.was = s.players[e.player].active; } }, switchIn('m'),
    { do: (s, db, e, X, log) => { const sl = e.vars.was; e.vars.was = null;
      if (sl && sl.damage && isEx(X.top(s, db, sl)) && s.players[e.player].bench.includes(sl)) X.heal(s, db, sl, 80, log); } }] },
  'Buddy-Buddy Poffin': {
    can: (s, db, p, X) => s.players[p].bench.length < X.benchMax(s, db, p) ? null : 'La panchina è piena',
    steps: [...toBench('get', c => isBasic(c) && c.hp <= 70, 2, 'Cerca fino a 2 Pokémon Base con 70 PS o meno: vanno in panchina'), shuffleDeck()] },
  // ACE SPEC: one of your Pokémon and everything attached back to the hand (the Active only if there is someone to replace it)
  'Scoop Up Cyclone': { can: hasBench(), steps: [pickSlots('t', { filter: (c, sl, s) => { const P = s.players.find(P => P.active === sl || P.bench.includes(sl)); return P.active !== sl || P.bench.length > 0; }, prompt: 'Quale tuo Pokémon riprendi in mano, con le carte assegnate?' }),
    { do: (s, db, e, X, log) => { const ref = (e.vars.t || [])[0]; if (!ref) return; const P = s.players[e.player], sl = X.slot(s, ref), n = X.top(s, db, sl).name;
      P.hand.push(...sl.cards, ...sl.energy, ...sl.tools); if (P.active === sl) P.active = null; else P.bench.splice(P.bench.indexOf(sl), 1);
      log.push(`${P.name} riprende in mano ${n} e le carte assegnate${ref.includes('active') ? ': sceglie il nuovo Pokémon attivo' : ''}`); } }] },
  "Team Rocket's Venture Bomb": { steps: [coin('h'),
    { ...pickSlots('t', { side: 'opp', prompt: 'Testa: su quale Pokémon dell’avversario metti 2 segnalini danno?' }), when: (s, e) => e.vars.h },
    { do: (s, db, e, X, log) => { const P = s.players[e.player], t = e.vars.h ? X.slot(s, (e.vars.t || [])[0]) : P.active; if (!t) return;
      if (e.vars.h && X.countersBlocked(s, db, t, e.player)) return log.push(`${X.top(s, db, t).name} è protetto da Battle Cage`);
      t.damage += 20; log.push(`2 segnalini danno su ${X.top(s, db, t).name}`); } }] },
  "Morty's Conviction": { can: (s, db, p) => s.players[p].hand.length >= 2 ? null : 'Per usare Morty’s Conviction devi scartare un’altra carta dalla mano',
    steps: [pickCards('cost', { zone: 'hand', min: 1, max: 1, prompt: 'Scegli la carta da scartare' }), discardFromHand('cost'), drawN((s, e) => s.players[1 - e.player].bench.length)] },
  // a Tool and a Special Energy from one of the opponent's Pokémon
  Ruffian: { steps: [pickSlots('t', { side: 'opp', filter: (c, sl, s, db) => sl.tools.length || sl.energy.some(i => !isBasicEnergy(db.get(s.instances[i]))), prompt: 'Da quale Pokémon dell’avversario scarti un Oggetto e un’Energia speciale?' }),
    { id: 'en', ask: (s, db, e, X) => { const ref = (e.vars.t || [])[0]; if (!ref) return null; const o = X.slot(s, ref).energy.filter(i => !isBasicEnergy(X.card(s, db, i)));
      return o.length > 1 ? { kind: 'cards', player: e.player, owner: 1 - e.player, zone: 'attached', options: o, min: 1, max: 1, prompt: 'Quale Energia speciale scarti?' } : null; } },
    { do: (s, db, e, X, log) => { const ref = (e.vars.t || [])[0]; if (!ref) return; const O = s.players[1 - e.player], sl = X.slot(s, ref), out = [];
      if (sl.tools.length) out.push(sl.tools.shift());
      const en = (e.vars.en || [])[0] || sl.energy.find(i => !isBasicEnergy(X.card(s, db, i))); if (en) { X.take(sl.energy, en); out.push(en); }
      O.discard.push(...out); log.push(`Ruffian: ${out.map(i => X.nm(s, db, i)).join(' e ')} di ${X.top(s, db, sl).name} negli scarti`); } }] },
  'Night Stretcher': {
    can: (s, db, p, X) => s.players[p].discard.some(i => { const c = X.card(s, db, i); return isPokemon(c) || isBasicEnergy(c); }) ? null : 'Negli scarti non ci sono Pokémon né Energie base',
    steps: [pickCards('get', { zone: 'discard', filter: c => isPokemon(c) || isBasicEnergy(c), min: 1, max: 1, prompt: 'Scegli un Pokémon o un’Energia base dagli scarti' }), toHand('get', 'discard')] },
  'Energy Retrieval': {
    can: (s, db, p, X) => s.players[p].discard.some(i => isBasicEnergy(X.card(s, db, i))) ? null : 'Negli scarti non ci sono Energie base',
    steps: [pickCards('get', { zone: 'discard', filter: isBasicEnergy, min: 1, max: 2, prompt: 'Scegli fino a 2 Energie base dagli scarti' }), toHand('get', 'discard')] },
  'Max Rod': {
    can: (s, db, p, X) => s.players[p].discard.some(i => { const c = X.card(s, db, i); return isPokemon(c) || isBasicEnergy(c); }) ? null : 'Negli scarti non ci sono Pokémon né Energie base',
    steps: [pickCards('get', { zone: 'discard', filter: c => isPokemon(c) || isBasicEnergy(c), min: 1, max: 5, prompt: 'Scegli fino a 5 Pokémon ed Energie base dagli scarti' }), toHand('get', 'discard')] },
  'Crispin': { steps: [
    { ...pickCards('en', { zone: 'deck', filter: isBasicEnergy, max: 2, prompt: 'Cerca fino a 2 Energie base di tipi diversi' }),
      check: (picks, s, db, X) => picks.length === 2 && energyProvides(X.card(s, db, picks[0]))[0] === energyProvides(X.card(s, db, picks[1]))[0] ? 'Le due Energie devono essere di tipi diversi' : null },
    { when: (s, e) => (e.vars.en || []).length === 2, ...pickCards('hand', { zone: 'deck', from: (s, db, e) => e.vars.en, min: 1, max: 1, prompt: 'Quale delle due va in mano? (l’altra la assegni a un tuo Pokémon)' }) },
    { when: (s, e) => (e.vars.en || []).length === 2, ...pickSlots('to', { prompt: 'A quale tuo Pokémon assegni l’altra Energia?' }) },
    { do: (s, db, e, X, log) => {
      const P = s.players[e.player], en = e.vars.en || [];
      if (!en.length) return log.push(`${P.name} non trova Energie base`);
      const h = en.length === 2 ? e.vars.hand[0] : en[0], other = en.find(i => i !== h);
      X.take(P.deck, h); P.hand.push(h);
      if (other) { X.take(P.deck, other); const slot = X.slot(s, e.vars.to[0]); slot.energy.push(other); log.push(`${P.name} prende ${X.nm(s, db, h)} e assegna ${X.nm(s, db, other)} a ${X.top(s, db, slot).name}`); }
      else log.push(`${P.name} prende ${X.nm(s, db, h)}`);
    } }, shuffleDeck()] },
  'Judge': { steps: [handIntoDeck('self'), handIntoDeck('opp'), drawN(4, 'self'), drawN(4, 'opp')] },
  'Hilda': { steps: [pickCards('evo', { zone: 'deck', filter: isEvolution, max: 1, prompt: 'Cerca un Pokémon Evoluzione' }), toHand('evo', 'deck'),
    pickCards('en', { zone: 'deck', filter: isEnergy, max: 1, prompt: 'Cerca un’Energia' }), toHand('en', 'deck'), shuffleDeck()] },
  "Team Rocket's Petrel": { steps: [...search('get', isTrainer, 1, 'Cerca una carta Allenatore'), shuffleDeck()] },
  'Cyrano': { steps: [...search('get', isEx, 3, 'Cerca fino a 3 Pokémon ex'), shuffleDeck()] },
  'Dawn': { steps: [pickCards('b', { zone: 'deck', filter: isBasic, max: 1, prompt: 'Cerca un Pokémon Base' }), toHand('b', 'deck'),
    pickCards('s1', { zone: 'deck', filter: stage1, max: 1, prompt: 'Cerca un Pokémon Fase 1' }), toHand('s1', 'deck'),
    pickCards('s2', { zone: 'deck', filter: isStage2, max: 1, prompt: 'Cerca un Pokémon Fase 2' }), toHand('s2', 'deck'), shuffleDeck()] },
  'Fighting Gong': { steps: [...search('get', c => basicEnergyOf('Fighting')(c) || (isBasic(c) && typeOf(c, 'Fighting')), 1, 'Cerca un’Energia Lotta base o un Pokémon Base Lotta'), shuffleDeck()] },
  'Adventure Lantern': { steps: [pickCards('f', { zone: 'deck', filter: basicEnergyOf('Fire'), max: 1, prompt: 'Cerca un’Energia Fuoco base' }), toHand('f', 'deck'),
    pickCards('l', { zone: 'deck', filter: basicEnergyOf('Lightning'), max: 1, prompt: 'Cerca un’Energia Lampo base' }), toHand('l', 'deck'), shuffleDeck()] },
  'Pokégear 3.0': { steps: [pickCards('get', { zone: 'deck', from: (s, db, e) => s.players[e.player].deck.slice(0, 7), filter: c => trainerKind(c) === 'Supporter', max: 1, prompt: 'Le prime 7 carte: puoi prendere una carta Aiuto' }), toHand('get', 'deck'), shuffleDeck()] },
  'Dusk Ball': { steps: [pickCards('get', { zone: 'deck', from: (s, db, e) => s.players[e.player].deck.slice(-7), filter: isPokemon, max: 1, prompt: 'Le ultime 7 carte: puoi prendere un Pokémon' }), toHand('get', 'deck'), shuffleDeck()] },
  'Bug Catching Set': { steps: [pickCards('get', { zone: 'deck', from: (s, db, e) => s.players[e.player].deck.slice(0, 7), filter: c => (isPokemon(c) && typeOf(c, 'Grass')) || basicEnergyOf('Grass')(c), max: 2, prompt: 'Le prime 7 carte: fino a 2 Pokémon Erba o Energie Erba base' }), toHand('get', 'deck'), shuffleDeck()] },
  'Special Red Card': {
    can: (s, db, p) => s.players[1 - p].prizes.length <= 3 ? null : 'Si usa solo se all’avversario restano 3 premi o meno',
    steps: [{ do: (s, db, e, X, log) => { const O = s.players[1 - e.player], n = O.hand.length; X.shuffle(s, O.hand); O.deck.push(...O.hand.splice(0));
      log.push(`${O.name} mette la mano (${n}) in fondo al mazzo`); if (n) { const k = X.draw(s, 1 - e.player, 3); log.push(`${O.name} pesca ${k} carte`); } } }] },
  'Unfair Stamp': {
    can: (s, db, p) => s.players[p].koOn === s.turn - 1 ? null : 'Si usa solo se un tuo Pokémon è andato KO nell’ultimo turno dell’avversario',
    steps: [handIntoDeck('self'), handIntoDeck('opp'), drawN(5, 'self'), drawN(2, 'opp')] },
  'Crushing Hammer': { steps: [coin('h'),
    { when: (s, e) => e.vars.h, ...pickCards('en', { zone: 'attached', who: 'opp', from: (s, db, e, X) => X.refs(s, 1 - e.player).flatMap(r => X.slot(s, r).energy), max: 1, min: 1, prompt: 'Testa: scegli un’Energia di un Pokémon dell’avversario da scartare' }) },
    { do: (s, db, e, X, log) => { const i = (e.vars.en || [])[0]; if (!i) return; const O = s.players[1 - e.player];
      for (const r of X.refs(s, 1 - e.player)) { const sl = X.slot(s, r); if (sl.energy.includes(i)) { const nm = X.top(s, db, sl).name;
        // two Pokémon with the same name: the log says which one (in the Active Spot or on the Bench)
        const twin = X.refs(s, 1 - e.player).filter(x => X.top(s, db, X.slot(s, x)).name === nm).length > 1, at = twin ? (r.includes('active') ? ' (attivo)' : ' (in panchina)') : '';
        X.take(sl.energy, i); O.discard.push(i); log.push(`${X.nm(s, db, i)} di ${nm}${at} viene scartata`); } } } }] },
  'Energy Switch': {
    can: (s, db, p, X) => X.refs(s, p).length >= 2 && X.refs(s, p).some(r => X.slot(s, r).energy.some(i => isBasicEnergy(X.card(s, db, i)))) ? null : 'Serve un tuo Pokémon con un’Energia base e un altro Pokémon a cui spostarla',
    steps: [pickCards('en', { zone: 'attached', from: (s, db, e, X) => X.refs(s, e.player).flatMap(r => X.slot(s, r).energy), filter: isBasicEnergy, min: 1, max: 1, prompt: 'Scegli l’Energia base da spostare' }),
      pickSlots('to', { prompt: 'Su quale altro tuo Pokémon la sposti?', except: (s, e, X) => X.refs(s, e.player).filter(r => X.slot(s, r).energy.includes(e.vars.en[0])) }),
      { do: (s, db, e, X, log) => { const i = e.vars.en[0], to = X.slot(s, e.vars.to[0]);
        for (const r of X.refs(s, e.player)) { const sl = X.slot(s, r); if (sl.energy.includes(i)) { if (sl === to) return log.push('L’Energia resta dov’era'); X.take(sl.energy, i); to.energy.push(i); log.push(`${X.nm(s, db, i)} passa da ${X.top(s, db, sl).name} a ${X.top(s, db, to).name}`); } } } }] },
  'Jumbo Ice Cream': {
    can: (s, db, p) => s.players[p].active && s.players[p].active.energy.length >= 3 ? null : 'Il tuo Pokémon attivo deve avere almeno 3 Energie',
    steps: [{ do: (s, db, e, X, log) => X.heal(s, db, s.players[e.player].active, 80, log) }] },
  'Wondrous Patch': {
    can: (s, db, p, X) => s.players[p].discard.some(i => basicEnergyOf('Psychic')(X.card(s, db, i))) && s.players[p].bench.some(b => X.top(s, db, b).types.includes('Psychic')) ? null : 'Servono un’Energia Psico base negli scarti e un Pokémon Psico in panchina',
    steps: [pickCards('en', { zone: 'discard', filter: basicEnergyOf('Psychic'), min: 1, max: 1, prompt: 'Scegli l’Energia Psico base dagli scarti' }),
      pickSlots('to', { where: 'bench', filter: c => c.types.includes('Psychic'), prompt: 'A quale tuo Pokémon Psico in panchina la assegni?' }),
      { do: (s, db, e, X, log) => { const P = s.players[e.player], i = e.vars.en[0], to = X.slot(s, e.vars.to[0]); X.take(P.discard, i); to.energy.push(i); log.push(`${P.name} assegna ${X.nm(s, db, i)} dagli scarti a ${X.top(s, db, to).name}`); } }] },
  "Ciphermaniac's Codebreaking": { steps: [
    pickCards('c', { zone: 'deck', max: 2, prompt: 'Cerca 2 carte: dopo aver rimescolato le metti in cima al mazzo' }),
    { id: 'top', when: (s, e) => (e.vars.c || []).length === 2, ...pickCards('top', { zone: 'deck', from: (s, db, e) => e.vars.c, min: 1, max: 1, prompt: 'Quale delle due sta in cima (la pescherai per prima)?' }) },
    { do: (s, db, e, X, log) => { const P = s.players[e.player], c = e.vars.c || []; c.forEach(i => X.take(P.deck, i)); X.shuffle(s, P.deck);
      const order = c.length === 2 ? [e.vars.top[0], c.find(i => i !== e.vars.top[0])] : c; P.deck.unshift(...order);
      log.push(`${P.name} rimescola il mazzo e mette in cima ${order.length} ${order.length === 1 ? 'carta' : 'carte'}`); } }] },
  'Secret Box': {
    can: (s, db, p) => s.players[p].hand.length >= 4 ? null : 'Per giocarla devi scartare altre 3 carte dalla mano',
    steps: [{ id: 'cost', ask: (s, db, e) => ({ kind: 'cards', player: e.player, owner: e.player, zone: 'hand', options: s.players[e.player].hand.filter(i => i !== e.card), min: 3, max: 3, prompt: 'Scarta 3 carte dalla mano' }) }, discardFromHand('cost'),
      ...['Item', 'Pokémon Tool', 'Supporter', 'Stadium'].flatMap(k => search('k' + k, c => trainerKind(c) === k, 1, `Cerca una carta ${{ Item: 'Strumento', 'Pokémon Tool': 'Oggetto Pokémon', Supporter: 'Aiuto', Stadium: 'Stadio' }[k]}`)), shuffleDeck()] },
  "Rosa's Encouragement": {
    can: (s, db, p, X) => s.players[p].prizes.length > s.players[1 - p].prizes.length ? (X.refs(s, p).some(r => isStage2(X.top(s, db, X.slot(s, r)))) ? null : 'Non hai Pokémon Fase 2 in gioco') : 'Si usa solo se ti restano più premi che all’avversario',
    steps: [pickSlots('to', { filter: isStage2, prompt: 'A quale tuo Pokémon Fase 2 assegni le Energie?' }),
      pickCards('en', { zone: 'discard', filter: isBasicEnergy, min: 1, max: 2, prompt: 'Fino a 2 Energie base dagli scarti' }),
      { do: (s, db, e, X, log) => { const P = s.players[e.player], to = X.slot(s, e.vars.to[0]), en = e.vars.en || []; en.forEach(i => { X.take(P.discard, i); to.energy.push(i); });
        log.push(en.length ? `${P.name} assegna ${reveal(s, db, X, en)} a ${X.top(s, db, to).name}` : `${P.name} non assegna Energie`); } }] },
  "Black Belt's Training": { steps: [{ do: (s, db, e, X, log) => { const P = s.players[e.player]; P.vsEx = { on: s.turn, ex: 40, v: 0, why: "Black Belt's Training" };
    log.push('In questo turno i tuoi attacchi fanno 40 danni in più al Pokémon ex attivo dell’avversario'); } }] },
  'Kieran': { steps: [
    { id: 'o', ask: (s, db, e) => ({ kind: 'option', player: e.player, options: ['switch', 'boost'], labels: ['Scambia il tuo Pokémon attivo con uno della panchina', '+30 danni ai Pokémon ex e V attivi dell’avversario in questo turno'], min: 1, max: 1, prompt: 'Kieran: scegli un effetto' }),
      check: (picks, s, db, X, e) => picks[0] === 'switch' && !s.players[e.player].bench.length ? 'Non hai Pokémon in panchina' : null },
    { when: (s, e) => e.vars.o[0] === 'switch', ...pickSlots('m', { where: 'bench', prompt: 'Quale Pokémon della panchina diventa attivo?' }) },
    { when: (s, e) => e.vars.o[0] === 'switch', ...switchIn('m') },
    { when: (s, e) => e.vars.o[0] === 'boost', do: (s, db, e, X, log) => { s.players[e.player].vsEx = { on: s.turn, ex: 30, v: 30, why: 'Kieran' }; log.push('In questo turno i tuoi attacchi fanno 30 danni in più ai Pokémon ex e V attivi'); } }] },
  "Lana's Aid": {
    can: (s, db, p, X) => s.players[p].discard.some(i => { const c = X.card(s, db, i); return (isPokemon(c) && !ruleBox(c)) || isBasicEnergy(c); }) ? null : 'Negli scarti non ci sono Pokémon senza Regola né Energie base',
    steps: [pickCards('get', { zone: 'discard', filter: c => (isPokemon(c) && !ruleBox(c)) || isBasicEnergy(c), min: 1, max: 3, prompt: 'Fino a 3 tra Pokémon senza Regola ed Energie base dagli scarti' }), toHand('get', 'discard')] },
  "Team Rocket's Transceiver": { steps: [...search('get', c => trainerKind(c) === 'Supporter' && /Team Rocket/.test(c.name), 1, 'Cerca un Aiuto del Team Rocket'), shuffleDeck()] },
  'Sacred Ash': {
    can: (s, db, p, X) => s.players[p].discard.some(i => isPokemon(X.card(s, db, i))) ? null : 'Negli scarti non ci sono Pokémon',
    steps: [pickCards('get', { zone: 'discard', filter: isPokemon, min: 1, max: 5, prompt: 'Fino a 5 Pokémon dagli scarti da rimescolare nel mazzo' }), intoDeck('get')] },
  'Energy Recycler': {
    can: (s, db, p, X) => s.players[p].discard.some(i => isBasicEnergy(X.card(s, db, i))) ? null : 'Negli scarti non ci sono Energie base',
    steps: [pickCards('get', { zone: 'discard', filter: isBasicEnergy, min: 1, max: 5, prompt: 'Fino a 5 Energie base dagli scarti da rimescolare nel mazzo' }), intoDeck('get')] },
  'Glass Trumpet': {
    can: (s, db, p, X) => !X.refs(s, p).some(r => X.top(s, db, X.slot(s, r)).subtypes.includes('Tera')) ? 'Serve un Pokémon Tera in gioco'
      : !s.players[p].bench.some(b => X.top(s, db, b).types.includes('Colorless')) ? 'Non hai Pokémon Incolore in panchina' : null,
    steps: [pickSlots('to', { where: 'bench', filter: c => c.types.includes('Colorless'), max: 2, prompt: 'Fino a 2 Pokémon Incolore in panchina' }),
      { id: 'en', ask: (s, db, e, X) => pickCards('en', { zone: 'discard', filter: isBasicEnergy, max: (e.vars.to || []).length, prompt: `Scegli ${(e.vars.to || []).length === 2 ? '2 Energie base (una per Pokémon, nell’ordine scelto)' : 'un’Energia base'} dagli scarti` }).ask(s, db, e, X) },
      attachInOrder('en', 'to')] },
  "Wally's Compassion": {
    can: (s, db, p, X) => X.refs(s, p).some(r => { const sl = X.slot(s, r), t = X.top(s, db, sl); return t.subtypes.includes('MEGA') && t.subtypes.includes('ex'); }) ? null : 'Non hai Pokémon Mega Evoluzione ex in gioco',
    steps: [pickSlots('t', { filter: c => c.subtypes.includes('MEGA') && c.subtypes.includes('ex'), prompt: 'Quale Pokémon Mega Evoluzione ex curi?' }),
      { do: (s, db, e, X, log) => { const P = s.players[e.player], sl = X.slot(s, e.vars.t[0]); if (!sl.damage) return log.push(`${X.top(s, db, sl).name} non ha danni: le Energie restano`);
        X.heal(s, db, sl, sl.damage, log); sl.damage = 0; const en = sl.energy.splice(0); P.hand.push(...en); log.push(`${en.length} Energie tornano in mano a ${P.name}`); } }] },
  'Briar': {
    can: (s, db, p) => s.players[1 - p].prizes.length === 2 ? null : 'Si usa solo se all’avversario restano esattamente 2 premi',
    steps: [{ do: (s, db, e, X, log) => { s.players[e.player].briarOn = s.turn; log.push('Se in questo turno un tuo Pokémon Tera manda KO il Pokémon attivo avversario con un attacco, prendi 1 premio in più'); } }] },
  'Precious Trolley': {
    can: (s, db, p, X) => s.players[p].bench.length < X.benchMax(s, db, p) ? null : 'La panchina è piena',
    steps: [...toBench('get', isBasic, 8, 'Cerca quanti Pokémon Base vuoi: vanno in panchina'), shuffleDeck()] },
  "Brock's Scouting": { steps: [
    { ...pickCards('get', { zone: 'deck', filter: c => isPokemon(c), max: 2, prompt: 'Cerca fino a 2 Pokémon Base oppure 1 Pokémon Evoluzione' }),
      check: (picks, s, db, X) => { const cs = picks.map(i => X.card(s, db, i)); return cs.some(isEvolution) && cs.length > 1 ? 'Un Pokémon Evoluzione si prende da solo' : null; } },
    toHand('get', 'deck'), shuffleDeck()] },
  "N's PP Up": {
    can: (s, db, p, X) => !s.players[p].discard.some(i => isBasicEnergy(X.card(s, db, i))) ? 'Negli scarti non ci sono Energie base' : s.players[p].bench.some(b => /^N's /.test(X.top(s, db, b).name)) ? null : 'Non hai Pokémon di N in panchina',
    steps: [pickSlots('to', { where: 'bench', filter: c => /^N's /.test(c.name), prompt: 'A quale Pokémon di N in panchina?' }),
      pickCards('en', { zone: 'discard', filter: isBasicEnergy, min: 1, max: 1, prompt: 'Quale Energia base dagli scarti?' }), attachInOrder('en', 'to')] },
  'Gwynn': {
    can: (s, db, p, X) => s.players[p].hand.some(i => { const c = X.card(s, db, i); return isPokemon(c) && !ruleBox(c); }) ? null : 'Non hai in mano Pokémon senza Regola',
    steps: [{ id: 'd', ask: (s, db, e, X) => pickCards('d', { zone: 'hand', filter: c => isPokemon(c) && !ruleBox(c), min: 1, max: 2, prompt: 'Scarta fino a 2 Pokémon senza Regola: peschi 3 carte per ognuno' }).ask(s, db, e, X) },
      discardFromHand('d'), drawN((s, e) => 3 * (e.vars.d || []).length)] },
  "Xerosic's Machinations": {
    can: (s, db, p) => s.players[1 - p].hand.length > 3 ? null : 'L’avversario ha già 3 carte o meno in mano',
    steps: [{ id: 'd', ask: (s, db, e) => { const o = 1 - e.player, O = s.players[o], n = O.hand.length - 3;
      return n > 0 ? { kind: 'cards', player: o, owner: o, zone: 'hand', options: [...O.hand], min: n, max: n, prompt: `${O.name}: scarta ${n} ${n === 1 ? 'carta' : 'carte'} dalla mano (ne restano 3)` } : null; } },
      { do: (s, db, e, X, log) => { const O = s.players[1 - e.player], d = e.vars.d || []; d.forEach(i => { X.take(O.hand, i); O.discard.push(i); }); log.push(`${O.name} scarta ${reveal(s, db, X, d)}`); } }] },
  "Team Rocket's Ariana": { steps: [{ do: (s, db, e, X, log) => { const P = s.players[e.player], all = X.refs(s, e.player).every(r => /^Team Rocket's /.test(X.top(s, db, X.slot(s, r)).name));
    const k = X.draw(s, e.player, Math.max(0, (all ? 8 : 5) - P.hand.length)); log.push(`${P.name} pesca ${k} ${k === 1 ? 'carta' : 'carte'} (fino a ${all ? 8 : 5})`); } }] },
  "Team Rocket's Giovanni": {
    can: (s, db, p, X) => { const P = s.players[p], tr = sl => /^Team Rocket's /.test(X.top(s, db, sl).name); return P.active && tr(P.active) && P.bench.some(tr) ? null : 'Servono un Pokémon del Team Rocket attivo e uno in panchina'; },
    steps: [pickSlots('m', { where: 'bench', filter: c => /^Team Rocket's /.test(c.name), prompt: 'Quale Pokémon del Team Rocket in panchina diventa attivo?' }), switchIn('m'),
      { ...pickSlots('t', { side: 'opp', where: 'bench', prompt: 'Quale Pokémon della panchina avversaria diventa attivo?' }), when: (s, e) => s.players[1 - e.player].bench.length }, switchIn('t', 'opp')] },
  "Team Rocket's Archer": {
    can: (s, db, p) => s.players[p].koTROn === s.turn - 1 ? null : 'Si usa solo se un tuo Pokémon del Team Rocket è andato KO nell’ultimo turno dell’avversario',
    steps: [handIntoDeck('self'), handIntoDeck('opp'), drawN(5, 'self'), drawN(3, 'opp')] },
  "Team Rocket's Proton": { steps: [...search('get', c => isBasic(c) && /^Team Rocket's /.test(c.name), 3, 'Cerca fino a 3 Pokémon Base del Team Rocket'), shuffleDeck()] },
  "Gladion's Final Battle": {
    can: (s, db, p) => s.players[p].hand.length === 1 ? null : 'Si usa solo se è l’ultima carta della tua mano',
    steps: [{ do: (s, db, e, X, log) => { s.players[e.player].gladionOn = s.turn; log.push('In questo turno i tuoi Pokémon senza Regola fanno 80 danni in più al Pokémon attivo avversario'); } }] },
  'Eri': { steps: [
    { do: (s, db, e, X, log) => { const O = s.players[1 - e.player]; log.push(`${O.name} mostra la mano: ${reveal(s, db, X, O.hand) || 'vuota'}`); } },
    pickCards('d', { zone: 'hand', who: 'opp', filter: c => trainerKind(c) === 'Item', min: 1, max: 2, prompt: 'Scarta fino a 2 carte Strumento dalla mano dell’avversario' }),
    { do: (s, db, e, X, log) => { const O = s.players[1 - e.player], d = e.vars.d || []; d.forEach(i => { X.take(O.hand, i); O.discard.push(i); }); if (d.length) log.push(`${O.name} scarta ${reveal(s, db, X, d)}`); } }] },
  'Tasty Rice Ball': {
    can: (s, db, p) => s.players[p].active && s.players[p].active.damage ? null : 'Il tuo Pokémon attivo non ha danni',
    steps: [{ do: (s, db, e, X, log) => { const P = s.players[e.player], n = P.discard.filter(i => i !== e.card && X.nm(s, db, i) === 'Tasty Rice Ball').length; X.heal(s, db, P.active, 30 + 30 * n, log); } }] },
  "Explorer's Guidance": { steps: [
    pickCards('get', { zone: 'deck', from: (s, db, e) => s.players[e.player].deck.slice(0, 6), min: 2, max: 2, prompt: 'Le prime 6 carte: 2 vanno in mano, le altre negli scarti' }),
    { do: (s, db, e, X, log) => { const P = s.players[e.player], six = P.deck.slice(0, 6), get = e.vars.get || [];
      six.forEach(i => X.take(P.deck, i)); P.hand.push(...get); const d = six.filter(i => !get.includes(i)); P.discard.push(...d);
      log.push(`${P.name} prende 2 carte e scarta ${reveal(s, db, X, d) || 'niente'}`); } }] },
  "Colress's Tenacity": { steps: [...search('st', c => trainerKind(c) === 'Stadium', 1, 'Cerca uno Stadio'), ...search('en', isEnergy, 1, 'Cerca un’Energia'), shuffleDeck()] },
  'Roto-Stick': { steps: [pickCards('get', { zone: 'deck', from: (s, db, e) => s.players[e.player].deck.slice(0, 4), filter: c => trainerKind(c) === 'Supporter', max: 4, prompt: 'Le prime 4 carte: prendi le carte Aiuto che vuoi' }), toHand('get', 'deck'), shuffleDeck()] },
  'Miracle Headset': {
    can: (s, db, p, X) => s.players[p].discard.some(i => trainerKind(X.card(s, db, i)) === 'Supporter') ? null : 'Negli scarti non ci sono carte Aiuto',
    steps: [pickCards('get', { zone: 'discard', filter: c => trainerKind(c) === 'Supporter', min: 1, max: 2, prompt: 'Fino a 2 carte Aiuto dagli scarti' }), toHand('get', 'discard')] },
  'Hassel': {
    can: (s, db, p) => s.players[p].koOn === s.turn - 1 ? null : 'Si usa solo se un tuo Pokémon è andato KO nell’ultimo turno dell’avversario',
    steps: [pickCards('get', { zone: 'deck', from: (s, db, e) => s.players[e.player].deck.slice(0, 8), max: 3, prompt: 'Le prime 8 carte: fino a 3 vanno in mano' }), toHand('get', 'deck'), shuffleDeck()] },
  "Janine's Secret Art": {
    can: (s, db, p, X) => X.refs(s, p).some(r => X.top(s, db, X.slot(s, r)).types.includes('Darkness')) ? null : 'Non hai Pokémon Oscurità in gioco',
    steps: [pickSlots('to', { filter: c => c.types.includes('Darkness'), max: 2, prompt: 'Fino a 2 tuoi Pokémon Oscurità: ognuno riceve un’Energia Oscurità base dal mazzo' }),
      { id: 'en', ask: (s, db, e, X) => pickCards('en', { zone: 'deck', filter: basicEnergyOf('Darkness'), max: (e.vars.to || []).length, prompt: 'Le Energie Oscurità base (una per Pokémon, nell’ordine scelto)' }).ask(s, db, e, X) },
      { do: (s, db, e, X, log) => { const P = s.players[e.player], en = e.vars.en || [], refs = e.vars.to || [];
        en.forEach((i, k) => { const sl = X.slot(s, refs[k]); X.take(P.deck, i); sl.energy.push(i); log.push(`${X.nm(s, db, i)} a ${X.top(s, db, sl).name}`);
          if (sl === P.active) X.setCond(s, db, sl, 'poisoned', log); }); } }, shuffleDeck()] },
  "Larry's Skill": { steps: [
    { do: (s, db, e, X, log) => { const P = s.players[e.player], n = P.hand.length; P.discard.push(...P.hand.splice(0)); log.push(`${P.name} scarta la mano (${n})`); } },
    ...search('pk', isPokemon, 1, 'Cerca un Pokémon'), ...search('su', c => trainerKind(c) === 'Supporter', 1, 'Cerca una carta Aiuto'), ...search('en', isBasicEnergy, 1, 'Cerca un’Energia base'), shuffleDeck()] },
  "Ethan's Adventure": { steps: [...search('get', c => (isPokemon(c) && /^Ethan's /.test(c.name)) || basicEnergyOf('Fire')(c), 3, 'Fino a 3 tra Pokémon di Ethan ed Energie Fuoco base'), shuffleDeck()] },
  'Energy Search': { steps: [...search('get', isBasicEnergy, 1, 'Cerca un’Energia base'), shuffleDeck()] },
  'Blowtorch': {
    can: (s, db, p, X) => !s.players[p].hand.some(i => basicEnergyOf('Fire')(X.card(s, db, i))) ? 'Devi scartare un’Energia Fuoco base dalla mano'
      : s.stadium || X.refs(s, 1 - p).some(r => { const sl = X.slot(s, r); return sl.tools.length || sl.energy.some(i => isSpecialEnergy(X.card(s, db, i))); }) ? null : 'Non c’è niente da scartare',
    steps: [pickCards('cost', { zone: 'hand', filter: basicEnergyOf('Fire'), min: 1, max: 1, prompt: 'Scarta un’Energia Fuoco base dalla mano' }), discardFromHand('cost'),
      { id: 't', ask: (s, db, e, X) => { const o = X.refs(s, 1 - e.player).flatMap(r => { const sl = X.slot(s, r); return [...sl.tools, ...sl.energy.filter(i => isSpecialEnergy(X.card(s, db, i)))]; });
        return { kind: 'cards', player: e.player, owner: 1 - e.player, zone: 'attached', options: [...o, ...(s.stadium ? [s.stadium.card] : [])], min: 1, max: 1, prompt: 'Scarta un Oggetto Pokémon o un’Energia speciale dell’avversario, oppure lo Stadio' }; } },
      discardAttached('t')] },
  'Redeemable Ticket': { steps: [{ do: (s, db, e, X, log) => { const P = s.players[e.player], n = P.prizes.length, pr = P.prizes.splice(0); X.shuffle(s, pr); P.deck.push(...pr);
    P.prizes = P.deck.splice(0, n); log.push(`${P.name} mette ${n} premi in fondo al mazzo e prende ${P.prizes.length} nuovi premi dalla cima`); } }] },
  'Strange Timepiece': {
    can: (s, db, p, X) => X.refs(s, p).some(r => { const sl = X.slot(s, r); return sl.cards.length > 1 && X.top(s, db, sl).types.includes('Psychic'); }) ? null : 'Non hai Pokémon Psico evoluti',
    steps: [pickSlots('t', { filter: (c, sl) => sl.cards.length > 1 && c.types.includes('Psychic'), prompt: 'Quale Pokémon Psico fai regredire?' }),
      { id: 'n', ask: (s, db, e, X) => { const k = X.slot(s, e.vars.t[0]).cards.length - 1; return k > 1 ? { kind: 'number', player: e.player, options: Array.from({ length: k }, (_, i) => String(i + 1)), min: 1, max: 1, prompt: 'Quante carte Evoluzione rimetti in mano?' } : null; } },
      { do: (s, db, e, X, log) => { const P = s.players[e.player], sl = X.slot(s, e.vars.t[0]), k = +((e.vars.n || [])[0] || 1), from = X.top(s, db, sl).name, back = sl.cards.splice(sl.cards.length - k, k);
        P.hand.push(...back); X.clearFx(sl); sl.evolvedTurn = s.turn; log.push(`${from} regredisce in ${X.top(s, db, sl).name} (${reveal(s, db, X, back)} in mano)`); } }] },
  'Rust Syndicate Grunt': {
    can: (s, db, p, X) => s.players[p].koOn !== s.turn - 1 ? 'Si usa solo se un tuo Pokémon è andato KO nell’ultimo turno dell’avversario' : X.refs(s, 1 - p).some(r => X.slot(s, r).energy.length) ? null : 'L’avversario non ha Energie in gioco',
    steps: [{ id: 't', ask: (s, db, e, X) => ({ kind: 'cards', player: e.player, owner: 1 - e.player, zone: 'attached', options: X.refs(s, 1 - e.player).flatMap(r => X.slot(s, r).energy), min: 1, max: 1, prompt: 'Quale Energia di un Pokémon dell’avversario scarti?' }) }, discardAttached('t')] },
  'Enhanced Hammer': {
    can: (s, db, p, X) => X.refs(s, 1 - p).some(r => X.slot(s, r).energy.some(i => isSpecialEnergy(X.card(s, db, i)))) ? null : 'L’avversario non ha Energie speciali',
    steps: [{ id: 't', ask: (s, db, e, X) => ({ kind: 'cards', player: e.player, owner: 1 - e.player, zone: 'attached', options: X.refs(s, 1 - e.player).flatMap(r => X.slot(s, r).energy.filter(i => isSpecialEnergy(X.card(s, db, i)))), min: 1, max: 1, prompt: 'Quale Energia speciale scarti?' }) }, discardAttached('t')] },
  "Zinnia's Trust": { can: hasBench(), steps: [pickSlots('m', { where: 'bench', prompt: 'Quale Pokémon della panchina diventa attivo?' }), switchIn('m'),
    { id: 'en', ask: (s, db, e, X) => { const o = X.slot(s, e.vars.m[0]).energy; return o.length ? { kind: 'cards', player: e.player, owner: e.player, zone: 'attached', options: [...o], min: 1, max: 1, prompt: 'Quale Energia sposti sul nuovo Pokémon attivo?' } : null; } },
    { do: (s, db, e, X, log) => { const i = (e.vars.en || [])[0]; if (!i) return; const P = s.players[e.player]; X.take(X.slot(s, e.vars.m[0]).energy, i); P.active.energy.push(i); log.push(`${X.nm(s, db, i)} passa a ${X.top(s, db, P.active).name}`); } }] },
  'Tool Scrapper': {
    can: (s, db, p, X) => [0, 1].some(q => X.refs(s, q).some(r => X.slot(s, r).tools.length)) ? null : 'Non ci sono Oggetti Pokémon in gioco',
    steps: [{ id: 't', ask: (s, db, e, X) => ({ kind: 'cards', player: e.player, owner: 1 - e.player, zone: 'attached', options: [0, 1].flatMap(q => X.refs(s, q).flatMap(r => X.slot(s, r).tools)), min: 1, max: 2, prompt: 'Fino a 2 Oggetti Pokémon da scartare (tuoi o dell’avversario)' }) }, discardAttached('t')] },
  'Hand Trimmer': { steps: [...discardDownTo(5, 'opp'), ...discardDownTo(5, 'self')] },
  'Canari': {
    can: (s, db, p) => s.players[p].hand.length >= 2 ? null : 'Devi scartare un’altra carta dalla mano',
    steps: [pickCards('cost', { zone: 'hand', min: 1, max: 1, prompt: 'Scarta un’altra carta dalla mano' }), discardFromHand('cost'),
      ...search('get', c => isPokemon(c) && c.types.includes('Lightning'), 4, 'Cerca fino a 4 Pokémon Lampo'), shuffleDeck()] },
  'Aarune': { steps: [...search('get', c => ['Supporter', 'Stadium'].includes(trainerKind(c)), 3, 'Fino a 3 tra carte Aiuto e Stadi'), shuffleDeck()] },
  'Firebreather': { steps: [...search('get', basicEnergyOf('Fire'), 7, 'Fino a 7 Energie Fuoco base'), shuffleDeck()] },
  'Mega Signal': { steps: [...search('get', c => isPokemon(c) && c.subtypes.includes('MEGA') && c.subtypes.includes('ex'), 1, 'Cerca un Pokémon Mega ex'), shuffleDeck()] },
  'Accompanying Flute': { steps: [
    { id: 'b', ask: (s, db, e, X) => { const o = 1 - e.player, top5 = s.players[o].deck.slice(0, 5), room = X.benchMax(s, db, o) - s.players[o].bench.length;
      return { kind: 'cards', player: e.player, owner: o, zone: 'deck', options: top5.filter(i => isBasic(X.card(s, db, i))), min: 0, max: Math.max(0, room), prompt: `Le prime 5 carte dell’avversario (${reveal(s, db, X, top5)}): quali Pokémon Base metti nella sua panchina?` }; } },
    { do: (s, db, e, X, log) => { const o = 1 - e.player, O = s.players[o], b = e.vars.b || []; b.forEach(i => { X.take(O.deck, i); X.bench(s, db, o, i, log); });
      log.push(b.length ? `${reveal(s, db, X, b)} nella panchina di ${O.name}` : 'Nessun Pokémon messo in panchina'); X.shuffle(s, O.deck); log.push(`${O.name} rimescola il mazzo`); } }] },
  'Salvatore': { steps: [
    pickSlots('t', { prompt: 'Quale tuo Pokémon fai evolvere?' }),
    { id: 'evo', ask: (s, db, e, X) => { const top = X.top(s, db, X.slot(s, e.vars.t[0]));
      return pickCards('evo', { zone: 'deck', filter: c => isPokemon(c) && c.evolvesFrom === top.name && !(c.abilities || []).length, max: 1, prompt: `Cerca un Pokémon senza Abilità che si evolve da ${top.name}` }).ask(s, db, e, X); },
      check: (picks, s, db, X, e) => { const sl = X.slot(s, e.vars.t[0]); return picks.length && sl.evolvedTurn === s.turn ? 'Quel Pokémon si è già evoluto in questo turno' : X.isFirstTurnOf(s, e.player) && picks.length ? 'Non puoi evolvere i Pokémon durante il tuo primo turno' : null; } },
    { do: (s, db, e, X, log) => { const i = (e.vars.evo || [])[0]; if (!i) return; const P = s.players[e.player], sl = X.slot(s, e.vars.t[0]), from = X.top(s, db, sl).name;
      X.take(P.deck, i); sl.cards.push(i); sl.evolvedTurn = s.turn; X.clearFx(sl); log.push(`${from} si evolve in ${X.nm(s, db, i)}`); } }, shuffleDeck()] },
  'Grisham': { steps: [{ do: (s, db, e, X, log) => { for (const p of [e.player, 1 - e.player]) for (const r of X.refs(s, p)) { const sl = X.slot(s, r); if (sl.damage) X.heal(s, db, sl, 50, log); } } }] },
  'Super Potion': {
    can: (s, db, p, X) => X.refs(s, p).some(r => X.slot(s, r).damage) ? null : 'Nessun tuo Pokémon ha danni',
    steps: [pickSlots('t', { filter: (c, sl) => sl.damage > 0, prompt: 'Quale Pokémon curi di 60 danni?' }),
      { do: (s, db, e, X, log) => { e.vars.h = X.heal(s, db, X.slot(s, e.vars.t[0]), 60, log); } },
      { id: 'en', when: (s, e) => e.vars.h > 0, ask: (s, db, e, X) => { const o = X.slot(s, e.vars.t[0]).energy; return o.length ? { kind: 'cards', player: e.player, owner: e.player, zone: 'attached', options: [...o], min: 1, max: 1, prompt: 'Quale Energia scarti da quel Pokémon?' } : null; } },
      discardAttached('en')] },
  'Tarragon': {
    can: (s, db, p, X) => s.players[p].discard.some(i => { const c = X.card(s, db, i); return (isPokemon(c) && c.types.includes('Fighting')) || basicEnergyOf('Fighting')(c); }) ? null : 'Negli scarti non ci sono Pokémon Lotta o Energie Lotta base',
    steps: [pickCards('get', { zone: 'discard', filter: c => (isPokemon(c) && c.types.includes('Fighting')) || basicEnergyOf('Fighting')(c), min: 1, max: 4, prompt: 'Fino a 4 tra Pokémon Lotta ed Energie Lotta base dagli scarti' }), toHand('get', 'discard')] },
  'Carmine': { steps: [{ do: (s, db, e, X, log) => { const P = s.players[e.player], n = P.hand.length; P.discard.push(...P.hand.splice(0)); log.push(`${P.name} scarta la mano (${n})`); } }, drawN(5)] },
  'Brilliant Blender': { steps: [pickCards('d', { zone: 'deck', max: 5, prompt: 'Fino a 5 carte del mazzo da scartare' }),
    { do: (s, db, e, X, log) => { const P = s.players[e.player], d = e.vars.d || []; d.forEach(i => { X.take(P.deck, i); P.discard.push(i); }); log.push(`${P.name} scarta dal mazzo ${reveal(s, db, X, d) || 'niente'}`); } }, shuffleDeck()] },
  'Lucian': { steps: [{ do: (s, db, e, X, log) => {
    const any = [0, 1].some(p => s.players[p].hand.length);
    for (const p of [e.player, 1 - e.player]) { const P = s.players[p], h = P.hand.splice(0); X.shuffle(s, h); P.deck.push(...h); log.push(`${P.name} mette la mano (${h.length}) in fondo al mazzo`); }
    if (!any) return;
    for (const p of [e.player, 1 - e.player]) { const h = X.coin(s), k = X.draw(s, p, h ? 6 : 3); log.push(`${s.players[p].name} · moneta: ${h ? 'testa' : 'croce'}, pesca ${k} carte`); } } }] },
  'Dark Bell': { steps: [{ do: (s, db, e, X, log) => { for (const p of [e.player, 1 - e.player]) { const a = s.players[p].active; if (a && !X.top(s, db, a).types.includes('Darkness')) X.setCond(s, db, a, 'confused', log); } } }] },
  "Lisia's Appeal": {
    can: (s, db, p, X) => s.players[1 - p].bench.some(b => isBasic(X.top(s, db, b))) ? null : 'L’avversario non ha Pokémon Base in panchina',
    steps: [pickSlots('t', { side: 'opp', where: 'bench', filter: c => isBasic(c), prompt: 'Quale Pokémon Base della panchina avversaria diventa attivo?' }), switchIn('t', 'opp'),
      { do: (s, db, e, X, log) => { const a = s.players[1 - e.player].active; if (a) X.setCond(s, db, a, 'confused', log); } }] },
  "Hop's Bag": { steps: [...toBench('get', c => isBasic(c) && /^Hop's /.test(c.name), 2, 'Fino a 2 Pokémon Base di Hop da mettere in panchina'), shuffleDeck()] },
  'Waitress': { steps: [
    pickCards('en', { zone: 'deck', from: (s, db, e) => s.players[e.player].deck.slice(0, 6), filter: isBasicEnergy, max: 1, prompt: 'Le prime 6 carte: quale Energia base assegni?' }),
    { ...pickSlots('to', { prompt: 'A quale Pokémon?' }), when: (s, e) => (e.vars.en || []).length },
    { do: (s, db, e, X, log) => { const i = (e.vars.en || [])[0]; if (i) { const sl = X.slot(s, e.vars.to[0]); X.take(s.players[e.player].deck, i); sl.energy.push(i); log.push(`${X.nm(s, db, i)} a ${X.top(s, db, sl).name}`); } } }, shuffleDeck()] },
  'Surfer': { can: hasBench(), steps: [pickSlots('m', { where: 'bench', prompt: 'Quale Pokémon della panchina diventa attivo?' }), switchIn('m'),
    { do: (s, db, e, X, log) => { const P = s.players[e.player], k = X.draw(s, e.player, Math.max(0, 5 - P.hand.length)); log.push(`${P.name} pesca ${k} ${k === 1 ? 'carta' : 'carte'} (fino a 5)`); } }] },
  'Philippe': {
    can: (s, db, p, X) => !s.players[p].discard.some(i => basicEnergyOf('Metal')(X.card(s, db, i))) ? 'Negli scarti non ci sono Energie Metallo base' : X.refs(s, p).some(r => X.top(s, db, X.slot(s, r)).types.includes('Metal')) ? null : 'Non hai Pokémon Metallo',
    steps: [pickSlots('to', { filter: c => c.types.includes('Metal'), prompt: 'A quale Pokémon Metallo?' }),
      pickCards('en', { zone: 'discard', filter: basicEnergyOf('Metal'), min: 1, max: 2, prompt: 'Fino a 2 Energie Metallo base dagli scarti' }), attachInOrder('en', 'to')] },
  "N's Plan": {
    can: (s, db, p) => s.players[p].active && s.players[p].bench.some(b => b.energy.length) ? null : 'I Pokémon in panchina non hanno Energie',
    steps: [{ id: 'en', ask: (s, db, e) => ({ kind: 'cards', player: e.player, owner: e.player, zone: 'attached', options: s.players[e.player].bench.flatMap(b => b.energy), min: 1, max: 2, prompt: 'Fino a 2 Energie dalla panchina al Pokémon attivo' }) },
      { do: (s, db, e, X, log) => { const P = s.players[e.player]; (e.vars.en || []).forEach(i => { const h = holding(s, X, i); X.take(h.list, i); P.active.energy.push(i); log.push(`${X.nm(s, db, i)} passa da ${X.top(s, db, h.sl).name} a ${X.top(s, db, P.active).name}`); }); } }] },
  'Tera Orb': { steps: [...search('get', c => isPokemon(c) && c.subtypes.includes('Tera'), 1, 'Cerca un Pokémon Tera'), shuffleDeck()] },
  'Harlequin': { steps: [handIntoDeck('self'), handIntoDeck('opp'), coin('h'),
    { do: (s, db, e, X, log) => { const me = X.draw(s, e.player, e.vars.h ? 5 : 3), op = X.draw(s, 1 - e.player, e.vars.h ? 3 : 5);
      log.push(`${s.players[e.player].name} pesca ${me} carte, ${s.players[1 - e.player].name} ne pesca ${op}`); } }] },
  'Energy Coin': { steps: [{ do: (s, db, e, X, log) => { const a = X.coin(s), b = X.coin(s); e.vars.ok = a && b; log.push(`2 monete: ${a ? 'testa' : 'croce'}, ${b ? 'testa' : 'croce'}`); } },
    { ...pickCards('en', { zone: 'deck', filter: isBasicEnergy, max: 1, prompt: 'Cerca un’Energia base da assegnare' }), when: (s, e) => e.vars.ok },
    { ...pickSlots('to', { prompt: 'A quale Pokémon?' }), when: (s, e) => (e.vars.en || []).length },
    { do: (s, db, e, X, log) => { const i = (e.vars.en || [])[0]; if (i) { const sl = X.slot(s, e.vars.to[0]); X.take(s.players[e.player].deck, i); sl.energy.push(i); log.push(`${X.nm(s, db, i)} a ${X.top(s, db, sl).name}`); } } },
    { ...shuffleDeck(), when: (s, e) => e.vars.ok }] },
  'Premium Power Pro': { steps: [{ do: (s, db, e, X, log) => { const P = s.players[e.player]; P.proBoostN = P.proBoostOn === s.turn ? (P.proBoostN || 1) + 1 : 1; P.proBoostOn = s.turn;
    log.push(`In questo turno gli attacchi dei Pokémon Lotta di ${P.name} fanno ${30 * P.proBoostN} danni in più al Pokémon attivo`); } }] },
};

/* ---------- Stadiums that a player uses (“Once during each player's turn, that player may…”) ---------- */
const own = (s, e) => s.players[e.player];
export const STADIUM_USES = {
  'Academy at Night': {
    can: (s, db, p) => s.players[p].hand.length ? null : 'Non hai carte in mano',
    steps: [pickCards('c', { zone: 'hand', min: 1, max: 1, prompt: 'Scegli una carta della mano da mettere in cima al mazzo' }),
      { do: (s, db, e, X, log) => { const P = own(s, e), i = e.vars.c[0]; X.take(P.hand, i); P.deck.unshift(i); log.push(`${P.name} mette una carta della mano in cima al mazzo`); } }] },
  'Prism Tower': {
    can: (s, db, p) => s.players[p].hand.length >= 2 ? null : 'Servono 2 carte in mano da scartare',
    steps: [pickCards('d', { zone: 'hand', min: 2, max: 2, prompt: 'Scarta 2 carte dalla mano per pescare una carta' }), discardFromHand('d'), drawN(1)] },
  'Levincia': {
    can: (s, db, p, X) => s.players[p].discard.some(i => basicEnergyOf('Lightning')(X.card(s, db, i))) ? null : 'Negli scarti non ci sono Energie Lampo base',
    steps: [pickCards('get', { zone: 'discard', filter: basicEnergyOf('Lightning'), min: 1, max: 2, prompt: 'Prendi fino a 2 Energie Lampo base dagli scarti' }), toHand('get', 'discard')] },
  'Surfing Beach': {
    can: (s, db, p, X) => { const P = s.players[p]; return P.active && X.top(s, db, P.active).types.includes('Water') && P.bench.some(b => X.top(s, db, b).types.includes('Water')) ? null : 'Servono un Pokémon Acqua attivo e uno in panchina'; },
    steps: [pickSlots('m', { where: 'bench', filter: c => c.types.includes('Water'), prompt: 'Quale Pokémon Acqua in panchina diventa attivo?' }), switchIn('m')] },
  'Spikemuth Gym': { steps: [...search('get', c => isPokemon(c) && /^Marnie's /.test(c.name), 1, 'Cerca un Pokémon di Marnie'), shuffleDeck()] },
  "Team Rocket's Factory": {
    can: (s, db, p) => s.players[p].used.trSupporter ? null : 'Prima devi giocare dalla mano un Aiuto del Team Rocket in questo turno',
    steps: [drawN(2)] },
  'Mystery Garden': {
    can: (s, db, p, X) => s.players[p].hand.some(i => X.card(s, db, i).supertype === 'Energy') ? null : 'Devi scartare una carta Energia dalla mano',
    steps: [pickCards('c', { zone: 'hand', filter: c => c.supertype === 'Energy', min: 1, max: 1, prompt: 'Scarta una carta Energia dalla mano' }), discardFromHand('c'),
      { do: (s, db, e, X, log) => { const P = s.players[e.player], n = X.refs(s, e.player).filter(r => X.top(s, db, X.slot(s, r)).types.includes('Psychic')).length, k = X.draw(s, e.player, Math.max(0, n - P.hand.length));
        log.push(`${P.name} pesca ${k} ${k === 1 ? 'carta' : 'carte'} (fino a ${n}, i suoi Pokémon Psico in gioco)`); } }] },
  'Lumiose City': {
    can: (s, db, p, X) => s.players[p].bench.length < X.benchMax(s, db, p) ? null : 'La panchina è piena',
    steps: [...toBench('b', isBasic, 1, 'Cerca un Pokémon Base da mettere in panchina (poi il tuo turno finisce)'), shuffleDeck(),
      { do: (s, db, e, X, log) => { log.push('Lumiose City: il turno finisce'); s.endTurnNow = true; } }] },
  'Grand Tree': {
    steps: [pickSlots('b', { filter: (c, sl, s) => isBasic(c) && sl.playedTurn !== s.turn, min: 0, prompt: 'Quale Pokémon Base evolvi? (non uno messo in gioco in questo turno)' }),
      { id: 's1', when: (s, e) => (e.vars.b || []).length, ask(s, db, e, X) { const top = X.top(s, db, X.slot(s, e.vars.b[0]));
        return pickCards('s1', { zone: 'deck', filter: c => stage1(c) && c.evolvesFrom === top.name, max: 1, prompt: `Cerca una Fase 1 che si evolve da ${top.name}` }).ask(s, db, e, X); },
        check: (picks, s, db, X, e) => { try { X.evolveChecks(s, e.player, X.slot(s, e.vars.b[0]), X.top(s, db, X.slot(s, e.vars.b[0])).name, X.card(s, db, picks[0]), db); } catch (err) { return picks.length ? err.message : null; } return null; } },
      { do: (s, db, e, X, log) => { const i = (e.vars.s1 || [])[0]; if (!i) return; const P = own(s, e), sl = X.slot(s, e.vars.b[0]), from = X.top(s, db, sl).name;
        X.take(P.deck, i); sl.cards.push(i); sl.evolvedTurn = s.turn; X.clearFx(sl); log.push(`${P.name} evolve ${from} in ${X.nm(s, db, i)}`); } },
      { id: 's2', when: (s, e) => (e.vars.s1 || []).length, ask(s, db, e, X) { const top = X.top(s, db, X.slot(s, e.vars.b[0]));
        return pickCards('s2', { zone: 'deck', filter: c => isStage2(c) && c.evolvesFrom === top.name, max: 1, prompt: `Cerca una Fase 2 che si evolve da ${top.name}` }).ask(s, db, e, X); } },
      { do: (s, db, e, X, log) => { const i = (e.vars.s2 || [])[0]; if (!i) return; const P = own(s, e), sl = X.slot(s, e.vars.b[0]), from = X.top(s, db, sl).name;
        X.take(P.deck, i); sl.cards.push(i); X.clearFx(sl); log.push(`${P.name} evolve ${from} in ${X.nm(s, db, i)}`); } },
      shuffleDeck()] },
};

/* ---------- Pokémon Tools that do something (at the end of the turn) ---------- */
export const TOOL_USES = {
  // after an attack of the Colorless Pokémon with the Badge that flipped coins (engine.js, offerBacktrack)
  'Backtrack Badge': { steps: [{ id: 'y', ask: (s, db, e) => ({ kind: 'option', player: e.player, options: ['si', 'no'], labels: ['Sì, rilancia', 'No, tieni i risultati'], min: 1, max: 1, prompt: `Backtrack Badge: ignori ${s.bt.flips === 1 ? 'la moneta' : 'le ' + s.bt.flips + ' monete'} dell’attacco e ${s.bt.flips === 1 ? 'la rilanci' : 'le rilanci'}?` }) },
    { do: (s, db, e, X, log) => X.backtrack(s, db, (e.vars.y || [])[0] === 'si', log) }] },
  'Powerglass': { steps: [pickCards('en', { zone: 'discard', filter: isBasicEnergy, max: 1, prompt: 'Powerglass: puoi assegnare al Pokémon attivo un’Energia base dagli scarti' }),
    { do: (s, db, e, X, log) => { const i = (e.vars.en || [])[0]; if (!i) return; const P = s.players[e.player]; X.take(P.discard, i); P.active.energy.push(i); log.push(`Powerglass: ${X.nm(s, db, i)} dagli scarti a ${X.top(s, db, P.active).name}`); } }] },
};

/* ---------- special Energy that does something when attached from the hand ---------- */
export const ON_ATTACH = {
  'Telepathic Psychic Energy': { when: c => c.types.includes('Psychic'), steps: [...toBench('get', c => isBasic(c) && c.types.includes('Psychic'), 2, 'Telepathic Psychic Energy: cerca fino a 2 Pokémon Base Psico da mettere in panchina'), shuffleDeck()] },
  'Enriching Energy': { steps: [drawN(4)] },
};

// the names of the cards the engine plays by itself
export const AUTOMATIC = new Set([...Object.keys(EFFECTS), ...Object.keys(STADIUM_USES), ...Object.keys(ON_ATTACH), ...Object.keys(TOOL_USES)]);
