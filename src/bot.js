// The bot: plays one side of the game by itself. Level 1 (rules of thumb) with a little look-ahead on the attacks.
// It never peeks: it decides only with what a real player on its side would know (its own hand, the board, the discard
// piles, the cards an effect lets it look at, the list of its own deck). The engine is used only to ask whether a move
// is allowed; the damage of an attack is estimated on a copy of the game with a DIFFERENT random generator, so it does not
// know in advance how a coin will land.
//
//   botMove(state, db, p, mem) → the next action for player p, or null when it has nothing to do now
// mem is a small object kept between calls (what it already tried in this turn, its plan): pass the same one every time.
import { apply, clone, RuleError, X, attacksOf, attackCost, canAttack, canPay, damageAgainst, hpOf, retreatCost, benchMax } from './engine.js';
import { isPokemon, isBasic, isEvolution, isStage2, isEnergy, isBasicEnergy, isTrainer, trainerKind, prizeValue, energyProvides } from './cards.js';
import { EFFECTS, STADIUM_USES, isEx } from './effects.js';
import { ABILITIES, ATTACKS } from './pokemon.js';
import * as R from './rng.js';
import { planFor } from './plans/index.js';

const other = p => 1 - p;
const card = (s, db, iid) => db.get(s.instances[iid]);
const top = (s, db, slot) => card(s, db, slot.cards[slot.cards.length - 1]);
const refsOf = (s, p) => [...(s.players[p].active ? [`${p}:active`] : []), ...s.players[p].bench.map((_, i) => `${p}:bench:${i}`)];
// '0:active', '1:bench:2' → the slot; the refs are few and always the same: read once
const REF = new Map();
const slotOf = (s, ref) => { let r = REF.get(ref); if (!r) { const [p, z, i] = ref.split(':'); REF.set(ref, r = [+p, z === 'active', +i]); }
  return r[1] ? s.players[r[0]].active : s.players[r[0]].bench[r[2]]; };
const left = (s, db, slot) => Math.max(0, hpOf(s, db, slot) - slot.damage);

// would the engine accept this action now? (the result is not looked at: only yes or no)
function legal(s, db, a) {
  try { apply(s, a, db); return true; } catch (e) { if (e instanceof RuleError) return false; return false; }
}

/* ---------- what the bot knows about cards ---------- */
// the printed damage of an attack (with a rough value for the ones that depend on something)
function printed(c, a) {
  const base = parseInt(a.damage, 10) || 0, fx = ATTACKS[`${a.by || c.name}|${a.name}`];
  if (/×/.test(a.damage)) return base * 4;          // “for each…”: usually several times the printed number (Storm Emerald too)
  if (fx && fx.damage) return Math.max(base, 60);          // “for each…”: usually several times the printed number
  if (/\+/.test(a.damage)) return base + 40;
  if (/Benched N's Pokémon's attacks/i.test(a.text || '')) return 200;   // Night Joker: the attack of a Benched N's Pokémon (N's Zekrom, 250)
  if (/search your deck/i.test(a.text || '')) return base + 50;   // it also finds the cards the bot needs (Talonflame ex, Talon Hunt)
  return base || (a.text ? 10 : 0);
}
const bestPrinted = c => isPokemon(c) ? Math.max(0, ...c.attacks.map(a => printed(c, a))) : 0;
// the cards of its own deck that the bot knows it has (the list of the deck: hand + deck + prizes, not their order)
const ownCards = (s, db, p) => once1(s, 'own' + p, () => { const P = s.players[p]; return [...P.hand, ...P.deck, ...P.prizes].map(i => card(s, db, i)); });
// what a Pokémon in play can become (its evolutions in the deck list)
function futureForms(s, db, p, c) { return once1(s, `ff${p}|${c.name}`, () => futureForms0(s, db, p, c)); }
function futureForms0(s, db, p, c) {
  const all = ownCards(s, db, p), out = [];
  for (const e of all) if (isEvolution(e) && e.evolvesFrom === c.name && !out.some(x => x.name === e.name)) out.push(e);
  for (const e of [...out]) for (const f of all) if (isEvolution(f) && f.evolvesFrom === e.name && !out.some(x => x.name === f.name)) out.push(f);
  return out;
}
// the Energy types of the bot's whole deck (its own list, which it knows): an attack that needs a type it does not play
// will never be used, so no Energy goes to it
function deckTypes(s, db, p) { return once1(s, 'types' + p, () => deckTypes0(s, db, p)); }
function deckTypes0(s, db, p) {
  const P = s.players[p], all = [...P.hand, ...P.deck, ...P.prizes, ...P.discard, ...[P.active, ...P.bench].filter(Boolean).flatMap(sl => sl.energy)];
  const t = new Set(); for (const i of all) { const c = card(s, db, i); if (isEnergy(c)) for (const x of energyProvides(c)) t.add(x); }
  return t;
}
const feasible = (types, cost) => types.has('Any') || cost.every(x => x === 'Colorless' || x === 'Free' || types.has(x));
const bestUsable = (types, c) => isPokemon(c) ? Math.max(0, ...c.attacks.filter(a => feasible(types, a.cost)).map(a => printed(c, a))) : 0;
const potential = (s, db, p, c) => { const T = deckTypes(s, db, p); return Math.max(bestUsable(T, c), ...futureForms(s, db, p, c).map(f => bestUsable(T, f))); };

