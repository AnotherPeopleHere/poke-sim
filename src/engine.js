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
import { EFFECTS, STADIUM_USES, ON_ATTACH, TOOL_USES } from './effects.js';
import { ABILITIES, ATTACKS } from './pokemon.js';
import { isPokemon, isBasic, isEvolution, isStage2, isEnergy, isBasicEnergy, isTrainer, trainerKind, prizeValue, energyProvides } from './cards.js';

// a move the rules do not allow. Thrown very often while the bot asks what is legal: no stack trace (the costly part)
export class RuleError extends Error {
  constructor(msg) { const l = Error.stackTraceLimit; Error.stackTraceLimit = 0; super(msg); Error.stackTraceLimit = l; }
}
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
// a copy of the game for the next position. instances (which card each iid is) never changes during a game: shared, not
// copied (the bot's determinize makes its own copy before changing it). The rest is plain data (no functions, no cycles):
// copied by hand, several times faster than structuredClone, the most frequent thing the bot does
const copy = v => {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) { const n = v.length, a = new Array(n); for (let i = 0; i < n; i++) a[i] = copy(v[i]); return a; }
  const o = {}; for (const k in v) o[k] = copy(v[k]); return o;
};
export const clone = s => { const c = {}; for (const k in s) c[k] = k === 'instances' ? s.instances : copy(s[k]); return c; };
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
/* ---------- the rules that last while a card stays in play (Stadiums, Tools, special Energy, Abilities) ---------- */
const stadiumName = (s, db) => s.stadium ? card(s, db, s.stadium.card).name : '';
const inPlayOf = (s, p) => [s.players[p].active, ...s.players[p].bench].filter(Boolean);
// Pokémon Tools work unless Jamming Tower is in play
export const toolsOf = (s, db, slot) => stadiumName(s, db) === 'Jamming Tower' ? [] : slot.tools.map(i => card(s, db, i).name);
const hasTool = (s, db, slot, name) => toolsOf(s, db, slot).includes(name);
const energyNames = (s, db, slot) => slot.energy.map(i => card(s, db, i).name);
// Abilities work unless a Stadium takes them away: Team Rocket's Watchtower (Colorless Pokémon), Legendary Pyroduct (Evolution Pokémon)
export function abilitiesOn(s, db, slot) {
  const t = slotTop(s, db, slot), st = stadiumName(s, db);
  // Flutter Mane (Midnight Fluttering) in the Active Spot: the opponent's Active Pokémon has no Abilities, except Midnight Fluttering
  if (!t.abilities.some(x => x.name === 'Midnight Fluttering')) for (const p of [0, 1]) if (s.players[p].active === slot) { const o = s.players[1 - p].active;
    if (o && slotTop(s, db, o).abilities.some(x => x.name === 'Midnight Fluttering')) return false; }
  if (st === "Team Rocket's Watchtower" && t.types.includes('Colorless')) return false;
  if (st === 'Legendary Pyroduct' && isEvolution(t)) return false;
  // Iron Thorns ex in the Active Spot (with its Ability working): no Abilities for the Pokémon with a Rule Box, except Future
  if (hasRuleBox(t) && !t.subtypes.includes('Future') && [0, 1].some(p => { const a = s.players[p].active; if (!a || a === slot) return false;
    const at = slotTop(s, db, a); return at.abilities.some(x => x.name === 'Initialization') && !(st === "Team Rocket's Watchtower" && at.types.includes('Colorless')); })) return false;
  return true;
}
const abilityBlockedBy = (s, db, slot) => abilitiesOn(s, db, slot) ? '' : stadiumName(s, db);
// passive Abilities: is there a Pokémon with this name in play for player p, with its Abilities working?
const passive = (s, db, p, name) => inPlayOf(s, p).some(sl => slotTop(s, db, sl).name === name && abilitiesOn(s, db, sl));
// does this Pokémon have this Ability, working?
const ownAbility = (s, db, slot, ability) => slotTop(s, db, slot).abilities.some(a => a.name === ability) && abilitiesOn(s, db, slot);
// is there a Pokémon of player p in play with this Ability, working?
const hasAbility = (s, db, p, ability) => p != null && inPlayOf(s, p).some(sl => slotTop(s, db, sl).abilities.some(a => a.name === ability) && abilitiesOn(s, db, sl));
const abilityCount = (s, db, p, ability) => p == null ? 0 : inPlayOf(s, p).filter(sl => ownAbility(s, db, sl, ability)).length;
const hasRuleBox = c => c.subtypes.some(t => ['ex', 'V', 'VSTAR', 'VMAX', 'GX', 'MEGA', 'Radiant'].includes(t));
const isMegaEx = c => c.subtypes.includes('MEGA') && c.subtypes.includes('ex');
// the HP, with Tools, special Energy and Stadiums
export function hpOf(s, db, slot) {
  const t = slotTop(s, db, slot); if (!t) return 0;
  let hp = t.hp; const st = stadiumName(s, db);
  if (hasTool(s, db, slot, "Hero's Cape")) hp += 100;
  if (hasTool(s, db, slot, "Cynthia's Power Weight") && /^Cynthia's /.test(t.name)) hp += 70;
  if (t.types.includes('Grass')) hp += 20 * energyNames(s, db, slot).filter(n => n === 'Growing Grass Energy').length;
  if (st === 'Gravity Mountain' && t.subtypes.includes('Stage 2')) hp -= 30;
  if (st === 'Lively Stadium' && isBasic(t)) hp += 30;
  if (ownAbility(s, db, slot, 'Adrena-Power') && energyOfType(s, db, slot, 'Darkness')) hp += 100;
  return hp;
}
// the attacks of a Pokémon in play: its own, the ones on a Tool (Core Memory for Mega Zygarde ex, Mega Rayquaza Cap) and, with
// Relicanth (Memory Dive), the ones of the cards it evolved from. by: the card an attack that is not its own comes from
export function attacksOf(s, db, slot) {
  const t = slotTop(s, db, slot);
  const list = [...t.attacks], add = (c, by) => c.attacks.forEach(a => { if (!list.some(x => x.name === a.name)) list.push({ ...a, by }); });
  for (const tool of ['Core Memory', 'Mega Rayquaza Cap']) if (hasTool(s, db, slot, tool) && (tool !== 'Core Memory' || t.name === 'Mega Zygarde ex'))
    add(card(s, db, slot.tools.find(i => card(s, db, i).name === tool)), tool === 'Core Memory' ? t.name : tool);
  if (slot.cards.length > 1 && isEvolution(t) && hasAbility(s, db, ownerOf(s, slot), 'Memory Dive')) for (const i of slot.cards.slice(0, -1).reverse()) { const c = card(s, db, i); add(c, c.name); }
  return list;
}
// the Retreat Cost, with Abilities (Latias ex, Skyliner), Tools, special Energy and Stadiums
export function retreatCost(s, db, slot) {
  const t = slotTop(s, db, slot), p = ownerOf(s, slot), st = stadiumName(s, db);
  if (p != null && isBasic(t) && passive(s, db, p, 'Latias ex')) return 0;
  if (st === "N's Castle" && /^N's /.test(t.name)) return 0;
  if (t.types.includes('Metal') && energyNames(s, db, slot).includes('Magnetic Metal Energy')) return 0;
  if (ownAbility(s, db, slot, 'Agile') && !slot.energy.length) return 0;
  if (p != null && ownAbility(s, db, slot, 'Punk Out') && inPlayOf(s, other(p)).some(sl => slotTop(s, db, sl).subtypes.includes('ex'))) return 0;
  let c = t.retreat;
  if (hasTool(s, db, slot, 'Air Balloon')) c -= 2;
  const actives = [0, 1].map(q => s.players[q].active).filter(Boolean);
  if (p != null && s.players[p].active === slot && actives.some(a => hasTool(s, db, a, 'Gravity Gemstone'))) c += 1;
  if (p != null && s.players[p].active === slot) c += abilityCount(s, db, other(p), 'Binding Flame');
  return Math.max(0, c);
}
// how many Benched Pokémon a player can have (Area Zero Underdepths: 8 with a Tera Pokémon in play)
export function benchMax(s, db, p) {
  return stadiumName(s, db) === 'Area Zero Underdepths' && inPlayOf(s, p).some(sl => slotTop(s, db, sl).subtypes.includes('Tera')) ? 8 : BENCH;
}
// Mist Energy (and Rocky Fighting Energy on a Fighting Pokémon): the effects of the opponent's attacks do nothing to it
export function shieldedFromEffects(s, db, slot) {
  const n = energyNames(s, db, slot);
  const t = slotTop(s, db, slot), p = ownerOf(s, slot), bench = p != null && s.players[p].active !== slot;
  return (slot.fx || {}).shieldOn === s.turn || n.includes('Mist Energy') || (n.includes('Rocky Fighting Energy') && t.types.includes('Fighting'))
    || ownAbility(s, db, slot, "Emperor's Stance")
    || ownAbility(s, db, slot, "Hide 'n' Sneak")   // Shuppet, Banette, Poltchageist, Sinistcha (also from Abilities)
    || (bench && ownAbility(s, db, slot, 'Storehouse Hideaway'))
    || (bench && hasAbility(s, db, p, 'Spherical Shield'))   // Rabsca: the Benched Pokémon
    || (isBasic(t) && /^Team Rocket's /.test(t.name) && hasAbility(s, db, p, 'Repelling Veil'));
}
// Battle Cage: no damage counters on Benched Pokémon from the effects of the opponent's attacks and Abilities
export function countersBlocked(s, db, slot, byPlayer) {
  const p = ownerOf(s, slot);
  return stadiumName(s, db) === 'Battle Cage' && p !== byPlayer && p != null && s.players[p].active !== slot;
}
// Festival Grounds (Pokémon with Energy), Bubbly Water Energy (Water Pokémon): no Special Conditions
export function conditionImmune(s, db, slot) {
  if (stadiumName(s, db) === 'Festival Grounds' && slot.energy.length) return 'Festival Grounds';
  if (energyNames(s, db, slot).includes('Bubbly Water Energy') && slotTop(s, db, slot).types.includes('Water')) return 'Bubbly Water Energy';
  return '';
}
// what one attached Energy provides: a list of units, each the types it can count as ('*' = any type)
const BASIC_TYPE = { 'Telepathic Psychic Energy': 'Psychic', 'Growing Grass Energy': 'Grass', 'Rocky Fighting Energy': 'Fighting', 'Bubbly Water Energy': 'Water',
  'Voltaic Lightning Energy': 'Lightning', 'Shadowy Darkness Energy': 'Darkness', 'Magnetic Metal Energy': 'Metal' };
export function unitsOf(s, db, iid, slot) {
  const c = card(s, db, iid), t = slot ? slotTop(s, db, slot) : null;
  if (isBasicEnergy(c)) { const pr = energyProvides(c); return pr[0] === 'Grass' && slot && hasAbility(s, db, ownerOf(s, slot), 'Wild Growth') ? [pr, pr] : [pr]; }
  if (BASIC_TYPE[c.name]) return [[BASIC_TYPE[c.name]]];
  if (c.name === 'Ignition Energy') return t && isEvolution(t) ? [['Colorless'], ['Colorless'], ['Colorless']] : [['Colorless']];
  if (c.name === 'Neo Upper Energy') return t && t.subtypes.includes('Stage 2') ? [['*'], ['*']] : [['Colorless']];
  if (c.name === 'Prism Energy') return t && isBasic(t) ? [['*']] : [['Colorless']];
  if (c.name === 'Legacy Energy') return [['*']];
  if (c.name === "Team Rocket's Energy") return [['Psychic', 'Darkness'], ['Psychic', 'Darkness']];
  return [['Colorless']];
}
const holderOf = (s, iid) => { for (const p of [0, 1]) for (const sl of inPlayOf(s, p)) if (sl.energy.includes(iid)) return sl; return null; };
// the cost of an attack with the Tools and Stadiums that change it
export function attackCost(s, db, slot, atk) {
  const t = slotTop(s, db, slot); let cost = atk.cost.filter(x => x !== 'Free');
  const drop = pref => { const i = cost.indexOf(pref); if (i >= 0) cost.splice(i, 1); else if (pref === '*') cost.pop(); };
  if (stadiumName(s, db) === 'Nighttime Mine' && t.subtypes.includes('Tera')) cost = [...cost, 'Colorless'];
  if (hasTool(s, db, slot, 'Sparkling Crystal') && t.subtypes.includes('Tera') && cost.length) { cost = [...cost]; if (cost.includes('Colorless')) drop('Colorless'); else drop('*'); }
  if (hasTool(s, db, slot, "Hop's Choice Band") && /^Hop's /.test(t.name)) { cost = [...cost]; drop('Colorless'); }
  const p = ownerOf(s, slot), on = name => t.abilities.some(a => a.name === name) && abilitiesOn(s, db, slot);
  if (hasTool(s, db, slot, 'Counter Gain') && p != null && s.players[p].prizes.length > s.players[other(p)].prizes.length) { cost = [...cost]; drop('Colorless'); }
  if (atk.name === 'Blood Moon' && on('Seasoned Skill') && p != null) { cost = [...cost]; for (let k = 6 - s.players[other(p)].prizes.length; k > 0; k--) drop('Colorless'); }
  // Enamorus (Incarnate Solidarity): with Tornadus, Thundurus, Landorus and Enamorus in play, no Colorless in its costs
  if (on('Incarnate Solidarity') && p != null && ['Tornadus', 'Thundurus', 'Landorus', 'Enamorus'].every(n => inPlayOf(s, p).some(sl => slotTop(s, db, sl).name === n))) cost = cost.filter(x => x !== 'Colorless');
  // Decidueye ex (Sniper's Eye): with exactly 4 cards in the opponent's hand, no Colorless in its costs
  if (on("Sniper's Eye") && p != null && s.players[other(p)].hand.length === 4) cost = cost.filter(x => x !== 'Colorless');
  if (atk.name === 'Trifrost' && on('Plasma Bane') && p != null && s.players[other(p)].discard.some(i => /Colress/.test(card(s, db, i).name))) cost = ['Colorless'];
  return cost;
}
// can these attached energies pay this cost? Typed symbols first (with the most specific Energy), Colorless with whatever is left
export function canPay(s, db, energyIids, cost, slot) {
  cost = cost.filter(t => t !== 'Free');   // a cost of 0 (the empty symbol)
  const pool = energyIids.flatMap(iid => unitsOf(s, db, iid, slot || holderOf(s, iid)));
  const need = cost.filter(t => t !== 'Colorless');
  const used = new Set();
  for (const t of need) {
    const fits = pool.map((u, k) => [u, k]).filter(([u, k]) => !used.has(k) && (u.includes(t) || u.includes('*'))).sort((a, b) => (a[0].includes('*') - b[0].includes('*')) || a[0].length - b[0].length);
    if (!fits.length) return false; used.add(fits[0][1]);
  }
  return pool.length - used.size >= cost.length - need.length;
}
export const canAttack = (s, db, slot, atk) => canPay(s, db, slot.energy, attackCost(s, db, slot, atk), slot);
// how many Energy of a type are attached to a Pokémon (Storm Emerald, Adrena-Brain…)
export const energyOfType = (s, db, slot, type) => slot.energy.flatMap(i => unitsOf(s, db, i, slot)).filter(u => u.includes(type) || u.includes('*')).length;
// put a Pokémon card onto a player's Bench (from anywhere): the Bench limit, then Risky Ruins
function toBenchSlot(s, db, p, iid, log, fromHand = false) {
  const P = s.players[p], c = card(s, db, iid);
  if (P.bench.length >= benchMax(s, db, p)) no(`La panchina è piena (massimo ${benchMax(s, db, p)} Pokémon)`);
  const slot = newSlot(iid, s.turn, fromHand); P.bench.push(slot);
  if (stadiumName(s, db) === 'Risky Ruins' && s.phase === 'play' && p === s.current && isBasic(c) && !c.types.includes('Darkness')) { slot.damage += 20; log.push(`Risky Ruins: 2 segnalini danno su ${c.name}`); }
  return slot;
}
// a Special Condition from an effect: not on a Pokémon protected by Festival Grounds / Bubbly Water Energy (or Mist Energy, from an attack)
function setCond(s, db, slot, cond, log, fromOpponentAttack) {
  const name = slotTop(s, db, slot).name, imm = conditionImmune(s, db, slot);
  if (imm) { log.push(`${name} non può avere condizioni speciali (${imm})`); return false; }
  if (fromOpponentAttack && shieldedFromEffects(s, db, slot)) { log.push(`${name} è protetto dagli effetti degli attacchi`); return false; }
  const c = slot.cond, IT = { asleep: 'addormentato', confused: 'confuso', paralyzed: 'paralizzato', poisoned: 'avvelenato', burned: 'bruciato' };
  if (cond === 'poisoned' || cond === 'burned') { c[cond] = true; if (cond === 'poisoned') delete c.poisonN; } else { c.rot = cond; if (cond === 'paralyzed') c.paralyzedOn = s.turn; }
  log.push(`${name} è ora ${IT[cond]}`); return true;
}
// heal (Legendary Trench: twice as much)
function heal(s, db, slot, n, log) {
  const p = ownerOf(s, slot);
  if (p != null && s.players[p].active === slot && hasAbility(s, db, other(p), 'Life-Locked')) { log.push(`${slotTop(s, db, slot).name} non può essere curato (Life-Locked)`); return 0; }
  const t = stadiumName(s, db) === 'Legendary Trench' ? 2 * n : n, h = Math.min(t, slot.damage); slot.damage -= h;
  log.push(`${slotTop(s, db, slot).name} cura ${h} danni${t !== n ? ' (Legendary Trench: il doppio)' : ''}`); return h;
}
function take(arr, iid, what = 'quella carta') { const i = arr.indexOf(iid); if (i < 0) no(`Non trovo ${what}`); arr.splice(i, 1); return iid; }
function draw(s, p, n, log, db) {
  const P = s.players[p]; let k = 0;
  for (; k < n && P.deck.length; k++) P.hand.push(P.deck.shift());
  return k;
}
const whoName = (s, p) => s.players[p].name;

/* ---------- damage ---------- */
// Abilities: “This Pokémon takes N less damage from attacks (after applying Weakness and Resistance)”
const LESS_DAMAGE = [['Exoskeleton', 20]];
// the base damage of an attack ("200", "20+", "30×" → 200, 20, 30), Weakness and Resistance of the Defending Pokémon
export function damageAgainst(s, db, attackerSlot, defenderSlot, base, opts = {}) {
  const a = slotTop(s, db, attackerSlot), d = slotTop(s, db, defenderSlot), ap = ownerOf(s, attackerSlot), dp = ownerOf(s, defenderSlot);
  let dmg = base, notes = [];
  const boost = (attackerSlot.fx || {}).boost;
  if (dmg > 0 && boost && boost.on === s.turn && boost.name === opts.attack) { dmg += boost.amount; notes.push(`+${boost.amount} dall’attacco precedente`); }
  // Weakness and Resistance only on the Active Pokémon (rulebook p. 14)
  const active = dp == null || s.players[dp].active === defenderSlot;
  // more damage to the opponent's Active Pokémon (before Weakness and Resistance)
  if (dmg > 0 && active && opts.attack) {
    const add = (n, why) => { dmg += n; notes.push(`+${n} ${why}`); };
    if (hasTool(s, db, attackerSlot, 'Binding Mochi') && attackerSlot.cond.poisoned) add(40, 'Binding Mochi');
    if (hasTool(s, db, attackerSlot, 'Brave Bangle') && !hasRuleBox(a) && d.subtypes.includes('ex')) add(30, 'Brave Bangle');
    if (hasTool(s, db, attackerSlot, 'Maximum Belt') && d.subtypes.includes('ex')) add(50, 'Maximum Belt');
    if (hasTool(s, db, attackerSlot, 'Light Ball') && a.name === 'Pikachu ex' && d.subtypes.includes('ex')) add(50, 'Light Ball');
    if (hasTool(s, db, attackerSlot, "Hop's Choice Band") && /^Hop's /.test(a.name)) add(30, "Hop's Choice Band");
    if (stadiumName(s, db) === 'Postwick' && /^Hop's /.test(a.name)) add(30, 'Postwick');
    if (a.types.includes('Lightning')) { const v = energyNames(s, db, attackerSlot).filter(n => n === 'Voltaic Lightning Energy').length; if (v) add(20 * v, 'Voltaic Lightning Energy'); }
    if (ap != null && s.players[ap].proBoostOn === s.turn && a.types.includes('Fighting')) add(30 * (s.players[ap].proBoostN || 1), 'Premium Power Pro');
    if (ap != null && s.players[ap].gladionOn === s.turn && !hasRuleBox(a)) add(80, "Gladion's Final Battle");
    if (/^Cynthia's /.test(a.name)) { const k = abilityCount(s, db, ap, 'Cheer On to Glory'); if (k) add(30 * k, 'Cheer On to Glory'); }
    if (ownAbility(s, db, attackerSlot, 'Compound Eyes') && d.abilities.length) add(50, 'Compound Eyes');
    if (ownAbility(s, db, attackerSlot, 'Adrena-Power') && energyOfType(s, db, attackerSlot, 'Darkness')) add(100, 'Adrena-Power');
    if (a.subtypes.includes('Future') && a.name !== 'Iron Crown ex') { const k = abilityCount(s, db, ap, 'Cobalt Command'); if (k) add(20 * k, 'Cobalt Command'); }
    if (/^Hop's /.test(a.name) && hasAbility(s, db, ap, 'Extra Helpings')) add(30, 'Extra Helpings');
    if (isEvolution(a) && a.types.includes('Fire')) { const k = abilityCount(s, db, ap, 'Victory Cheer'); if (k) add(10 * k, 'Victory Cheer'); }
    const bx = ap != null && s.players[ap].vsEx;   // Black Belt's Training, Kieran: more damage to the Active Pokémon ex (and V)
    if (bx && bx.on === s.turn) { if (d.subtypes.includes('ex')) add(bx.ex, bx.why); else if (d.subtypes.includes('V') && bx.v) add(bx.v, bx.why); }
  }
  const weakFx = (attackerSlot.fx || {}).weak;   // Growl: the Defending Pokémon does less damage (before Weakness and Resistance)
  if (dmg > 0 && opts.attack && weakFx && weakFx.on === s.turn) { dmg = Math.max(0, dmg - weakFx.amount); notes.push(`−${weakFx.amount} per un effetto`); }
  const dfx = defenderSlot.fx || {};
  if (dmg > 0 && opts.attack && !opts.ignoreEffects && dfx.shieldOn === s.turn) return { dmg: 0, notes: ['protetto da tutti i danni e gli effetti degli attacchi'] };
  if (dmg > 0 && opts.attack && !opts.ignoreEffects && dfx.shieldAbOn === s.turn && a.abilities.length) return { dmg: 0, notes: ['protetto dai danni dei Pokémon con Abilità'] };
  if (dmg > 0 && opts.attack && !opts.ignoreEffects && dfx.shieldEvoOn === s.turn && isEvolution(a)) return { dmg: 0, notes: ['protetto dai danni dei Pokémon Evoluzione'] };
  if (dmg > 0 && opts.attack && !opts.ignoreEffects && dfx.shieldBasicOn === s.turn && isBasic(a)) return { dmg: 0, notes: ['protetto dai danni dei Pokémon Base'] };
  if (dmg > 0 && opts.attack && dp != null && dp !== ap) {
    if (!active && ownAbility(s, db, defenderSlot, 'Storehouse Hideaway')) return { dmg: 0, notes: ['Storehouse Hideaway: nessun danno in panchina'] };
    if (!active && hasAbility(s, db, dp, 'Spherical Shield')) return { dmg: 0, notes: ['Spherical Shield: nessun danno in panchina'] };
    // the Abilities of the Defending Pokémon are effects on it: an attack whose damage "isn't affected by any effects on your
    // opponent's Active Pokémon" (N's Zekrom's Shred, also copied by Night Joker) goes through them (a note of the group)
    const through = active && opts.ignoreEffects;
    if (!through && a.abilities.length && ownAbility(s, db, defenderSlot, 'Cornerstone Stance')) return { dmg: 0, notes: ['Cornerstone Stance: nessun danno dai Pokémon con Abilità'] };
    if (!through && isBasic(a) && a.subtypes.includes('ex') && ownAbility(s, db, defenderSlot, 'Armor Tail')) return { dmg: 0, notes: ['Armor Tail: nessun danno dai Pokémon Base ex'] };
    if (!through && a.subtypes.includes('ex') && ownAbility(s, db, defenderSlot, 'Mysterious Rock Inn')) return { dmg: 0, notes: ['Mysterious Rock Inn: nessun danno dai Pokémon ex'] };
  }
  // Shaymin, Flower Curtain: no damage to the Benched Pokémon without a Rule Box
  if (dmg > 0 && opts.attack && !active && dp != null && dp !== ap && !hasRuleBox(d) && hasAbility(s, db, dp, 'Flower Curtain')) return { dmg: 0, notes: ['Flower Curtain: nessun danno in panchina'] };
  let weak = d.weakness;
  // Lillie's Clefairy ex, Fairy Zone: the Weakness of the opponent's Dragon Pokémon is now Psychic (×2)
  if (d.types.includes('Dragon') && ap != null && passive(s, db, ap, "Lillie's Clefairy ex")) weak = [{ type: 'Psychic', mult: 2 }];
  if (dfx.noWeakOn === s.turn) weak = [];
  if (dmg > 0 && active && !opts.noWR && !opts.noWeak) for (const w of weak) if (a.types.includes(w.type)) { dmg = w.mult ? dmg * w.mult : dmg + w.add; notes.push(`debolezza ${w.mult ? '×' + w.mult : '+' + w.add}`); }
  if (dmg > 0 && active && !opts.noWR && !opts.noRes) for (const r of d.resistance) if (a.types.includes(r.type)) { dmg = Math.max(0, dmg + r.add); notes.push(`resistenza ${r.add}`); }
  const more = dfx.moreDmg;   // Stunfisk, Pouncing Trap: more damage after Weakness and Resistance
  if (dmg > 0 && opts.attack && more && more.on === s.turn) { dmg += more.amount; notes.push(`+${more.amount} Pouncing Trap`); }
  const red = (defenderSlot.fx || {}).reduce;
  if (dmg > 0 && red && red.on === s.turn && !opts.ignoreEffects) { dmg = Math.max(0, dmg - red.amount); notes.push(`−${red.amount} per un effetto`); }
  // less damage (after Weakness and Resistance)
  if (dmg > 0 && opts.attack && !opts.ignoreEffects) {
    if (hasTool(s, db, defenderSlot, 'Custom Vest') && !isMegaEx(d) && isMegaEx(a)) { dmg = Math.max(0, dmg - 60); notes.push('−60 Custom Vest'); }
    if (stadiumName(s, db) === 'Full Metal Lab' && d.types.includes('Metal')) { dmg = Math.max(0, dmg - 30); notes.push('−30 Full Metal Lab'); }
    if (dp != null && dp !== ap && isBasic(d) && d.types.includes('Colorless') && hasAbility(s, db, dp, 'Curly Wall') && inPlayOf(s, dp).filter(sl => slotTop(s, db, sl).name === 'Bouffalant').length >= 2) { dmg = Math.max(0, dmg - 60); notes.push('−60 Curly Wall'); }
    for (const [ab, n] of LESS_DAMAGE) if (ownAbility(s, db, defenderSlot, ab)) { dmg = Math.max(0, dmg - n); notes.push(`−${n} ${ab}`); }
  }
  if (dmg > 0 && !active && opts.attack && d.types.includes('Darkness') && energyNames(s, db, defenderSlot).includes('Shadowy Darkness Energy')) { dmg = 0; notes.push('Shadowy Darkness Energy: nessun danno in panchina'); }
  // Tera Pokémon ex on the Bench: no damage from attacks (rulebook p. 28)
  if (dmg > 0 && !active && d.subtypes.includes('Tera')) { dmg = 0; notes.push('Tera in panchina: nessun danno'); }
  return { dmg, notes };
}
// put attack damage on a Pokémon (Crustle's Sturdy: from full HP it stays at 10 HP)
function dealDamage(s, db, attSlot, defSlot, base, log, opts = {}) {
  const { dmg, notes } = damageAgainst(s, db, attSlot, defSlot, base, opts), d = slotTop(s, db, defSlot), hp = hpOf(s, db, defSlot);
  let put = dmg;
  if (put >= hp && defSlot.damage === 0 && d.abilities.some(x => x.name === 'Sturdy') && abilitiesOn(s, db, defSlot)) { put = hp - 10; notes.push('Sturdy: resta a 10 PS'); }
  if (opts.attack && put >= hp && defSlot.damage === 0 && ownAbility(s, db, defSlot, 'Resolute Heart')) { put = hp - 10; notes.push('Resolute Heart: resta a 10 PS'); }
  if (opts.attack && !opts.ignoreEffects && put >= hp && defSlot.damage === 0 && ownerOf(s, attSlot) !== ownerOf(s, defSlot) && hasTool(s, db, defSlot, 'Survival Brace')) {
    put = hp - 10; notes.push('Survival Brace: resta a 10 PS, poi va negli scarti');
    const b = defSlot.tools.find(i => card(s, db, i).name === 'Survival Brace'); take(defSlot.tools, b); s.players[ownerOf(s, defSlot)].discard.push(b); }
  if (opts.attack && defSlot.damage + put >= hp && d.abilities.some(x => x.name === 'Durable Body') && abilitiesOn(s, db, defSlot)) {
    const h = R.coin(s); notes.push(`Durable Body · moneta: ${h ? 'testa, resta a 10 PS' : 'croce'}`); if (h) put = Math.max(0, hp - 10 - defSlot.damage); }
  if (put > 0 && opts.attack && ownAbility(s, db, defSlot, 'Smooth Coat') && ownerOf(s, attSlot) !== ownerOf(s, defSlot)) {
    const h = R.coin(s); notes.push(`Smooth Coat · moneta: ${h ? 'testa, nessun danno' : 'croce'}`); if (h) put = 0; }
  defSlot.damage += put;
  const dp = ownerOf(s, defSlot);
  if (put > 0 && opts.attack && (defSlot.fx || {}).ramOn === s.turn && ownerOf(s, attSlot) !== dp) { attSlot.damage += 60; log.push(`Ready to Ram: 6 segnalini danno su ${slotTop(s, db, attSlot).name}`); }
  if (put > 0 && opts.attack) {
    defSlot.hitBy = attSlot.cards[0]; defSlot.hitOn = s.turn;   // damaged by an attack this turn (for the prizes of Lillie's Pearl, Legendary Summit, Legacy Energy)
    if (dp != null && s.players[dp].active === defSlot && ownerOf(s, attSlot) !== dp) {
      const back = n => { attSlot.damage += n * 10; };
      if (energyNames(s, db, defSlot).includes('Spiky Energy')) { back(2); log.push(`Spiky Energy: 2 segnalini danno su ${slotTop(s, db, attSlot).name}`); }
      if (hasTool(s, db, defSlot, 'Punk Helmet') && d.types.includes('Darkness')) { back(4); log.push(`Punk Helmet: 4 segnalini danno su ${slotTop(s, db, attSlot).name}`); }
      if (ownAbility(s, db, defSlot, 'Incandescent Body')) { log.push('Incandescent Body:'); setCond(s, db, attSlot, 'burned', log); }
      if (hasTool(s, db, defSlot, 'Deluxe Bomb')) { back(12); const b = defSlot.tools.find(i => card(s, db, i).name === 'Deluxe Bomb'); defSlot.tools.splice(defSlot.tools.indexOf(b), 1); s.players[dp].discard.push(b);
        log.push(`Deluxe Bomb: 12 segnalini danno su ${slotTop(s, db, attSlot).name}, poi va negli scarti`); }
      if (hasTool(s, db, defSlot, 'Lucky Helmet')) { const k = draw(s, dp, 2); log.push(`Lucky Helmet: ${whoName(s, dp)} pesca ${k} carte`); }
      // Handheld Fan: an Energy of the attacker goes to one of its Benched Pokémon (chosen here: the one with the fewest Energy)
      if (hasTool(s, db, defSlot, 'Handheld Fan') && attSlot.energy.length) { const ap = ownerOf(s, attSlot), B = ap != null ? s.players[ap].bench : [];
        if (B.length) { const to = B.reduce((m, b) => b.energy.length < m.energy.length ? b : m, B[0]), i = attSlot.energy.pop(); to.energy.push(i);
          log.push(`Handheld Fan: ${card(s, db, i).name} passa da ${slotTop(s, db, attSlot).name} a ${slotTop(s, db, to).name}`); } }
    }
  }
  return { dmg: put, notes };
}

/* ---------- Knock Outs and the end of the game ---------- */
function checkKOs(s, db, log) {
  for (const p of [s.current, other(s.current)]) {
    const P = s.players[p];
    for (const ref of refs(s, p)) {
      const { slot, zone } = slotAt(s, ref);
      if (slot.damage < hpOf(s, db, slot)) continue;
      const top = slotTop(s, db, slot);
      let prizes = prizeValue(top);
      if (slot.hitOn === s.turn) {   // Knocked Out by damage from an attack: fewer prizes for some cards
        if (hasTool(s, db, slot, "Lillie's Pearl") && /^Lillie's /.test(top.name)) { prizes--; log.push('Lillie’s Pearl: 1 premio in meno'); }
        if (stadiumName(s, db) === 'Legendary Summit' && top.types.includes('Colorless')) { prizes--; log.push('Legendary Summit: 1 premio in meno'); }
        if (energyNames(s, db, slot).includes('Legacy Energy') && !P.legacyUsed) { prizes--; P.legacyUsed = true; log.push('Legacy Energy: 1 premio in meno'); }
        const O = s.players[other(p)], att = O.active && slotTop(s, db, O.active);
        if (p !== s.current && att && att.subtypes.includes('ex') && top.types.includes('Darkness') && hasAbility(s, db, p, 'Shadowy Concealment')) { prizes--; log.push('Shadowy Concealment: 1 premio in meno'); }
        prizes = Math.max(0, prizes);
        if (zone === 'active' && p !== s.current && s.extraPrize === s.turn) { prizes++; log.push('Mysterious Signal: 1 premio in più'); }
        if (p !== s.current && /^Hop's /.test(top.name)) P.koHopOn = s.turn;
        if (p !== s.current && O.active && ownAbility(s, db, slot, 'Fainting Spell')) { const h = R.coin(s); log.push(`Fainting Spell · moneta: ${h ? `testa, ${att.name} va KO` : 'croce'}`); if (h) O.active.damage = Math.max(O.active.damage, hpOf(s, db, O.active)); }
        // Maractus: 6 damage counters on the Attacking Pokémon, if it is still in play
        if (zone === 'active' && p !== s.current && ownAbility(s, db, slot, 'Exploding Needles')) { const by = inPlayOf(s, other(p)).find(x => x.cards[0] === slot.hitBy);
          if (by) { by.damage += 60; log.push(`Exploding Needles: 6 segnalini danno su ${slotTop(s, db, by).name}`); } }
        // Pecharunt: its player searches the deck for a card, once the Knock Outs are done
        if (p !== s.current && ownAbility(s, db, slot, 'Final Chain')) (s.koFx || (s.koFx = [])).push({ name: 'Pecharunt|Final Chain', player: p, card: slot.cards[slot.cards.length - 1] });
        if (zone === 'active' && O.briarOn === s.turn && other(p) === s.current && att && att.subtypes.includes('Tera')) { prizes++; O.briarOn = 0; log.push('Briar: 1 premio in più'); }
      }
      if (zone === 'active' && hasAbility(s, db, other(p), 'Wonder Kiss')) { const h = R.coin(s); log.push(`Wonder Kiss · moneta: ${h ? 'testa, 1 premio in più' : 'croce'}`); if (h) prizes++; }
      P.discard.push(...slot.cards, ...slot.energy, ...slot.tools);
      if (zone === 'active') P.active = null; else P.bench.splice(P.bench.indexOf(slot), 1);
      P.koOn = s.turn;
      if (slot.hitOn === s.turn && p !== s.current) P.koAttackOn = s.turn;
      if (/^Team Rocket's /.test(top.name)) P.koTROn = s.turn;   // by damage from an attack (Orichalcum Fang)   // for “if any of your Pokémon were Knocked Out during your opponent's last turn”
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
  // the Abilities that work when a Pokémon is Knocked Out and ask for a choice (Final Chain): one at a time, then back here
  if (!s.effect && s.koFx && s.koFx.length) {
    const k = s.koFx.shift();
    if (s.players[k.player].deck.length) { log.push(`${whoName(s, k.player)}: ${k.name.split('|')[1]} di ${k.name.split('|')[0]}`); s.effect = { kind: 'ability', ...k, ref: null, i: 0, vars: {} }; s.pending = null; return runEffect(s, db, log); }
  }
  // the last Tera Pokémon Knocked Out under Area Zero Underdepths: first the Bench goes down to 5, then the new Active is
  // chosen (Stellar Crown FAQ)
  if (trimBench(s, db, log)) return;
  // a Knocked Out Active Pokémon must be replaced from the Bench
  const need = [0, 1].filter(p => !s.players[p].active);
  s.pending = need.length ? { type: 'promote', players: need } : null;
}

/* ---------- Area Zero Underdepths ends: back to a Bench of 5 ---------- */
// when it leaves play, or for a player with no Tera Pokémon left: that player chooses which Benched Pokémon to discard
// (they are not Knocked Out: no prizes). If both have to, the player who played the Stadium goes first
const RULES = { 'Area Zero Underdepths': { steps: [
  { id: 'out', ask: (s, db, e) => { const P = s.players[e.player], n = P.bench.length - benchMax(s, db, e.player);
    return n > 0 ? { kind: 'slots', player: e.player, owner: e.player, options: P.bench.map((_, i) => `${e.player}:bench:${i}`), min: n, max: n,
      prompt: `La panchina torna a 5 posti: ${n === 1 ? 'quale' : `quali ${n}`} Pokémon scarti?` } : null; } },
  { do: (s, db, e, X, log) => { const P = s.players[e.player], out = (e.vars.out || []).map(r => slotAt(s, r).slot); if (!out.length) return;
    for (const sl of out) { P.bench.splice(P.bench.indexOf(sl), 1); P.discard.push(...sl.cards, ...sl.energy, ...sl.tools); }
    log.push(`${P.name} scarta dalla panchina ${out.map(sl => slotTop(s, db, sl).name).join(', ')}`); } }] } };
function trimBench(s, db, log) {
  if (s.phase !== 'play' || s.effect) return false;
  const first = s.areaZero ? s.areaZero.owner : s.current, p = [first, other(first)].find(q => s.players[q].bench.length > benchMax(s, db, q));
  if (p == null) { delete s.areaZero; return false; }
  s.pending = null;
  s.effect = { kind: 'rule', name: 'Area Zero Underdepths', player: p, card: s.areaZero ? s.areaZero.card : s.players[p].bench[0].cards[0], i: 0, vars: {} };
  runEffect(s, db, log); return true;
}

/* ---------- special conditions: the checkup between turns ---------- */
function checkup(s, db, log) {
  // 1. the Special Conditions, in the rulebook order: Poisoned, Burned, Asleep, Paralyzed (p. 15)
  const jungle = stadiumName(s, db) === 'Perilous Jungle';
  for (const p of [s.current, other(s.current)]) {
    const slot = s.players[p].active; if (!slot) continue;
    const c = slot.cond, t = slotTop(s, db, slot), name = t.name, o = s.players[other(p)].active;
    if (conditionImmune(s, db, slot) && (c.rot || c.poisoned || c.burned)) { slot.cond = { rot: '', poisoned: false, burned: false, paralyzedOn: 0 }; log.push(`${name} guarisce dalle condizioni speciali (${conditionImmune(s, db, slot)})`); continue; }
    if (c.poisoned) {
      // stronger poison from the attack (Crobat 2, Ariados 4, Team Rocket's Nidoking ex 8, Mega Dragalge ex 16), then the cards that add more
      const base = c.poisonN || 1, more = [];
      if (o && ownAbility(s, db, o, 'Toxic Subjugation')) more.push([5, 'Toxic Subjugation']);
      if (jungle && !t.types.includes('Darkness')) more.push([2, 'Perilous Jungle']);
      const n = base + more.reduce((k, m) => k + m[0], 0);
      slot.damage += 10 * n; log.push(`${name} è avvelenato: ${n} ${n === 1 ? 'segnalino' : 'segnalini'} danno${more.length ? ` (${more.map(m => m[1]).join(', ')})` : ''}`); }
    if (c.burned) {
      const mag = abilityCount(s, db, other(p), 'Magma Surge'), n = 2 + 3 * mag;
      slot.damage += 10 * n; const h = R.coin(s); log.push(`${name} è bruciato: ${n} ${n === 1 ? 'segnalino' : 'segnalini'} danno${mag ? ' (Magma Surge)' : ''} · moneta: ${h ? 'testa, guarisce' : 'croce, resta bruciato'}`); if (h) c.burned = false; }
    if (c.rot === 'asleep') { const h = R.coin(s); log.push(`${name} è addormentato · moneta: ${h ? 'testa, si sveglia' : 'croce, continua a dormire'}`); if (h) c.rot = '';
      else if (slot.damage && ownAbility(s, db, slot, 'Good Sleep')) { slot.damage = 0; log.push(`Good Sleep: ${name} resta addormentato e cura tutti i danni`); } }
    if (c.rot === 'paralyzed' && c.paralyzedOn && s.turn > c.paralyzedOn && p === s.current) { c.rot = ''; c.paralyzedOn = 0; log.push(`${name} non è più paralizzato`); }
  }
  // 2. the other effects "during Pokémon Checkup" (p. 15–16)
  const shroud = abilityCount(s, db, 0, 'Freezing Shroud') + abilityCount(s, db, 1, 'Freezing Shroud');
  if (shroud) for (const p of [s.current, other(s.current)]) for (const sl of inPlayOf(s, p)) { const t = slotTop(s, db, sl);
    if (t.name !== 'Froslass' && t.abilities.length) { sl.damage += 10 * shroud; log.push(`Freezing Shroud: ${shroud} ${shroud === 1 ? 'segnalino' : 'segnalini'} danno su ${t.name}`); } }
  for (const p of [s.current, other(s.current)]) {
    const a = s.players[p].active;
    if (a && ownAbility(s, db, a, 'Sand Stream')) for (const sl of inPlayOf(s, other(p))) { const t = slotTop(s, db, sl);
      if (t.subtypes.includes('Basic') && !countersBlocked(s, db, sl, p)) { sl.damage += 20; log.push(`Sand Stream: 2 segnalini danno su ${t.name}`); } }
  }
}

function startTurn(s, db, log) {
  const p = s.current, P = s.players[p];
  P.turns = (P.turns || 0) + 1;
  P.used = { energy: false, supporter: false, retreat: false, stadium: false };
  s.attacked = false; s.again = null;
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
  s.first = a.player; s.firstChosen = true;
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
  if (!isBasic(c) && !c.abilities.some(x => x.name === 'Explosiveness')) no(`${c.name} non è un Pokémon Base`);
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
  if (P.bench.length >= benchMax(s, db, p)) no(`La panchina è piena (massimo ${benchMax(s, db, p)} Pokémon)`);
  take(P.hand, a.card); log.push(`${P.name} mette ${c.name} in panchina`); toBenchSlot(s, db, p, a.card, log, s.phase === 'play');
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
function noPending(s) { if (s.pending && s.pending.type === 'choice') no(`Prima completa l’effetto di ${s.effect ? s.effect.name.split('|').reverse().join(' di ') : 'una carta'}. ${s.pending.prompt}`);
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
  const t = slotTop(s, db, slot);
  if (c.name === "Team Rocket's Energy" && !/^Team Rocket's /.test(t.name)) no('Team Rocket’s Energy si assegna solo ai Pokémon del Team Rocket');
  take(P.hand, a.card); slot.energy.push(a.card); P.used.energy = true;
  log.push(`${P.name} assegna ${c.name} a ${t.name}`);
  const on = ON_ATTACH[c.name];
  if (on && (!on.when || on.when(t))) { s.effect = { kind: 'attach', name: c.name, player: p, ref: a.target, card: a.card, i: 0, vars: {} }; runEffect(s, db, log); }
};

function evolveChecks(s, p, slot, what, into, db) {
  if (s.players[p].noEvolveOn === s.turn) no('In questo turno non puoi evolvere i Pokémon dalla mano (effetto di un attacco)');
  const boosted = s.players[p].active === slot && ownAbility(s, db, slot, 'Boosted Evolution');
  if (isFirstTurnOf(s, p) && !boosted) no('Non puoi evolvere i Pokémon durante il tuo primo turno');
  const forest = db && into && stadiumName(s, db) === 'Forest of Vitality' && into.types.includes('Grass') && slotTop(s, db, slot).types.includes('Grass');
  if (slot.playedTurn === s.turn && !forest && !boosted) no(`Non puoi evolvere un Pokémon messo in gioco in questo turno`);
  if (slot.evolvedTurn === s.turn) no(`${what} si è già evoluto in questo turno`);
}
H.evolve = (s, db, a, log) => {
  const p = main(s, a), P = s.players[p], c = card(s, db, a.card), { slot, p: owner } = slotAt(s, a.target);
  if (owner !== p) no('Puoi evolvere solo i tuoi Pokémon');
  if (!P.hand.includes(a.card)) no('Quella carta non è nella mano');
  const top = slotTop(s, db, slot);
  const rainbow = c.evolvesFrom === 'Eevee' && c.subtypes.includes('ex') && ownAbility(s, db, slot, 'Rainbow DNA');
  if (!isEvolution(c) || (c.evolvesFrom !== top.name && !rainbow)) no(`${c.name} non si evolve da ${top.name}`);
  evolveChecks(s, p, slot, top.name, c, db);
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
  evolveChecks(s, p, slot, top.name, c, db);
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
  // only Items: Pokémon Tools are a kind of Trainer of their own since Sword & Shield, an Item lock (Itchy Pollen, Oceanic Gloom)
  // does not stop them (a note of the group: Air Balloon refused after Itchy Pollen)
  if (kind === 'Item' && P.noItemsOn === s.turn) no('In questo turno non puoi giocare carte Strumento dalla mano (effetto di un attacco)');
  if (c.subtypes.includes('ACE SPEC') && inPlayOf(s, other(p)).some(sl => slotTop(s, db, sl).abilities.some(x => x.name === 'ACE Nullifier') && toolsOf(s, db, sl).length && abilitiesOn(s, db, sl))) no('Non puoi giocare carte ACE SPEC: l’avversario ha Genesect con un Oggetto Pokémon (ACE Nullifier)');
  const fx = (kind === 'Supporter' || kind === 'Item') && EFFECTS[c.name];
  if (fx && fx.can) { const w = fx.can(s, db, p, X); if (w) no(w); }
  if (kind === 'Supporter') {
    if (P.used.supporter) no('Hai già giocato una carta Aiuto in questo turno');
    if (p === s.first && isFirstTurnOf(s, p) && c.name !== "Team Rocket's Proton" && c.name !== 'Carmine') no('Chi inizia non può giocare carte Aiuto nel primo turno');
    take(P.hand, a.card); P.discard.push(a.card); P.used.supporter = true; if (/Team Rocket/.test(c.name)) P.used.trSupporter = true;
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
  // an Energy attached to this Pokémon provides this type (also a Special Energy that provides it, like Neo Upper Energy on a Stage 2)
  provides: (s, db, iid, slot, type) => unitsOf(s, db, iid, slot).some(u => u.includes(type) || u.includes('*')),
  card: (s, db, iid) => card(s, db, iid), nm: (s, db, iid) => nm(s, db, iid), take, draw: (s, p, n) => draw(s, p, n),
  shuffle: (s, arr) => R.shuffle(s, arr), coin: s => { const h = R.coin(s); if (s.bt) { s.bt.flips++; if (h) s.bt.heads++; } return h; }, backtrack: (s, db, again, log) => backtrack(s, db, again, log), refs, slot: (s, ref) => slotAt(s, ref).slot,
  top: (s, db, slot) => slotTop(s, db, slot), newSlot, clearFx, hpOf: (s, db, slot) => hpOf(s, db, slot), ownerOf,
  dealDamage: (s, db, a, d, n, log, o) => dealDamage(s, db, a, d, n, log, o), useAttackOf: (s, db, e, c, n, log) => useAttackOf(s, db, e, c, n, log), checkKOs: (s, db, log) => checkKOs(s, db, log),
  canPay: (s, db, e, c) => canPay(s, db, e, c), passive: (s, db, p, n) => passive(s, db, p, n),
  bench: (s, db, p, iid, log) => toBenchSlot(s, db, p, iid, log), benchMax: (s, db, p) => benchMax(s, db, p), setCond: (s, db, sl, c, log, opp) => setCond(s, db, sl, c, log, opp),
  heal: (s, db, sl, n, log) => heal(s, db, sl, n, log), shielded: (s, db, sl) => shieldedFromEffects(s, db, sl), countersBlocked: (s, db, sl, by) => countersBlocked(s, db, sl, by),
  energyOfType: (s, db, sl, t) => energyOfType(s, db, sl, t), ownAbility: (s, db, sl, n) => ownAbility(s, db, sl, n), hasAbility: (s, db, p, n) => hasAbility(s, db, p, n), isFirstTurnOf: (s, p) => isFirstTurnOf(s, p),
  // attack damage from a step (attacks whose damage depends on a choice: “you may discard… to do more damage”)
  hit: (s, db, e, target, base, log, name) => { if (!target || base <= 0) return; const r = dealDamage(s, db, X.slot(s, e.ref), target, base, log, { attack: name || e.name.split('|')[1], ...(e.kind === 'attack' ? flagsOf(ATTACKS[e.name]) : {}) });
    log.push(`${r.dmg} danni a ${slotTop(s, db, target).name}${r.notes.length ? ` (${r.notes.join(', ')})` : ''}`); }, stadiumName: (s, db) => stadiumName(s, db), abilityCount: (s, db, p, n) => abilityCount(s, db, p, n),
  retreatCost: (s, db, sl) => retreatCost(s, db, sl),
  discardStadium: (s, db, log) => { const st = s.stadium; if (!st) return; s.players[st.owner].discard.push(st.card, ...(st.half ? [st.half] : [])); s.stadium = null; log.push(`${card(s, db, st.card).name} viene scartato`); },
  evolveChecks: (s, p, sl, what, into, db) => evolveChecks(s, p, sl, what, into, db),
};
const flagsOf = fx => fx ? { ignoreEffects: fx.ignoreEffects, noWR: fx.noWR, noWeak: fx.noWeak, noRes: fx.noRes } : {};
const stepsOf = e => (e.kind === 'rule' ? RULES : e.kind === 'ability' ? ABILITIES : e.kind === 'attack' ? ATTACKS : e.kind === 'stadium' ? STADIUM_USES : e.kind === 'attach' ? ON_ATTACH : e.kind === 'tool' ? TOOL_USES : EFFECTS)[e.name].steps;
// a step may hand over to another effect (an attack that uses another Pokémon's attack): then go on with that one
function runEffect(s, db, log) {
  for (;;) {
    const e = s.effect; if (!e) break;
    const steps = stepsOf(e);
    if (e.i >= steps.length) { s.effect = null; if (e.kind === 'attack') { boomerangBack(s, db, log); if (offerBacktrack(s, db)) continue; } break; }
    const st = steps[e.i];
    if (st.when && !st.when(s, e)) { e.i++; continue; }
    if (st.ask) {
      const q = st.ask(s, db, e, X);
      if (!q) { e.i++; continue; }
      if (!q.options.length) { e.vars[st.id] = []; e.i++; if (q.min) log.push('Non c’è niente da scegliere: l’effetto non fa nulla'); continue; }   // nothing to choose (no fitting card, no Energy to discard…)
      s.pending = { type: 'choice', step: e.i, ...q, card: e.card };
      return;
    }
    if (st.do(s, db, e, X, log) === 'stop') return;   // the step started everything again by itself (Backtrack Badge)
    if (s.effect === e) e.i++;
  }
  checkKOs(s, db, log);
  if (s.endTurnNow && !s.pending && s.phase === 'play') { s.endTurnNow = false; H.endTurn(s, db, { player: s.current }, log); }
}
function boomerangBack(s, db, log) {
  const b = s.boomerang; if (!b) return; s.boomerang = null;
  const p = s.current, P = s.players[p], sl = inPlayOf(s, p).find(x => x.cards[0] === b.card); if (!sl) return;
  for (const i of b.ids) if (P.discard.includes(i)) { take(P.discard, i); sl.energy.push(i); log.push(`Boomerang Energy torna su ${slotTop(s, db, sl).name}`); }
}
// use an attack of another card as this attack (Night Joker, Seek Inspiration): its damage and its effects, done by the
// Pokémon that is attacking (its type for Weakness, “this Pokémon” is the attacker); the cost of the copied attack is not paid
function useAttackOf(s, db, e, srcCard, attackName, log) {
  const atk = srcCard.attacks.find(a => a.name === attackName); if (!atk) return;
  const key = `${srcCard.name}|${atk.name}`, fx = ATTACKS[key], P = s.players[e.player], O = s.players[other(e.player)], act = slotAt(s, e.ref).slot;
  const ne = { kind: 'attack', name: key, player: e.player, ref: e.ref, card: e.card, i: 0, vars: {} };
  log.push(`${P.name} usa ${atk.name} di ${srcCard.name}`);
  const base = fx && fx.manual ? 0 : fx && fx.damage ? fx.damage(s, db, ne, X, log) : parseInt(atk.damage, 10) || 0;
  if (O.active && base > 0) { const { dmg, notes } = dealDamage(s, db, act, O.active, base, log, { attack: atk.name, ...flagsOf(fx) }); log.push(`${dmg} danni a ${slotTop(s, db, O.active).name}${notes.length ? ` (${notes.join(', ')})` : ''}`); }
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
  if (st.check) { const w = st.check(picks, s, db, X, s.effect); if (w) no(w); }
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
  P.bench[a.bench] = act; P.active = to; to.cameOn = s.turn; P.used.retreat = true;
  log.push(`${P.name} ritira ${slotTop(s, db, act).name}${pay.length ? ` (scarta ${pay.map(e => nm(s, db, e)).join(', ')})` : ''}: attivo ${slotTop(s, db, to).name}`);
};

// switching by an effect (Switch, Boss's Orders, Pokémon Catcher...): any player's Active with one of their Benched
H.switch = (s, db, a, log) => {
  if (s.phase !== 'play') no('Ora non si può');
  const P = s.players[a.player], act = P.active, to = P.bench[a.bench];
  if (!to) no('Scegli un Pokémon della panchina');
  if (act) { clearFx(act); P.bench[a.bench] = act; } else P.bench.splice(a.bench, 1);
  P.active = to; to.cameOn = s.turn;
  log.push(`${P.name}: ${slotTop(s, db, to).name} diventa il Pokémon attivo${act ? ` al posto di ${slotTop(s, db, act).name}` : ''}`);
};

// after a Knock Out: a new Active from the Bench
H.promote = (s, db, a, log) => {
  if (!s.pending || s.pending.type !== 'promote' || !s.pending.players.includes(a.player)) no('Non c’è un Pokémon da sostituire');
  const P = s.players[a.player], to = P.bench[a.bench];
  if (!to) no('Scegli un Pokémon della panchina');
  P.bench.splice(a.bench, 1); P.active = to; to.cameOn = s.turn;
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
  if (!fx) { if (slot && !abilitiesOn(s, db, slot)) no(`${top.name} non ha Abilità finché è in gioco ${stadiumName(s, db)}`); log.push(`${P.name} usa l’abilità ${ab.name} di ${top.name}`); return; }
  if (slot && !abilitiesOn(s, db, slot)) no(`${top.name} non ha Abilità finché è in gioco ${stadiumName(s, db)}`);
  if (fx.passive) no(`${ab.name} è sempre attiva: non si usa`);
  if (fx.movesCounters && [0, 1].some(q => hasAbility(s, db, q, 'Watchful Eye'))) no(`${ab.name} non si può usare: c’è in gioco Patrat (Watchful Eye), i segnalini danno non si possono spostare`);
  if (fx.selfKO && [0, 1].some(q => hasAbility(s, db, q, 'Damp'))) no(`${ab.name} non si può usare: c’è in gioco Psyduck (Damp)`);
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
  // Dipplin, Festival Lead: with Festival Grounds in play it may attack twice (the second time also after a Knock Out)
  const again = s.attacked && s.again && act && act.cards[0] === s.again;
  if (s.attacked && !again) no('Hai già attaccato in questo turno');
  if (p === s.first && isFirstTurnOf(s, p)) no('Chi inizia non può attaccare nel primo turno');
  if (!act) no('Non c’è un Pokémon attivo');
  const top = slotTop(s, db, act);
  let src = top;
  if (a.from) {   // Mew ex, Memory Helix: an attack of one of the Benched Pokémon
    if (!(top.abilities.some(x => x.name === 'Memory Helix') && abilitiesOn(s, db, act))) no(`${top.name} non può usare gli attacchi dei Pokémon in panchina`);
    const f = slotAt(s, a.from); if (f.p !== p || f.zone !== 'bench') no('Scegli un tuo Pokémon in panchina'); src = slotTop(s, db, f.slot);
  }
  const atk = (src === top ? attacksOf(s, db, act) : src.attacks).find(x => x.name === a.name);
  if (!atk) no(`${src.name} non ha l’attacco ${a.name}`);
  if (act.cond.rot === 'asleep' || act.cond.rot === 'paralyzed') no(`${top.name} è ${act.cond.rot === 'asleep' ? 'addormentato' : 'paralizzato'} e non può attaccare`);
  if (!a.force && !canAttack(s, db, act, atk)) no(`${top.name} non ha le Energie per ${atk.name}`);
  const fxs = act.fx || {};
  if (ownAbility(s, db, act, 'Power Saver') && inPlayOf(s, p).filter(sl => /^Team Rocket's /.test(slotTop(s, db, sl).name)).length < 4) no(`${top.name} non può attaccare: servono almeno 4 Pokémon del Team Rocket in gioco (Power Saver)`);
  if (ownAbility(s, db, act, 'Restricted Activation') && s.players[p].hand.length < 10) no(`${top.name} attacca solo se hai almeno 10 carte in mano (Restricted Activation)`);
  if (fxs.noAttackOn === s.turn) no(`${top.name} non può attaccare in questo turno (effetto del suo attacco precedente)`);
  if (fxs.lock && fxs.lock.on === s.turn && fxs.lock.name === atk.name) no(`${top.name} non può usare ${atk.name} in questo turno`);
  if (fxs.lock && fxs.lock.on === 'active' && fxs.lock.name === atk.name) no(`${top.name} non può usare di nuovo ${atk.name} finché non lascia il posto di Pokémon attivo`);
  const afx = ATTACKS[`${atk.by || src.name}|${atk.name}`];
  if (afx && afx.can) { const w = afx.can(s, db, p, X); if (w) no(w); }
  const lead = !again && src === top && top.abilities.some(x => x.name === 'Festival Lead') && abilitiesOn(s, db, act) && stadiumName(s, db) === 'Festival Grounds';
  s.again = lead ? act.cards[0] : null;
  if (lead) log.push(`Festival Lead: ${top.name} potrà attaccare una seconda volta`);
  if (again) log.push(`Festival Lead: ${top.name} attacca di nuovo`);
  s.attacked = true;
  if (afx && afx.extraPrize) s.extraPrize = s.turn;
  // Boomerang Energy: if an effect of this attack discards it, it comes back to this Pokémon after attacking
  s.boomerang = act.energy.filter(i => card(s, db, i).name === 'Boomerang Energy').length ? { card: act.cards[0], ids: act.energy.filter(i => card(s, db, i).name === 'Boomerang Energy') } : null;
  if (act.cond.rot === 'confused') {
    const h = R.coin(s);
    if (!h) { act.damage += 30; log.push(`${top.name} è confuso · moneta: croce, l’attacco fallisce e si fa 3 segnalini danno`); checkKOs(s, db, log); return; }
    log.push(`${top.name} è confuso · moneta: testa, attacca`);
  }
  // Backtrack Badge: remember the game as it is now, to flip the coins of this attack again
  s.bt = null;
  if (hasTool(s, db, act, 'Backtrack Badge') && top.types.includes('Colorless') && P.backtrackOn !== s.turn) s.bt = { snap: clone(s), action: a, flips: 0, heads: 0, player: p };
  resolveAttack(s, db, a, log);
};
// the attack itself: base damage, then the effects of the text
function resolveAttack(s, db, a, log) {
  const p = s.current, P = s.players[p], O = s.players[other(p)], act = P.active, top = slotTop(s, db, act);
  const src = a.from ? slotTop(s, db, slotAt(s, a.from).slot) : top;
  const atk = (src === top ? attacksOf(s, db, act) : src.attacks).find(x => x.name === a.name);
  const key = `${atk.by || src.name}|${atk.name}`, fx = ATTACKS[key];
  const e = { kind: 'attack', name: key, player: p, ref: `${p}:active`, card: act.cards[act.cards.length - 1], i: 0, vars: {} };
  log.push(`${P.name}: ${top.name} usa ${atk.name}${src !== top || (atk.by && atk.by !== top.name) ? ` di ${atk.by || src.name}` : ''}`);
  const base = fx && fx.manual ? 0 : a.damage != null ? +a.damage : fx && fx.damage ? fx.damage(s, db, e, X, log) : parseInt(atk.damage, 10) || 0;
  if (O.active && base > 0) {
    const { dmg, notes } = dealDamage(s, db, act, O.active, base, log, { attack: atk.name, ...flagsOf(fx) });
    log.push(`${dmg} danni a ${slotTop(s, db, O.active).name}${notes.length ? ` (${notes.join(', ')})` : ''}`);
  }
  if (fx && fx.steps) { s.effect = e; runEffect(s, db, log); } else if (offerBacktrack(s, db)) runEffect(s, db, log); else checkKOs(s, db, log);
}
// after an attack that flipped coins: Backtrack Badge asks whether to flip them again
function offerBacktrack(s, db) {
  const b = s.bt; if (!b) return false;
  if (!b.flips) { s.bt = null; return false; }
  const act = s.players[b.player].active;
  s.effect = { kind: 'tool', name: 'Backtrack Badge', player: b.player, ref: `${b.player}:active`, card: act ? act.tools.find(i => card(s, db, i).name === 'Backtrack Badge') : null, i: 0, vars: {} };
  return true;
}
// yes: back to the game as it was before the attack (the random numbers go on), and the attack again; no: the results stay
function backtrack(s, db, again, log) {
  const b = s.bt; s.bt = null; if (!b || !again) return;
  const rng = s.rng;
  for (const k of Object.keys(s)) delete s[k];
  Object.assign(s, b.snap); s.rng = rng; s.bt = null;
  s.players[b.player].backtrackOn = s.turn;
  log.push('Backtrack Badge: i risultati delle monete non contano, si rilanciano');
  resolveAttack(s, db, b.action, log);
  return 'stop';
}

/* generic actions, for card effects done by hand (always written in the log) */
// damage counters on any Pokémon (amount in HP: 10 = 1 counter; negative heals), no Weakness/Resistance
H.damage = (s, db, a, log) => {
  if (s.phase !== 'play') no('Ora non si può');
  const { slot, p } = slotAt(s, a.target), name = slotTop(s, db, slot).name, n = +a.amount;
  if (!n || n % 10) no('I danni vanno a multipli di 10');
  if (n < 0) heal(s, db, slot, -n, log);
  else { slot.damage += n; log.push(`${n / 10} ${n === 10 ? 'segnalino' : 'segnalini'} danno su ${name} di ${whoName(s, p)}`); }
  checkKOs(s, db, log);
};
H.condition = (s, db, a, log) => {
  const { slot, p, zone } = slotAt(s, a.target), name = slotTop(s, db, slot).name, c = slot.cond;
  if (zone !== 'active') no('Le condizioni speciali riguardano solo il Pokémon attivo');
  const IT = { asleep: 'addormentato', confused: 'confuso', paralyzed: 'paralizzato', poisoned: 'avvelenato', burned: 'bruciato' };
  if (!IT[a.cond]) no('Condizione sconosciuta');
  const on = a.on !== false;
  if (on) { if (conditionImmune(s, db, slot)) no(`${name} non può avere condizioni speciali (${conditionImmune(s, db, slot)})`); setCond(s, db, slot, a.cond, log); return; }
  if (a.cond === 'poisoned' || a.cond === 'burned') c[a.cond] = false; else if (c.rot === a.cond) c.rot = '';
  log.push(`${name} di ${whoName(s, p)} non è più ${IT[a.cond]}`);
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
  if (P.bench.length >= benchMax(s, db, a.player)) no(`La panchina è piena (massimo ${benchMax(s, db, a.player)} Pokémon)`);
  take(P[a.from || 'hand'], a.card); toBenchSlot(s, db, a.player, a.card, log);
  log.push(`${P.name} mette ${c.name} in panchina${a.from && a.from !== 'hand' ? ` ${{ deck: 'dal mazzo', discard: 'dagli scarti' }[a.from] || ''}` : ''}${a.why ? ` (${a.why})` : ''}`);
};
H.drawCards = (s, db, a, log) => { const n = draw(s, a.player, a.n || 1); log.push(`${whoName(s, a.player)} pesca ${n} ${n === 1 ? 'carta' : 'carte'}${a.why ? ` (${a.why})` : ''}`); };
H.shuffle = (s, db, a, log) => { R.shuffle(s, s.players[a.player].deck); log.push(`${whoName(s, a.player)} rimescola il mazzo`); };
H.shuffleHandIntoDeck = (s, db, a, log) => { const P = s.players[a.player], n = P.hand.length; P.deck.push(...P.hand.splice(0)); R.shuffle(s, P.deck); log.push(`${P.name} rimescola ${n} carte della mano nel mazzo`); };
H.coin = (s, db, a, log) => { const h = R.coin(s); log.push(`Moneta${a.why ? ` (${a.why})` : ''}: ${h ? 'testa' : 'croce'}`); };
H.takePrize = (s, db, a, log) => { const P = s.players[a.player], n = Math.min(a.n || 1, P.prizes.length); P.hand.push(...P.prizes.splice(0, n)); log.push(`${P.name} prende ${n} ${n === 1 ? 'premio' : 'premi'}${a.why ? ` (${a.why})` : ''}`); checkKOs(s, db, log); };

H.endTurn = (s, db, a, log) => {
  const p = mine(s, a), P = s.players[p];
  if (P.active && hasTool(s, db, P.active, 'Powerglass') && P.powerglassOn !== s.turn && P.discard.some(i => isBasicEnergy(card(s, db, i)))) {
    P.powerglassOn = s.turn; s.endTurnNow = true;
    s.effect = { kind: 'tool', name: 'Powerglass', player: p, ref: `${p}:active`, card: P.active.tools[0], i: 0, vars: {} };
    return runEffect(s, db, log);
  }
  s.bt = null;
  log.push(`${s.players[p].name} termina il turno`);
  for (const sl of inPlayOf(s, p)) for (const i of [...sl.energy]) if (card(s, db, i).name === 'Ignition Energy') { take(sl.energy, i); s.players[p].discard.push(i); log.push(`Ignition Energy di ${slotTop(s, db, sl).name} viene scartata`); }
  // a Knock Out during Pokémon Checkup is not “by damage from an attack”, also for a Pokémon hit in this turn
  for (const q of [0, 1]) for (const sl of inPlayOf(s, q)) delete sl.hitOn;
  checkup(s, db, log); checkKOs(s, db, log);
  if (s.phase === 'over') return;
  s.current = other(p); s.turn++;
  startTurn(s, db, log);
};
H.concede = (s, db, a, log) => { if (s.phase === 'over') no('La partita è già finita'); s.phase = 'over'; s.winner = other(a.player); s.reason = `${whoName(s, a.player)} si arrende`; log.push(s.reason); };

H.useStadium = (s, db, a, log) => {
  const p = main(s, a), P = s.players[p];
  if (!s.stadium) no('Non c’è uno Stadio in gioco');
  const name = stadiumName(s, db), fx = STADIUM_USES[name];
  if (!fx) no(`${name} non si usa: il suo effetto è sempre attivo`);
  if (P.used.stadiumUse) no(`Hai già usato ${name} in questo turno`);
  if (fx.can) { const w = fx.can(s, db, p, X); if (w) no(w); }
  P.used.stadiumUse = true;
  log.push(`${P.name} usa lo Stadio ${name}`);
  s.effect = { kind: 'stadium', name, player: p, card: s.stadium.card, i: 0, vars: {} };
  runEffect(s, db, log);
};

export const ACTIONS = Object.keys(H);

export function apply(state, action, db) {
  const h = H[action && action.type]; if (!h) no(`Azione sconosciuta: ${action && action.type}`);
  const s = clone(state), log = [];
  // the Stadium that allows more than 5 Benched Pokémon: who played it, for when it ends
  if (stadiumName(s, db) === 'Area Zero Underdepths' && s.players.some(P => P.bench.length > BENCH)) s.areaZero = { owner: s.stadium.owner, card: s.stadium.card };
  h(s, db, action, log);
  if (s.areaZero && !s.pending) trimBench(s, db, log);   // another Stadium played, a Tera Pokémon back in the hand…
  return { state: s, log };
}
