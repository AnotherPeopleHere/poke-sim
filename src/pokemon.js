// Abilities and attacks of the most played Pokémon, done by the engine. Same steps as the Trainers (effects.js).
//
// ABILITIES["Card|Ability"] = {
//   passive: true                 always on, never “used” (the engine applies it where it matters: retreat, Weakness…)
//   once: 'self' | 'player'       once per turn for this Pokémon / for the player; group: a shared limit (“Last-Ditch”)
//   active: true                  only from the Active Spot
//   trigger: 'benchFromHand' | 'evolveFromHand' | 'fromHand'   only in the turn it was put on the Bench / evolved from the hand / from the hand
//   can(s, db, p, X, ref) → reason it cannot be used now, steps: [...] }
// ATTACKS["Card|Attack"] = { damage(s, db, e, X, log) → the base damage (coins, counts…), ignoreEffects, steps: [...] after the damage }
// e.ref is the Pokémon that uses the Ability / attacks ("0:active", "1:bench:2").

import { isPokemon, isBasic, isEvolution, isBasicEnergy, energyProvides } from './cards.js';
import { ruleBox, basicEnergyOf, pickCards, pickSlots, reveal, toHand, shuffleDeck, drawN, switchIn, coin, search, toBench, holding } from './effects.js';

const me = (s, e, X) => X.slot(s, e.ref);
// the attacks that copy other attacks cannot copy each other
const COPY = new Set(['Night Joker', 'Seek Inspiration', 'Gemstone Mimicry']);
const opp = e => 1 - e.player;
const energyCount = (s, db, X, slot, type) => slot.energy.filter(i => X.provides(s, db, i, slot, type)).length;
const inPlay = (s, p) => [s.players[p].active, ...s.players[p].bench].filter(Boolean);
// choose a number (how many damage counters…)
const pickNumber = (id, max, prompt) => ({ id, ask: (s, db, e, X) => { const m = max(s, db, e, X); return m > 0 ? { kind: 'number', player: e.player, options: Array.from({ length: m }, (_, i) => String(i + 1)), min: 1, max: 1, prompt } : null; } });
// spread damage counters over some Pokémon (picks = one ref per counter, repeated)
const spread = (id, total, refs, prompt) => ({ id, ask: (s, db, e, X) => { const o = refs(s, db, e, X); return o.length ? { kind: 'spread', player: e.player, options: o, total, min: total, max: total, prompt } : null; } });
// damage counters from an effect (not damage): Battle Cage protects the opponent's Bench, Mist Energy the effects of attacks
const counters = (s, db, X, slot, n, log, who) => {
  const e = s.effect, by = e ? e.player : null, foe = by != null && X.ownerOf(s, slot) !== by;
  if (foe && X.countersBlocked(s, db, slot, by)) return log.push(`${X.top(s, db, slot).name} è protetto da Battle Cage`);
  if (foe && e.kind === 'attack' && X.shielded(s, db, slot)) return log.push(`${X.top(s, db, slot).name} è protetto dagli effetti degli attacchi`);
  if (foe && e.kind === 'ability' && X.ownAbility(s, db, slot, "Hide 'n' Sneak")) return log.push(`${X.top(s, db, slot).name} è protetto dagli effetti delle Abilità (Hide 'n' Sneak)`);
  slot.damage += n * 10; log.push(`${n} ${n === 1 ? 'segnalino' : 'segnalini'} danno su ${X.top(s, db, slot).name}${who ? ` di ${who}` : ''}`); };
const lockNext = (field, extra = {}) => ({ do: (s, db, e, X) => { const sl = me(s, e, X); if (sl) (sl.fx || (sl.fx = {}))[field] = { on: s.turn + 2, ...extra }; } });

// the opponent switches their Active Pokémon with one of their Benched Pokémon, chosen by them
const oppSwitches = [{ id: 'm', ask: (s, db, e, X) => { const o = opp(e), refs = X.refs(s, o).filter(r => r.includes('bench'));
  return refs.length && s.players[o].active ? { kind: 'slots', player: o, owner: o, options: refs, min: 1, max: 1, prompt: `${s.players[o].name}: quale Pokémon della panchina diventa attivo?` } : null; } }, switchIn('m', 'opp')];
// an effect on the opponent's Active Pokémon (“During your opponent's next turn, the Defending Pokémon…”), unless it is protected
const onDefending = (fn) => ({ do: (s, db, e, X, log) => { const a = s.players[opp(e)].active; if (!a) return;
  if (X.shielded(s, db, a)) return log.push(`${X.top(s, db, a).name} è protetto dagli effetti degli attacchi`); fn(a.fx || (a.fx = {}), s, X.top(s, db, a), log); } });
// a yes/no question
const yesNo = (id, prompt, when) => ({ id, when, ask: (s, db, e) => ({ kind: 'option', player: e.player, options: ['si', 'no'], labels: ['Sì', 'No'], min: 1, max: 1, prompt }) });
const metalOn = (s, db, e, X) => me(s, e, X).energy.filter(i => X.provides(s, db, i, me(s, e, X), 'Metal'));
const yes = (e, id) => (e.vars[id] || [])[0] === 'si';
// discard / shuffle into the deck all the Energy of the attacking Pokémon
const allEnergy = (where) => ({ do: (s, db, e, X, log) => { const sl = me(s, e, X), P = s.players[e.player], en = sl.energy.splice(0);
  if (where === 'deck') { P.deck.push(...en); X.shuffle(s, P.deck); } else P.discard.push(...en);
  log.push(`${X.top(s, db, sl).name} ${where === 'deck' ? 'rimescola nel mazzo' : 'scarta'} ${en.length} ${en.length === 1 ? 'Energia' : 'Energie'}`); } });
// hit one chosen Pokémon of the opponent with the damage of this attack
const hitChosen = (id, n) => ({ do: (s, db, e, X, log) => { const ref = (e.vars[id] || [])[0]; if (ref) X.hit(s, db, e, X.slot(s, ref), n, log); } });
// move an Energy from this Pokémon to one of the Benched Pokémon
const energyToBench = () => [
  { id: 'en', ask: (s, db, e, X) => { const o = me(s, e, X).energy; return o.length && s.players[e.player].bench.length ? { kind: 'cards', player: e.player, owner: e.player, zone: 'attached', options: [...o], min: 1, max: 1, prompt: 'Quale Energia sposti in panchina?' } : null; } },
  { when: (s, e) => (e.vars.en || []).length, ...pickSlots('to', { where: 'bench', prompt: 'Su quale Pokémon della panchina?' }) },
  { do: (s, db, e, X, log) => { const i = (e.vars.en || [])[0]; if (!i) return; const sl = me(s, e, X), to = X.slot(s, e.vars.to[0]); X.take(sl.energy, i); to.energy.push(i); log.push(`${X.nm(s, db, i)} passa a ${X.top(s, db, to).name}`); } }];
const coinShield = [coin('h'), { do: (s, db, e, X, log) => { if (!e.vars.h) return; const sl = me(s, e, X); (sl.fx || (sl.fx = {})).shieldOn = s.turn + 1; log.push(`Nel prossimo turno dell’avversario ${X.top(s, db, sl).name} è protetto da danni ed effetti degli attacchi`); } }];
// how many Pokémon with Hide 'n' Sneak are in the discard pile
const sneakers = (s, db, e, X) => s.players[e.player].discard.filter(i => X.card(s, db, i).abilities?.some(a => a.name === "Hide 'n' Sneak")).length;
const drawOne = n => ({ steps: [drawN(n)] });
const callForFamily = { steps: [...toBench('get', isBasic, 2, 'Cerca fino a 2 Pokémon Base da mettere in panchina'), shuffleDeck()] };
const coinPlus = (base, more) => ({ damage: (s, db, e, X, log) => { const h = X.coin(s); log.push(`Moneta: ${h ? `testa, +${more}` : 'croce'}`); return h ? base + more : base; } });
const anyCard = { steps: [...search('get', () => true, 1, 'Puoi cercare una carta qualsiasi'), shuffleDeck()] };
/* ---------- more vocabulary (third round) ---------- */
const searchAll = (filter, max, prompt) => ({ steps: [...search('get', filter, max, prompt), shuffleDeck()] });
const isEx = c => c.subtypes.includes('ex');
const named = re => c => isPokemon(c) && re.test(c.name);
// flip n coins, damage for each heads
const coinsX = (n, per) => ({ damage: (s, db, e, X, log) => { let h = 0; for (let k = 0; k < n; k++) h += X.coin(s) ? 1 : 0; log.push(`${n} monete: ${h} ${h === 1 ? 'testa' : 'teste'}`); return h * per; } });
// flip a coin: if tails the attack does nothing (heads → e.vars.h)
const coinOrNothing = base => (s, db, e, X, log) => { const h = X.coin(s); e.vars.h = h; log.push(`Moneta: ${h ? 'testa' : 'croce, l’attacco non fa nulla'}`); return h ? base : 0; };
// “This Pokémon also does N damage to itself.”
const selfDmg = n => ({ do: (s, db, e, X, log) => { const sl = me(s, e, X); if (!sl) return; sl.damage += n; log.push(`${X.top(s, db, sl).name} si fa anche ${n} danni`); } });
// discard n Energy (of a type) from this Pokémon, chosen by the player
const discardOwn = (n, type) => [
  { id: 'dE', ask: (s, db, e, X) => { const o = me(s, e, X).energy.filter(i => !type || X.provides(s, db, i, me(s, e, X), type)), k = Math.min(n, o.length);
    return k ? { kind: 'cards', player: e.player, owner: e.player, zone: 'attached', options: [...o], min: k, max: k, prompt: `Quale ${k === 1 ? 'Energia scarti' : k + ' Energie scarti'}${type ? ` (${type})` : ''} da ${X.top(s, db, me(s, e, X)).name}?` } : null; } },
  { do: (s, db, e, X, log) => { const sl = me(s, e, X), d = e.vars.dE || []; d.forEach(i => { X.take(sl.energy, i); s.players[e.player].discard.push(i); }); if (d.length) log.push(`${X.top(s, db, sl).name} scarta ${reveal(s, db, X, d)}`); } }];
const heads = (s, X) => { let h = 0; while (X.coin(s)) h++; return h; };
// attach the cards of e.vars[en] (from a zone) to the player's Pokémon “in any way you like”: one Pokémon per card (spread)
const attachAnyWay = (en, zone, slotFilter, prompt) => [
  { id: en + 'To', ask: (s, db, e, X) => { const n = (e.vars[en] || []).length, o = X.refs(s, e.player).filter(r => slotFilter(X.top(s, db, X.slot(s, r)), X.slot(s, r), s, e));
    return n && o.length > 1 ? { kind: 'spread', unit: n === 1 ? 'Energia' : 'Energie', player: e.player, options: o, total: n, min: n, max: n, cards: [...e.vars[en]], prompt } : null; } },
  { do: (s, db, e, X, log) => { const P = s.players[e.player], ids = e.vars[en] || [], o = X.refs(s, e.player).filter(r => slotFilter(X.top(s, db, X.slot(s, r)), X.slot(s, r), s, e));
    const to = e.vars[en + 'To'] || ids.map(() => o[0]);
    ids.forEach((i, k) => { if (!to[k]) return; const sl = X.slot(s, to[k]); X.take(P[zone], i); sl.energy.push(i); log.push(`${X.nm(s, db, i)} a ${X.top(s, db, sl).name}`); }); } }];
// an Energy card from the discard pile to one of your Pokémon (where: 'self' | 'bench' | 'any')
const fromDiscardTo = (filter, where, prompt) => ({
  can: (s, db, p, X) => s.players[p].discard.some(i => filter(X.card(s, db, i))) ? (where === 'bench' && !s.players[p].bench.length ? 'Non hai Pokémon in panchina' : null) : 'Negli scarti non ci sono Energie adatte',
  steps: [pickCards('en', { zone: 'discard', filter, min: 1, max: 1, prompt }),
    ...(where === 'self' ? [] : [pickSlots('to', { where, prompt: 'A quale Pokémon?' })]),
    { do: (s, db, e, X, log) => { const i = e.vars.en[0], sl = where === 'self' ? me(s, e, X) : X.slot(s, e.vars.to[0]); X.take(s.players[e.player].discard, i); sl.energy.push(i); log.push(`${X.nm(s, db, i)} dagli scarti a ${X.top(s, db, sl).name}`); } }] });
// shuffle this Pokémon and all attached cards into the deck
const selfIntoDeck = { do: (s, db, e, X, log) => { const P = s.players[e.player], sl = me(s, e, X), n = X.top(s, db, sl).name; P.deck.push(...sl.cards, ...sl.energy, ...sl.tools);
  if (P.active === sl) P.active = null; else P.bench.splice(P.bench.indexOf(sl), 1); X.shuffle(s, P.deck); log.push(`${n} e le carte assegnate vengono rimescolati nel mazzo`); } };
const counterCount = sl => sl ? sl.damage / 10 : 0;
const oppActive = (s, e) => s.players[opp(e)].active;
// “This attack does N damage to 1 of your opponent's Pokémon …”: choose it, then hit it
const hitOne = (amount, prompt = 'Quale Pokémon dell’avversario colpisci?') => ({ manual: true, steps: [pickSlots('t', { side: 'opp', prompt }),
  { do: (s, db, e, X, log) => { const r = (e.vars.t || [])[0]; if (r) X.hit(s, db, e, X.slot(s, r), amount(s, db, e, X, X.slot(s, r)), log); } }] });
const noRetreatDefending = { steps: [onDefending((fx, s, t, log) => { fx.noRetreatOn = s.turn + 1; log.push(`Nel prossimo turno ${t.name} non può ritirarsi`); })] };
const healSelf = n => ({ do: (s, db, e, X, log) => X.heal(s, db, me(s, e, X), n, log) });
const drawUntil = n => ({ do: (s, db, e, X, log) => { const P = s.players[e.player], k = X.draw(s, e.player, Math.max(0, n - P.hand.length)); log.push(`${P.name} pesca ${k} ${k === 1 ? 'carta' : 'carte'} (fino a ${n})`); } });
const shieldNext = (field, what) => ({ do: (s, db, e, X, log) => { const sl = me(s, e, X); (sl.fx || (sl.fx = {}))[field] = s.turn + 1; log.push(`Nel prossimo turno dell’avversario ${X.top(s, db, sl).name} ${what}`); } });
// on the opponent's Active Pokémon, unless protected from the effects of attacks
const condOnDefending = (...conds) => ({ do: (s, db, e, X, log) => { const a = oppActive(s, e); if (a) conds.forEach(c => X.setCond(s, db, a, c, log, true)); } });
// Poisoned, with n damage counters instead of 1 during Pokémon Checkup
const strongPoison = n => ({ do: (s, db, e, X, log) => { const a = oppActive(s, e); if (a && X.setCond(s, db, a, 'poisoned', log, true)) { a.cond.poisonN = n; log.push(`Nel controllo prende ${n} segnalini danno invece di 1`); } } });
// the opponent (the player) can't do something during their next turn
const oppFlagNext = (field, what) => ({ do: (s, db, e, X, log) => { const O = s.players[opp(e)]; O[field] = s.turn + 1; log.push(`Nel prossimo turno ${O.name} ${what}`); } });
// switch this (Active) Pokémon with one of the Benched Pokémon (may: min 0)
const switchSelf = (min = 1) => [{ ...pickSlots('m', { where: 'bench', min, prompt: min ? 'Quale Pokémon della panchina diventa attivo?' : 'Puoi scambiare questo Pokémon con uno della panchina' }), when: (s, e) => s.players[e.player].bench.length }, switchIn('m')];
const knockOut = (s, db, X, sl, log) => { sl.damage = Math.max(sl.damage, X.hpOf(s, db, sl)); log.push(`${X.top(s, db, sl).name} va KO`); };
const hasCond = sl => sl && (sl.cond.rot || sl.cond.poisoned || sl.cond.burned);
// attach basic Energy from the hand to a Pokémon (an Ability)
const fromHandTo = (filter, slotFilter, prompt) => ({
  can: (s, db, p, X) => !s.players[p].hand.some(i => filter(X.card(s, db, i))) ? 'Non hai in mano Energie adatte' : X.refs(s, p).some(r => slotFilter(X.top(s, db, X.slot(s, r)), X.slot(s, r), s)) ? null : 'Non hai Pokémon adatti',
  steps: [pickCards('en', { zone: 'hand', filter, min: 1, max: 1, prompt }), pickSlots('to', { filter: slotFilter, prompt: 'A quale Pokémon?' }),
    { do: (s, db, e, X, log) => { const i = e.vars.en[0], sl = X.slot(s, e.vars.to[0]); X.take(s.players[e.player].hand, i); sl.energy.push(i); log.push(`${X.nm(s, db, i)} a ${X.top(s, db, sl).name}`); } }] });
