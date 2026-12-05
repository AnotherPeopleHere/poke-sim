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
import { ruleBox, basicEnergyOf, pickCards, pickSlots, reveal, toHand, shuffleDeck, drawN, switchIn } from './effects.js';

const me = (s, e, X) => X.slot(s, e.ref);
// the attacks that copy other attacks cannot copy each other
const COPY = new Set(['Night Joker', 'Seek Inspiration']);
const opp = e => 1 - e.player;
const energyCount = (s, db, X, slot, type) => slot.energy.filter(i => energyProvides(X.card(s, db, i)).includes(type)).length;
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
  slot.damage += n * 10; log.push(`${n} ${n === 1 ? 'segnalino' : 'segnalini'} danno su ${X.top(s, db, slot).name}${who ? ` di ${who}` : ''}`); };
const lockNext = (field, extra = {}) => ({ do: (s, db, e, X) => { const sl = me(s, e, X); if (sl) (sl.fx || (sl.fx = {}))[field] = { on: s.turn + 2, ...extra }; } });

export const ABILITIES = {
  'Latias ex|Skyliner': { passive: true },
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
  'Munkidori|Adrena-Brain': { once: 'self',
    can: (s, db, p, X, ref) => energyCount(s, db, X, X.slot(s, ref), 'Darkness') ? (inPlay(s, p).some(sl => sl.damage) ? null : 'Nessun tuo Pokémon ha segnalini danno') : 'Munkidori deve avere un’Energia Oscurità',
    steps: [pickSlots('from', { filter: (c, sl) => sl.damage > 0, prompt: 'Da quale tuo Pokémon sposti i segnalini?' }),
      pickNumber('n', (s, db, e, X) => Math.min(3, X.slot(s, e.vars.from[0]).damage / 10), 'Quanti segnalini sposti?'),
      pickSlots('to', { side: 'opp', prompt: 'Su quale Pokémon dell’avversario li metti?' }),
      { do: (s, db, e, X, log) => { const n = +e.vars.n[0], from = X.slot(s, e.vars.from[0]), to = X.slot(s, e.vars.to[0]); from.damage -= n * 10; to.damage += n * 10;
        log.push(`${n} segnalini danno passano da ${X.top(s, db, from).name} a ${X.top(s, db, to).name}`); } }] },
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
  'Dusknoir|Cursed Blast': { once: 'self', steps: cursedBlast(13) },
  'Dusclops|Cursed Blast': { once: 'self', steps: cursedBlast(5) },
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

export const AUTO_POKEMON = new Set([...Object.keys(ABILITIES), ...Object.keys(ATTACKS)].map(k => k.split('|')[0]));