/* ---------- damage, estimated without knowing the coins ---------- */
// attRef attacks defRef with the attack atk: both are moved to the Active Spot in a copy of the game if needed
function estimate(s, db, p, attRef, defRef, atk, srcName) {
  if (!srcName && COPY_N.has(atk.name)) { const c = copyBest(s, db, p, attRef, defRef); return c ? c.e : { dmg: 0, ko: false, prizes: 0 }; }
  const c = clone(s); c.rng = 0x5eed ^ (s.turn * 7919);   // a different generator: no peeking at the real coins
  const P = c.players[p], O = c.players[other(p)];
  const swap = (Q, ref) => { if (!ref.includes('bench')) return; const i = +ref.split(':')[2], b = Q.bench[i]; Q.bench[i] = Q.active; Q.active = b; if (!Q.bench[i]) Q.bench.splice(i, 1); };
  swap(P, attRef); swap(O, defRef);
  if (!P.active || !O.active) return { dmg: 0, ko: false, prizes: 0 };
  const name = srcName || atk.by || top(c, db, P.active).name, key = `${name}|${atk.name}`, fx = ATTACKS[key];
  let base = parseInt(atk.damage, 10) || 0;
  if (fx && fx.manual) base = 0;
  else if (fx && fx.damage) { try { base = fx.damage(c, db, { kind: 'attack', name: key, player: p, ref: `${p}:active`, card: P.active.cards[P.active.cards.length - 1], i: 0, vars: {} }, X, []); } catch (e) { base = parseInt(atk.damage, 10) || 0; } }
  const flags = fx ? { ignoreEffects: fx.ignoreEffects, noWR: fx.noWR, noWeak: fx.noWeak, noRes: fx.noRes } : {};
  const dmg = base > 0 ? damageAgainst(c, db, P.active, O.active, base, { attack: atk.name, ...flags }).dmg : 0;
  const hp = left(c, db, O.active);
  return { dmg, ko: dmg > 0 && dmg >= hp, prizes: prizeValue(top(c, db, O.active)) + (fx && fx.extraPrize ? 1 : 0), hp };
}
// N's Zoroark ex, Night Joker: the best attack of a Benched N's Pokémon (its Energy is not needed)
const COPY_N = new Set(['Night Joker']);
const SELF_LOCK = /this Pokémon can't (use )?attack/i;
// the value of an attack from its estimate: a knock out first (damage beyond it counts for nothing, so the attack that
// knocks out without a cost wins: Shred over Rampaging Thunder), then the damage; an attack that keeps the attacker from
// attacking next turn pays for it
const atkScore = (e, a) => (e.ko ? 1000 + e.prizes * 200 + Math.min(e.dmg, e.hp ?? e.dmg) : e.dmg) - (SELF_LOCK.test(a.text || '') ? 150 : 0);
function copyBest(s, db, p, attRef, defRef, only = null) {
  let best = null;
  refsOf(s, p).filter(r => r.includes('bench') && r !== attRef && (!only || r === only)).forEach(r => { const c = top(s, db, slotOf(s, r)); if (!/^N's /.test(c.name)) return;
    for (const a of c.attacks) { if (COPY_N.has(a.name)) continue; const e = estimate(s, db, p, attRef, defRef, a, c.name), sc = atkScore(e, a);
      if (!best || sc > best.sc) best = { sc, e, ref: r, atk: a.name }; } });
  return best;
}
// a deck that attacks with Night Joker (N's Zoroark ex): what it knows from its own list (the guide of the deck:
// Zorua first on the Bench, one N's Zekrom as the attack to copy, the Energy on Zoroark, Trade never discards the key pieces)
const copier = c => isPokemon(c) && c.attacks.some(a => COPY_N.has(a.name));
const copySource = c => isPokemon(c) && /^N's /.test(c.name) && !copier(c) && c.attacks.some(a => printed(c, a) >= 150);
// a Pokémon that moves damage counters to the opponent (Munkidori): one of them belongs on the Bench (the guide)
// a Pokémon that switches the Active for free (Pecharunt ex): Zoroark (Retreat 2) comes in every turn without paying
const pivot = c => isPokemon(c) && c.abilities.some(ab => SWITCH_AB.has(ab.name));
// Vivillon, Grand Wing: the opponent draws 4 again. A gift to a hand of 4 cards or fewer, unless Decidueye ex needs exactly 4 (Sniper's Eye)
const gift = (s, db, p, ab) => { if (ab.name !== 'Grand Wing') return false; const n = s.players[other(p)].hand.length;
  return n === 4 || (n < 4 && !(s.players[p].active && top(s, db, s.players[p].active).abilities.some(a => a.name === "Sniper's Eye"))); };
const mover = c => c.abilities.some(ab => (ABILITIES[`${c.name}|${ab.name}`] || {}).movesCounters);
// the archetype plan of this player's deck (plans/), from its own list
const planOf = (s, db, p) => once1(s, 'plan' + p, () => planFor(new Set([...refsOf(s, p).map(r => top(s, db, slotOf(s, r))), ...ownCards(s, db, p)].map(c => c.name))));
const inPlayOf = (s, db, p, f) => refsOf(s, p).filter(r => f(top(s, db, slotOf(s, r)))).length;
/* ---------- plans against the opponent (only from what is public: its Pokémon in play and its discard pile) ---------- */
// with an open list (opts.openList: the bot knows the opponent's archetype, as on day 2 of a tournament) every Pokémon of
// its list, in no order: what a printed list says, never where a card is
const oppSeen = (s, db, p) => { const O = s.players[other(p)];
  const known = MEM_NOW && MEM_NOW.p === p && MEM_NOW.openList ? [...O.hand, ...O.deck, ...O.prizes] : [];
  return [...[O.active, ...O.bench].filter(Boolean).flatMap(sl => sl.cards), ...O.discard, ...(O.lost || []), ...known].map(i => card(s, db, i)).filter(isPokemon); };
// a card of the opponent's deck by name: seen (in play, discard pile) or in their list when the lists are open
const oppHas = (s, db, p, name) => { const O = s.players[other(p)];
  const known = MEM_NOW && MEM_NOW.p === p && MEM_NOW.openList ? [...O.hand, ...O.deck, ...O.prizes] : [];
  return [...O.discard, ...known].some(i => card(s, db, i).name === name); };
// a Pokémon of the opponent that is still growing (Dreepy, Drakloak, Duskull…): knocked out now, its big form never comes
function growing(s, db, p, sl) {
  const t = top(s, db, sl); if (isEx(t) || t.subtypes.includes('Stage 2')) return false;
  const seen = oppSeen(s, db, p);
  if (seen.some(c => c.evolvesFrom === t.name)) return true;
  if (t.subtypes.includes('Stage 1')) return bestPrinted(t) <= 120;
  return isBasic(t) && t.hp <= 80 && [s.players[other(p)].active, ...s.players[other(p)].bench].filter(x => x && top(s, db, x).name === t.name).length >= 2;
}
// what one attack, by name, would do (null: the Pokémon does not have it)
function attackResult(s, db, p, attRef, defRef, name) {
  const sl = slotOf(s, attRef), atk = sl && attacksOf(s, db, sl).find(x => x.name === name);
  return atk ? estimate(s, db, p, attRef, defRef, atk) : null;
}
// the opponent puts damage on the Bench (Dragapult ex, Phantom Dive): small Pokémon ex on the Bench are easy prizes for it
// (Dreepy and Drakloak already say it: Dragapult ex comes next)
const SPREAD_LINE = new Set(['Dreepy', 'Drakloak', 'Dragapult ex']);
const spreadOpp = (s, db, p) => once1(s, 'spread' + p, () => oppSeen(s, db, p).some(c => SPREAD_LINE.has(c.name) || c.attacks.some(a => /Benched Pokémon/i.test(a.text || '') && /damage counters/i.test(a.text || ''))));
const LOCK = /can't play any Item cards/i;
// the best attack this Pokémon could use now against a target (ready = it has the Energy for it)
// the plan of the deck may change what an attack is worth (plans/: attackBonus), e.g. a knock out that is better not taken yet
const planAttack = (s, db, p, attRef, defRef, atk, e) => { const pl = planOf(s, db, p); return (pl && pl.attackBonus && pl.attackBonus(s, db, p, attRef, defRef, atk, e, H)) || 0; };
function bestAttack(s, db, p, attRef, defRef) {
  const sl = slotOf(s, attRef); if (!sl) return null;
  const fx = sl.fx || {};
  if (fx.noAttackOn === s.turn) return null;   // it attacked with Rampaging Thunder, Eon Blade…: not this turn
  let best = null;
  for (const atk of attacksOf(s, db, sl)) {
    if (!canAttack(s, db, sl, atk) || (fx.lock && fx.lock.on === s.turn && fx.lock.name === atk.name)) continue;
    const e = estimate(s, db, p, attRef, defRef, atk);
    const score = atkScore(e, atk) + planAttack(s, db, p, attRef, defRef, atk, e);
    if (!best || score > best.score) best = { atk, score, ...e };
  }
  return best;
}

// how much an Energy (iid) on this Pokémon helps: an attack it makes possible now, or one it brings closer (also of its evolutions)
function energyGain(s, db, p, ref, iid) {
  const sl = slotOf(s, ref), t = top(s, db, sl), en = card(s, db, iid); let sc = 0;
  const pl = planOf(s, db, p), pv = pl && pl.energy ? pl.energy(s, db, p, ref, t, H, iid) : undefined;
  if (typeof pv === 'number') return pv;
  const lead = pv && pv.bonus || 0;
  const forms = [[t, 1, true], ...futureForms(s, db, p, t).map(f => [f, 0.7, false])], T = deckTypes(s, db, p);
  for (const ab of t.abilities) { const m = /if this Pokémon has any (\w+) Energy attached/i.exec(ab.text || '');
    if (m && energyProvides(en).includes(m[1]) && !sl.energy.some(i => energyProvides(card(s, db, i)).includes(m[1])))
      sc = Math.max(sc, 70 + (refsOf(s, p).some(r => slotOf(s, r).damage) ? 60 : 0)); }
  for (const [f, w, now] of forms) for (const atk of (now ? attacksOf(s, db, sl) : f.attacks)) {
    if (!feasible(T, atk.cost)) continue;
    const cost = now ? attackCost(s, db, sl, atk) : atk.cost, d = printed(f, atk), have = sl.energy.filter(i => i !== iid);
    const before = canPay(s, db, have, cost, sl), after = canPay(s, db, [...have, iid], cost, sl);
    if (!before && after) sc = Math.max(sc, d * w * (ref.includes('active') ? 1.5 : 1) + 20);
    // closer to an attack: better on the Pokémon that already has Energy (one attacker at a time) and on the Active
    else if (!after && cost.length > have.length && (cost.includes(energyProvides(en)[0]) || cost.includes('Colorless'))) sc = Math.max(sc, d * w * 0.3 + 1 + have.length * 15 + (ref.includes('active') ? 15 : 0));
  }
  return sc ? sc + lead : 0;
}
// how useful a Pokémon in play is to the bot (to take Energy away from the least useful one)
const slotValue = (s, db, p, ref) => { const sl = slotOf(s, ref); return potential(s, db, p, top(s, db, sl)) + (ref.includes('active') ? 20 : 0) + sl.energy.length * 10; };
const holderOf = (s, iid) => { for (const p of [0, 1]) for (const r of refsOf(s, p)) if (slotOf(s, r).energy.includes(iid) || slotOf(s, r).tools.includes(iid)) return r; return null; };

// a Pokémon with an Ability that puts it onto the Bench from the hand (Talonflame ex: with a Colorless Mega Pokémon ex in play or in the deck)
const fromHandBench = (s, db, p, c) => c.abilities.some(ab => (ABILITIES[`${c.name}|${ab.name}`] || {}).trigger === 'fromHand')
  && once1(s, 'cmega' + p, () => [...refsOf(s, p).map(r => top(s, db, slotOf(s, r))), ...ownCards(s, db, p)].some(m => isPokemon(m) && m.types.includes('Colorless') && m.subtypes.includes('MEGA')));
// facts about a position that do not change while the bot thinks about it, worked out once per position
const MEMO = new WeakMap();
function once1(s, key, f) { let m = MEMO.get(s); if (!m) MEMO.set(s, m = {}); return key in m ? m[key] : (m[key] = f()); }
/* ---------- how much the bot wants a card (for searches, discards, picks) ---------- */
function want(s, db, p, iid) {
  const c = card(s, db, iid), P = s.players[p], mine = refsOf(s, p).map(r => top(s, db, slotOf(s, r)));
  if (!c) return 0;
  const pl = planOf(s, db, p), pw = pl && pl.want ? pl.want(s, db, p, c, H, iid) : undefined;
  if (pw !== undefined) return pw;
  if (isPokemon(c)) {
    // a thin board loses to one knock out: Basics first while there are few Pokémon in play
    if (isBasic(c) || fromHandBench(s, db, p, c)) return (P.bench.length >= benchMax(s, db, p) ? 2 : P.bench.length < 2 ? 9.5 : P.bench.length < 3 ? 7 : 6) + potential(s, db, p, c) / 150 + (mine.some(m => m.name === c.name) ? -1.5 : 0);
    if (mine.some(m => m.name === c.evolvesFrom)) return 8 + bestPrinted(c) / 150;
    const inHand = P.hand.map(i => card(s, db, i));
    if (inHand.some(h => h.name === c.evolvesFrom)) return 5;
    if (isStage2(c) && inHand.some(h => h.name === 'Rare Candy') && mine.some(m => (db.byName(c.evolvesFrom) || {}).evolvesFrom === m.name)) return 8;
    // its Pokémon is not in play yet but is in the deck (N's Zoroark ex before N's Zorua): the attacker of the deck, kept
    if (ownCards(s, db, p).some(o => o.name === c.evolvesFrom)) return 4 + bestPrinted(c) / 100;
    return 3;
  }
  if (isEnergy(c)) {
    const t = energyProvides(c)[0];
    const needed = mine.concat(mine.flatMap(m => futureForms(s, db, p, m))).some(m => m.attacks.some(a => a.cost.includes(t)));
    return isBasicEnergy(c) ? (needed ? 6 : 3) : 4.5;
  }
  // a switch while the Active cannot attack and cannot pay its retreat (Mega Kangaskhan ex stuck for four turns: a log of the group)
  if (SWITCH.has(c.name) && trainerKind(c) === 'Item' && P.active && !attacksOf(s, db, P.active).some(x => canAttack(s, db, P.active, x)) && retreatCost(s, db, P.active) > P.active.energy.length && P.bench.length) return 7.5;
  if (isTrainer(c)) { const k = trainerKind(c); return k === 'Supporter' ? 6 : k === 'Item' ? 5 : k === 'Pokémon Tool' ? 3.5 : 3; }
  return 1;
}
const ownerOfCard = (s, iid) => { for (const p of [0, 1]) { const P = s.players[p]; if ([...P.hand, ...P.deck, ...P.discard, ...P.prizes, ...P.lost].includes(iid) || [P.active, ...P.bench].some(sl => sl && (sl.cards.includes(iid) || sl.energy.includes(iid) || sl.tools.includes(iid)))) return p; } return null; };

// a deck whose Pokémon attach Energy from the discard pile (Abilities or attacks): discarding basic Energy helps it
function fromDiscard(s, db, p) {
  const P = s.players[p], all = [...P.hand, ...P.deck, ...P.prizes, ...P.discard, ...[P.active, ...P.bench].filter(Boolean).flatMap(sl => sl.cards)];
  return all.some(i => { const c = card(s, db, i); return isPokemon(c) && [...c.abilities, ...c.attacks].some(x => /discard pile/i.test(x.text || '') && /Energy/.test(x.text || '') && /attach/i.test(x.text || '')); });
}

// a search of its own deck for a Supporter or a Stadium shows all of them (those searches take any Supporter, any
// Stadium): a Supporter or Stadium of its list that is not shown, nor in the hand, the discard pile or in play, is in the
// prizes. What a player sees and remembers; kept in mem.prized while the card stays out of sight
const BROAD = new Set(['Supporter', 'Stadium']);
const visibleNames = (s, db, p) => { const P = s.players[p]; return new Set([...P.hand, ...P.discard, ...[P.active, ...P.bench].filter(Boolean).flatMap(sl => [...sl.cards, ...sl.tools])].map(i => card(s, db, i).name)); };
function notePrized(s, db, p, q, mem) {
  if (!mem || q.kind !== 'cards' || q.zone !== 'deck' || q.owner !== p) return;
  mem.deckSeen = true;   // a search shows the whole deck: from then on the player knows what is left in it (and so in the prizes)
  if (!q.options.length) return;
  const shown = q.options.map(i => card(s, db, i)), kinds = new Set(shown.map(c => trainerKind(c)).filter(k => BROAD.has(k)));
  if (!kinds.size) return;
  const seen = visibleNames(s, db, p); shown.forEach(c => seen.add(c.name));
  const pr = new Set(mem.prized || []);
  for (const c of ownCards(s, db, p)) if (kinds.has(trainerKind(c)) && !seen.has(c.name)) pr.add(c.name);   // ownCards: its list (deck and prizes together)
  mem.prized = [...pr];
}
/* ---------- answering a choice of a card effect ---------- */
const LOSE = /scart|in fondo|in cima al mazzo|rimett|rimescol|Lost/i;
function choose(s, db, p, mem) {
  const q = s.pending, P = s.players[p];
  notePrized(s, db, p, q, mem);
  const tryPicks = picks => legal(s, db, { type: 'choose', picks }) ? { type: 'choose', picks } : null;
  if (q.kind === 'option') {
    const opts = q.options;
    // Backtrack Badge: flip again only when most of the coins were tails
    if (/^Backtrack Badge/.test(q.prompt || '') && s.bt) return tryPicks([s.bt.heads * 2 < s.bt.flips ? 'si' : 'no']);
    if (opts.includes('si')) return tryPicks(['si']) || tryPicks(['no']);
    if (opts.includes('boost')) return tryPicks(['boost']) || tryPicks([opts[0]]);
    // the attack of another Pokémon (Night Joker): the one that does the most against the Active
    const cm = /^Quale attacco di (.+) usi\?$/.exec(q.prompt || ''), act = P.active ? `${p}:active` : null, oa = s.players[other(p)].active ? `${other(p)}:active` : null;
    if (cm && act && oa) { const c = db.byName(cm[1]);
      if (c) { const sc = n => { const a = c.attacks.find(x => x.name === n); if (!a) return -1; const e = estimate(s, db, p, act, oa, a, c.name); return atkScore(e, a); };
        for (const o of [...opts].sort((a, b) => sc(b) - sc(a))) { const r = tryPicks([o]); if (r) return r; } } }
    // the names of attacks: the one that does the most damage
    const src = s.effect ? card(s, db, s.effect.card) : null;
    const dmgOf = n => { for (const c of [src, ...refsOf(s, 0).concat(refsOf(s, 1)).map(r => top(s, db, slotOf(s, r)))]) { const a = c && c.attacks.find(x => x.name === n); if (a) return parseInt(a.damage, 10) || 0; } return 0; };
    const sorted = [...opts].sort((a, b) => dmgOf(b) - dmgOf(a));
    for (const o of sorted) { const r = tryPicks([o]); if (r) return r; }
    return null;
  }
  if (q.kind === 'number') { for (const o of [...q.options].sort((a, b) => +b - +a)) { const r = tryPicks([o]); if (r) return r; } return null; }
  if (q.kind === 'spread') {
    // damage counters (or Energy) to share: knock out what can be knocked out, the rest on the most valuable target
    const opp = q.options.filter(r => +r[0] !== p), picks = [];
    if (opp.length) {
      // a Pokémon is worth at most the prizes still missing: with one left, the counters go on the one closest to a knock out and not
      // on a Pokémon ex far from it (a log of the group, 1/1: six on Fezandipiti ex instead of Patrat, 70 HP, the win of next turn)
      const need1 = Math.max(1, P.prizes.length);
      const t = opp.map(r => ({ r, hp: left(s, db, slotOf(s, r)), v: Math.min(need1, prizeValue(top(s, db, slotOf(s, r)))) })).sort((a, b) => a.hp - b.hp || b.v - a.v);
      const unit = 10; let n = q.total;
      for (const x of t) { const need = Math.ceil(x.hp / unit); if (need <= n) { for (let k = 0; k < need; k++) picks.push(x.r); n -= need; } }
      const rest = t.slice().sort((a, b) => b.v - a.v || a.hp - b.hp)[0];
      while (picks.length < q.total) picks.push(rest.r);
    } else { const best = rankOwn(s, db, p, q.options, q.prompt, mem)[0]; while (picks.length < q.total) picks.push(best); }
    return tryPicks(picks) || tryPicks(Array(q.total).fill(q.options[0]));
  }
  if (q.kind === 'slots' && /usi un attacco/i.test(q.prompt || '') && P.active && s.players[other(p)].active) {
    const sc = r => { const b = copyBest(s, db, p, `${p}:active`, `${other(p)}:active`, r); return b ? b.sc : -1; };
    for (const r of [...q.options].sort((a, b) => sc(b) - sc(a))) { const x = tryPicks([r]); if (x) return x; }
  }
  if (q.kind === 'slots' && q.owner !== p && /segnalini|li metti/i.test(q.prompt || '') && s.effect && s.effect.vars.n) {
    const n10 = +s.effect.vars.n[0] * 10, my = P.active ? `${p}:active` : null;
    const sc = r => { const sl = slotOf(s, r), t = top(s, db, sl), hp = left(s, db, sl), pv = prizeValue(t);
      if (hp <= n10) return 3000 + pv * 300 + (growing(s, db, p, sl) ? 150 : 0);   // knocked out by the counters alone
      const b = my && !s.attacked ? bestAttack(s, db, p, my, r) : null;
      if (r.includes('active') && b && !b.ko && b.dmg >= hp - n10) return 2000 + pv * 300;   // the attack of this turn now knocks it out
      return pv * 60 + (growing(s, db, p, sl) ? 80 : 0) + (r.includes('active') ? 40 : 0) - hp / 10; };
    for (const r of [...q.options].sort((a, b) => sc(b) - sc(a))) { const x = tryPicks([r]); if (x) return x; }
  }
  // Area Zero Underdepths ended: the Benched Pokémon it can do without (worth little, damaged, giving more prizes; a second
  // copy of something already in play before a single one)
  if (q.kind === 'slots' && s.effect && s.effect.kind === 'rule') {
    const left0 = [...q.options], out = [], name = r => top(s, db, slotOf(s, r)).name, line = r => potential(s, db, p, top(s, db, slotOf(s, r)));
    const keep = r => { const sl = slotOf(s, r), t = top(s, db, sl), copies = left0.filter(x => name(x) === t.name).length;
      return line(r) + sl.energy.length * 40 + (t.abilities.some(a => !(ABILITIES[`${t.name}|${a.name}`] || {}).trigger) ? 30 : 0) - sl.damage / 3 - (prizeValue(t) - 1) * 15 - (copies - 1) * 12; };
    while (out.length < q.min) { const r = left0.sort((a, b) => keep(a) - keep(b))[0]; out.push(r); left0.splice(left0.indexOf(r), 1); }
    return tryPicks(out);
  }
  if (q.kind === 'slots') {
    const opp = q.owner !== p;
    const ranked = opp ? rankOpp(s, db, p, q.options, mem) : rankOwn(s, db, p, q.options, q.prompt, mem);
    // “you may switch your Active”: only if the new one does better than the one there now
    if (!opp && q.min === 0 && /attivo|scambi/i.test(q.prompt || '') && s.players[p].active && s.players[other(p)].active) {
      const oa = `${other(p)}:active`, now = bestAttack(s, db, p, `${p}:active`, oa), nb = bestAttack(s, db, p, ranked[0], oa);
      if (!nb || (now && nb.score <= now.score + 20)) return tryPicks([]) || tryPicks(ranked.slice(0, 1)); }
    const n = Math.max(q.min, opp || LOSE.test(q.prompt || '') ? q.max : Math.min(q.max, Math.max(1, q.min)));
    for (let k = Math.min(n, ranked.length); k >= q.min; k--) { const r = tryPicks(ranked.slice(0, k)); if (r) return r; }
    return tryPicks(q.options.slice(0, q.min));
  }
  // cards
  const lose = LOSE.test(q.prompt || '') && !/dagli scarti/i.test(q.prompt || '') && !['deck', 'discard'].includes(q.zone);
  const boost = /danni|\+\d/i.test(q.prompt || '');
  // Energy (or Tools) on its own Pokémon, to move or to discard: from the least useful Pokémon
  const attachedOwn = i => { const h = holderOf(s, i); return h && +h[0] === p ? h : null; };
  const cheap = lose && /scart/i.test(q.prompt || '') && fromDiscard(s, db, p);   // Energy it gets back from the discard pile anyway
  const util = i => { const h = attachedOwn(i); if (h) return -slotValue(s, db, p, h) / 100;
    const own = ownerOfCard(s, i) === p, v = want(s, db, own ? p : other(p), i) - (own && cheap && isBasicEnergy(card(s, db, i)) ? 5 : 0); return (own ? 1 : -1) * (lose && !boost ? -1 : 1) * v; };
  // a search of the deck never takes a copy of the card that is searching (Team Rocket's Petrel took a Petrel: a log of the group)
  const self = q.zone === 'deck' && s.effect && s.instances[s.effect.card] ? card(s, db, s.effect.card).name : null;
  const U = new Map(q.options.map(i => [i, util(i) - (self && card(s, db, i).name === self ? 4 : 0)]));   // once per option (the sort would ask many times)
  const ranked = [...q.options].sort((a, b) => U.get(b) - U.get(a));
  const good = ranked.filter(i => U.get(i) > 0).length;
  const n = boost ? q.max : Math.min(q.max, Math.max(q.min, good));   // what is worth taking (own cards to keep, the opponent's to remove), at least the minimum
  for (let k = n; k >= q.min; k--) { const r = tryPicks(ranked.slice(0, k)); if (r) return r; }
  for (let k = q.min; k <= q.max; k++) { const r = tryPicks(ranked.slice(0, k)); if (r) return r; }
  // a check that wants a particular combination (different types…): try a few
  for (let a = 0; a < ranked.length; a++) for (let b = a + 1; b < ranked.length; b++) { const r = tryPicks([ranked[a], ranked[b]].slice(0, Math.max(q.min, 1))); if (r) return r; }
  return null;
}
// own Pokémon for an effect: the one that should be Active, get Energy, be healed…
function rankOwn(s, db, p, refs, prompt = '', mem = null) {
  const O = s.players[other(p)], oa = O.active ? `${other(p)}:active` : null, plan = /attivo|attiva/i.test(prompt) && mem && mem.plan && mem.plan.active;
  const to = /sposti/i.test(prompt) && mem && mem.plan && mem.plan.energyTo;
  const score = r => { if (r === plan || r === to) return 1e6; const sl = slotOf(s, r), t = top(s, db, sl);
    // the new Active also asks the plan of the deck (plans/: activeBonus), as a retreat does
    if (/attivo|attiva/i.test(prompt)) { const b = oa ? bestAttack(s, db, p, r, oa) : null, pl = planOf(s, db, p), pb = (pl && pl.activeBonus && pl.activeBonus(s, db, p, r, H)) || 0;
      return (b ? b.score + 100 : 0) + potential(s, db, p, t) / 4 + left(s, db, sl) / 50 - retreatCost(s, db, sl) * 5 + pb; }
    if (/cur|PS|segnalini/i.test(prompt)) return sl.damage + potential(s, db, p, t) / 10;
    if (/Energi|sposti|assegn|^A quale|^Su quale/i.test(prompt) && s.pending && s.effect) {   // an Energy that moves here: where it helps the most
      // the Energy may be chosen after the Pokémon (N's PP Up: first where, then which one from the discard pile): a basic one of the discard
      const en = Object.values(s.effect.vars).flat().find(x => typeof x === 'string' && s.instances[x] && isEnergy(card(s, db, x)))
        || (/^A quale/i.test(prompt) ? s.players[p].discard.find(i => isBasicEnergy(card(s, db, i))) : undefined);
      if (en) return energyGain(s, db, p, r, en) + potential(s, db, p, t) / 20; }
    return potential(s, db, p, t) + (r.includes('active') ? 15 : 0) + sl.energy.length * 5; };
  return [...refs].sort((a, b) => score(b) - score(a));
}
// the opponent's Pokémon to target: what the bot can knock out, the most prize cards, the most damaged
function rankOpp(s, db, p, refs, mem) {
  const my = s.players[p].active ? `${p}:active` : null, plan = mem && mem.plan && mem.plan.gust;
  const score = r => { if (r === plan) return 1e6; const sl = slotOf(s, r), t = top(s, db, sl), b = my ? bestAttack(s, db, p, my, r) : null;
    return (b && b.ko ? 1000 + b.prizes * 200 + (growing(s, db, p, sl) ? 150 : 0) : 0) + (growing(s, db, p, sl) ? 40 : 0) + prizeValue(t) * 60 + (potential(s, db, other(p), t) / 3) + sl.energy.length * 15 - left(s, db, sl) / 5; };
  return [...refs].sort((a, b) => score(b) - score(a));
}

/* ---------- setup ---------- */
function setup(s, db, p, mem) {
  const P = s.players[p];
  if (!mem.firstChosen && !s.firstChosen && s.coinWinner === p) { mem.firstChosen = true;
    // the plan of its deck may want to go first against the opponent's archetype (open list); otherwise second
    const pl = mem.openList && planOf(s, db, p), first = !!(pl && pl.goFirst && pl.goFirst(s, db, p, H));
    const a = { type: 'chooseFirst', player: first ? p : other(p) }; if (legal(s, db, a)) return a; }   // the winner of the coin flip goes second (Supporter and attack in the first turn)
  const extra = Math.max(0, s.players[other(p)].mulligans - P.mulligans) - P.drawnExtra;
  if (extra > 0) return { type: 'mulliganDraw', player: p, n: extra };
  const basics = P.hand.filter(i => isBasic(card(s, db, i)) || card(s, db, i).abilities.some(x => x.name === 'Explosiveness'));
  if (!P.active) {
    // the starter: something that can retreat easily and is not the main attacker (it would be the first one hit)
    const sc = i => { const c = card(s, db, i); return -(c.retreat || 0) * 10 - potential(s, db, p, c) / 5 - (prizeValue(c) - 1) * 40 + (c.abilities.length ? 5 : 0) + c.abilities.reduce((n, ab) => { const fx = ABILITIES[`${c.name}|${ab.name}`] || {}; return n + (fx.active ? 80 : fx.trigger === 'benchFromHand' ? -30 : 0); }, 0) + (c.attacks.some(a => a.cost.length <= 1 && printed(c, a) > 0) ? 10 : 0); };
    // going second with a hand that sets up: the item lock first (turn 2 of the opponent without Poffin, Ultra Ball, Hammers)
    const second = s.coinWinner === p ? true : s.first === p ? false : null;
    const live = P.hand.some(i => { const c = card(s, db, i); return trainerKind(c) === 'Supporter' || /Poffin|Secret Box|Nest Ball|Ultra Ball|Poké Pad/.test(c.name); });
    const lockBonus = c => c.attacks.some(a => LOCK.test(a.text || '')) ? (second === true && live ? 70 : second === false || !live ? -20 : 10) : 0;
    const best = basics.filter(i => isBasic(card(s, db, i))).sort((a, b) => sc(b) + lockBonus(card(s, db, b)) - sc(a) - lockBonus(card(s, db, a)))[0] || basics[0];
    return best ? { type: 'setActive', player: p, card: best } : null;
  }
  // not the Pokémon whose Ability works only when played from the hand onto the Bench (Meowth ex, Mega Rayquaza ex…):
  // put down now they lose it, and a Pokémon ex is two prizes on the Bench for nothing
  const later = c => c.abilities.some(ab => (ABILITIES[`${c.name}|${ab.name}`] || {}).trigger === 'benchFromHand');
  // nor a second copy of what the plan of the deck keeps once (Pecharunt ex for N's Zoroark)
  const pl = planOf(s, db, p), once = c => pl && pl.pivot1 && pl.pivot1(s, db, p, c, H);
  for (const i of basics) { const c = card(s, db, i); if (!isBasic(c) || later(c) || once(c) || P.bench.length >= benchMax(s, db, p)) continue; const a = { type: 'bench', player: p, card: i }; if (legal(s, db, a)) return a; }
  return null;
}

/* ---------- its own turn ---------- */
const GUST = new Set(["Boss's Orders", 'Prime Catcher', 'Pokémon Catcher', 'Counter Catcher', 'Cyrano']);
// Abilities that change the Active Pokémon: only when the bot wants another Pokémon there (see retreatMove)
const SWITCH_AB = new Set(['Subjugating Chains', 'Sky Transport']);
const SWITCH = new Set(['Switch', 'Escape Rope', 'Switch Cart', 'Prime Catcher', 'Surfer', 'Scramble Switch']);
const HEAL = /Potion|Cook|Rosa|Heal|Hyper Potion|Super Potion|Penny|Cheren|Pokémon Center Lady|Lana/;
const KEEP = new Set(['Unfair Stamp', 'Counter Gain', 'Hero\'s Cape', 'Lost Vacuum', 'Tool Scrapper', 'Enhanced Hammer', 'Crushing Hammer', 'Super Rod', 'Night Stretcher', 'Energy Retrieval', 'Pal Pad', 'Brilliant Blender']);
// Stadiums whose use only rearranges the deck: no help to the bot (it would lose a good card)
const NO_STADIUM_USE = new Set(['Academy at Night']);
// Stadiums whose use ends the turn (Lumiose City): only when the Active has no attack to make (a log of the group against
// Crustle, 21/12: Lumiose City instead of Azurill's free Bouncy-Bounce Charge, and a Mega Kangaskhan ex on the Bench)
const ENDS_TURN = new Set(['Lumiose City']);
// Supporters that put the hand back into the deck: the cards that can still be played go first
const RESET = new Set(["Lillie's Determination", 'Judge', 'Iono', 'Unfair Stamp', 'Harlequin', "Professor's Research", 'Marnie', 'Cynthia', 'N', 'Reset Stamp', "Team Rocket's Petrel"]);
const DRAW_SUP = { "Professor's Research": 9, "Lillie's Determination": 8, Iono: 7, Arven: 8, 'Carmine': 7, 'Crispin': 7, "Dawn": 7, 'Judge': 6, 'Colress\'s Tenacity': 7, 'Brock\'s Scouting': 6, 'Hilda': 7, "Team Rocket's Petrel": 6 };

function turn(s, db, p, mem) {
  const P = s.players[p], O = s.players[other(p)], tried = mem.tried;
  // with few cards left in the deck, nothing that would leave it almost empty (only the number of cards is looked at: it is public)
  const thin = a => { if (P.deck.length > 12 || !['ability', 'playTrainer', 'useStadium'].includes(a.type)) return false;
    try { const n = apply(s, a, db).state.players[p].deck.length; return n < P.deck.length && n < 4; } catch (e) { return false; } };
  // every move of the rules of thumb also passes the moves the plan never makes (plans/: skip)
  const once = (key, a) => { if (tried[key]) return null; tried[key] = 1; return legal(s, db, a) && !thin(a) && !pointless(s, db, p, a) && !(pl && pl.skip && pl.skip(s, db, p, a, H)) ? a : null; };
  const handOf = f => P.hand.filter(i => f(card(s, db, i), i));
  const myAct = P.active ? `${p}:active` : null, oppAct = O.active ? `${other(p)}:active` : null;
  const pl = planOf(s, db, p);

  if (s.attacked) {
    if (s.again && P.active && P.active.cards[0] === s.again) { const b = oppAct && bestAttack(s, db, p, myAct, oppAct); if (b) { const a = once('again', { type: 'attack', name: b.atk.name, damage: dmg0(b.atk) }); if (a) return a; } }
    return { type: 'endTurn', player: p };
  }
  if (++mem.count > 90) return attackOrEnd();

  // 1. Abilities that help (search, draw, Energy): once each
  for (const r of refsOf(s, p)) { const sl = slotOf(s, r), t = top(s, db, sl);
    for (const ab of t.abilities) { const fx = ABILITIES[`${t.name}|${ab.name}`]; if (!fx || fx.passive || fx.selfKO || fx.trigger === 'fromHand' || SWITCH_AB.has(ab.name) || gift(s, db, p, ab)) continue;
      const a = once(`ab:${sl.cards[0]}:${ab.name}:${tried.abRound || 0}`, { type: 'ability', target: r, name: ab.name }); if (a) return a; } }
  // 2. Basic Pokémon on the Bench
  // a second copy of a Pokémon ex already in play waits in the hand when the Bench is filling up (room for the attackers, fewer prizes exposed)
  const spare = c => (P.bench.length >= 3 && isEx(c) && refsOf(s, p).some(r => top(s, db, slotOf(s, r)).name === c.name))
    || !!(pl && pl.spare && pl.spare(s, db, p, c, H));
  for (const i of handOf(c => isBasic(c) && !spare(c))) { if (P.bench.length >= benchMax(s, db, p)) break; const a = once(`b:${i}`, { type: 'bench', card: i }); if (a) return a; }
  // 2b. Pokémon that go onto the Bench from the hand with their own Ability (Talonflame ex)
  for (const i of P.hand) { const c = card(s, db, i); if (!isPokemon(c) || P.bench.length >= benchMax(s, db, p)) continue;
    if (spare(c)) continue;
    for (const ab of c.abilities) if ((ABILITIES[`${c.name}|${ab.name}`] || {}).trigger === 'fromHand') { const a = once(`fh:${i}:${ab.name}`, { type: 'ability', card: i, name: ab.name }); if (a) return a; } }
  // 3. evolve (Rare Candy too): the Pokémon with the most Energy first
  const byEnergy = refsOf(s, p).sort((a, b) => slotOf(s, b).energy.length - slotOf(s, a).energy.length);
  for (const i of handOf(c => isEvolution(c))) for (const r of byEnergy) { if (top(s, db, slotOf(s, r)).name !== card(s, db, i).evolvesFrom) continue; const a = once(`e:${i}:${r}`, { type: 'evolve', card: i, target: r }); if (a) return a; }
  const candy = handOf(c => c.name === 'Rare Candy')[0];
  if (candy) for (const i of handOf(c => isStage2(c))) { const mid = db.byName(card(s, db, i).evolvesFrom); if (!mid) continue;
    for (const r of byEnergy) { if (top(s, db, slotOf(s, r)).name !== mid.evolvesFrom) continue; const a = once(`rc:${i}:${r}`, { type: 'rareCandy', candy, card: i, target: r }); if (a) return a; } }
  // 4. Items that search or draw (not the ones kept for the right moment)
  // Energy Switch only to make the Active attack this turn (one Energy short, and a basic Energy on the Bench)
  const switchHelps = () => { if (!(myAct && oppAct && !bestAttack(s, db, p, myAct, oppAct) && P.bench.some(b => b.energy.some(i => isBasicEnergy(card(s, db, i)))))) return false;
    if (attacksOf(s, db, P.active).some(x => attackCost(s, db, P.active, x).filter(t => t !== 'Free').length === P.active.energy.length + 1)) return true;
    // stuck: one Energy more pays the retreat to the Pokémon that draws from the Active Spot (Mega Kangaskhan ex)
    if (!P.used.retreat && engineAt() >= 0 && retreatCost(s, db, P.active) === P.active.energy.length + 1 && retreatCost(s, db, P.active) <= 2
      && !P.bench.some((_, k) => bestAttack(s, db, p, `${p}:bench:${k}`, oppAct))) { mem.plan.energyTo = myAct; return true; }
    return false; };
  const engineAt = () => P.bench.findIndex(sl => { const t = top(s, db, sl); return t.abilities.some(ab => { const fx = ABILITIES[`${t.name}|${ab.name}`] || {};
    return fx.active && !fx.passive && (P.abGroup || {})[fx.group || ab.name] !== s.turn; }); });
  for (const i of handOf(c => trainerKind(c) === 'Item' && EFFECTS[c.name] && !(pl && pl.hold && pl.hold(s, db, p, c, H)) && !GUST.has(c.name) && !SWITCH.has(c.name) && !HEAL.test(c.name) && !KEEP.has(c.name) && (c.name !== 'Energy Switch' || switchHelps()))) {
    if (card(s, db, i).name === 'Rare Candy') continue;
    const a = once(`i:${i}`, { type: 'playTrainer', card: i }); if (a) return a; }
  for (const i of handOf(c => KEEP.has(c.name) && EFFECTS[c.name])) { const a = once(`k:${i}`, { type: 'playTrainer', card: i }); if (a) return a; }   // these say by themselves when they can be played
  // 5. a draw Supporter first if there is no Energy to attach yet
  const supNow = !P.used.supporter && !handOf(c => isEnergy(c)).length && !P.used.energy;
  if (supNow) { const a = drawSupporter(); if (a) return a; }
  // 5b. cards that turn this turn's attack into a knock out (plans: Gravity Mountain, Black Belt's Training, Binding Mochi)
  { const a = finisher(); if (a) return a; }
  // 6. Pokémon Tools on the Pokémon that will use them
  for (const i of handOf(c => trainerKind(c) === 'Pokémon Tool' && !(pl && pl.hold && pl.hold(s, db, p, c, H)))) {
    const r = rankOwn(s, db, p, refsOf(s, p).filter(x => !slotOf(s, x).tools.length))[0]; if (!r) break;
    const a = once(`t:${i}:${r}`, { type: 'playTrainer', card: i, target: r }); if (a) return a; }
  // 7. a Stadium, if there is none or it is the opponent's
  if (!s.stadium || s.stadium.owner !== p) for (const i of handOf(c => trainerKind(c) === 'Stadium' && !(pl && pl.hold && pl.hold(s, db, p, c, H)))) { const a = once(`st:${i}`, { type: 'playTrainer', card: i }); if (a) return a; }
  if (s.stadium && STADIUM_USES[card(s, db, s.stadium.card).name] && !NO_STADIUM_USE.has(card(s, db, s.stadium.card).name) && !ENDS_TURN.has(card(s, db, s.stadium.card).name)) { const a = once('useStadium', { type: 'useStadium' }); if (a) return a; }
  // 8. Energy from the hand
  if (!P.used.energy) { const a = energyMove(); if (a) return a; }
  // 9. knock out a Benched Pokémon with a gust (Boss's Orders…), if that is better than hitting the Active
  { const a = gust(); if (a) return a; }
  // 10. a Supporter that draws or searches
  if (!P.used.supporter) { const a = drawSupporter(); if (a) return a; }
  // after drawing: new cards may be played (abilities again only if something changed)
  // after drawing: maybe the cards for the knock out are there now
  { const a = finisher(); if (a) return a; }
  // 11. the right Pokémon in the Active Spot
  { const a = retreatMove(); if (a) return a; }
  return attackOrEnd();

  // an attack that also puts damage counters on the opponent's Bench (Phantom Dive): worth them, when there is a Bench
  // (with the same knock out, Phantom Dive and not Jet Headbutt)
  function benchSpread(atk) { const m = /Put (\d+) damage counters on your opponent's Benched Pokémon/i.exec(atk.text || '');
    return m && s.players[other(p)].bench.length ? +m[1] * 10 : 0; }
  function dmg0(atk) { return /[+×x]/.test(atk.damage) && !(ATTACKS[`${atk.by || top(s, db, P.active).name}|${atk.name}`]) ? parseInt(atk.damage, 10) || 0 : undefined; }
  function attackOrEnd() {
    if (myAct && oppAct) {
      const list = attacksOf(s, db, P.active).map(atk => ({ atk, e: estimate(s, db, p, myAct, oppAct, atk) }))
        .map(x => ({ ...x, score: atkScore(x.e, x.atk) + planAttack(s, db, p, myAct, oppAct, x.atk, x.e) + 1 + (LOCK.test(x.atk.text || '') && s.turn <= 8 ? 60 : 0) + benchSpread(x.atk) }))
        .sort((a, b) => b.score - a.score);
      for (const { atk } of list) { const m = { type: 'attack', name: atk.name, damage: dmg0(atk) }; if (pl && pl.skip && pl.skip(s, db, p, m, H)) continue; const a = once(`atk:${atk.name}`, m); if (a) return a; }
    }
    if (s.stadium && ENDS_TURN.has(card(s, db, s.stadium.card).name)) { const a = once('useStadiumEnd', { type: 'useStadium' }); if (a) return a; }
    return { type: 'endTurn', player: p };
  }
  function drawSupporter() {
    const sups = handOf(c => trainerKind(c) === 'Supporter' && EFFECTS[c.name] && !GUST.has(c.name) && !HEAL.test(c.name) && !(pl && pl.hold && pl.hold(s, db, p, c, H)))
      .sort((a, b) => supScore(card(s, db, b)) - supScore(card(s, db, a)));
    for (const i of sups) { if (supScore(card(s, db, i)) < 3) continue; const a = once(`s:${i}`, { type: 'playTrainer', card: i }); if (a) return a; }
    return null;
  }
  // the cards it gains, minus what the opponent gains (Judge, Iono, Unfair Stamp-like Supporters change both hands)
  function supScore(c) {
    const ps = pl && pl.supScore ? pl.supScore(s, db, p, c, H) : undefined; if (ps !== undefined) return ps;
    const base = DRAW_SUP[c.name] ?? 5, h = P.hand.length - 1;
    if (c.name === "Professor's Research") return h > 5 ? 4 : base;
    if (c.name === 'Judge') return base + ((4 - h) - (4 - O.hand.length) * 0.8) / 2;
    if (c.name === 'Iono') return base + ((P.prizes.length - h) - (O.prizes.length - O.hand.length) * 0.8) / 2;
    if (c.name === "Lillie's Determination") return base + ((P.prizes.length === 6 ? 8 : 6) - h > 2 ? 0 : -4);
    return base;
  }
  function energyMove() {
    const energies = handOf(c => isEnergy(c)); if (!energies.length) return null;
    const barred = (i, target) => !!(pl && pl.skip && pl.skip(s, db, p, { type: 'attachEnergy', card: i, target }, H));   // the plan never puts it there
    // an attack this turn: the Energy on the Active, or on a Benched Pokémon that then takes its place
    if (myAct && oppAct && !bestAttack(s, db, p, myAct, oppAct)) {
      const kinds = [...new Map(energies.map(i => [card(s, db, i).name, i])).values()];
      const after = a => { try { return apply(s, a, db).state; } catch (e) { return null; } };
      const canSwitch = t => !t.players[p].used.retreat && retreatCost(t, db, t.players[p].active) <= t.players[p].active.energy.length
        || handOf(c => SWITCH.has(c.name) && trainerKind(c) === 'Item' && c.name !== 'Prime Catcher').length > 0;
      let best = null;
      const consider = (i, target, ready) => { if (barred(i, target)) return; const t = after({ type: 'attachEnergy', card: i, target }); if (!t) return;
        for (const r of ready(t)) { const b = bestAttack(t, db, p, r, oppAct); if (b && (!best || b.score > best.score)) best = { score: b.score, i, target }; } };
      for (const i of kinds) {
        consider(i, myAct, () => [myAct]);
        P.bench.forEach((_, k) => consider(i, `${p}:bench:${k}`, t => canSwitch(t) ? [`${p}:bench:${k}`] : []));
        consider(i, myAct, t => canSwitch(t) ? t.players[p].bench.map((_, k) => `${p}:bench:${k}`) : []);
      }
      if (best) { const a = once(`enp:${best.i}:${best.target}`, { type: 'attachEnergy', card: best.i, target: best.target }); if (a) return a; }
    }
    // the Active cannot attack but a Benched Pokémon can: the Energy goes on the Active to pay for the retreat (also over two turns)
    if (myAct && oppAct && !P.used.retreat && !bestAttack(s, db, p, myAct, oppAct) && retreatCost(s, db, P.active) > P.active.energy.length && !handOf(c => SWITCH.has(c.name) && trainerKind(c) === 'Item' && c.name !== 'Prime Catcher').length
      && P.bench.some((_, k) => bestAttack(s, db, p, `${p}:bench:${k}`, oppAct))) {
      const cheap = [...energies].sort((a, b) => want(s, db, p, a) - want(s, db, p, b))[0];
      const a = !barred(cheap, myAct) && once(`enr:${cheap}`, { type: 'attachEnergy', card: cheap, target: myAct }); if (a) return a; }
    let best = null;
    const seen = new Set();
    for (const i of energies) { const en = card(s, db, i); if (seen.has(en.name)) continue; seen.add(en.name);
      for (const r of refsOf(s, p)) { if (barred(i, r)) continue; const sc = energyGain(s, db, p, r, i); if (!best || sc > best.sc) best = { i, r, sc }; } }
    if (!best) return null;
    if (best.sc <= 0) { const r = refsOf(s, p).filter(r => !barred(energies[0], r)).sort((a, b) => potential(s, db, p, top(s, db, slotOf(s, b))) - potential(s, db, p, top(s, db, slotOf(s, a))))[0]; best = { i: energies[0], r }; }
    return once(`en:${best.i}:${best.r}`, { type: 'attachEnergy', card: best.i, target: best.r });
  }
  function gust() {
    if (!myAct || !O.bench.length) return null;
    const worth = (b, r) => b.prizes + (growing(s, db, p, slotOf(s, r)) ? 0.75 : 0);
    const now = oppAct ? bestAttack(s, db, p, myAct, oppAct) : null, nowScore = now && now.ko ? worth(now, oppAct) : 0;
    let target = null, val = nowScore;
    // the plan may leave a Pokémon alone (N's Zoroark against Crustle: Azurill, see plans/)
    const spared = r => !!(pl && pl.spareTarget && pl.spareTarget(s, db, p, r, H));
    O.bench.forEach((_, k) => { const r = `${other(p)}:bench:${k}`, b = bestAttack(s, db, p, myAct, r); if (b && b.ko && !spared(r) && worth(b, r) > val) { val = worth(b, r); target = r; } });
    // or the target the plan wants even with no knock out this turn (N's Zoroark against Crustle: Mega Kangaskhan ex, see plans/)
    if (!target && !(now && now.ko) && pl && pl.gustTo) target = pl.gustTo(s, db, p, H);
    if (!target) return null;
    const cards = handOf(c => GUST.has(c.name) && (trainerKind(c) !== 'Supporter' || !P.used.supporter));
    for (const i of cards) { mem.plan.gust = target; const a = once(`g:${i}`, { type: 'playTrainer', card: i }); if (a) return a; }
    return null;
  }
  // nothing can attack, and the Active is a damaged Pokémon ex that the opponent's Active knocks out next turn (with one
  // Energy more): a Benched Pokémon that survives that attack takes its place, with a free switch (Pecharunt ex) or a
  // retreat that costs nothing. Two prizes kept for a turn; the free switch brings the attacker back next turn
  function guardMove() {
    if (!myAct || !oppAct || prizeValue(top(s, db, P.active)) < 2) return null;
    const ot = top(s, db, O.active), oe = O.active.energy.length + 1;
    const threat = Math.max(0, ...attacksOf(s, db, O.active).filter(a => a.cost.filter(x => x !== 'Free').length <= oe).map(a => printed(ot, a)));
    if (!threat || threat < left(s, db, P.active)) return null;
    let k = -1, bestLeft = 0;
    P.bench.forEach((sl, i) => { const l = left(s, db, sl); if (l > threat && l > bestLeft) { bestLeft = l; k = i; } });
    if (k < 0) return null;
    const r = `${p}:bench:${k}`, t = top(s, db, P.bench[k]);
    mem.plan.active = r;
    for (const x of refsOf(s, p)) for (const ab of top(s, db, slotOf(s, x)).abilities) if (SWITCH_AB.has(ab.name) && (ab.name !== 'Subjugating Chains' || t.types.includes('Darkness')) && t.name !== 'Pecharunt ex') {
      const a = once(`guard:${x}:${ab.name}`, { type: 'ability', target: x, name: ab.name }); if (a) return a; }
    if (!P.used.retreat && retreatCost(s, db, P.active) === 0) return once(`guardrt:${k}`, { type: 'retreat', bench: k, energies: [] });
    return null;
  }
  // nothing can attack: a Benched Pokémon that draws from the Active Spot (Mega Kangaskhan ex, Run Errand) goes there,
  // with a Switch or a cheap retreat, so the turns are not lost waiting for the missing Energy
  function engineMove() {
    const k = engineAt();
    if (k < 0 || attacksOf(s, db, P.active).some(x => canAttack(s, db, P.active, x))) return null;
    mem.plan.active = `${p}:bench:${k}`;
    for (const i of handOf(c => SWITCH.has(c.name) && trainerKind(c) === 'Item' && c.name !== 'Prime Catcher')) { const a = once(`swe:${i}`, { type: 'playTrainer', card: i }); if (a) return a; }
    const cost = retreatCost(s, db, P.active);
    if (P.used.retreat || cost > P.active.energy.length || cost > 2) return null;   // better two Energy than turns without drawing
    const pay = [...P.active.energy].sort((a, b) => (isBasicEnergy(card(s, db, b)) ? 1 : 0) - (isBasicEnergy(card(s, db, a)) ? 1 : 0)).slice(0, cost);
    return once(`rte:${k}`, { type: 'retreat', bench: k, energies: pay });
  }
  // the fewest cards from the hand (at most 3 steps) that make this turn's attack a knock out, from the plan's list:
  // a Stadium, a Supporter, a Tool, a free switch that poisons (Pecharunt ex, for Binding Mochi). Tried on copies of the game
  // (no hidden card is looked at: none of these draws or searches)
  function finisher() {
    if (!pl || !pl.finisher || !myAct || !oppAct || s.pending) return null;
    const now = bestAttack(s, db, p, myAct, oppAct); if (now && now.ko) return null;
    const key = `fin:${P.hand.join(',')}:${P.used.supporter ? 1 : 0}:${s.stadium ? s.stadium.card : ''}:${refsOf(s, p).map(r => { const x = slotOf(s, r); return x.cards[0] + '/' + x.tools.length + '/' + x.energy.length; }).join('|')}:${O.active.damage}`;
    if (tried[key]) return null; tried[key] = 1;
    if (!P.hand.some(i => pl.finisher.has(card(s, db, i).name))) return null;
    const mochi = sl => sl.tools.some(i => /Mochi/.test(card(s, db, i).name));
    const moves = t => { const Q = t.players[p], out = [], hc = f => Q.hand.filter(i => f(card(t, db, i)));
      hc(c => trainerKind(c) === 'Stadium' && pl.finisher.has(c.name)).forEach(i => out.push([{ type: 'playTrainer', card: i }]));
      if (!Q.used.supporter) hc(c => trainerKind(c) === 'Supporter' && pl.finisher.has(c.name)).forEach(i => out.push([{ type: 'playTrainer', card: i }]));
      hc(c => trainerKind(c) === 'Pokémon Tool' && pl.finisher.has(c.name)).forEach(i => refsOf(t, p).filter(r => !slotOf(t, r).tools.length && (!pl.toolOn || pl.toolOn(t, db, p, card(t, db, i), r, H))).forEach(r => out.push([{ type: 'playTrainer', card: i, target: r }])));
      // a switch towards a Pokémon with Binding Mochi (the free one Poisons it), or towards a Benched Pokémon that can attack
      // (the Active cannot: Rampaging Thunder last turn; a note of the group: Gravity Mountain and Black Belt's Training in the
      // hand, the loaded Zoroark ex on the Bench, and no knock out)
      const oa = `${other(p)}:active`, goes = k => mochi(Q.bench[k]) || !!bestAttack(t, db, p, `${p}:bench:${k}`, oa);
      refsOf(t, p).forEach(r => top(t, db, slotOf(t, r)).abilities.filter(ab => SWITCH_AB.has(ab.name)).forEach(ab => Q.bench.forEach((b, k) => goes(k) && out.push([{ type: 'ability', target: r, name: ab.name }, { type: 'choose', picks: [`${p}:bench:${k}`] }]))));
      if (!Q.used.retreat && Q.active) { const cost = retreatCost(t, db, Q.active);
        if (cost <= Q.active.energy.length) { const pay = [...Q.active.energy].sort((a, b) => want(t, db, p, a) - want(t, db, p, b)).slice(0, cost);
          Q.bench.forEach((b, k) => !mochi(b) && bestAttack(t, db, p, `${p}:bench:${k}`, oa) && out.push([{ type: 'retreat', bench: k, energies: pay }])); } }
      return out; };
    const run = (t, seq) => { try { for (const a of seq) t = apply(t, a, db).state; return t.pending ? null : t; } catch (e) { return null; } };
    let best = null;
    const dfs = (t, path) => { if (best && path.length >= best.length) return;
      const b = path.length && t.players[other(p)].active && bestAttack(t, db, p, `${p}:active`, `${other(p)}:active`); if (b && b.ko && b.score >= 900) { best = path; return; }   // a knock out the plan wants (attackBonus)
      if (path.length >= 3) return;
      for (const seq of moves(t)) { const u = run(t, seq); if (u) dfs(u, [...path, seq]); } };
    dfs(s, []);
    if (!best) return null;
    const [first] = best[0];
    if (first.type === 'ability') mem.plan.active = best[0][1].picks[0];
    return legal(s, db, first) ? first : null;
  }
  function retreatMove() {
    if (!myAct || !oppAct || !P.bench.length) return null;
    const now = bestAttack(s, db, p, myAct, oppAct), nowSc = now ? now.score : 0;
    let best = null;
    const bonus = r => (pl && pl.activeBonus && pl.activeBonus(s, db, p, r, H)) || 0;
    P.bench.forEach((_, k) => { const r = `${p}:bench:${k}`, b0 = bestAttack(s, db, p, r, oppAct), b = b0 && { ...b0, score: b0.score + bonus(r) };
      if (b && b.score > (now ? nowSc + 20 : 0) && (!best || b.score > best.b.score)) best = { k, r, b }; });
    if (!best && !now) return guardMove() || engineMove();
    if (!best) return null;
    mem.plan.active = best.r;
    for (const r of refsOf(s, p)) { const t = top(s, db, slotOf(s, r)); for (const ab of t.abilities) if (SWITCH_AB.has(ab.name)) { const a = once(`swab:${r}:${ab.name}`, { type: 'ability', target: r, name: ab.name }); if (a) return a; } }
    for (const i of handOf(c => SWITCH.has(c.name) && trainerKind(c) === 'Item' && c.name !== 'Prime Catcher')) { const a = once(`sw:${i}`, { type: 'playTrainer', card: i }); if (a) return a; }
    const cost = retreatCost(s, db, P.active);
    // a high cost only for a knock out, or when the Active cannot attack at all
    if (P.used.retreat || cost > P.active.energy.length || (cost > 2 && !best.b.ko && now)) return null;
    // an attacker that only rests this turn (Rampaging Thunder) keeps its Energy: no retreat paid with it for a small attack
    if (cost && (P.active.fx || {}).noAttackOn === s.turn && !best.b.ko && best.b.dmg < 100) return null;
    // pay with the Energy the Active needs the least (special Energy last)
    const pay = [...P.active.energy].sort((a, b) => (isBasicEnergy(card(s, db, b)) ? 1 : 0) - (isBasicEnergy(card(s, db, a)) ? 1 : 0)).slice(0, cost);
    return once(`rt:${best.k}`, { type: 'retreat', bench: best.k, energies: pay });
  }
}

/* ---------- level 2: trying the moves before making one ----------
   On its own turn the bot tries each move it could make in copies of the game, plays the rest of the turn there with the
   rules above, and keeps the move that leads to the best position. In the copies the cards it cannot see are dealt at
   random (the opponent's hand, deck and prizes mixed together, its own deck and prizes mixed together), and the coins
   follow another seed: what it chooses never depends on hidden cards. */
const dmgOf = (s, db, sl, atk) => /[+×x]/.test(atk.damage) && !ATTACKS[`${atk.by || top(s, db, sl).name}|${atk.name}`] ? parseInt(atk.damage, 10) || 0 : undefined;
// moves that can do nothing, for every deck (a log of the group, 1/1): Crushing Hammer with no Energy on the opponent's Pokémon,
// Meowth ex onto the Bench while Team Rocket's Watchtower takes its Ability away (two prizes for the opponent, unless the Bench is empty)
function pointless(s, db, p, a) {
  if (a.type === 'playTrainer' && card(s, db, a.card).name === 'Crushing Hammer') return !refsOf(s, other(p)).some(r => slotOf(s, r).energy.length);
  return a.type === 'bench' && s.players[p].bench.length > 0 && card(s, db, a.card).name === 'Meowth ex' && !!s.stadium && card(s, db, s.stadium.card).name === "Team Rocket's Watchtower";
}
function candidates(s, db, p) {
  const P = s.players[p], out = [], seen = new Set(), add = a => { const k = JSON.stringify(a); if (!seen.has(k)) { seen.add(k); out.push(a); } };
  const refs = refsOf(s, p), byName = new Map(); for (const i of P.hand) { const n = card(s, db, i).name; if (!byName.has(n)) byName.set(n, i); }
  for (const i of byName.values()) { const c = card(s, db, i);
    if (isBasic(c)) add({ type: 'bench', card: i });
    for (const ab of isPokemon(c) ? c.abilities : []) if ((ABILITIES[`${c.name}|${ab.name}`] || {}).trigger === 'fromHand') add({ type: 'ability', card: i, name: ab.name });
    if (isEvolution(c)) for (const r of refs) if (top(s, db, slotOf(s, r)).name === c.evolvesFrom) add({ type: 'evolve', card: i, target: r });
    if (isEnergy(c) && !P.used.energy) for (const r of refs) add({ type: 'attachEnergy', card: i, target: r });
    if (trainerKind(c) === 'Pokémon Tool') for (const r of refs) { if (!slotOf(s, r).tools.length) add({ type: 'playTrainer', card: i, target: r }); }
    else if (isTrainer(c) && c.name !== 'Rare Candy') add({ type: 'playTrainer', card: i });
    if (c.name === 'Rare Candy') for (const j of P.hand) { const st = card(s, db, j); if (!isStage2(st)) continue; const mid = db.byName(st.evolvesFrom);
      for (const r of refs) if (mid && top(s, db, slotOf(s, r)).name === mid.evolvesFrom) add({ type: 'rareCandy', candy: i, card: j, target: r }); }
  }
  for (const r of refs) { const t = top(s, db, slotOf(s, r)); for (const ab of t.abilities) { const fx = ABILITIES[`${t.name}|${ab.name}`]; if (fx && !fx.passive && !fx.selfKO && !gift(s, db, p, ab)) add({ type: 'ability', target: r, name: ab.name }); } }
  if (P.active && !P.used.retreat) { const cost = retreatCost(s, db, P.active);
    if (cost <= P.active.energy.length) { const pay = [...P.active.energy].sort((a, b) => (isBasicEnergy(card(s, db, b)) ? 1 : 0) - (isBasicEnergy(card(s, db, a)) ? 1 : 0)).slice(0, cost);
      P.bench.forEach((_, k) => add({ type: 'retreat', bench: k, energies: pay })); } }
  if (P.active) for (const atk of attacksOf(s, db, P.active)) add({ type: 'attack', name: atk.name, damage: dmgOf(s, db, P.active, atk) });
  if (s.stadium && !(ENDS_TURN.has(card(s, db, s.stadium.card).name) && P.active && attacksOf(s, db, P.active).some(x => canAttack(s, db, P.active, x)))) add({ type: 'useStadium' });
  add({ type: 'endTurn', player: p });
  // a gust (Boss's Orders…) only when a Benched Pokémon of the opponent can be knocked out this turn: brought in for
  // nothing it is a card lost (the opponent switches it back: Pecharunt ex, Switch, a cheap retreat)
  const koable = () => { const O = s.players[other(p)]; if (!O.bench.length) return false;
    const mine = refs.filter(r => r.includes('active') || (!P.used.retreat && retreatCost(s, db, P.active) <= P.active.energy.length) || P.hand.some(i => SWITCH.has(card(s, db, i).name)));
    return O.bench.some((_, k) => mine.some(r => { const b = bestAttack(s, db, p, r, `${other(p)}:bench:${k}`); return b && b.ko; })); };
  const isGust = a => a.type === 'playTrainer' && GUST.has(card(s, db, a.card).name) && card(s, db, a.card).name !== 'Cyrano';   // Cyrano searches, it does not gust
  const pl = planOf(s, db, p), gustOk = out.some(isGust) ? koable() || !!(pl && pl.gustTo && pl.gustTo(s, db, p, H)) : false;
  const held = a => a.type === 'playTrainer' && pl && pl.hold && pl.hold(s, db, p, card(s, db, a.card), H);
  // nor a second copy of what the plan keeps once in play (Pecharunt ex for N's Zoroark: a note of the group)
  const kept = a => a.type === 'bench' && pl && pl.pivot1 && pl.pivot1(s, db, p, card(s, db, a.card), H);
  // and the moves the plan never makes (Meowth ex onto the Bench when its Ability can do nothing: a note of the group)
  const never = a => pl && pl.skip && pl.skip(s, db, p, a, H);
  // nor, early in the game, the retreat of a Pokémon that can lock the Items (Budew, Itchy Pollen) towards one that does no more:
  // in a lucky copy of the game the cards drawn later make it good, but those cards can be drawn first (a log of the group, 31/12:
  // Budew retreated for Meowth ex before Trade, no Itchy Pollen that turn, and two turns later an Energy to get Meowth ex out)
  const oa = s.players[other(p)].active ? `${other(p)}:active` : null, act = `${p}:active`;
  const locks = s.turn <= 8 && !!oa && !!P.active && attacksOf(s, db, P.active).some(x => LOCK.test(x.text || '') && canAttack(s, db, P.active, x));
  const now = locks && bestAttack(s, db, p, act, oa), worth = now ? now.score + 60 + ((pl && pl.activeBonus && pl.activeBonus(s, db, p, act, H)) || 0) : 0;
  const early = a => { if (a.type !== 'retreat' || !now) return false; const b = bestAttack(s, db, p, `${p}:bench:${a.bench}`, oa); return !(b && b.score > worth); };
  const ok = out.filter(a => !(isGust(a) && !gustOk) && !held(a) && !kept(a) && !never(a) && !early(a) && !pointless(s, db, p, a) && legal(s, db, a));
  if (!ok.some(a => a.type === 'evolve' || a.type === 'rareCandy')) return ok;
  return ok.filter(a => !(a.type === 'playTrainer' && RESET.has(card(s, db, a.card).name)));
}
function determinize(s, p, seed, keep = new Set()) {
  const t = clone(s); t.instances = { ...s.instances }; let r = seed >>> 0 || 1;   // its own instances: they are dealt again
  const rnd = n => { const x = R.next(r); r = x.seed; return Math.floor(x.value * n); };
  // the cards are sorted before dealing: the result depends only on which cards are hidden, never on where they really are
  const mix = all => { const iids = all.filter(i => !keep.has(i)), ids = iids.map(i => t.instances[i]).sort(); for (let k = ids.length - 1; k > 0; k--) { const j = rnd(k + 1); [ids[k], ids[j]] = [ids[j], ids[k]]; } iids.forEach((i, n) => { t.instances[i] = ids[n]; }); };
  const O = t.players[other(p)], P = t.players[p];
  mix([...O.hand, ...O.deck, ...O.prizes]); mix([...P.deck, ...P.prizes]);
  t.rng = r;
  return t;
}
// the rest of the turn with the rules of level 1 (the opponent answers its own choices the same way)
function rollout(t, db, p) {
  const mem = [{}, {}];
  for (let k = 0; k < 120 && t.phase === 'play'; k++) {
    const q = t.pending, who = q ? (q.type === 'choice' ? q.player : q.players.includes(p) ? p : q.players[0]) : t.current;
    if (!q && t.current !== p) break;
    const m = botMove(t, db, who, mem[who], { level: 1 }); if (!m) break;
    try { t = apply(t, m, db).state; } catch (e) { if (q) break; try { t = apply(t, { type: 'endTurn', player: p }, db).state; } catch (_) { break; } }
  }
  return t;
}
// how good a position is for p, looking only at what is public (the board, the counts of cards)
function evaluate(t, db, p) {
  if (t.phase === 'over') return t.winner === p ? 1e5 : t.winner == null ? 0 : -1e5;
  const o = other(p), P = t.players[p], O = t.players[o], T = deckTypes(t, db, p);
  let v = (O.prizes.length - P.prizes.length) * 160;
  const side = (q, sign) => { for (const r of refsOf(t, q)) { const sl = slotOf(t, r), c = top(t, db, sl), hp = hpOf(t, db, sl) || 1, pv = prizeValue(c);
      v += sign * (14 + sl.energy.length * 14 + (isEvolution(c) ? 25 : 0) + sl.tools.length * 6 + (q === p ? bestUsable(T, c) / 25 : 0) - Math.min(1, sl.damage / hp) * pv * 55); } };
  side(p, 1); side(o, -1);
  const pa = P.active ? `${p}:active` : null, oa = O.active ? `${o}:active` : null;
  if (pa && oa) {
    const mine = bestAttack(t, db, p, pa, oa); if (mine) v += mine.ko ? 50 + mine.prizes * 60 : mine.dmg / 6;
    const theirs = bestAttack(t, db, o, oa, pa); if (theirs && theirs.ko) { v -= 30 + theirs.prizes * 55;
      // the damage on a Pokémon that is knocked out next turn anyway costs nothing: Budew did not use Itchy Pollen into Spiky Energy
      // (2 damage counters back) and just ended the turn (a log of the group, 1/1)
      v += Math.min(1, P.active.damage / (hpOf(t, db, P.active) || 1)) * prizeValue(top(t, db, P.active)) * 55; }
  }
  if (O.noItemsOn === t.turn + (t.current === p ? 1 : 0) && t.turn <= 9) v += 30;   // Itchy Pollen: no Items in its next turn
  v += Math.min(P.hand.length, 8) * 5;
  if (P.deck.length < 6) v -= (6 - P.deck.length) * 40;
  if (!P.bench.length) v -= 60;
  return v;
}
function search(s, db, p, mem, opts) {
  const m1 = structuredClone(mem), fallback = turn(s, db, p, m1);   // what level 1 would do (with its notes for the turn)
  const keep = a => { if (a === fallback) Object.assign(mem, m1); return a; };
  if (++mem.searched > (opts.maxSteps || 30)) return keep(fallback);
  const cands = candidates(s, db, p);
  if (fallback && !cands.some(a => JSON.stringify(a) === JSON.stringify(fallback))) cands.push(fallback);
  if (cands.length < 2) return keep(fallback || cands[0]);
  return keep(bestOf(s, db, p, mem, opts, cands, fallback));
}
// the move with the best average position after the rest of the turn; level 1's move first, then the others while there
// is time (opts.budget, in milliseconds: on a slow phone it looks at fewer moves, it never stops the page for long)
function bestOf(s, db, p, mem, opts, cands, fallback, visible = new Set()) {
  const K = opts.samples || 2, same = a => fallback && JSON.stringify(a) === JSON.stringify(fallback);
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0, now = () => (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
  cands = [...cands].sort((a, b) => same(b) - same(a) || (b.type === 'attack') - (a.type === 'attack'));
  let best = null;
  for (const a of cands) {
    if (best && opts.budget && now() > opts.budget) break;
    let sum = 0;
    for (let k = 0; k < K; k++) {
      const t0 = determinize(s, p, (s.turn * 1009 + k * 7919 + (mem.searched || 0) * 31) ^ 0x51ed, visible);
      let t; try { t = apply(t0, a, db).state; } catch (e) { sum = -Infinity; break; }
      sum += evaluate(rollout(t, db, p), db, p);
    }
    const sc = sum / K + (same(a) ? 3 : 0);   // a tie goes to the move of level 1
    if (!best || sc > best.sc) best = { a: same(a) ? fallback : a, sc };
  }
  return best.a;
}
// a choice of one card or one Pokémon during its own turn (what to take with a search, which Pokémon to target):
// each option tried the same way. The cards shown by the choice stay what they are in the copies.
function searchChoice(s, db, p, mem, opts) {
  const q = s.pending, fallback = choose(s, db, p, mem);
  if (!fallback || q.max !== 1 || !['cards', 'slots'].includes(q.kind) || q.options.length < 2 || q.options.length > 12) return fallback;
  if (++mem.searched > (opts.maxSteps || 30)) return fallback;
  const cands = [...new Map(q.options.map(o => [q.kind === 'cards' ? card(s, db, o).name : o, o])).values()].map(o => ({ type: 'choose', picks: [o] }));
  // “no card” is not tried when a search of the deck puts the card in the hand: it won only by the luck of the copies (a log of
  // the group, 31/12: Poké Pad took nothing on turn 2). Onto the Bench it stays a choice: a Pokémon there can be a prize given away
  if (q.min === 0 && (!fallback.picks.length || q.zone !== 'deck' || /panchina/i.test(q.prompt || ''))) cands.push({ type: 'choose', picks: [] });
  const ok = cands.filter(a => legal(s, db, a)); if (ok.length < 2) return fallback;
  return bestOf(s, db, p, mem, opts, ok, fallback, new Set(q.kind === 'cards' ? q.options : []));
}

/* ---------- the entry point ---------- */
// is there something the bot (player p) has to do now?
// the helpers the archetype plans use (plans/)
export const H = { retreatCost, oppHas, LOCK_ATK: a => LOCK.test(a.text || ''), top, slotOf, refsOf, inPlayOf, futureForms, spreadOpp, growing, oppSeen, copier, copySource, pivot, mover, isEx, isBasic, GUST, COPY_N, attacksOf, canAttack, benchMax, card, trainerKind, LOCK, bestAttack, attackResult, prized: (s, db, p) => prizedOf(s, db, p),  deckLeft: (s, db, p, n) => deckLeft(s, db, p, n) };
export function botNeeds(s, p) {
  if (s.phase === 'over' || s.phase === 'new') return false;
  if (s.pending) return (s.pending.type === 'choice' && s.pending.player === p) || (s.pending.type === 'promote' && s.pending.players.includes(p));
  if (s.phase === 'setup') return true;
  return s.current === p;
}
// opts.level: 1 = the rules of thumb only, 2 (default) = it also tries its moves in copies of the game.
// opts.mix (0…1): at level 2, the share of its moves thought this way (the others by the rules of thumb): a level in between.
// The difficulties of the simulator: BOT_LEVELS.
export const BOT_LEVELS = {
  base: { level: 1 },
  intermedio: { level: 2, mix: 0.5, samples: 1, budget: 250 },
  avanzato: { level: 2, samples: 2, budget: 700 },
};
const coin = (mem, p) => { mem.mixN = (mem.mixN || 0) + 1; let h = Math.imul(mem.mixN * 2654435761 + (mem.turn || 0) * 97 + p, 0x9E3779B1); h ^= h >>> 15; return ((h >>> 0) % 1000) / 1000; };
// the notes of the bot that is moving now (what it remembers of its prizes), for the plans
let MEM_NOW = null;
// how many copies of a card are left in its own deck, once a search has shown the deck (null before: they may be prized)
const deckLeft = (s, db, p, name) => MEM_NOW && MEM_NOW.p === p && MEM_NOW.deckSeen ? s.players[p].deck.filter(i => card(s, db, i).name === name).length : null;
const prizedOf = (s, db, p) => { const v = visibleNames(s, db, p); return new Set(((MEM_NOW && MEM_NOW.p === p && MEM_NOW.prized) || []).filter(n => !v.has(n))); };
export function botMove(s, db, p, mem = {}, opts = {}) {
  const before = MEM_NOW; MEM_NOW = mem; mem.p = p; if (opts.openList) mem.openList = true;
  try { return move(s, db, p, mem, opts); } finally { MEM_NOW = before; }
}
function move(s, db, p, mem, opts) {
  if (mem.turn !== s.turn || mem.phase !== s.phase) { mem.turn = s.turn; mem.phase = s.phase; mem.tried = {}; mem.count = 0; mem.plan = {}; mem.searched = 0; }
  mem.tried = mem.tried || {}; mem.plan = mem.plan || {}; mem.count = mem.count || 0;
  if (s.phase === 'over' || s.phase === 'new') return null;
  const q = s.pending;
  if (q && q.type === 'promote') {
    if (!q.players.includes(p)) return null;
    const best = rankOwn(s, db, p, s.players[p].bench.map((_, k) => `${p}:bench:${k}`), 'attivo')[0];
    return { type: 'promote', player: p, bench: +best.split(':')[2] };
  }
  if (opts.mix != null && (opts.level ?? 2) >= 2 && coin(mem, p) >= opts.mix) opts = { ...opts, level: 1 };
  if (q && q.type === 'choice') return q.player !== p ? null : (opts.level ?? 2) >= 2 && s.phase === 'play' && s.current === p && !s.attacked ? searchChoice(s, db, p, mem, opts) : choose(s, db, p, mem);
  if (s.phase === 'setup') return setup(s, db, p, mem);
  if (s.current !== p) return null;
  if ((opts.level ?? 2) >= 2 && !s.attacked) return search(s, db, p, mem, opts);
  return turn(s, db, p, mem);
}