// choose 2 of the opponent's Pokémon and hit each of them
const hitTwo = (n, prompt) => ({ manual: true, steps: [
  { id: 't', ask: (s, db, e, X) => { const o = X.refs(s, opp(e)); return o.length ? { kind: 'slots', player: e.player, owner: opp(e), options: o, min: Math.min(2, o.length), max: 2, prompt } : null; } },
  { do: (s, db, e, X, log) => (e.vars.t || []).map(r => X.slot(s, r)).forEach(sl => X.hit(s, db, e, sl, n, log)) }] });
// discard the top n cards of the opponent's deck
const millOpp = n => ({ do: (s, db, e, X, log) => { const O = s.players[opp(e)], d = O.deck.splice(0, n); O.discard.push(...d); log.push(`${O.name} scarta dalla cima del mazzo ${reveal(s, db, X, d) || 'niente'}`); } });
// this Pokémon takes less damage during the opponent's next turn (after Weakness and Resistance)
const reduceNext = n => ({ do: (s, db, e, X, log) => { const sl = me(s, e, X); (sl.fx || (sl.fx = {})).reduce = { amount: n, on: s.turn + 1 }; log.push(`Nel prossimo turno dell’avversario ${X.top(s, db, sl).name} subisce ${n} danni in meno`); } });
// one basic Energy of a type from the deck to one of your Pokémon of that type
const deckEnergyTo = (type, id) => [
  { ...pickCards(id, { zone: 'deck', filter: basicEnergyOf(type), max: 1, prompt: `Cerca un’Energia ${type} base` }) },
  { id: id + 'To', when: (s, e) => (e.vars[id] || []).length, ask: (s, db, e, X) => pickSlots(id + 'To', { filter: c => c.types.includes(type), prompt: `A quale Pokémon ${type}?` }).ask(s, db, e, X) },
  { do: (s, db, e, X, log) => { const i = (e.vars[id] || [])[0], r = (e.vars[id + 'To'] || [])[0]; if (!i || !r) return; const sl = X.slot(s, r); X.take(s.players[e.player].deck, i); sl.energy.push(i); log.push(`${X.nm(s, db, i)} a ${X.top(s, db, sl).name}`); } }];
const noAttackNext = { do: (s, db, e, X) => { const sl = me(s, e, X); if (sl) (sl.fx || (sl.fx = {})).noAttackOn = s.turn + 2; } };

