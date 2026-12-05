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
    return { kind: 'cards', player: e.player, owner: p, zone, options: pool.filter(i => filter(X.card(s, db, i), s, db, e)), min, max, prompt };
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
  log.push(ids.length ? `${P.name} prende ${reveal(s, db, X, ids)}${zone === 'deck' ? ' dal mazzo' : zone === 'discard' ? ' dagli scarti' : ''} e li mette in mano` : `${P.name} non prende nessuna carta`);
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
  if (act) { act.cond = { rot: '', poisoned: false, burned: false, paralyzedOn: 0 }; P.bench[i] = act; } else P.bench.splice(i, 1);
  P.active = to;
  log.push(`${P.name}: ${X.top(s, db, to).name} diventa il Pokémon attivo${act ? ` al posto di ${X.top(s, db, act).name}` : ''}`);
} });
const coin = id => ({ do: (s, db, e, X, log) => { const h = X.coin(s); e.vars[id] = h; log.push(`Moneta: ${h ? 'testa' : 'croce'}`); } });
const hasBench = (side = 'own') => (s, db, p) => s.players[side === 'opp' ? 1 - p : p].bench.length ? null : side === 'opp' ? 'L’avversario non ha Pokémon in panchina' : 'Non hai Pokémon in panchina';
// a deck search: the chosen cards are revealed and go to the hand, then the deck is shuffled
const search = (id, filter, max, prompt) => [pickCards(id, { zone: 'deck', filter, max, prompt }), toHand(id, 'deck')];

// the vocabulary is shared with the Pokémon (pokemon.js)
export { ruleBox, isEx, stage1, typeOf, basicEnergyOf, pickCards, pickSlots, reveal, toHand, shuffleDeck, discardFromHand, drawN, handIntoDeck, switchIn, coin, search };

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
  'Buddy-Buddy Poffin': {
    can: (s, db, p) => s.players[p].bench.length < 5 ? null : 'La panchina è piena',
    steps: [{ id: 'get', ask(s, db, e, X) { const q = pickCards('get', { zone: 'deck', filter: c => isBasic(c) && c.hp <= 70, max: 2, prompt: 'Cerca fino a 2 Pokémon Base con 70 PS o meno: vanno in panchina' }).ask(s, db, e, X); q.max = Math.min(2, 5 - s.players[e.player].bench.length); return q; } },
      { do: (s, db, e, X, log) => { const P = s.players[e.player]; (e.vars.get || []).forEach(i => { X.take(P.deck, i); P.bench.push(X.newSlot(i, s.turn)); });
        log.push((e.vars.get || []).length ? `${P.name} mette in panchina ${reveal(s, db, X, e.vars.get)}` : `${P.name} non trova Pokémon adatti`); } },
      shuffleDeck()] },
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
      for (const r of X.refs(s, 1 - e.player)) { const sl = X.slot(s, r); if (sl.energy.includes(i)) { X.take(sl.energy, i); O.discard.push(i); log.push(`${X.nm(s, db, i)} di ${X.top(s, db, sl).name} viene scartata`); } } } }] },
  'Energy Switch': {
    can: (s, db, p, X) => X.refs(s, p).length >= 2 && X.refs(s, p).some(r => X.slot(s, r).energy.some(i => isBasicEnergy(X.card(s, db, i)))) ? null : 'Serve un tuo Pokémon con un’Energia base e un altro Pokémon a cui spostarla',
    steps: [pickCards('en', { zone: 'attached', from: (s, db, e, X) => X.refs(s, e.player).flatMap(r => X.slot(s, r).energy), filter: isBasicEnergy, min: 1, max: 1, prompt: 'Scegli l’Energia base da spostare' }),
      pickSlots('to', { prompt: 'Su quale altro tuo Pokémon la sposti?', except: (s, e, X) => X.refs(s, e.player).filter(r => X.slot(s, r).energy.includes(e.vars.en[0])) }),
      { do: (s, db, e, X, log) => { const i = e.vars.en[0], to = X.slot(s, e.vars.to[0]);
        for (const r of X.refs(s, e.player)) { const sl = X.slot(s, r); if (sl.energy.includes(i)) { if (sl === to) return log.push('L’Energia resta dov’era'); X.take(sl.energy, i); to.energy.push(i); log.push(`${X.nm(s, db, i)} passa da ${X.top(s, db, sl).name} a ${X.top(s, db, to).name}`); } } } }] },
  'Jumbo Ice Cream': {
    can: (s, db, p) => s.players[p].active && s.players[p].active.energy.length >= 3 ? null : 'Il tuo Pokémon attivo deve avere almeno 3 Energie',
    steps: [{ do: (s, db, e, X, log) => { const a = s.players[e.player].active, h = Math.min(80, a.damage); a.damage -= h; log.push(`${X.top(s, db, a).name} cura ${h} danni`); } }] },
  'Wondrous Patch': {
    can: (s, db, p, X) => s.players[p].discard.some(i => basicEnergyOf('Psychic')(X.card(s, db, i))) && s.players[p].bench.some(b => X.top(s, db, b).types.includes('Psychic')) ? null : 'Servono un’Energia Psico base negli scarti e un Pokémon Psico in panchina',
    steps: [pickCards('en', { zone: 'discard', filter: basicEnergyOf('Psychic'), min: 1, max: 1, prompt: 'Scegli l’Energia Psico base dagli scarti' }),
      pickSlots('to', { where: 'bench', filter: c => c.types.includes('Psychic'), prompt: 'A quale tuo Pokémon Psico in panchina la assegni?' }),
      { do: (s, db, e, X, log) => { const P = s.players[e.player], i = e.vars.en[0], to = X.slot(s, e.vars.to[0]); X.take(P.discard, i); to.energy.push(i); log.push(`${P.name} assegna ${X.nm(s, db, i)} dagli scarti a ${X.top(s, db, to).name}`); } }] },
};
// the names of the cards the engine plays by itself
export const AUTOMATIC = new Set(Object.keys(EFFECTS));