export const ABILITIES = {
  // during Pokémon Checkup (engine.js, checkup)
  'Snorlax|Good Sleep': { passive: true },
  "Team Rocket's Tyranitar|Sand Stream": { passive: true },
  'Magmortar|Magma Surge': { passive: true },
  'Latias ex|Skyliner': { passive: true },
  'Enamorus|Incarnate Solidarity': { passive: true },   // in attackCost (engine.js)
  'Flutter Mane|Midnight Fluttering': { passive: true },   // in abilitiesOn (engine.js)
  'Farigiraf ex|Armor Tail': { passive: true },   // in damageAgainst (engine.js)
  'Mega Golurk ex|Restricted Activation': { passive: true },   // in the attack (engine.js)
  'Togekiss|Wonder Kiss': { passive: true },   // in checkKOs (engine.js)
  "Lillie's Clefairy ex|Fairy Zone": { passive: true },
  'Crustle|Sturdy': { passive: true },

  'Mega Kangaskhan ex|Run Errand': { active: true, once: 'player', steps: [drawN(2)] },
  'Fezandipiti ex|Flip the Script': { once: 'player', can: (s, db, p) => s.players[p].koOn === s.turn - 1 ? null : 'Si usa solo se un tuo Pokémon è andato KO nell’ultimo turno dell’avversario', steps: [drawN(3)] },
  'Meowth ex|Last-Ditch Catch': { trigger: 'benchFromHand', once: 'self', group: 'Last-Ditch', steps: [
    pickCards('get', { zone: 'deck', filter: c => c.supertype === 'Trainer' && c.subtypes.includes('Supporter'), max: 1, prompt: 'Cerca una carta Aiuto' }), toHand('get', 'deck'), shuffleDeck()] },
  'Drakloak|Recon Directive': { once: 'self', can: (s, db, p) => s.players[p].deck.length ? null : 'Il mazzo è vuoto', steps: [
    pickCards('get', { zone: 'deck', from: (s, db, e) => s.players[e.player].deck.slice(0, 2), min: 1, max: 1, prompt: 'Le prime 2 carte del mazzo: quale prendi? (l’altra va in fondo)' }),
    { do: (s, db, e, X, log) => { const P = s.players[e.player], get = e.vars.get[0], rest = P.deck.slice(0, 2).filter(i => i !== get);
      X.take(P.deck, get); P.hand.push(get); rest.forEach(i => { X.take(P.deck, i); P.deck.push(i); });
      log.push(`${P.name} prende una carta e mette l’altra in fondo al mazzo`); } }] },
  'Munkidori|Adrena-Brain': { once: 'self', movesCounters: true,
    can: (s, db, p, X, ref) => energyCount(s, db, X, X.slot(s, ref), 'Darkness') ? (inPlay(s, p).some(sl => sl.damage) ? null : 'Nessun tuo Pokémon ha segnalini danno') : 'Munkidori deve avere un’Energia Oscurità',
    steps: [pickSlots('from', { filter: (c, sl) => sl.damage > 0, prompt: 'Da quale tuo Pokémon sposti i segnalini?' }),
      pickNumber('n', (s, db, e, X) => Math.min(3, X.slot(s, e.vars.from[0]).damage / 10), 'Quanti segnalini sposti?'),
      pickSlots('to', { side: 'opp', prompt: 'Su quale Pokémon dell’avversario li metti?' }),
      { do: (s, db, e, X, log) => { const n = +e.vars.n[0], from = X.slot(s, e.vars.from[0]), to = X.slot(s, e.vars.to[0]); from.damage -= n * 10; to.damage += n * 10;
        log.push(`${n} ${n === 1 ? 'segnalino danno passa' : 'segnalini danno passano'} da ${X.top(s, db, from).name} a ${X.top(s, db, to).name}`); } }] },
  'Dudunsparce|Run Away Draw': { once: 'self', steps: [{ do: (s, db, e, X, log) => {
    const P = s.players[e.player], k = X.draw(s, e.player, 3); log.push(`${P.name} pesca ${k} carte`);
    if (!k) return;
    const sl = me(s, e, X); P.deck.push(...sl.cards, ...sl.energy, ...sl.tools);
    if (P.active === sl) P.active = null; else P.bench.splice(P.bench.indexOf(sl), 1);
    X.shuffle(s, P.deck); log.push(`Dudunsparce e le carte assegnate vengono rimescolati nel mazzo`); } }] },
  'Teal Mask Ogerpon ex|Teal Dance': { once: 'self',
    can: (s, db, p, X) => s.players[p].hand.some(i => basicEnergyOf('Grass')(X.card(s, db, i))) ? null : 'Non hai Energie Erba base in mano',
    steps: [pickCards('en', { zone: 'hand', filter: basicEnergyOf('Grass'), min: 1, max: 1, prompt: 'Quale Energia Erba base assegni?' }),
      { do: (s, db, e, X, log) => { const P = s.players[e.player], i = e.vars.en[0]; X.take(P.hand, i); me(s, e, X).energy.push(i); const k = X.draw(s, e.player, 1); log.push(`${P.name} assegna ${X.nm(s, db, i)} a Teal Mask Ogerpon ex e pesca ${k} carta`); } }] },
  // up to 3 basic Energy from the discard pile to the Lightning Pokémon, then this Pokémon is Knocked Out (its place on the field is
  // looked at again after the cards moved: it may be the Active)
  'Magneton|Overvolt Discharge': { selfKO: true, once: 'self',
    can: (s, db, p, X) => s.players[p].discard.some(i => isBasicEnergy(X.card(s, db, i))) ? null : 'Negli scarti non ci sono Energie base',
    steps: [pickCards('en', { zone: 'discard', filter: isBasicEnergy, min: 1, max: 3, prompt: 'Fino a 3 Energie base dagli scarti: quali assegni? Poi Magneton va KO' }),
      ...attachAnyWay('en', 'discard', c => c.types.includes('Lightning'), 'A quali tuoi Pokémon Lampo le assegni?'),
      { do: (s, db, e, X, log) => { const self = me(s, e, X); self.damage = X.hpOf(s, db, self); log.push(`${X.top(s, db, self).name} va KO per Overvolt Discharge`); } }] },
  'Dusknoir|Cursed Blast': { selfKO: true, once: 'self', steps: cursedBlast(13) },
  'Dusclops|Cursed Blast': { once: 'self', selfKO: true, steps: cursedBlast(5) },
  "N's Zoroark ex|Trade": { once: 'self', can: (s, db, p) => s.players[p].hand.length ? null : 'Per usare Trade devi scartare una carta dalla mano',
    steps: [pickCards('cost', { zone: 'hand', min: 1, max: 1, prompt: 'Quale carta scarti?' }),
      { do: (s, db, e, X, log) => { const P = s.players[e.player], i = e.vars.cost[0]; X.take(P.hand, i); P.discard.push(i); const k = X.draw(s, e.player, 2); log.push(`${P.name} scarta ${X.nm(s, db, i)} e pesca ${k} carte`); } }] },
  'Pecharunt ex|Subjugating Chains': { once: 'player',
    can: (s, db, p, X) => s.players[p].bench.some(b => { const t = X.top(s, db, b); return t.types.includes('Darkness') && t.name !== 'Pecharunt ex'; }) ? null : 'Serve un Pokémon Oscurità in panchina (non Pecharunt ex)',
    steps: [pickSlots('m', { where: 'bench', filter: c => c.types.includes('Darkness') && c.name !== 'Pecharunt ex', prompt: 'Quale Pokémon Oscurità della panchina diventa attivo?' }), switchIn('m'),
      { do: (s, db, e, X, log) => X.setCond(s, db, s.players[e.player].active, 'poisoned', log) }] },
  "Mega Rayquaza ex|Ruler's Roar": { trigger: 'benchFromHand', once: 'self', steps: [
    pickCards('en', { zone: 'deck', from: (s, db, e) => s.players[e.player].deck.slice(0, 4), filter: isBasicEnergy, max: 1, prompt: 'Le prime 4 carte: quale Energia base assegni a Mega Rayquaza ex?' }),
    { do: (s, db, e, X, log) => { const P = s.players[e.player], top4 = P.deck.slice(0, 4), en = (e.vars.en || [])[0];
      if (en) { X.take(P.deck, en); me(s, e, X).energy.push(en); log.push(`${P.name} assegna ${X.nm(s, db, en)} a Mega Rayquaza ex`); }
      const rest = top4.filter(i => i !== en); rest.forEach(i => X.take(P.deck, i)); X.shuffle(s, rest); P.deck.push(...rest);
      log.push(`Le altre ${rest.length} carte vanno in fondo al mazzo`); } }] },
  'Alakazam|Psychic Draw': { trigger: 'evolveFromHand', once: 'self', steps: [drawN(3)] },
  'Kadabra|Psychic Draw': { trigger: 'evolveFromHand', once: 'self', steps: [drawN(2)] },
  'Genesect ex|Metallic Signal': { once: 'self', steps: [pickCards('get', { zone: 'deck', filter: c => isEvolution(c) && c.types.includes('Metal'), max: 2, prompt: 'Cerca fino a 2 Pokémon Evoluzione Metallo' }), toHand('get', 'deck'), shuffleDeck()] },
  'Drilbur|Dig Dig Dig': { trigger: 'benchFromHand', once: 'self', steps: [
    pickCards('en', { zone: 'deck', filter: basicEnergyOf('Fighting'), max: 3, prompt: 'Cerca fino a 3 Energie Lotta base da scartare' }),
    { do: (s, db, e, X, log) => { const P = s.players[e.player]; (e.vars.en || []).forEach(i => { X.take(P.deck, i); P.discard.push(i); }); log.push(`${P.name} scarta ${(e.vars.en || []).length} Energie Lotta dal mazzo`); } }, shuffleDeck()] },
  'Shaymin|Flower Curtain': { passive: true },
  'Mew ex|Memory Helix': { passive: true },
  'Bloodmoon Ursaluna ex|Seasoned Skill': { passive: true },
  'Iron Thorns ex|Initialization': { passive: true },
  'Psyduck|Damp': { passive: true },
  'Meganium|Wild Growth': { passive: true },
  'Dipplin|Festival Lead': { passive: true },
  'Goldeen|Festival Lead': { passive: true },
  'Seaking|Festival Lead': { passive: true },
  "Poltchageist|Hide 'n' Sneak": { passive: true },
  "Shuppet|Hide 'n' Sneak": { passive: true },
  "Banette|Hide 'n' Sneak": { passive: true },
  "Sinistcha|Hide 'n' Sneak": { passive: true },
  'Poltchageist|Storehouse Hideaway': { passive: true },
  "Team Rocket's Articuno|Repelling Veil": { passive: true },
  'Crustle|Mysterious Rock Inn': { passive: true },
  'Rabsca|Spherical Shield': { passive: true },
  'Yveltal|Life-Locked': { passive: true },
  'Toxtricity|Sinister Surge': { once: 'self',
    can: (s, db, p, X) => s.players[p].bench.some(b => X.top(s, db, b).types.includes('Darkness')) ? null : 'Non hai Pokémon Oscurità in panchina',
    steps: [pickCards('en', { zone: 'deck', filter: basicEnergyOf('Darkness'), max: 1, prompt: 'Cerca un’Energia Oscurità base' }),
      { when: (s, e) => (e.vars.en || []).length, ...pickSlots('to', { where: 'bench', filter: c => c.types.includes('Darkness'), prompt: 'A quale Pokémon Oscurità in panchina? (riceve 2 segnalini danno)' }) },
      { do: (s, db, e, X, log) => { const i = (e.vars.en || [])[0]; if (!i) return; const P = s.players[e.player], to = X.slot(s, e.vars.to[0]); X.take(P.deck, i); to.energy.push(i); to.damage += 20;
        log.push(`${X.nm(s, db, i)} a ${X.top(s, db, to).name}, che riceve 2 segnalini danno`); } }, shuffleDeck()] },
  'Thwackey|Boom Boom Groove': { once: 'self',
    can: (s, db, p, X) => s.players[p].active && X.ownAbility(s, db, s.players[p].active, 'Festival Lead') ? null : 'Il tuo Pokémon attivo deve avere l’Abilità Festival Lead',
    steps: anyCard.steps },
  'Kyurem|Plasma Bane': { passive: true },
  "Blaziken ex|Seething Spirit": { once: 'self', ...fromDiscardTo(isBasicEnergy, 'any', 'Quale Energia base prendi dagli scarti?') },
  "Cynthia's Gabite|Champion's Call": { once: 'self', ...searchAll(named(/^Cynthia's /), 1, 'Cerca un Pokémon di Camilla') },
  "Cynthia's Roserade|Cheer On to Glory": { passive: true },
  'Wimpod|Punk Out': { passive: true },
  "Ethan's Quilava|Bonded by the Journey": { once: 'self', ...searchAll(c => c.name === "Ethan's Adventure", 1, 'Cerca un Ethan’s Adventure') },
  'Victini|Victory Cheer': { passive: true },
  'Toucannon|Aerial Draw': { once: 'self', steps: [drawN(1)] },
  'Patrat|Watchful Eye': { passive: true },
  'Mega Venusaur ex|Solar Transfer': {
    can: (s, db, p, X) => X.refs(s, p).length > 1 && X.refs(s, p).some(r => X.slot(s, r).energy.some(i => basicEnergyOf('Grass')(X.card(s, db, i)))) ? null : 'Non ci sono Energie Erba base da spostare',
    steps: [{ id: 'en', ask: (s, db, e, X) => ({ kind: 'cards', player: e.player, owner: e.player, zone: 'attached', options: X.refs(s, e.player).flatMap(r => X.slot(s, r).energy.filter(i => basicEnergyOf('Grass')(X.card(s, db, i)))), min: 1, max: 1, prompt: 'Quale Energia Erba base sposti?' }) },
      { id: 'to', ask: (s, db, e, X) => { const from = holding(s, X, e.vars.en[0]).sl; return { kind: 'slots', player: e.player, owner: e.player, options: X.refs(s, e.player).filter(r => X.slot(s, r) !== from), min: 1, max: 1, prompt: 'Su quale Pokémon?' }; } },
      { do: (s, db, e, X, log) => { const i = e.vars.en[0], h = holding(s, X, i), to = X.slot(s, e.vars.to[0]); X.take(h.list, i); to.energy.push(i); log.push(`${X.nm(s, db, i)} passa da ${X.top(s, db, h.sl).name} a ${X.top(s, db, to).name}`); } }] },
  'Kakuna|Exoskeleton': { passive: true },
  'Cinderace|Explosiveness': { passive: true },
  'Mega Chandelure ex|Binding Flame': { passive: true },
  'Chandelure|Alluring Light': { once: 'self', steps: [drawN(1), drawN(1, 'opp')] },
  'Archaludon ex|Assemble Alloy': { trigger: 'evolveFromHand', once: 'self', steps: [
    pickCards('en', { zone: 'discard', filter: basicEnergyOf('Metal'), max: 2, prompt: 'Fino a 2 Energie Metallo base dagli scarti' }),
    ...attachAnyWay('en', 'discard', c => c.types.includes('Metal'), 'Assegna le Energie ai tuoi Pokémon Metallo')] },
  'Heatran|Incandescent Body': { passive: true },
  'Numel|Incandescent Body': { passive: true },
  'Pikachu ex|Resolute Heart': { passive: true },
  "Iono's Bellibolt ex|Electric Streamer": fromHandTo(basicEnergyOf('Lightning'), c => /^Iono's /.test(c.name), 'Quale Energia Lampo base assegni a un Pokémon di Iono?'),
  "Steven's Metagross ex|X-Boot": { once: 'self', steps: [...deckEnergyTo('Psychic', 'ps'), ...deckEnergyTo('Metal', 'mt'), shuffleDeck()] },
  "Empoleon ex|Emperor's Stance": { passive: true },
  'Noctowl|Jewel Seeker': { trigger: 'evolveFromHand', once: 'self',
    can: (s, db, p, X) => inPlay(s, p).some(sl => X.top(s, db, sl).subtypes.includes('Tera')) ? null : 'Serve un Pokémon Tera in gioco',
    ...searchAll(c => c.supertype === 'Trainer', 2, 'Cerca fino a 2 carte Allenatore') },
  'Eevee|Boosted Evolution': { passive: true },
  'Eevee ex|Rainbow DNA': { passive: true },
  'Dragonair|Evolutionary Guidance': { once: 'self', can: (s, db, p, X, ref) => X.slot(s, ref).energy.length ? null : 'Dragonair deve avere un’Energia',
    ...searchAll(c => isPokemon(c) && isEvolution(c), 1, 'Cerca un Pokémon Evoluzione') },
  'Mega Dragonite ex|Sky Transport': { once: 'self', can: (s, db, p) => s.players[p].bench.length && s.players[p].active ? null : 'Non hai Pokémon in panchina',
    steps: [pickSlots('m', { where: 'bench', prompt: 'Quale Pokémon della panchina diventa attivo?' }), switchIn('m')] },
  'Charmander|Agile': { passive: true },
  'Oricorio ex|Excited Turbo': {
    can: (s, db, p, X) => inPlay(s, p).some(sl => { const t = X.top(s, db, sl); return t.types.includes('Fire') && t.subtypes.includes('MEGA') && t.subtypes.includes('ex'); }) ? fromHandTo(basicEnergyOf('Fire'), (c, sl, s) => c.types.includes('Fire') && s.players[0].active !== sl && s.players[1].active !== sl, '').can(s, db, p, X) : 'Serve un Pokémon Mega ex Fuoco in gioco',
    steps: fromHandTo(basicEnergyOf('Fire'), (c, sl, s) => c.types.includes('Fire') && s.players[0].active !== sl && s.players[1].active !== sl, 'Quale Energia Fuoco base assegni a un Pokémon Fuoco in panchina?').steps },
  'Bouffalant|Curly Wall': { passive: true },
  'Galvantula|Compound Eyes': { passive: true },
  'Okidogi|Adrena-Power': { passive: true },
  'Barbaracle|Stone Arms': { once: 'self', ...fromHandTo(basicEnergyOf('Fighting'), c => c.types.includes('Fighting'), 'Quale Energia Lotta base assegni?') },
  'Bloodmoon Ursaluna|Battle-Hardened': { trigger: 'benchFromHand', once: 'self',
    can: (s, db, p, X) => s.players[p].hand.some(i => basicEnergyOf('Fighting')(X.card(s, db, i))) ? null : 'Non hai Energie Lotta base in mano',
    steps: [pickCards('en', { zone: 'hand', filter: basicEnergyOf('Fighting'), max: 2, prompt: 'Fino a 2 Energie Lotta base da assegnare a Bloodmoon Ursaluna' }),
      { do: (s, db, e, X, log) => { const sl = me(s, e, X), en = e.vars.en || []; en.forEach(i => { X.take(s.players[e.player].hand, i); sl.energy.push(i); }); if (en.length) log.push(`${reveal(s, db, X, en)} a Bloodmoon Ursaluna`); } }] },
  'Pecharunt|Toxic Subjugation': { passive: true },
  'Iron Crown ex|Cobalt Command': { passive: true },
  'Volcanion ex|Scalding Steam': { once: 'self', active: true, steps: [{ do: (s, db, e, X, log) => { const a = oppActive(s, e); if (a) X.setCond(s, db, a, 'burned', log); } }] },
  'Cornerstone Mask Ogerpon ex|Cornerstone Stance': { passive: true },
  "Hop's Snorlax|Extra Helpings": { passive: true },
  "Hop's Dubwool|Defiant Horn": { trigger: 'evolveFromHand', once: 'self', can: (s, db, p) => s.players[1 - p].bench.length ? null : 'L’avversario non ha Pokémon in panchina',
    steps: [pickSlots('t', { side: 'opp', where: 'bench', prompt: 'Quale Pokémon della panchina avversaria diventa attivo?' }), switchIn('t', 'opp')] },
  'Cinccino ex|Smooth Coat': { passive: true },
  'Gengar ex|Fainting Spell': { passive: true },
  'Mega Gengar ex|Shadowy Concealment': { passive: true },
  "Marnie's Grimmsnarl ex|Punk Up": { trigger: 'evolveFromHand', once: 'self', steps: [
    pickCards('en', { zone: 'deck', filter: basicEnergyOf('Darkness'), max: 5, prompt: 'Cerca fino a 5 Energie Oscurità base' }),
    ...attachAnyWay('en', 'deck', c => /^Marnie's /.test(c.name), 'Assegna le Energie ai tuoi Pokémon di Marnie'), shuffleDeck()] },
  'Froslass|Freezing Shroud': { passive: true },
  "Team Rocket's Spidops|Charging Up": { once: 'self', ...fromDiscardTo(isBasicEnergy, 'self', 'Quale Energia base prendi dagli scarti?') },
  "Team Rocket's Mewtwo ex|Power Saver": { passive: true },
  'Abra|Teleporter': { once: 'self', active: true, steps: [selfIntoDeck] },
  'Mega Greninja ex|Mortal Shuriken': { once: 'self', active: true,
    can: (s, db, p, X) => s.players[p].hand.some(i => basicEnergyOf('Water')(X.card(s, db, i))) ? null : 'Devi scartare un’Energia Acqua base dalla mano',
    steps: [pickCards('cost', { zone: 'hand', filter: basicEnergyOf('Water'), min: 1, max: 1, prompt: 'Scarta un’Energia Acqua base dalla mano' }),
      { do: (s, db, e, X, log) => { const P = s.players[e.player], i = e.vars.cost[0]; X.take(P.hand, i); P.discard.push(i); log.push(`${P.name} scarta ${X.nm(s, db, i)}`); } },
      pickSlots('t', { side: 'opp', prompt: 'Su quale Pokémon dell’avversario metti 6 segnalini danno?' }),
      { do: (s, db, e, X, log) => { const r = (e.vars.t || [])[0]; if (r) counters(s, db, X, X.slot(s, r), 6, log); } }] },
  'Jellicent|Deep Sea Draw': { once: 'self', steps: [drawN(1),
    pickCards('b', { zone: 'hand', max: 1, prompt: 'Puoi mettere una carta della mano in fondo al mazzo' }),
    { do: (s, db, e, X, log) => { const i = (e.vars.b || [])[0]; if (!i) return; const P = s.players[e.player]; X.take(P.hand, i); P.deck.push(i); log.push(`${P.name} mette una carta in fondo al mazzo`); } }] },
  'Eelektrik|Dynamotor': { once: 'self', ...fromDiscardTo(basicEnergyOf('Lightning'), 'bench', 'Quale Energia Lampo base prendi dagli scarti?') },
  "Iono's Kilowattrel|Flashing Draw": { once: 'self',
    can: (s, db, p, X, ref) => !X.slot(s, ref).energy.some(i => basicEnergyOf('Lightning')(X.card(s, db, i))) ? 'Devi scartare un’Energia Lampo base da questo Pokémon' : s.players[p].hand.length >= 6 ? 'Hai già 6 carte in mano' : null,
    steps: [{ id: 'c', ask: (s, db, e, X) => ({ kind: 'cards', player: e.player, owner: e.player, zone: 'attached', options: me(s, e, X).energy.filter(i => basicEnergyOf('Lightning')(X.card(s, db, i))), min: 1, max: 1, prompt: 'Quale Energia Lampo base scarti?' }) },
      { do: (s, db, e, X, log) => { const sl = me(s, e, X), i = e.vars.c[0]; X.take(sl.energy, i); s.players[e.player].discard.push(i); log.push(`${X.top(s, db, sl).name} scarta ${X.nm(s, db, i)}`); } }, drawUntil(6)] },
  'Annihilape|Durable Body': { passive: true },
  "Decidueye ex|Sniper's Eye": { passive: true },
  'Relicanth|Memory Dive': { passive: true },
  'Maractus|Exploding Needles': { passive: true },
  // never “used”: the engine starts it when Pecharunt is Knocked Out by an attack
  'Pecharunt|Final Chain': { passive: true, steps: [...search('get', () => true, 1, 'Pecharunt è andato KO: cerca una carta qualsiasi'), shuffleDeck()] },
  'Mamoswine ex|Mammoth Hauler': { once: 'self', steps: [...search('get', isPokemon, 1, 'Cerca un Pokémon'), shuffleDeck()] },
  'Vivillon|Grand Wing': { once: 'self', can: (s, db, p) => s.players[1 - p].hand.length ? null : 'L’avversario non ha carte in mano',
    steps: [{ do: (s, db, e, X, log) => { const O = s.players[opp(e)], n = O.hand.length; X.shuffle(s, O.hand); O.deck.push(...O.hand.splice(0));
      const k = X.draw(s, opp(e), 4); log.push(`${O.name} mette la mano (${n}) in fondo al mazzo e pesca ${k} ${k === 1 ? 'carta' : 'carte'}`); } }] },
  'Genesect|ACE Nullifier': { passive: true },
  "Ethan's Ho-Oh ex|Golden Flame": { once: 'self',
    can: (s, db, p, X) => !s.players[p].hand.some(i => basicEnergyOf('Fire')(X.card(s, db, i))) ? 'Non hai Energie Fuoco base in mano' : s.players[p].bench.some(b => /^Ethan's /.test(X.top(s, db, b).name)) ? null : 'Non hai Pokémon di Ethan in panchina',
    steps: [pickSlots('to', { where: 'bench', filter: c => /^Ethan's /.test(c.name), prompt: 'A quale Pokémon di Ethan in panchina?' }),
      pickCards('en', { zone: 'hand', filter: basicEnergyOf('Fire'), min: 1, max: 2, prompt: 'Fino a 2 Energie Fuoco base dalla mano' }),
      { do: (s, db, e, X, log) => { const P = s.players[e.player], to = X.slot(s, e.vars.to[0]); e.vars.en.forEach(i => { X.take(P.hand, i); to.energy.push(i); }); log.push(`${P.name} assegna ${reveal(s, db, X, e.vars.en)} a ${X.top(s, db, to).name}`); } }] },
  'Iron Leaves ex|Rapid Vernier': { trigger: 'benchFromHand', once: 'self',
    can: (s, db, p) => s.players[p].active ? null : 'Non c’è un Pokémon attivo da scambiare',
    steps: [{ do: (s, db, e, X, log) => { e.vars.m = [e.ref]; } }, switchIn('m'), { do: (s, db, e) => { e.ref = `${e.player}:active`; } },
      { id: 'en', ask: (s, db, e, X) => { const o = X.refs(s, e.player).filter(r => r !== e.ref).flatMap(r => X.slot(s, r).energy);
        return o.length ? { kind: 'cards', player: e.player, owner: e.player, zone: 'attached', options: o, min: 0, max: o.length, prompt: 'Puoi spostare su Iron Leaves ex quante Energie vuoi dagli altri tuoi Pokémon' } : null; } },
      { do: (s, db, e, X, log) => { const to = me(s, e, X), en = e.vars.en || []; for (const i of en) for (const r of X.refs(s, e.player)) { const sl = X.slot(s, r); if (sl !== to && sl.energy.includes(i)) { X.take(sl.energy, i); to.energy.push(i); } }
        if (en.length) log.push(`${reveal(s, db, X, en)} passano a Iron Leaves ex`); } }] },
  'Chien-Pao|Snow Sink': { trigger: 'benchFromHand', once: 'self',
    can: (s) => s.stadium ? null : 'Non c’è uno Stadio in gioco',
    steps: [{ do: (s, db, e, X, log) => { const st = s.stadium; s.players[st.owner].discard.push(st.card, ...(st.half ? [st.half] : [])); s.stadium = null; log.push(`${X.nm(s, db, st.card)} viene scartato`); } }] },
  'Lunatone|Lunar Cycle': { once: 'player',
    can: (s, db, p, X) => !X.refs(s, p).some(r => X.top(s, db, X.slot(s, r)).name === 'Solrock') ? 'Serve Solrock in gioco' : s.players[p].hand.some(i => basicEnergyOf('Fighting')(X.card(s, db, i))) ? null : 'Serve un’Energia Lotta base in mano da scartare',
    steps: [pickCards('d', { zone: 'hand', filter: basicEnergyOf('Fighting'), min: 1, max: 1, prompt: 'Scarta un’Energia Lotta base' }),
      { do: (s, db, e, X, log) => { const P = s.players[e.player]; X.take(P.hand, e.vars.d[0]); P.discard.push(e.vars.d[0]); log.push(`${P.name} scarta ${X.nm(s, db, e.vars.d[0])}`); } }, drawN(3)] },
  'Tatsugiri|Attract Customers': { once: 'self', active: true,
    steps: [pickCards('get', { zone: 'deck', from: (s, db, e) => s.players[e.player].deck.slice(0, 6), filter: c => c.supertype === 'Trainer' && c.subtypes.includes('Supporter'), max: 1, prompt: 'Le prime 6 carte: puoi prendere una carta Aiuto' }), toHand('get', 'deck'), shuffleDeck()] },
  'Hydrapple ex|Ripening Charge': { once: 'self',
    can: (s, db, p, X) => s.players[p].hand.some(i => basicEnergyOf('Grass')(X.card(s, db, i))) ? null : 'Non hai Energie Erba base in mano',
    steps: [pickCards('en', { zone: 'hand', filter: basicEnergyOf('Grass'), min: 1, max: 1, prompt: 'Quale Energia Erba base assegni?' }), pickSlots('to', { prompt: 'A quale tuo Pokémon? (cura 30 danni)' }),
      { do: (s, db, e, X, log) => { const P = s.players[e.player], to = X.slot(s, e.vars.to[0]), i = e.vars.en[0]; X.take(P.hand, i); to.energy.push(i); log.push(`${P.name} assegna ${X.nm(s, db, i)} a ${X.top(s, db, to).name}`); X.heal(s, db, to, 30, log); } }] },
  'Hariyama|Heave-Ho Catcher': { trigger: 'evolveFromHand', once: 'self',
    can: (s, db, p) => s.players[1 - p].bench.length ? null : 'L’avversario non ha Pokémon in panchina',
    steps: [pickSlots('t', { side: 'opp', where: 'bench', prompt: 'Quale Pokémon della panchina avversaria diventa attivo?' }), switchIn('t', 'opp')] },
  'Metang|Metal Maker': { once: 'self', steps: [
    pickCards('en', { zone: 'deck', from: (s, db, e) => s.players[e.player].deck.slice(0, 4), filter: basicEnergyOf('Metal'), max: 4, prompt: 'Le prime 4 carte: quali Energie Metallo base assegni?' }),
    ...[0, 1, 2, 3].map(k => ({ when: (s, e) => (e.vars.en || []).length > k, ...pickSlots('to' + k, { prompt: `A chi va la ${k + 1}ª Energia Metallo?` }) })),
    { do: (s, db, e, X, log) => { const P = s.players[e.player], top4 = P.deck.slice(0, 4), en = e.vars.en || [];
      en.forEach((i, k) => { const to = X.slot(s, e.vars['to' + k][0]); X.take(P.deck, i); to.energy.push(i); log.push(`${X.nm(s, db, i)} a ${X.top(s, db, to).name}`); });
      const rest = top4.filter(i => !en.includes(i)); rest.forEach(i => X.take(P.deck, i)); X.shuffle(s, rest); P.deck.push(...rest); if (rest.length) log.push(`${rest.length} carte in fondo al mazzo`); } }] },
  'Fan Rotom|Fan Call': { once: 'player',
    can: (s, db, p, X) => X.isFirstTurnOf(s, p) ? null : 'Fan Call si usa solo nel tuo primo turno',
    steps: [...search('get', c => c.supertype === 'Pokemon' && c.types.includes('Colorless') && c.hp <= 100, 3, 'Cerca fino a 3 Pokémon Incolore con 100 PS o meno'), shuffleDeck()] },
  'Talonflame ex|Excited Dive': { trigger: 'fromHand',
    can: (s, db, p, X) => s.players[p].bench.length >= X.benchMax(s, db, p) ? 'La panchina è piena' : inPlay(s, p).some(sl => { const t = X.top(s, db, sl); return t.types.includes('Colorless') && t.subtypes.includes('MEGA'); }) ? null : 'Serve un Pokémon Mega ex Incolore in gioco',
    steps: [{ do: (s, db, e, X, log) => { const P = s.players[e.player]; X.take(P.hand, e.card); log.push(`${P.name} mette Talonflame ex in panchina`); X.bench(s, db, e.player, e.card, log); } }] },
};
function cursedBlast(n) {
  return [pickSlots('t', { side: 'opp', prompt: `Su quale Pokémon dell’avversario metti ${n} segnalini?` }),
    { do: (s, db, e, X, log) => { const t = X.slot(s, e.vars.t[0]), self = me(s, e, X); counters(s, db, X, t, n, log);
      self.damage = X.hpOf(s, db, self); log.push(`${X.top(s, db, self).name} va KO per Cursed Blast`); } }];
}

export const ATTACKS = {
  // Poisoned, with more damage counters during Pokémon Checkup
  'Crobat|Poison Fang': { steps: [strongPoison(2)] },
  'Ariados|Tormenting Poison': { steps: [strongPoison(4)] },
  "Team Rocket's Nidoking ex|Tainted Horn": { steps: [strongPoison(8)] },
  'Mega Dragalge ex|Pernicious Poison': { steps: [strongPoison(16)] },
  'Snorlax|Collapse': { steps: [{ do: (s, db, e, X, log) => { const sl = me(s, e, X); if (sl) X.setCond(s, db, sl, 'asleep', log); } }] },
  'Magmortar|Searing Flame': { steps: [coin('h'), { when: (s, e) => e.vars.h, ...condOnDefending('burned') }] },
  'Mega Kangaskhan ex|Rapid-Fire Combo': { damage: (s, db, e, X, log) => { let h = 0; while (X.coin(s)) h++; log.push(`Monete: ${h} ${h === 1 ? 'testa' : 'teste'} prima della croce`); return 200 + 50 * h; } },
  'Meowth ex|Tuck Tail': { steps: [{ do: (s, db, e, X, log) => { const P = s.players[e.player], sl = me(s, e, X); if (!sl) return;
    P.hand.push(...sl.cards, ...sl.energy, ...sl.tools); P.active = null; log.push(`${P.name} riprende in mano Meowth ex e le carte assegnate`); } }] },
  'Fezandipiti ex|Cruel Arrow': { steps: [pickSlots('t', { side: 'opp', prompt: 'Quale Pokémon dell’avversario colpisci? (100 danni)' }),
    { do: (s, db, e, X, log) => { const t = X.slot(s, e.vars.t[0]), r = X.dealDamage(s, db, me(s, e, X), t, 100, log, { attack: 'Cruel Arrow' }); log.push(`${r.dmg} danni a ${X.top(s, db, t).name}${r.notes.length ? ` (${r.notes.join(', ')})` : ''}`); } }] },
  'Latias ex|Eon Blade': { steps: [{ do: (s, db, e, X) => { const sl = me(s, e, X); if (sl) (sl.fx || (sl.fx = {})).noAttackOn = s.turn + 2; } }] },
  'Munkidori|Mind Bend': { steps: [{ do: (s, db, e, X, log) => { const a = s.players[opp(e)].active; if (a) X.setCond(s, db, a, 'confused', log, true); } }] },
  'Dunsparce|Trading Places': { steps: [pickSlots('m', { where: 'bench', min: 1, prompt: 'Con quale Pokémon della panchina scambi Dunsparce?' }), switchIn('m')] },
  'Abra|Teleportation Attack': { steps: [pickSlots('m', { where: 'bench', min: 1, prompt: 'Con quale Pokémon della panchina scambi Abra?' }), switchIn('m')] },
  'Dragapult ex|Phantom Dive': { steps: [spread('c', 6, (s, db, e, X) => X.refs(s, opp(e)).filter(r => r.includes('bench')), 'Distribuisci 6 segnalini danno sulla panchina dell’avversario'),
    { do: (s, db, e, X, log) => { const cnt = {}; (e.vars.c || []).forEach(r => cnt[r] = (cnt[r] || 0) + 1); Object.entries(cnt).forEach(([r, n]) => counters(s, db, X, X.slot(s, r), n, log)); } }] },
  'Budew|Itchy Pollen': { steps: [{ do: (s, db, e, X, log) => { s.players[opp(e)].noItemsOn = s.turn + 1; log.push(`Nel prossimo turno ${s.players[opp(e)].name} non può giocare carte Strumento dalla mano`); } }] },
  'Talonflame ex|Talon Hunt': { steps: [pickCards('get', { zone: 'deck', max: 2, prompt: 'Puoi cercare fino a 2 carte qualsiasi' }), toHand('get', 'deck'), shuffleDeck()] },
  'Teal Mask Ogerpon ex|Myriad Leaf Shower': { damage: (s) => 30 + 30 * [0, 1].reduce((n, p) => n + (s.players[p].active ? s.players[p].active.energy.length : 0), 0) },
  "Lillie's Clefairy ex|Full Moon Rondo": { damage: (s) => 20 + 20 * (s.players[0].bench.length + s.players[1].bench.length) },
  'Duskull|Come and Get You': { steps: [{ id: 'get', ask: (s, db, e, X) => { const P = s.players[e.player], room = X.benchMax(s, db, e.player) - P.bench.length;
      return room > 0 ? { kind: 'cards', player: e.player, owner: e.player, zone: 'discard', options: P.discard.filter(i => X.nm(s, db, i) === 'Duskull'), min: 0, max: Math.min(3, room), prompt: 'Fino a 3 Duskull dagli scarti in panchina' } : null; } },
    { do: (s, db, e, X, log) => { const P = s.players[e.player]; log.push(`${P.name} mette in panchina ${(e.vars.get || []).length} Duskull dagli scarti`); (e.vars.get || []).forEach(i => { X.take(P.discard, i); X.bench(s, db, e.player, i, log); }); } }] },
  'Dusknoir|Shadow Bind': { steps: [{ do: (s, db, e, X, log) => { const a = s.players[opp(e)].active; if (a && X.shielded(s, db, a)) return log.push(`${X.top(s, db, a).name} è protetto dagli effetti degli attacchi`); if (a) { (a.fx || (a.fx = {})).noRetreatOn = s.turn + 1; log.push(`Nel prossimo turno ${X.top(s, db, a).name} non può ritirarsi`); } } }] },
  'Shaymin|Pinpoint Dive': { steps: [pickSlots('t', { side: 'opp', where: 'bench', filter: c => ruleBox(c) && (c.subtypes.includes('ex') || c.subtypes.includes('V') || / ex$/.test(c.name)), prompt: 'Quale Pokémon ex o V in panchina colpisci? (60 danni)' }),
    { do: (s, db, e, X, log) => { const ref = (e.vars.t || [])[0]; if (!ref) return; const t = X.slot(s, ref), r = X.dealDamage(s, db, me(s, e, X), t, 60, log, { attack: 'Pinpoint Dive' }); log.push(`${r.dmg} danni a ${X.top(s, db, t).name}`); } }] },
  'Mega Rayquaza ex|Storm Emerald': { damage: (s, db, e, X) => 50 * inPlay(s, e.player).reduce((n, sl) => n + energyCount(s, db, X, sl, 'Fire') + energyCount(s, db, X, sl, 'Lightning'), 0) },
  'Alakazam|Powerful Hand': { steps: [{ do: (s, db, e, X, log) => { const a = s.players[opp(e)].active, n = 2 * s.players[e.player].hand.length; if (a && n) counters(s, db, X, a, n, log); } }] },
  'Crustle|Stone Edge': { damage: (s, db, e, X, log) => { const h = X.coin(s); log.push(`Moneta: ${h ? 'testa, +60' : 'croce'}`); return h ? 140 : 80; } },
  'Dwebble|Flail': { damage: (s, db, e, X) => me(s, e, X).damage },
  'Mega Lucario ex|Aura Jab': { steps: [
    pickCards('en', { zone: 'discard', filter: basicEnergyOf('Fighting'), max: 3, prompt: 'Fino a 3 Energie Lotta base dagli scarti per la tua panchina' }),
    ...[0, 1, 2].map(k => ({ when: (s, e) => (e.vars.en || []).length > k, ...pickSlots('to' + k, { where: 'bench', prompt: `A chi va la ${k + 1}ª Energia?` }) })),
    { do: (s, db, e, X, log) => { const P = s.players[e.player]; (e.vars.en || []).forEach((i, k) => { const to = X.slot(s, e.vars['to' + k][0]); X.take(P.discard, i); to.energy.push(i); log.push(`${X.nm(s, db, i)} a ${X.top(s, db, to).name}`); }); } }] },
  'Mega Lucario ex|Mega Brave': { steps: [lockNext('lock', { name: 'Mega Brave' })] },
  'Riolu|Accelerating Stab': { steps: [lockNext('lock', { name: 'Accelerating Stab' })] },
  'Mega Excadrill ex|Undermine': { steps: [{ do: (s, db, e, X, log) => { const O = s.players[opp(e)], d = O.deck.splice(0, 2); O.discard.push(...d); log.push(`${O.name} scarta dalla cima del mazzo ${reveal(s, db, X, d) || 'niente'}`); } }] },
  'Mega Excadrill ex|Maximum Drilling': { damage: (s, db, e, X) => 200 + (me(s, e, X).energy.length >= 5 ? 130 : 0) },
  'Pecharunt ex|Irritated Outburst': { damage: (s, db, e) => 60 * (6 - s.players[opp(e)].prizes.length) },
  'Fletchling|Send Back': { steps: [{ id: 'm', ask: (s, db, e, X) => { const o = opp(e), refs = X.refs(s, o).filter(r => r.includes('bench'));
      return refs.length ? { kind: 'slots', player: o, owner: o, options: refs, min: 1, max: 1, prompt: `${s.players[o].name}: quale Pokémon della panchina diventa attivo?` } : null; } }, switchIn('m', 'opp')] },
  // attacks that use another Pokémon's attack: choose the attack (kind 'option': buttons with a name), then use it
  "N's Zoroark ex|Night Joker": { steps: [
    pickSlots('src', { where: 'bench', filter: c => /^N's /.test(c.name), prompt: 'Di quale tuo Pokémon di N in panchina usi un attacco?' }),
    { id: 'atk', ask: (s, db, e, X) => { const ref = (e.vars.src || [])[0]; if (!ref) return null; const c = X.top(s, db, X.slot(s, ref));
      return { kind: 'option', player: e.player, options: c.attacks.filter(a => !COPY.has(a.name)).map(a => a.name), labels: c.attacks.filter(a => !COPY.has(a.name)).map(a => `${a.name}${a.damage ? ' · ' + a.damage : ''}${a.text ? ' — ' + a.text : ''}`), min: 1, max: 1, prompt: `Quale attacco di ${c.name} usi?` }; } },
    { do: (s, db, e, X, log) => { const ref = (e.vars.src || [])[0], name = (e.vars.atk || [])[0]; if (!ref || !name) return; X.useAttackOf(s, db, e, X.top(s, db, X.slot(s, ref)), name, log); } }] },
  'Slowking|Seek Inspiration': { steps: [
    { do: (s, db, e, X, log) => { const P = s.players[e.player], i = P.deck.shift(); if (!i) return log.push('Il mazzo è vuoto: niente da scartare');
      P.discard.push(i); const c = X.card(s, db, i); log.push(`${P.name} scarta dalla cima del mazzo ${c.name}`);
      if (isPokemon(c) && !ruleBox(c) && c.attacks.length) e.vars.src = [i]; else log.push(c.supertype === 'Pokemon' ? 'Ha una Regola: l’attacco non fa nulla' : 'Non è un Pokémon: l’attacco non fa nulla'); } },
    { id: 'atk', ask: (s, db, e, X) => { const i = (e.vars.src || [])[0]; if (!i) return null; const c = X.card(s, db, i);
      return { kind: 'option', player: e.player, options: c.attacks.filter(a => !COPY.has(a.name)).map(a => a.name), labels: c.attacks.filter(a => !COPY.has(a.name)).map(a => `${a.name}${a.damage ? ' · ' + a.damage : ''}${a.text ? ' — ' + a.text : ''}`), min: 1, max: 1, prompt: `Quale attacco di ${c.name} usi?` }; } },
    { do: (s, db, e, X, log) => { const i = (e.vars.src || [])[0], name = (e.vars.atk || [])[0]; if (!i || !name) return; X.useAttackOf(s, db, e, X.card(s, db, i), name, log); } }] },
  "N's Zekrom|Shred": { ignoreEffects: true },
  "N's Zekrom|Rampaging Thunder": { steps: [{ do: (s, db, e, X) => { const sl = me(s, e, X); if (sl) (sl.fx || (sl.fx = {})).noAttackOn = s.turn + 2; } }] },
  'Genesect ex|Protect Charge': { steps: [{ do: (s, db, e, X) => { const sl = me(s, e, X); if (sl) (sl.fx || (sl.fx = {})).reduce = { amount: 30, on: s.turn + 1 }; } }] },
  'Metagross|Meteor Mash': { steps: [lockNext('boost', { name: 'Meteor Mash', amount: 60 })] },
  'Metagross|Luster Blast': { steps: [
    { id: 'en', ask: (s, db, e, X) => { const o = me(s, e, X).energy, n = Math.min(2, o.length); return n ? { kind: 'cards', player: e.player, owner: e.player, zone: 'attached', options: [...o], min: n, max: n, prompt: 'Quali 2 Energie scarta Metagross?' } : null; } },
    { do: (s, db, e, X, log) => { const sl = me(s, e, X), P = s.players[e.player], d = e.vars.en || []; d.forEach(i => { X.take(sl.energy, i); P.discard.push(i); }); log.push(`Metagross scarta ${reveal(s, db, X, d) || 'niente'}`); } }] },
};

Object.assign(ATTACKS, {
  // “+” attacks: more damage when…
  'Enamorus|Love Resonance': { damage: (s, db, e, X, log) => { const types = p => new Set(inPlay(s, p).flatMap(sl => X.top(s, db, sl).types));
    const mine = types(e.player), same = [...types(opp(e))].some(t => mine.has(t)); if (same) log.push('Love Resonance: un tuo Pokémon ha lo stesso tipo di uno dell’avversario, +120'); return same ? 200 : 80; } },
  'Enamorus|Rising Heart': { damage: (s, db, e, X) => { const a = s.players[opp(e)].active; return a && isEx(X.top(s, db, a)) ? 200 : 100; } },
  'Regigigas|Jewel Breaker': { damage: (s, db, e, X) => { const a = s.players[opp(e)].active; return a && X.top(s, db, a).subtypes.includes('Tera') ? 330 : 100; } },
  // not again until it leaves the Active Spot (going to the Bench clears its effects)
  'Gouging Fire ex|Blaze Blitz': { steps: [{ do: (s, db, e, X) => { const sl = me(s, e, X); if (sl) (sl.fx || (sl.fx = {})).lock = { on: 'active', name: 'Blaze Blitz' }; } }] },
  'Paldean Tauros|Spirited Tackle': { damage: (s, db, e, X) => { const a = s.players[opp(e)].active; return a && X.top(s, db, a).subtypes.includes('Stage 1') ? 180 : 90; } },
  'Entei|Flare Fall': { damage: (s, db, e, X, log) => { const n = inPlay(s, e.player).reduce((k, sl) => k + energyCount(s, db, X, sl, 'Fire'), 0); if (n >= 4) log.push(`Flare Fall: ${n} Energie Fuoco in gioco, +90`); return n >= 4 ? 120 : 30; } },
  'Cacnea|Knock Away': coinPlus(10, 10),
  'Cacturne|Punishing Needles': { damage: (s, db, e, X, log) => { const n = inPlay(s, opp(e)).filter(sl => X.top(s, db, sl).abilities.length).length; if (n) log.push(`Punishing Needles: ${n} ${n === 1 ? 'Pokémon' : 'Pokémon'} dell’avversario con Abilità, +${50 * n}`); return 10 + 50 * n; } },
  'Cacturne|Linear Attack': { steps: [pickSlots('t', { side: 'opp', prompt: 'Quale Pokémon dell’avversario colpisci? (30 danni)' }), hitChosen('t', 30)] },
  // all the Honedge, Doublade and Aegislash of the hand are revealed (revealing more never hurts)
  'Doublade|Weaponized Swords': { damage: (s, db, e, X, log) => { const n = s.players[e.player].hand.filter(i => ['Honedge', 'Doublade', 'Aegislash'].includes(X.nm(s, db, i))).length;
    log.push(`Weaponized Swords: ${n} ${n === 1 ? 'carta mostrata' : 'carte mostrate'} dalla mano`); return 60 * n; } },
  'Aegislash|Metal Slash': { steps: [noAttackNext] },
  "Hop's Zacian ex|Insta-Strike": { steps: [{ ...pickSlots('t', { side: 'opp', where: 'bench', prompt: 'Quale Pokémon in panchina dell’avversario colpisci? (30 danni)' }), when: (s, e) => s.players[opp(e)].bench.length }, hitChosen('t', 30)] },
  "Hop's Zacian ex|Brave Slash": { steps: [lockNext('lock', { name: 'Brave Slash' })] },
  'Farigiraf ex|Dirty Beam': { steps: [{ ...pickSlots('t', { side: 'opp', where: 'bench', prompt: 'Quale Pokémon in panchina dell’avversario colpisci? (30 danni)' }), when: (s, e) => s.players[opp(e)].bench.length }, hitChosen('t', 30)] },
  'Girafarig|Dual Headbutt': { steps: [{ ...pickSlots('t', { where: 'bench', prompt: 'Quale tuo Pokémon in panchina prende 10 danni?' }), when: (s, e) => s.players[e.player].bench.length }, hitChosen('t', 10)] },
  'Mega Golurk ex|Goliath\'s Punch': { steps: [{ do: (s, db, e, X, log) => { const sl = me(s, e, X); if (!sl) return; sl.damage += 30; log.push(`${X.top(s, db, sl).name} si fa 30 danni`); } }] },
  'Haunter|Haunt': { steps: [{ do: (s, db, e, X, log) => { const a = s.players[opp(e)].active; if (a) counters(s, db, X, a, 3, log); } }] },
  "Team Rocket's Wobbuffet|Rocket Mirror": { steps: [pickSlots('t', { where: 'bench', filter: (c, sl) => /^Team Rocket's /.test(c.name) && sl.damage > 0, prompt: 'Da quale tuo Pokémon del Team Rocket in panchina sposti i segnalini danno?' }),
    { do: (s, db, e, X, log) => { const ref = (e.vars.t || [])[0], a = s.players[opp(e)].active; if (!ref || !a) return; const sl = X.slot(s, ref), n = sl.damage / 10; sl.damage = 0;
      log.push(`Rocket Mirror: i segnalini di ${X.top(s, db, sl).name} passano all’attivo dell’avversario`); counters(s, db, X, a, n, log); } }] },
  'Flutter Mane|Hex Hurl': { steps: [spread('c', 2, (s, db, e, X) => X.refs(s, opp(e)).filter(r => r.includes('bench')), 'Metti 2 segnalini danno sulla panchina dell’avversario, come vuoi'),
    { do: (s, db, e, X, log) => { (e.vars.c || []).forEach(r => counters(s, db, X, X.slot(s, r), 1, log)); } }] },
  // the Defending Pokémon can't retreat in the opponent's next turn, and takes 100 more damage in your next turn
  'Stunfisk|Pouncing Trap': { steps: [onDefending((fx, s, t, log) => { fx.noRetreatOn = s.turn + 1; fx.moreDmg = { amount: 100, on: s.turn + 2 }; log.push(`${t.name} non può ritirarsi nel prossimo turno e nel tuo prossimo turno prende 100 danni in più`); })] },
  'Dudunsparce ex|Tenacious Tail': { damage: (s, db, e, X) => 60 * X.refs(s, opp(e)).filter(r => X.top(s, db, X.slot(s, r)).subtypes.includes('ex')).length },
  'Dudunsparce ex|Destructive Drill': { ignoreEffects: true },
  'Dunsparce|Dig': { steps: coinShield },
  'Slowpoke|Well-Hidden': { steps: coinShield },
  'Metagross|Bounce Back': { steps: oppSwitches },
  'Bayleef|Push Down': { steps: oppSwitches },
  // "You may discard 3 Metal Energy ... and have this attack do 150 more damage": you discard as many as you can (up to 3),
  // even none, so a Slowking or a Mew ex that copies it with no Metal Energy still does 300 (official ruling)
  'Metagross|Metallic Hammer': { manual: true, steps: [
    { id: 'd', ask: (s, db, e, X) => { const n = Math.min(3, metalOn(s, db, e, X).length);
      return { kind: 'option', player: e.player, options: ['si', 'no'], labels: ['Sì', 'No'], min: 1, max: 1,
        prompt: n ? `Scarti ${n === 1 ? 'l’Energia Metallo' : `${n} Energie Metallo`} per fare 150 danni in più?` : 'Fai 150 danni in più? (non ci sono Energie Metallo da scartare)' }; } },
    { do: (s, db, e, X, log) => { const sl = me(s, e, X), P = s.players[e.player];
      let n = 150; if (yes(e, 'd')) { const d = metalOn(s, db, e, X).slice(0, 3); d.forEach(i => { X.take(sl.energy, i); P.discard.push(i); }); if (d.length) log.push(`${X.top(s, db, sl).name} scarta ${reveal(s, db, X, d)}`); n = 300; }
      X.hit(s, db, e, s.players[opp(e)].active, n, log); } }] },
  'Mew ex|Teleportation Burst': { steps: [pickSlots('m', { where: 'bench', min: 0, prompt: 'Puoi scambiare Mew ex con un Pokémon della panchina' }), switchIn('m')] },
  'Bloodmoon Ursaluna ex|Blood Moon': { steps: [noAttackNext] },
  'Iron Leaves ex|Prism Edge': { steps: [noAttackNext] },
  'Iron Thorns ex|Volt Cyclone': { steps: energyToBench() },
  'Wellspring Mask Ogerpon ex|Sob': { steps: [onDefending((fx, s, t, log) => { fx.noRetreatOn = s.turn + 1; log.push(`Nel prossimo turno ${t.name} non può ritirarsi`); })] },
  'Wellspring Mask Ogerpon ex|Torrential Pump': { steps: [
    { id: 'en', ask: (s, db, e, X) => { const o = me(s, e, X).energy; return o.length >= 3 && s.players[opp(e)].bench.length ? { kind: 'cards', player: e.player, owner: e.player, zone: 'attached', options: [...o], min: 0, max: 3, prompt: 'Puoi rimescolare 3 Energie nel mazzo per fare 120 danni a un Pokémon in panchina' } : null; },
      check: picks => picks.length && picks.length !== 3 ? 'Scegli 3 Energie, oppure nessuna' : null },
    { when: (s, e) => (e.vars.en || []).length === 3, ...pickSlots('t', { side: 'opp', where: 'bench', prompt: 'Quale Pokémon in panchina colpisci? (120 danni)' }) },
    { do: (s, db, e, X, log) => { const en = e.vars.en || []; if (en.length !== 3) return; const sl = me(s, e, X), P = s.players[e.player]; en.forEach(i => X.take(sl.energy, i)); P.deck.push(...en); X.shuffle(s, P.deck); log.push(`${reveal(s, db, X, en)} rimescolate nel mazzo`); } },
    hitChosen('t', 120)] },
  "Ethan's Ho-Oh ex|Shining Feathers": { steps: [{ do: (s, db, e, X, log) => X.refs(s, e.player).forEach(r => { const sl = X.slot(s, r); if (sl.damage) X.heal(s, db, sl, 50, log); }) }] },
  'Applin|Tumbling Attack': { damage: (s, db, e, X, log) => { const h = X.coin(s); log.push(`Moneta: ${h ? 'testa, +20' : 'croce'}`); return h ? 30 : 10; } },
  'Dipplin|Do the Wave': { damage: (s, db, e) => 20 * s.players[e.player].bench.length },
  'Chien-Pao|Icicle Loop': { steps: [{ id: 'en', ask: (s, db, e, X) => { const o = me(s, e, X).energy; return o.length ? { kind: 'cards', player: e.player, owner: e.player, zone: 'attached', options: [...o], min: 1, max: 1, prompt: 'Quale Energia torna in mano?' } : null; } },
    { do: (s, db, e, X, log) => { const i = (e.vars.en || [])[0]; if (!i) return; X.take(me(s, e, X).energy, i); s.players[e.player].hand.push(i); log.push(`${X.nm(s, db, i)} torna in mano`); } }] },
  'Raging Bolt ex|Burst Roar': { steps: [{ do: (s, db, e, X, log) => { const P = s.players[e.player], n = P.hand.length; P.discard.push(...P.hand.splice(0)); log.push(`${P.name} scarta la mano (${n})`); } }, drawN(6)] },
  'Raging Bolt ex|Bellowing Thunder': { manual: true, steps: [
    { id: 'en', ask: (s, db, e, X) => { const o = X.refs(s, e.player).flatMap(r => X.slot(s, r).energy).filter(i => X.card(s, db, i).subtypes.includes('Basic'));
      return o.length ? { kind: 'cards', player: e.player, owner: e.player, zone: 'attached', options: o, min: 0, max: o.length, prompt: 'Quante Energie base scarti dai tuoi Pokémon? (70 danni ciascuna)' } : null; } },
    { do: (s, db, e, X, log) => { const P = s.players[e.player], en = e.vars.en || [];
      for (const i of en) for (const r of X.refs(s, e.player)) { const sl = X.slot(s, r); if (sl.energy.includes(i)) { X.take(sl.energy, i); P.discard.push(i); } }
      log.push(`${P.name} scarta ${en.length} Energie base`); X.hit(s, db, e, s.players[opp(e)].active, 70 * en.length, log); } }] },
  'Koraidon ex|Orichalcum Fang': { damage: (s, db, e, X, log) => { const k = s.players[e.player].koAttackOn === s.turn - 1; if (k) log.push('Un tuo Pokémon è andato KO per i danni di un attacco nel turno scorso: +120'); return k ? 170 : 50; } },
  'Koraidon ex|Impact Blow': { steps: [lockNext('lock', { name: 'Impact Blow' })] },
  'Annihilape|Impact Blow': { steps: [lockNext('lock', { name: 'Impact Blow' })] },
  'Passimian|Coordinated Throwing': { damage: (s, db, e, X) => 20 * X.refs(s, e.player).filter(r => isBasic(X.top(s, db, X.slot(s, r)))).length },
  'Chikorita|Growl': { steps: [onDefending((fx, s, t, log) => { fx.weak = { on: s.turn + 1, amount: 20 }; log.push(`Nel prossimo turno gli attacchi di ${t.name} fanno 20 danni in meno`); })] },
  'Mega Froslass ex|Resentful Refrain': { damage: (s, db, e) => 50 * s.players[opp(e)].hand.length },
  'Mega Froslass ex|Absolute Snow': { steps: [{ do: (s, db, e, X, log) => { const a = s.players[opp(e)].active; if (a) X.setCond(s, db, a, 'asleep', log, true); } }] },
  'Solrock|Cosmic Beam': { noWR: true, damage: (s, db, e, X, log) => { const ok = s.players[e.player].bench.some(b => X.top(s, db, b).name === 'Lunatone'); if (!ok) log.push('Lunatone non è in panchina: l’attacco non fa nulla'); return ok ? 70 : 0; } },
  'Slowpoke|Dangle Tail': { steps: [pickCards('get', { zone: 'discard', filter: isPokemon, min: 1, max: 1, prompt: 'Quale Pokémon prendi dagli scarti?' }), toHand('get', 'discard')] },
  'Kyurem|Trifrost': { steps: [allEnergy('discard'),
    { id: 't', ask: (s, db, e, X) => { const o = X.refs(s, opp(e)); return o.length ? { kind: 'slots', player: e.player, owner: opp(e), options: o, min: Math.min(3, o.length), max: 3, prompt: 'Scegli 3 Pokémon dell’avversario (110 danni a ciascuno)' } : null; } },
    { do: (s, db, e, X, log) => (e.vars.t || []).map(r => X.slot(s, r)).forEach(sl => X.hit(s, db, e, sl, 110, log)) }] },
  'Zeraora|Thunder Raid': { steps: [allEnergy('discard'), pickSlots('t', { side: 'opp', where: 'bench', filter: c => c.subtypes.includes('ex'), prompt: 'Quale Pokémon ex in panchina colpisci? (210 danni)' }), hitChosen('t', 210)] },
  'Annihilape|Ghostly Blow': { steps: [pickSlots('t', { side: 'opp', where: 'bench', prompt: 'Su quale Pokémon in panchina metti 5 segnalini?' }),
    { do: (s, db, e, X, log) => { const r = (e.vars.t || [])[0]; if (r) counters(s, db, X, X.slot(s, r), 5, log); } }] },
  'Hydrapple ex|Syrup Storm': { damage: (s, db, e, X) => 30 + 30 * inPlay(s, e.player).reduce((n, sl) => n + energyCount(s, db, X, sl, 'Grass'), 0) },
  'Celebi|Traverse Time': { steps: [...search('get', c => (c.supertype === 'Pokemon' && c.types.includes('Grass')) || (c.supertype === 'Trainer' && c.subtypes.includes('Stadium')), 3, 'Cerca fino a 3 tra Pokémon Erba e Stadi'), shuffleDeck()] },
  'Hariyama|Wild Press': { steps: [{ do: (s, db, e, X, log) => { const sl = me(s, e, X); sl.damage += 70; log.push(`${X.top(s, db, sl).name} si fa anche 70 danni`); } }] },
  'Mega Skarmory ex|Sonic Ripper': { steps: [allEnergy('deck'), pickSlots('t', { side: 'opp', prompt: 'Quale Pokémon dell’avversario colpisci? (220 danni)' }), hitChosen('t', 220)] },
  'Drilbur|Call for Family': callForFamily,
  'Toxel|Call for Family': callForFamily,
  'Yveltal|Clutch': { steps: [onDefending((fx, s, t, log) => { fx.noRetreatOn = s.turn + 1; log.push(`Nel prossimo turno ${t.name} non può ritirarsi`); })] },
  'Dhelmise|Bind Down': { steps: [onDefending((fx, s, t, log) => { fx.noRetreatOn = s.turn + 1; log.push(`Nel prossimo turno ${t.name} non può ritirarsi`); })] },
  'Poltchageist|Furtive Drop': { steps: [{ do: (s, db, e, X, log) => { const a = s.players[opp(e)].active; if (a) counters(s, db, X, a, 1, log); } }] },
  'Mega Starmie ex|Jetting Blow': { steps: [pickSlots('t', { side: 'opp', where: 'bench', prompt: 'Quale Pokémon in panchina colpisci? (50 danni)' }), hitChosen('t', 50)] },
  'Mega Starmie ex|Nebula Beam': { noWR: true, ignoreEffects: true },
  "Team Rocket's Articuno|Dark Frost": { damage: (s, db, e, X) => 60 + (me(s, e, X).energy.some(i => X.nm(s, db, i) === "Team Rocket's Energy") ? 60 : 0) },
  "Team Rocket's Mimikyu|Gemstone Mimicry": { steps: [
    { id: 'atk', ask: (s, db, e, X) => { const a = s.players[opp(e)].active, c = a && X.top(s, db, a); if (!c || !c.subtypes.includes('Tera')) return null;
      const l = c.attacks.filter(x => !COPY.has(x.name)); return l.length ? { kind: 'option', player: e.player, options: l.map(x => x.name), labels: l.map(x => `${x.name}${x.damage ? ' · ' + x.damage : ''}${x.text ? ' — ' + x.text : ''}`), min: 1, max: 1, prompt: `Quale attacco di ${c.name} usi?` } : null; } },
    { do: (s, db, e, X, log) => { const n = (e.vars.atk || [])[0]; if (!n) return log.push('Il Pokémon attivo dell’avversario non è un Pokémon Tera: l’attacco non fa nulla'); X.useAttackOf(s, db, e, X.top(s, db, s.players[opp(e)].active), n, log); } }] },
  'Banette|Puppet Pull': anyCard,
  'Greninja ex|Shinobi Blade': anyCard,
  'Azurill|Bouncy-Bounce Charge': { steps: [pickCards('en', { zone: 'deck', filter: c => c.supertype === 'Energy', max: 1, prompt: 'Cerca un’Energia da assegnare a un Pokémon in panchina' }),
    { when: (s, e) => (e.vars.en || []).length && s.players[e.player].bench.length, ...pickSlots('to', { where: 'bench', prompt: 'A quale Pokémon in panchina?' }) },
    { do: (s, db, e, X, log) => { const i = (e.vars.en || [])[0], r = (e.vars.to || [])[0]; if (!i || !r) return; const sl = X.slot(s, r); X.take(s.players[e.player].deck, i); sl.energy.push(i); log.push(`${X.nm(s, db, i)} a ${X.top(s, db, sl).name}`); } }, shuffleDeck()] },
  'Riolu|Quick Attack': coinPlus(10, 20),
  'Goldeen|Whirlpool': { steps: [coin('h'),
    { when: (s, e) => e.vars.h, id: 'en', ask: (s, db, e, X) => { const a = s.players[opp(e)].active; return a && a.energy.length && !X.shielded(s, db, a) ? { kind: 'cards', player: e.player, owner: opp(e), zone: 'attached', options: [...a.energy], min: 1, max: 1, prompt: 'Quale Energia scarti dal Pokémon attivo avversario?' } : null; } },
    { do: (s, db, e, X, log) => { const i = (e.vars.en || [])[0]; if (!i) return; const O = s.players[opp(e)]; X.take(O.active.energy, i); O.discard.push(i); log.push(`${X.nm(s, db, i)} viene scartata`); } }] },
  'Seaking|Rapid Draw': drawOne(2),
  'Dwebble|Ascension': { steps: [pickCards('evo', { zone: 'deck', filter: (c, s, db, e) => c.evolvesFrom === 'Dwebble', max: 1, prompt: 'Cerca un Pokémon che si evolve da Dwebble' }),
    { do: (s, db, e, X, log) => { const i = (e.vars.evo || [])[0]; if (!i) return; const sl = me(s, e, X); X.take(s.players[e.player].deck, i); sl.cards.push(i); sl.evolvedTurn = s.turn; X.clearFx(sl); log.push(`Dwebble si evolve in ${X.nm(s, db, i)}`); } }, shuffleDeck()] },
  'Crustle|Superb Scissors': { ignoreEffects: true },
  'Sinistcha|Matcha Spin': { steps: [{ do: (s, db, e, X, log) => { const n = sneakers(s, db, e, X); if (n < 6) return log.push(`Negli scarti ci sono ${n} Pokémon con Hide 'n' Sneak (ne servono 6): l’attacco non fa nulla`);
    X.refs(s, opp(e)).forEach(r => counters(s, db, X, X.slot(s, r), 4, log)); } }] },
  'Sinistcha|Cursed Drop': { steps: [spread('c', 4, (s, db, e, X) => X.refs(s, opp(e)), 'Distribuisci 4 segnalini danno sui Pokémon dell’avversario'),
    { do: (s, db, e, X, log) => { const cnt = {}; (e.vars.c || []).forEach(r => cnt[r] = (cnt[r] || 0) + 1); Object.entries(cnt).forEach(([r, n]) => counters(s, db, X, X.slot(s, r), n, log)); } }] },
  'Dhelmise|Vengeful Anchor': { damage: (s, db, e, X, log) => { const ok = sneakers(s, db, e, X) >= 4; if (ok) log.push("4 o più Pokémon con Hide 'n' Sneak negli scarti: +140"); return ok ? 170 : 30; } },
  'Mega Lopunny ex|Gale Thrust': { damage: (s, db, e, X, log) => { const ok = me(s, e, X).cameOn === s.turn; if (ok) log.push('È passato dalla panchina al posto attivo in questo turno: +170'); return ok ? 230 : 60; } },
  'Mega Lopunny ex|Spiky Hopper': { ignoreEffects: true },
  'Froakie|Collect': drawOne(1),
  'Torchic|Collect': drawOne(1),
  'Rellor|Collect': drawOne(1),
  'Frogadier|Summoning Jutsu': { steps: [...search('get', isPokemon, 3, 'Cerca fino a 3 Pokémon'), shuffleDeck()] },
  'Greninja ex|Mirage Barrage': { steps: [
    { id: 'en', ask: (s, db, e, X) => { const o = me(s, e, X).energy, n = Math.min(2, o.length); return n ? { kind: 'cards', player: e.player, owner: e.player, zone: 'attached', options: [...o], min: n, max: n, prompt: 'Quali 2 Energie scarta Greninja ex?' } : null; } },
    { do: (s, db, e, X, log) => { const sl = me(s, e, X), P = s.players[e.player], d = e.vars.en || []; d.forEach(i => { X.take(sl.energy, i); P.discard.push(i); }); log.push(`Greninja ex scarta ${reveal(s, db, X, d) || 'niente'}`); } },
    { id: 't', ask: (s, db, e, X) => { const o = X.refs(s, opp(e)); return o.length ? { kind: 'slots', player: e.player, owner: opp(e), options: o, min: Math.min(2, o.length), max: 2, prompt: 'Scegli 2 Pokémon dell’avversario (120 danni a ciascuno)' } : null; } },
    { do: (s, db, e, X, log) => (e.vars.t || []).map(r => X.slot(s, r)).forEach(sl => X.hit(s, db, e, sl, 120, log)) }] },
  'Moltres|Fighting Wings': { damage: (s, db, e, X) => { const a = s.players[opp(e)].active; return a && X.top(s, db, a).subtypes.includes('ex') ? 110 : 20; } },
  "Team Rocket's Murkrow|Deceit": { steps: [...search('get', c => c.supertype === 'Trainer' && c.subtypes.includes('Supporter'), 1, 'Cerca una carta Aiuto'), shuffleDeck()] },
  "Team Rocket's Murkrow|Torment": { steps: [
    { id: 'a', ask: (s, db, e, X) => { const a = s.players[opp(e)].active; if (!a || X.shielded(s, db, a)) return null; const c = X.top(s, db, a);
      return c.attacks.length ? { kind: 'option', player: e.player, options: c.attacks.map(x => x.name), labels: c.attacks.map(x => x.name), min: 1, max: 1, prompt: `Quale attacco di ${c.name} non potrà usare nel prossimo turno?` } : null; } },
    { do: (s, db, e, X, log) => { const n = (e.vars.a || [])[0], a = s.players[opp(e)].active; if (!n || !a) return; (a.fx || (a.fx = {})).lock = { name: n, on: s.turn + 1 }; log.push(`Nel prossimo turno ${X.top(s, db, a).name} non può usare ${n}`); } }] },
  "Team Rocket's Honchkrow|Rocket Feathers": { manual: true, steps: [
    pickCards('d', { zone: 'hand', filter: c => c.supertype === 'Trainer' && c.subtypes.includes('Supporter') && /Team Rocket/.test(c.name), max: 60, prompt: 'Quanti Aiuti del Team Rocket scarti dalla mano? (60 danni ciascuno)' }),
    { do: (s, db, e, X, log) => { const P = s.players[e.player], d = e.vars.d || []; d.forEach(i => { X.take(P.hand, i); P.discard.push(i); }); log.push(`${P.name} scarta ${d.length} Aiuti del Team Rocket`); X.hit(s, db, e, s.players[opp(e)].active, 60 * d.length, log); } }] },
  "Team Rocket's Porygon|Hacking": { steps: [
    pickCards('m', { zone: 'hand', min: 1, max: 1, prompt: 'Scarta una carta dalla mano' }),
    { do: (s, db, e, X, log) => { const i = (e.vars.m || [])[0]; if (!i) return; const P = s.players[e.player]; X.take(P.hand, i); P.discard.push(i); log.push(`${P.name} scarta ${X.nm(s, db, i)}`); } },
    { id: 'o', ask: (s, db, e) => { const o = opp(e), O = s.players[o]; return (e.vars.m || []).length && O.hand.length ? { kind: 'cards', player: o, owner: o, zone: 'hand', options: [...O.hand], min: 1, max: 1, prompt: `${O.name}: scarta una carta dalla mano` } : null; } },
    { do: (s, db, e, X, log) => { const i = (e.vars.o || [])[0]; if (!i) return; const O = s.players[opp(e)]; X.take(O.hand, i); O.discard.push(i); log.push(`${O.name} scarta ${X.nm(s, db, i)}`); } }] },
  "Team Rocket's Porygon2|R Command": { damage: (s, db, e, X) => 20 * s.players[e.player].discard.filter(i => { const c = X.card(s, db, i); return c.supertype === 'Trainer' && c.subtypes.includes('Supporter') && /Team Rocket/.test(c.name); }).length },
  'Rellor|Slight Intrusion': { steps: [{ do: (s, db, e, X, log) => { const sl = me(s, e, X); sl.damage += 10; log.push(`${X.top(s, db, sl).name} si fa anche 10 danni`); } }] },
  'Rabsca|Psychic': { damage: (s, db, e) => { const a = s.players[opp(e)].active; return 10 + 30 * (a ? a.energy.length : 0); } },
  'Buneary|Charm': { steps: [onDefending((fx, s, t, log) => { fx.weak = { on: s.turn + 1, amount: 20 }; log.push(`Nel prossimo turno gli attacchi di ${t.name} fanno 20 danni in meno`); })] },
  'Applin|Find a Friend': searchAll(isPokemon, 1, 'Cerca un Pokémon'),
  'Combusken|Double Kick': coinsX(2, 40),
  'Blaziken ex|Smolder-sault': { steps: [noAttackNext] },
  'Chi-Yu|Allure': drawOne(2),
  'Chi-Yu|Ground Melter': { damage: (s, db, e, X, log) => { if (s.stadium) log.push('C’è uno Stadio in gioco: +60'); return s.stadium ? 120 : 60; }, steps: [{ do: (s, db, e, X, log) => X.discardStadium(s, db, log) }] },
  "Cynthia's Gible|Rock Hurl": { noRes: true },
  "Cynthia's Garchomp ex|Corkscrew Dive": { steps: [yesNo('y', 'Peschi fino ad avere 6 carte in mano?'), { when: (s, e) => yes(e, 'y'), ...drawUntil(6) }] },
  "Cynthia's Garchomp ex|Draconic Buster": { steps: [allEnergy('discard')] },
  "Cynthia's Spiritomb|Raging Curse": { noWeak: true, damage: (s, db, e, X) => 10 * s.players[e.player].bench.filter(b => /^Cynthia's /.test(X.top(s, db, b).name)).reduce((n, b) => n + counterCount(b), 0) },
  'Carvanha|Reckless Charge': { steps: [selfDmg(10)] },
  'Mega Sharpedo ex|Greedy Fang': drawOne(2),
  'Mega Sharpedo ex|Hungry Jaws': { damage: (s, db, e, X) => me(s, e, X).damage ? 270 : 120 },
  'Mega Golisopod ex|Finishing Blow': { damage: (s, db, e) => (oppActive(s, e) || {}).damage ? 220 : 60 },
  'Mega Golisopod ex|Quadruple Hold': noRetreatDefending,
  "Ethan's Cyndaquil|Ember": { steps: discardOwn(1) },
  "Ethan's Typhlosion|Buddy Blast": { damage: (s, db, e, X) => 40 + 60 * s.players[e.player].discard.filter(i => X.nm(s, db, i) === "Ethan's Adventure").length },
  'Pikipek|Double Stab': coinsX(2, 10),
  'Trumbeak|Fly': { damage: coinOrNothing(30), steps: [{ when: (s, e) => e.vars.h, ...shieldNext('shieldOn', 'è protetto da danni ed effetti degli attacchi') }] },
  'Toucannon|Feather Rondo': { damage: s => 60 + 20 * (s.players[0].bench.length + s.players[1].bench.length) },
  'Mega Meganium ex|Giant Bouquet': { damage: (s, db, e, X) => 70 + 50 * X.energyOfType(s, db, me(s, e, X), 'Grass') },
  'Bulbasaur|Bind Down': noRetreatDefending,
  'Mega Venusaur ex|Jungle Dump': { steps: [healSelf(30)] },
  "Genesect|Bug's Cannon": hitOne((s, db, e, X) => 20 * X.energyOfType(s, db, me(s, e, X), 'Grass')),
  'Teal Mask Ogerpon|Mountain Stroll': searchAll(isBasicEnergy, 2, 'Cerca fino a 2 Energie base'),
  'Teal Mask Ogerpon|Ogre Comeback': { damage: (s, db, e) => 20 + 20 * s.players[opp(e)].bench.length },
  'Weedle|Surprise Attack': { damage: coinOrNothing(30) },
  'Beedrill ex|Rumbling Bees': { damage: (s, db, e, X) => 110 * inPlay(s, e.player).filter(sl => /^Beedrill( ex)?$/.test(X.top(s, db, sl).name)).length },
  "Marnie's Impidimp|Filch": drawOne(1),
  "Marnie's Grimmsnarl ex|Shadow Bullet": { steps: [{ ...pickSlots('t', { side: 'opp', where: 'bench', prompt: 'Quale Pokémon in panchina colpisci? (30 danni)' }), when: (s, e) => s.players[opp(e)].bench.length }, hitChosen('t', 30)] },
  "Team Rocket's Tarountula|Take Down": { steps: [selfDmg(10)] },
  "Team Rocket's Spidops|Rocket Rush": { damage: (s, db, e, X) => 30 * inPlay(s, e.player).filter(sl => /^Team Rocket's /.test(X.top(s, db, sl).name)).length },
  "Team Rocket's Mewtwo ex|Erasure Ball": { manual: true, steps: [
    { id: 'd', ask: (s, db, e, X) => { const o = s.players[e.player].bench.flatMap(b => b.energy); return o.length ? { kind: 'cards', player: e.player, owner: e.player, zone: 'attached', options: o, min: 0, max: 2, prompt: 'Puoi scartare fino a 2 Energie dai Pokémon in panchina (+60 ciascuna)' } : null; } },
    { do: (s, db, e, X, log) => { const d = e.vars.d || []; d.forEach(i => { const h = holding(s, X, i); X.take(h.list, i); s.players[e.player].discard.push(i); }); if (d.length) log.push(`Scarta ${reveal(s, db, X, d)}: +${60 * d.length}`);
      X.hit(s, db, e, oppActive(s, e), 160 + 60 * d.length, log); } }] },
  'Greninja ex|Stealthy Slash': hitOne((s, db, e, X, sl) => 30 * counterCount(sl), 'Quale Pokémon dell’avversario colpisci? (30 danni per segnalino)'),
  'Mega Greninja ex|Ninja Spinner': { manual: true, steps: [
    { id: 'w', ask: (s, db, e, X) => { const o = me(s, e, X).energy.filter(i => X.provides(s, db, i, me(s, e, X), 'Water')); return o.length ? { kind: 'cards', player: e.player, owner: e.player, zone: 'attached', options: o, min: 0, max: 1, prompt: 'Puoi rimettere in mano un’Energia Acqua per fare 80 danni in più' } : null; } },
    { do: (s, db, e, X, log) => { const i = (e.vars.w || [])[0]; if (i) { X.take(me(s, e, X).energy, i); s.players[e.player].hand.push(i); log.push(`${X.nm(s, db, i)} torna in mano: +80`); } X.hit(s, db, e, oppActive(s, e), i ? 200 : 120, log); } }] },
  'Igglybuff|Bouncy Circle': { damage: (s, db, e, X) => 30 * s.players[e.player].bench.filter(b => X.top(s, db, b).hp === 30).length },
  'Tyrogue|Pow-Pow Punching': { damage: (s, db, e, X, log) => { const h = heads(s, X); log.push(`Monete fino a croce: ${h} ${h === 1 ? 'testa' : 'teste'}`); return 10 + 30 * h; } },
  "Ethan's Pichu|Zapping Draw": drawOne(1),
  'Glalie|Damage Beat': { damage: (s, db, e) => 20 * counterCount(oppActive(s, e)) },
  'Glalie|Crazy Headbutt': { steps: discardOwn(1) },
  'Tynamo|Hold Still': { steps: [healSelf(10)] },
  'Mega Eelektross ex|Split Bomb': { manual: true, steps: [
    { id: 't', ask: (s, db, e, X) => { const o = X.refs(s, opp(e)); return o.length ? { kind: 'slots', player: e.player, owner: opp(e), options: o, min: Math.min(2, o.length), max: 2, prompt: 'Scegli 2 Pokémon dell’avversario (60 danni a ciascuno)' } : null; } },
    { do: (s, db, e, X, log) => (e.vars.t || []).map(r => X.slot(s, r)).forEach(sl => X.hit(s, db, e, sl, 60, log)) }] },
  'Mega Eelektross ex|Disaster Shock': { steps: [
    { id: 'd', ask: (s, db, e, X) => { const o = me(s, e, X).energy.filter(i => X.provides(s, db, i, me(s, e, X), 'Lightning')); return o.length >= 2 ? { kind: 'cards', player: e.player, owner: e.player, zone: 'attached', options: o, min: 0, max: 2, prompt: 'Puoi scartare 2 Energie Lampo per paralizzare il Pokémon attivo dell’avversario (scegline 2 o nessuna)' } : null; },
      check: picks => picks.length === 1 ? 'Scegli 2 Energie Lampo, oppure nessuna' : null },
    { do: (s, db, e, X, log) => { const d = e.vars.d || []; if (d.length < 2) return; const sl = me(s, e, X); d.forEach(i => { X.take(sl.energy, i); s.players[e.player].discard.push(i); }); log.push(`Scarta ${reveal(s, db, X, d)}`);
      const a = oppActive(s, e); if (a) X.setCond(s, db, a, 'paralyzed', log, true); } }] },
  'Electrike|Thunder Jolt': { steps: [selfDmg(10)] },
  'Electrike|Collect': drawOne(1),
  'Mega Manectric ex|Flash Ray': { steps: [shieldNext('shieldBasicOn', 'non subisce danni dagli attacchi dei Pokémon Base')] },
  'Mega Manectric ex|Riotous Blasting': { manual: true, steps: [yesNo('y', 'Scarti tutte le Energie di questo Pokémon per fare 130 danni in più?'),
    { do: (s, db, e, X, log) => { if (yes(e, 'y')) allEnergy('discard').do(s, db, e, X, log); X.hit(s, db, e, oppActive(s, e), yes(e, 'y') ? 330 : 200, log); } }] },
  'Manectric|Flashing Barrier': { steps: [shieldNext('shieldEvoOn', 'non subisce danni dagli attacchi dei Pokémon Evoluzione')] },
  'Manectric|Sonic Edge': { ignoreEffects: true },
  "Iono's Wattrel|Quick Attack": coinPlus(10, 20),
  'Arboliva ex|Oil Salvo': { manual: true, noWR: true, steps: [spread('t', 6, (s, db, e, X) => X.refs(s, opp(e)), 'Scegli 6 volte un Pokémon dell’avversario (20 danni ogni volta)'),
    { do: (s, db, e, X, log) => (e.vars.t || []).forEach(r => { const sl = X.slot(s, r); if (X.ownerOf(s, sl) != null) X.hit(s, db, e, sl, 20, log); }) }] },
  'Arboliva ex|Aroma Shot': { steps: [{ do: (s, db, e, X, log) => { const sl = me(s, e, X); sl.cond = { rot: '', poisoned: false, burned: false, paralyzedOn: 0 }; log.push(`${X.top(s, db, sl).name} guarisce dalle condizioni speciali`); } }] },
  'Buneary|Run Around': { steps: switchSelf() },
  'Bronzor|Mirror Attack': { damage: (s, db, e, X) => { const a = oppActive(s, e); return a && X.top(s, db, a).types.includes('Psychic') ? 40 : 10; } },
  'Bronzong|Evolution Jammer': { steps: [oppFlagNext('noEvolveOn', 'non può evolvere i Pokémon dalla mano')] },
  'Frillish|Oceanic Gloom': { steps: [oppFlagNext('noItemsOn', 'non può giocare carte Strumento dalla mano')] },
  'Inkay|Procurement': searchAll(c => c.supertype === 'Trainer' && c.subtypes.includes('Item'), 1, 'Cerca una carta Strumento'),
  'Mega Malamar ex|Psychic Marionette': { damage: (s, db, e) => 70 * s.players[opp(e)].bench.length },
  'Mega Malamar ex|Eerie Wave': { steps: [condOnDefending('confused')] },
  'Mega Charizard Y ex|Explosion Y': { manual: true, steps: [...discardOwn(3), pickSlots('t', { side: 'opp', prompt: 'Quale Pokémon dell’avversario colpisci? (280 danni)' }), hitChosen('t', 280)] },
  'Mega Charizard X ex|Inferno X': { manual: true, steps: [
    { id: 'd', ask: (s, db, e, X) => { const o = inPlay(s, e.player).flatMap(sl => sl.energy.filter(i => X.provides(s, db, i, sl, 'Fire'))); return o.length ? { kind: 'cards', player: e.player, owner: e.player, zone: 'attached', options: o, min: 0, max: o.length, prompt: 'Quante Energie Fuoco scarti dai tuoi Pokémon? (90 danni ciascuna)' } : null; } },
    { do: (s, db, e, X, log) => { const d = e.vars.d || []; d.forEach(i => { const h = holding(s, X, i); X.take(h.list, i); s.players[e.player].discard.push(i); }); log.push(`Scarta ${d.length} Energie Fuoco`); X.hit(s, db, e, oppActive(s, e), 90 * d.length, log); } }] },
  'Ho-Oh|Flames of Revival': { steps: [
    { id: 'b', ask: (s, db, e, X) => { const room = X.benchMax(s, db, e.player) - s.players[e.player].bench.length; return room > 0 ? { kind: 'cards', player: e.player, owner: e.player, zone: 'discard', options: s.players[e.player].discard.filter(i => isBasic(X.card(s, db, i))), min: 0, max: Math.min(3, room), prompt: 'Fino a 3 Pokémon Base dagli scarti in panchina' } : null; } },
    { do: (s, db, e, X, log) => { const P = s.players[e.player], b = e.vars.b || []; b.forEach(i => { X.take(P.discard, i); X.bench(s, db, e.player, i, log); }); if (b.length) log.push(`${reveal(s, db, X, b)} dagli scarti in panchina`); } }] },
  'Ho-Oh|Bright Wing': { steps: discardOwn(1, 'Fire') },
  'Bouffalant|Boundless Power': { steps: [noAttackNext] },
  'Bouffalant|Ready to Ram': { steps: [{ do: (s, db, e, X, log) => { const sl = me(s, e, X); (sl.fx || (sl.fx = {})).ramOn = s.turn + 1; log.push('Nel prossimo turno chi danneggia questo Pokémon con un attacco riceve 6 segnalini danno'); } }] },
  'Bouffalant|Smashing Headbutt': { steps: discardOwn(2) },
  'Joltik|Jolting Charge': { steps: [
    pickCards('g', { zone: 'deck', filter: basicEnergyOf('Grass'), max: 2, prompt: 'Fino a 2 Energie Erba base' }),
    pickCards('l', { zone: 'deck', filter: basicEnergyOf('Lightning'), max: 2, prompt: 'Fino a 2 Energie Lampo base' }),
    { do: (s, db, e) => { e.vars.en = [...(e.vars.g || []), ...(e.vars.l || [])]; } },
    ...attachAnyWay('en', 'deck', () => true, 'Assegna le Energie ai tuoi Pokémon'), shuffleDeck()] },
  'Galvantula|Shocking Web': { damage: (s, db, e, X) => X.energyOfType(s, db, me(s, e, X), 'Lightning') ? 130 : 50 },
  'Binacle|Double Draw': drawOne(2),
  'Bloodmoon Ursaluna|Mad Bite': { damage: (s, db, e) => 100 + 30 * counterCount(oppActive(s, e)) },
  'Charcadet|Gather Strength': searchAll(isBasicEnergy, 2, 'Cerca fino a 2 Energie base'),
  'Ceruledge ex|Abyssal Flames': { damage: (s, db, e, X) => 30 + 20 * s.players[e.player].discard.filter(i => X.card(s, db, i).supertype === 'Energy').length },
  'Ceruledge ex|Raging Amethyst': { steps: [allEnergy('discard')] },
  'Armarouge|Flame Legion': { damage: (s, db, e, X) => 40 + 40 * s.players[e.player].bench.filter(b => X.energyOfType(s, db, b, 'Fire')).length },
  'Chi-Yu|Whirling Envy': { noWeak: true, damage: (s, db, e, X) => me(s, e, X).damage >= 20 ? 110 : 20 },
  "Team Rocket's Sneasel|Strike the Sleeper": { manual: true, steps: [{ ...pickSlots('t', { side: 'opp', where: 'bench', prompt: 'Quale Pokémon in panchina colpisci? (20 danni per segnalino)' }), when: (s, e) => s.players[opp(e)].bench.length },
    { do: (s, db, e, X, log) => { const r = (e.vars.t || [])[0]; if (r) X.hit(s, db, e, X.slot(s, r), 20 * counterCount(X.slot(s, r)), log); } }] },
  'Pecharunt|Poison Chain': { steps: [condOnDefending('poisoned'), ...noRetreatDefending.steps] },
  'Mega Absol ex|Terminal Period': { steps: [{ do: (s, db, e, X, log) => { const a = oppActive(s, e); if (!a) return; if (X.shielded(s, db, a)) return log.push(`${X.top(s, db, a).name} è protetto dagli effetti degli attacchi`);
    if (a.damage === 60) knockOut(s, db, X, a, log); else log.push(`${X.top(s, db, a).name} non ha esattamente 6 segnalini danno: niente`); } }] },
  'Mega Absol ex|Claw of Darkness': { steps: [
    { do: (s, db, e, X, log) => { const O = s.players[opp(e)]; log.push(`${O.name} mostra la mano: ${reveal(s, db, X, O.hand) || 'vuota'}`); } },
    pickCards('d', { zone: 'hand', who: 'opp', min: 1, max: 1, prompt: 'Quale carta della mano dell’avversario scarti?' }),
    { do: (s, db, e, X, log) => { const O = s.players[opp(e)], i = (e.vars.d || [])[0]; if (!i) return; X.take(O.hand, i); O.discard.push(i); log.push(`${O.name} scarta ${X.nm(s, db, i)}`); } }] },
  'Brute Bonnet|Poison Spray': { steps: [condOnDefending('poisoned')] },
  'Brute Bonnet|Relentless Punches': { damage: (s, db, e) => 50 + 50 * counterCount(oppActive(s, e)) },
  'Mega Latias ex|Strafe': { steps: switchSelf(0) },
  'Mega Latias ex|Illusory Impulse': { steps: [allEnergy('discard')] },
  'Jirachi ex|Wish Granter': { steps: [drawUntil(7)] },
  'Jirachi ex|Swift': { noWR: true, ignoreEffects: true },
  'Iron Crown ex|Twin Shotels': { ...hitTwo(50, 'Scegli 2 Pokémon dell’avversario (50 danni a ciascuno)'), noWR: true, ignoreEffects: true },
  'Unown|Mysterious Signal': { extraPrize: true },
  'Mega Darkrai ex|Dusk Raid': { damage: (s, db, e) => s.players[e.player].bench.some(b => b.damage) ? 220 : 110 },
  'Mega Darkrai ex|Abyss Eye': { steps: [{ do: (s, db, e, X, log) => { const a = oppActive(s, e); if (!a) return; if (X.shielded(s, db, a)) return log.push(`${X.top(s, db, a).name} è protetto dagli effetti degli attacchi`);
    if (hasCond(a)) knockOut(s, db, X, a, log); else log.push(`${X.top(s, db, a).name} non ha condizioni speciali: niente`); } }] },
  'Okidogi ex|Poisonous Musculature': { steps: [pickCards('en', { zone: 'deck', filter: basicEnergyOf('Darkness'), max: 2, prompt: 'Fino a 2 Energie Oscurità base per Okidogi ex' }),
    { do: (s, db, e, X, log) => { const sl = me(s, e, X), en = e.vars.en || []; en.forEach(i => { X.take(s.players[e.player].deck, i); sl.energy.push(i); }); if (!en.length) return;
      log.push(`${reveal(s, db, X, en)} a Okidogi ex`); X.setCond(s, db, sl, 'poisoned', log); } }, shuffleDeck()] },
  'Okidogi ex|Chain-Crazed': { damage: (s, db, e, X) => me(s, e, X).cond.poisoned ? 260 : 130 },
  'Volcanion ex|Scorching Cyclone': { steps: energyToBench() },
  'Mega Audino ex|Kaleidowaltz': { steps: [
    { do: (s, db, e, X, log) => { let h = 0; for (let k = 0; k < 3; k++) h += X.coin(s) ? 1 : 0; e.vars.h = h; log.push(`3 monete: ${h} ${h === 1 ? 'testa' : 'teste'}`); } },
    { id: 'en', when: (s, e) => e.vars.h, ask: (s, db, e, X) => pickCards('en', { zone: 'deck', filter: isBasicEnergy, max: 2 * e.vars.h, prompt: `Fino a ${2 * e.vars.h} Energie base da assegnare` }).ask(s, db, e, X) },
    ...attachAnyWay('en', 'deck', () => true, 'Assegna le Energie ai tuoi Pokémon'), shuffleDeck()] },
  'Mega Audino ex|Ear Force': { damage: (s, db, e) => 20 + 80 * ((oppActive(s, e) || { energy: [] }).energy.length) },
  'Cornerstone Mask Ogerpon ex|Demolish': { noWR: true, ignoreEffects: true },
  "Hop's Phantump|Splashing Dodge": { steps: coinShield },
  "Hop's Trevenant|Horrifying Revenge": { damage: (s, db, e) => s.players[e.player].koHopOn === s.turn - 1 ? 130 : 30 },
  "Hop's Trevenant|Corner": noRetreatDefending,
  "Hop's Snorlax|Dynamic Press": { steps: [selfDmg(80)] },
  "Hop's Cramorant|Fickle Spitting": { damage: (s, db, e, X, log) => { const n = s.players[opp(e)].prizes.length, ok = n === 3 || n === 4; if (!ok) log.push(`L’avversario ha ${n} premi (non 3 o 4): l’attacco non fa nulla`); return ok ? 120 : 0; } },
  'Minccino|Take Down': { steps: [selfDmg(10)] },
  'Cinccino ex|Energized Slap': { damage: (s, db, e, X) => 40 * me(s, e, X).energy.length },
  'Gengar ex|Chaotic Pain': { steps: [pickSlots('t', { side: 'opp', prompt: 'Su quale Pokémon dell’avversario metti 13 segnalini danno?' }),
    { do: (s, db, e, X, log) => { const r = (e.vars.t || [])[0]; if (r) counters(s, db, X, X.slot(s, r), 13, log); } }] },
  'Mega Gengar ex|Void Gale': { steps: energyToBench() },
  'Cinderace|Turbo Flare': { steps: [{ ...pickCards('en', { zone: 'deck', filter: isBasicEnergy, max: 3, prompt: 'Fino a 3 Energie base per i Pokémon in panchina' }), when: (s, e) => s.players[e.player].bench.length },
    ...attachAnyWay('en', 'deck', (c, sl, s, e) => s.players[e.player].active !== sl, 'Assegna le Energie ai Pokémon in panchina'), shuffleDeck()] },
  'Lampent|Spreading Light': { steps: [...toBench('get', c => c.name === 'Lampent', 3, 'Fino a 3 Lampent da mettere in panchina'), shuffleDeck()] },
  'Mega Chandelure ex|Phantom Maze': { damage: (s, db, e, X) => { const a = oppActive(s, e); return 130 + 50 * (a ? X.retreatCost(s, db, a) : 0); } },
  'Chandelure|Mind Ruler': { damage: (s, db, e) => 30 * s.players[opp(e)].hand.length },
  'Elgyem|Slight Shift': { steps: [
    { id: 'en', ask: (s, db, e, X) => { const o = X.refs(s, opp(e)); return o.length > 1 ? { kind: 'cards', player: e.player, owner: opp(e), zone: 'attached', options: o.flatMap(r => X.slot(s, r).energy), min: 1, max: 1, prompt: 'Quale Energia dell’avversario sposti?' } : null; } },
    { id: 'to', when: (s, e) => (e.vars.en || []).length, ask: (s, db, e, X) => { const from = holding(s, X, e.vars.en[0]).sl; return { kind: 'slots', player: e.player, owner: opp(e), options: X.refs(s, opp(e)).filter(r => X.slot(s, r) !== from), min: 1, max: 1, prompt: 'Su quale altro suo Pokémon?' }; } },
    { do: (s, db, e, X, log) => { const i = (e.vars.en || [])[0]; if (!i) return; const h = holding(s, X, i), to = X.slot(s, e.vars.to[0]); X.take(h.list, i); to.energy.push(i); log.push(`${X.nm(s, db, i)} passa da ${X.top(s, db, h.sl).name} a ${X.top(s, db, to).name}`); } }] },
  'Comfey|Flower Shower': { steps: [drawN(3), drawN(3, 'opp')] },
  'Comfey|Play Rough': coinPlus(20, 20),
  'Beldum|Iron Tackle': { steps: [selfDmg(10)] },
  'Duraludon|Duralubeam': { steps: discardOwn(2) },
  'Archaludon ex|Metal Defender': { steps: [{ do: (s, db, e, X, log) => { const sl = me(s, e, X); (sl.fx || (sl.fx = {})).noWeakOn = s.turn + 1; log.push(`Nel prossimo turno dell’avversario ${X.top(s, db, sl).name} non ha Debolezza`); } }] },
  'Heatran|Steel Burst': { damage: (s, db, e, X, log) => { const sl = me(s, e, X), m = sl.energy.filter(i => X.provides(s, db, i, sl, 'Metal'));
    m.forEach(i => { X.take(sl.energy, i); s.players[e.player].discard.push(i); }); log.push(`Heatran scarta ${m.length} Energie Metallo`); return 50 * m.length; } },
  'Deino|Stomp Off': { steps: [millOpp(1)] },
  'Zweilous|Stomp Off': { steps: [millOpp(2)] },
  'Hydreigon ex|Crashing Headbutt': { steps: [millOpp(3)] },
  'Hydreigon ex|Obsidian': { steps: [
    { id: 't', ask: (s, db, e, X) => { const o = X.refs(s, opp(e)).filter(r => r.includes('bench')); return o.length ? { kind: 'slots', player: e.player, owner: opp(e), options: o, min: Math.min(2, o.length), max: 2, prompt: 'Scegli 2 Pokémon in panchina (130 danni a ciascuno)' } : null; } },
    { do: (s, db, e, X, log) => (e.vars.t || []).map(r => X.slot(s, r)).forEach(sl => X.hit(s, db, e, sl, 130, log)) }] },
  'Pikachu ex|Topaz Bolt': { steps: discardOwn(3) },
  'Mega Abomasnow ex|Hammer-lanche': { damage: (s, db, e, X, log) => { const P = s.players[e.player], d = P.deck.splice(0, 6); P.discard.push(...d);
    const n = d.filter(i => basicEnergyOf('Water')(X.card(s, db, i))).length; log.push(`Scarta dal mazzo ${reveal(s, db, X, d)}: ${n} Energie Acqua base`); return 100 * n; } },
  'Mega Abomasnow ex|Frost Barrier': { steps: [reduceNext(30)] },
  'Kyogre|Riptide': { damage: (s, db, e, X) => 20 * s.players[e.player].discard.filter(i => basicEnergyOf('Water')(X.card(s, db, i))).length,
    steps: [{ do: (s, db, e, X, log) => { const P = s.players[e.player], w = P.discard.filter(i => basicEnergyOf('Water')(X.card(s, db, i))); w.forEach(i => { X.take(P.discard, i); P.deck.push(i); }); X.shuffle(s, P.deck); log.push(`${w.length} Energie Acqua base rimescolate nel mazzo`); } }] },
  'Kyogre|Swirling Waves': { steps: discardOwn(2) },
  "Iono's Bellibolt ex|Thunderous Bolt": { steps: [noAttackNext] },
  "Iono's Voltorb|Voltaic Chain": { damage: (s, db, e, X) => 20 + 20 * inPlay(s, e.player).filter(sl => /^Iono's /.test(X.top(s, db, sl).name)).reduce((n, sl) => n + X.energyOfType(s, db, sl, 'Lightning'), 0) },
  "Steven's Metang|Metal Slash": { steps: [noAttackNext] },
  'Piplup|Call for Support': searchAll(c => c.supertype === 'Trainer' && c.subtypes.includes('Supporter'), 1, 'Cerca una carta Aiuto'),
  'Empoleon ex|Iron Feathers': { steps: [reduceNext(60)] },
  'Mega Mawile ex|Gobble Down': { damage: (s, db, e) => 80 * (6 - s.players[e.player].prizes.length) },
  'Mega Mawile ex|Huge Bite': { damage: (s, db, e) => (oppActive(s, e) || {}).damage ? 30 : 260 },
  'Dialga|Chrono Burst': { manual: true, steps: [yesNo('y', 'Rimescoli nel mazzo tutte le Energie di Dialga per fare 80 danni in più?'),
    { do: (s, db, e, X, log) => { if (yes(e, 'y')) allEnergy('deck').do(s, db, e, X, log); X.hit(s, db, e, oppActive(s, e), yes(e, 'y') ? 160 : 80, log); } }] },
  'Deoxys|Psy Protection': { steps: [shieldNext('shieldAbOn', 'non subisce danni dagli attacchi dei Pokémon con Abilità')] },
  'Hoothoot|Triple Stab': coinsX(3, 10),
  'Eevee|Reckless Charge': { steps: [selfDmg(10)] },
  'Eevee|Colorful Catch': { steps: [{ ...pickCards('get', { zone: 'deck', filter: isBasicEnergy, max: 3, prompt: 'Fino a 3 Energie base di tipi diversi' }),
      check: (picks, s, db, X) => new Set(picks.map(i => X.nm(s, db, i))).size < picks.length ? 'Le Energie devono essere di tipi diversi' : null }, toHand('get', 'deck'), shuffleDeck()] },
  'Flareon ex|Burning Charge': { steps: [pickCards('en', { zone: 'deck', filter: isBasicEnergy, max: 2, prompt: 'Fino a 2 Energie base da assegnare a un tuo Pokémon' }),
    { ...pickSlots('to', { prompt: 'A quale Pokémon?' }), when: (s, e) => (e.vars.en || []).length },
    { do: (s, db, e, X, log) => { const en = e.vars.en || []; if (!en.length) return; const sl = X.slot(s, e.vars.to[0]); en.forEach(i => { X.take(s.players[e.player].deck, i); sl.energy.push(i); }); log.push(`${reveal(s, db, X, en)} a ${X.top(s, db, sl).name}`); } }, shuffleDeck()] },
  'Flareon ex|Carnelian': { steps: [noAttackNext] },
  'Sylveon ex|Magical Charm': { steps: [onDefending((fx, s, t, log) => { fx.weak = { on: s.turn + 1, amount: 100 }; log.push(`Nel prossimo turno gli attacchi di ${t.name} fanno 100 danni in meno`); })] },
  'Sylveon ex|Angelite': { can: (s, db, p) => s.players[p].angeliteOn === s.turn - 2 ? 'Angelite è stato usato nel tuo turno precedente' : null, steps: [
    { do: (s, db, e) => { s.players[e.player].angeliteOn = s.turn; } },
    { id: 't', ask: (s, db, e, X) => { const o = X.refs(s, opp(e)).filter(r => r.includes('bench')); return o.length ? { kind: 'slots', player: e.player, owner: opp(e), options: o, min: Math.min(2, o.length), max: 2, prompt: 'Scegli 2 Pokémon della panchina avversaria da rimescolare nel suo mazzo' } : null; } },
    { do: (s, db, e, X, log) => { const O = s.players[opp(e)], sls = (e.vars.t || []).map(r => X.slot(s, r));
      sls.forEach(sl => { if (X.shielded(s, db, sl)) return log.push(`${X.top(s, db, sl).name} è protetto dagli effetti degli attacchi`); log.push(`${X.top(s, db, sl).name} e le carte assegnate tornano nel mazzo`); O.deck.push(...sl.cards, ...sl.energy, ...sl.tools); O.bench.splice(O.bench.indexOf(sl), 1); });
      X.shuffle(s, O.deck); } }] },
  'Leafeon ex|Verdant Storm': { damage: (s, db, e) => 60 * inPlay(s, opp(e)).reduce((n, sl) => n + sl.energy.length, 0) },
  'Leafeon ex|Moss Agate': { steps: [{ do: (s, db, e, X, log) => s.players[e.player].bench.forEach(b => { if (b.damage) X.heal(s, db, b, 100, log); }) }] },
  'Numel|Call for Family': callForFamily,
  'Mega Camerupt ex|Roasting Heat': { damage: (s, db, e) => (oppActive(s, e) || { cond: {} }).cond.burned ? 240 : 80 },
  'Mega Camerupt ex|Volcanic Meteor': { steps: discardOwn(2) },
  'Camerupt|Roasting Burn': { damage: (s, db, e, X, log) => { const ok = (oppActive(s, e) || { cond: {} }).cond.burned; if (!ok) log.push('Il Pokémon attivo dell’avversario non è bruciato: l’attacco non fa nulla'); return ok ? 110 : 0; } },
  'Camerupt|Power Stomp': { steps: discardOwn(2) },
  'Tapu Bulu|Wood Hammer': { steps: [selfDmg(30)] },
  'Mega Dragonite ex|Ryuno Glide': { steps: discardOwn(2) },
  'Inkay|Knock Off': { steps: [{ do: (s, db, e, X, log) => { const O = s.players[opp(e)]; if (!O.hand.length) return; const h = [...O.hand]; X.shuffle(s, h); const i = h[0]; X.take(O.hand, i); O.discard.push(i); log.push(`${O.name} scarta a caso ${X.nm(s, db, i)}`); } }] },
  'Mega Zygarde ex|Gaia Wave': { steps: [reduceNext(30)] },
  'Mega Zygarde ex|Nullifying Zero': { manual: true, steps: [{ do: (s, db, e, X, log) => { for (const r of X.refs(s, opp(e))) { const sl = X.slot(s, r), h = X.coin(s);
    log.push(`${X.top(s, db, sl).name} · moneta: ${h ? 'testa' : 'croce'}`); if (h) X.hit(s, db, e, sl, 150, log); } } }] },
  'Mega Zygarde ex|Geobuster': { steps: [allEnergy('discard')] },
  'Fan Rotom|Assault Landing': { damage: (s, db, e, X, log) => { if (!s.stadium) log.push('Non c’è uno Stadio in gioco: l’attacco non fa nulla'); return s.stadium ? 70 : 0; } },
});

// Mega Rayquaza Cap: a Basic Energy from the deck for each of the Pokémon with a Cap (one question for each)
const capped = (s, db, e, X) => X.refs(s, e.player).filter(r => X.slot(s, r).tools.some(i => X.nm(s, db, i) === 'Mega Rayquaza Cap'));
ATTACKS['Mega Rayquaza Cap|Delta Gift'] = { steps: [...Array.from({ length: 9 }, (_, k) => [
  { id: 'en' + k, ask: (s, db, e, X) => { const r = capped(s, db, e, X)[k]; return r ? { kind: 'cards', player: e.player, owner: e.player, zone: 'deck', options: s.players[e.player].deck.filter(i => isBasicEnergy(X.card(s, db, i))), min: 0, max: 1,
    prompt: `Quale Energia base dal mazzo assegni a ${X.top(s, db, X.slot(s, r)).name}${r.includes('bench') ? ' in panchina' : ''}?` } : null; } },
  { do: (s, db, e, X, log) => { const i = (e.vars['en' + k] || [])[0]; if (!i) return; const sl = X.slot(s, capped(s, db, e, X)[k]); X.take(s.players[e.player].deck, i); sl.energy.push(i); log.push(`${X.nm(s, db, i)} a ${X.top(s, db, sl).name}`); } }]).flat(), shuffleDeck()] };
ATTACKS['Gastly|Mysterious Beam'] = ATTACKS['Goldeen|Whirlpool'];   // the same: a coin, heads discards an Energy from the opponent's Active Pokémon

export const AUTO_POKEMON = new Set([...Object.keys(ABILITIES), ...Object.keys(ATTACKS)].map(k => k.split('|')[0]));
