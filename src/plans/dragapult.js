// Dragapult ex: the plan of the deck, from the typical list of the meta (4-4-3 Dreepy line, 2 Munkidori, Budew, Dunsparce
// line, Crispin, Risky Ruins) and from the logs of the bot playing it. Its own gameplay: two or three Dreepy lines first,
// Fire and Psychic on them (Phantom Dive, 200 and 6 damage counters on the Bench), Darkness only for Munkidori
// (Adrena-Brain moves the counters onto the opponent), Budew in the Active Spot early (Itchy Pollen locks the Items).
// Every hook gets (s, db, p, …, H): H holds the helpers of the bot. A hook that returns undefined leaves the choice to
// the general bot.
const LINE = new Set(['Dreepy', 'Drakloak', 'Dragapult ex']);
const line = c => LINE.has(c.name);
// the Dreepy lines in play, and those that already have both Energy of Phantom Dive (Fire and Psychic)
const lines = (s, db, p, H) => H.inPlayOf(s, db, p, line);
// the Pokémon has an Energy of this type attached
const has = (s, db, H, sl, type) => sl.energy.some(i => (H.card(s, db, i).name || '').startsWith(type));
const loaded = (s, db, p, H, skip) => H.refsOf(s, p).filter(r => r !== skip && line(H.top(s, db, H.slotOf(s, r)))
  && has(s, db, H, H.slotOf(s, r), 'Fire') && has(s, db, H, H.slotOf(s, r), 'Psychic')).length;
const named = (s, db, p, H, n) => H.inPlayOf(s, db, p, x => x.name === n);
const inHand = (s, db, p, H, n) => s.players[p].hand.filter(i => H.card(s, db, i).name === n).length;
const lock = (c, H) => c.attacks.some(a => H.LOCK.test(a.text || ''));
// no Supporter to play this turn (the gusts do not count: they do not set up)
const deadHand = (s, db, p, H) => { const P = s.players[p];
  return !P.used.supporter && !P.hand.some(i => { const c = H.card(s, db, i); return H.trainerKind(c) === 'Supporter' && !H.GUST.has(c.name); }); };
// Pokémon that never attack in this deck: no Energy for them
const NO_ENERGY = new Set(['Budew', 'Dunsparce', 'Dudunsparce', 'Meowth ex', 'Fezandipiti ex']);
// a Dragapult ex on the Bench ready for Phantom Dive (Fire and Psychic)
const readyOnBench = (s, db, p, H) => H.refsOf(s, p).some(r => r.includes('bench') && H.top(s, db, H.slotOf(s, r)).name === 'Dragapult ex'
  && has(s, db, H, H.slotOf(s, r), 'Fire') && has(s, db, H, H.slotOf(s, r), 'Psychic'));
// the Active cannot attack and cannot pay its Retreat Cost (Fezandipiti ex in the Active Spot from the start), while a
// Dragapult ex waits ready on the Bench: the Energy of the turn pays the retreat (a log: Phantom Dive two turns late)
const stuck = (s, db, p, ref, t, H) => ref.includes('active') && (NO_ENERGY.has(t.name) || H.mover(t)) 
  && H.slotOf(s, ref).energy.length < (t.retreat || 0) && readyOnBench(s, db, p, H) && !s.players[p].used.retreat;

// the Energy for Phantom Dive is not at risk: this one (en) does not complete a line (Fire and Psychic), no Drakloak nor Dragapult ex
// is there to be loaded first, and after this one at least another Energy of its type and two in all are left (hand, deck, prizes:
// the bot knows its own list, it counts what is on the table and in the discard pile)
const energyToSpare = (s, db, p, H, en) => {
  const P = s.players[p], type = (en || '').split(' ')[0], other = type === 'Fire' ? 'Psychic' : 'Fire';
  const mine = H.refsOf(s, p).map(r => H.slotOf(s, r)).filter(sl => line(H.top(s, db, sl)));
  if (mine.some(sl => H.top(s, db, sl).name !== 'Dreepy' || has(s, db, H, sl, other)) || P.hand.some(i => H.card(s, db, i).name === 'Drakloak')) return false;
  const left = [...P.hand, ...P.deck, ...P.prizes].map(i => H.card(s, db, i)).filter(c => c.supertype === 'Energy' && /^(Fire|Psychic)/.test(c.name));
  return left.length >= 3 && left.filter(c => c.name.startsWith(type)).length >= 2;
};
// Munkidori stuck in the Active Spot with Budew on the Bench, early in the game: an Energy to spare pays the retreat, Itchy Pollen
// locks the Items of an opponent who is still setting up (a note of the group, 1/1: never an Energy on Munkidori was too strict,
// it depends on the Energy left, as Phantom Dive needs two)
const freesBudew = (s, db, p, ref, t, H, en) => ref.includes('active') && H.mover(t) && s.turn <= 8 && !s.players[p].used.retreat
  && H.slotOf(s, ref).energy.length + 1 === (t.retreat || 0) && s.players[p].bench.some(sl => lock(H.top(s, db, sl), H)) && energyToSpare(s, db, p, H, en);

export const DRAGAPULT = {
  id: 'dragapult',
  name: 'Dragapult ex',
  status: 'dev',
  sources: ['Lista tipo del meta (Limitless)', 'Registri del bot'],
  match: names => names.has('Dragapult ex') && names.has('Dreepy'),
  // who goes first: always first (measured bot against bot on the top 8 decks of the meta: 79% first against 75% letting
  // the coin decide; the first Itchy Pollen of the opponent's Budew comes after our Dreepy are on the Bench anyway)
  goFirst: () => true,

  want(s, db, p, c, H) {
    const P = s.players[p], n = lines(s, db, p, H);
    const dreepyHand = inHand(s, db, p, H, 'Dreepy');
    // Dreepy first: two lines as soon as possible, a third one after (the deck loses when Dragapult ex has no successor)
    if (c.name === 'Dreepy') return n + dreepyHand < 2 ? 10 : n + dreepyHand < 3 ? 8.5 : 4;
    // the evolutions of the lines in play: never discarded, taken as soon as there is something to evolve
    // (the copies in the hand count themselves: as many as the Pokémon to evolve are all needed)
    const evo = (from, n) => { const k = named(s, db, p, H, from); return k > 0 && k >= inHand(s, db, p, H, n); };
    if (c.name === 'Drakloak') return evo('Dreepy', 'Drakloak') ? 9 : 6.5;
    if (c.name === 'Dragapult ex') return evo('Drakloak', 'Dragapult ex') ? 9.6 : 7;
    // Budew early: Itchy Pollen locks the Items the opponent sets up with
    if (lock(c, H)) return s.turn <= 5 && !named(s, db, p, H, c.name) ? 8.8 : 2;
    // the Energy of Phantom Dive while a line is not loaded; Darkness only for a Munkidori without it
    if (c.supertype === 'Energy') {
      if (/^(Fire|Psychic)/.test(c.name)) return loaded(s, db, p, H) < 2 ? 8 : 5;
      if (/^Darkness/.test(c.name)) return H.refsOf(s, p).some(r => H.mover(H.top(s, db, H.slotOf(s, r))) && !has(s, db, H, H.slotOf(s, r), 'Darkness')) ? 7 : 3;
    }
    if (H.mover(c)) return !named(s, db, p, H, c.name) && n >= 1 ? 7 : 3.5;
    if (c.name === 'Dunsparce') return !named(s, db, p, H, 'Dunsparce') && !named(s, db, p, H, 'Dudunsparce') ? 6.5 : 2.5;
    if (c.name === 'Dudunsparce') return named(s, db, p, H, 'Dunsparce') ? 7 : 3;
    if (c.name === 'Night Stretcher') return 7.5;
    if (c.name === 'Buddy-Buddy Poffin') return n < 2 ? 8.5 : 4;
    if (c.name === 'Risky Ruins') return 2.5;
    if (c.name === 'Crushing Hammer') return 4;
    // the small Pokémon ex are prizes for the opponent: Meowth ex only for a dead hand, Fezandipiti ex after a knock out
    if (c.name === 'Meowth ex') return deadHand(s, db, p, H) && P.hand.length <= 2 ? 8 : 2;
    if (c.name === 'Fezandipiti ex') return 3;
    if (c.name === 'Moltres') return 2.5;
  },

  // Basic Pokémon that wait in the hand: the liabilities, until they have something to do
  spare(s, db, p, c, H) {
    const P = s.players[p], n = P.bench.length, room = H.benchMax(s, db, p) - n;
    // the last places of the Bench belong to the Dreepy lines (at least three) and one Munkidori
    const linesLeft = Math.max(0, 3 - lines(s, db, p, H));
    if (!line(c) && room <= linesLeft && !(H.mover(c) && !named(s, db, p, H, c.name))) return true;
    if (c.name === 'Meowth ex') return !deadHand(s, db, p, H);
    if (c.name === 'Fezandipiti ex') return P.koOn !== s.turn - 1;   // Flip the Script: draw 3 if one of ours was knocked out in the last turn
    if (lock(c, H)) return n >= 1 && s.turn > 4;
    if (c.name === 'Moltres') return true;
    if (H.mover(c) && named(s, db, p, H, c.name) >= 1 && lines(s, db, p, H) < 3) return true;
    return false;
  },

  skip(s, db, p, a, H) {
    // no Dreepy or Drakloak goes into the Active Spot by choice if it cannot attack this turn: it is the next Dragapult ex, with its
    // Energy (a log of the group, 1/1: Dunsparce retreated for a loaded Drakloak on turn 9, knocked out by Talonflame ex). Another
    // one of the line, or a damaged Pokémon ex worth two prizes, may still leave the Active Spot
    if (a.type === 'retreat') { const A = s.players[p].active, now = A && H.top(s, db, A), t = H.top(s, db, s.players[p].bench[a.bench]);
      if (now && t && (t.name === 'Dreepy' || t.name === 'Drakloak') && !line(now) && !(H.isEx(now) && A.damage)) {
        return !s.players[1 - p].active || !H.bestAttack(s, db, p, `${p}:bench:${a.bench}`, `${1 - p}:active`); } }
    // Meowth ex after the Supporter of the turn is only two prizes for the opponent (a log of the group, 1/1: turn 15, as already for
    // N's Zoroark), unless the Bench is empty
    if (a.type === 'bench' && H.card(s, db, a.card).name === 'Meowth ex') return !!s.players[p].used.supporter && s.players[p].bench.length > 0;
    // the last Drakloak stays a Drakloak while a Dragapult ex is in play and it has no Energy to attack with: Recon Directive
    // (look at 2, take 1) finds the pieces turn after turn (a log of the group, 20/12: both Drakloak evolved with no Energy,
    // and two turns with nothing to attack with nor to search)
    if (a.type === 'evolve' && H.card(s, db, a.card).name === 'Dragapult ex') { const sl = H.slotOf(s, a.target);
      if (!sl.energy.length && named(s, db, p, H, 'Dragapult ex') >= 1 && named(s, db, p, H, 'Drakloak') === 1) return true; }
    if (a.type === 'attachEnergy') {
      const t = H.top(s, db, H.slotOf(s, a.target)), e = H.card(s, db, a.card).name, sl = H.slotOf(s, a.target);
      if (stuck(s, db, p, a.target, t, H) || freesBudew(s, db, p, a.target, t, H, e)) return false;
      if (NO_ENERGY.has(t.name)) return true;
      // Darkness only on Munkidori (Adrena-Brain), and only one
      if (/^Darkness/.test(e)) return !H.mover(t) || has(s, db, H, sl, 'Darkness');
      // Fire and Psychic on the Dreepy lines, never on Munkidori (the first Energy on Munkidori instead of Dreepy: a note
      // of the group); Munkidori is there for Adrena-Brain, not for Mind Bend
      if (H.mover(t)) return true;
      // a line takes the type it misses, not a second copy of the one it has
      if (line(t)) { const type = e.split(' ')[0]; return has(s, db, H, sl, type) && sl.energy.length < 2; }
      if (t.name === 'Moltres') return !/^Fire/.test(e) || !a.target.includes('active');
    }
    // Risky Ruins puts 2 damage counters on every Basic Pokémon (not Darkness) benched from the hand, ours too:
    // not while our own lines are still coming down
    if (a.type === 'playTrainer' && H.card(s, db, a.card).name === 'Risky Ruins') return !ruinsTime(s, db, p, H);
    // Ultra Ball never throws away the Dreepy line (see want: it discards the least wanted cards)
    return false;
  },

  hold(s, db, p, c, H) {
    if (c.name === 'Risky Ruins') return !ruinsTime(s, db, p, H);
    // Ultra Ball discards two cards: not when the only cards to discard are the Dreepy line or the Energy of Phantom Dive
    // (a log: two Drakloak discarded to take a third one)
    if (c.name === 'Ultra Ball') { const P = s.players[p], own = P.hand.filter(i => H.card(s, db, i) !== c && H.card(s, db, i).name !== 'Ultra Ball');
      const cheap = own.filter(i => { const w = DRAGAPULT.want(s, db, p, H.card(s, db, i), H); return (w === undefined ? 5 : w) < 8; }).length;
      return cheap < 2; }
    // Unfair Stamp only after one of ours was knocked out (the card says so): the engine checks it
  },

  supScore(s, db, p, c, H) {
    // Crispin: two Energy of different types, one to the hand and one attached: a Dreepy line loaded in one turn
    if (c.name === 'Crispin') { const need = H.refsOf(s, p).some(r => { const sl = H.slotOf(s, r); return line(H.top(s, db, sl)) && !(has(s, db, H, sl, 'Fire') && has(s, db, H, sl, 'Psychic')); });
      return need && loaded(s, db, p, H) < 2 ? 8.5 : 4; }
    // setting up (fewer than two lines): Lillie's Determination digs the deck for the Dreepy
    if (c.name === "Lillie's Determination" && lines(s, db, p, H) < 2) return 9;
  },

  // Budew in the Active Spot early (Itchy Pollen: no Items for the opponent next turn), while no Dragapult ex can attack
  activeBonus(s, db, p, ref, H) {
    const t = H.top(s, db, H.slotOf(s, ref));
    if (lock(t, H) && (s.turn <= 6 || !loaded(s, db, p, H))) return 80;
    // a Dreepy is not the wall: it is the future Dragapult ex
    if (t.name === 'Dreepy' && s.turn <= 4) return -40;
  },

  // the value of an Energy (iid) on this Pokémon (also for Crispin and the other effects that attach): a number replaces the
  // value of the general bot, { bonus } adds to it
  energy(s, db, p, ref, t, H, iid) {
    const sl = H.slotOf(s, ref), e = iid ? H.card(s, db, iid).name : '';
    if (stuck(s, db, p, ref, t, H) || freesBudew(s, db, p, ref, t, H, e)) return 95;
    if (NO_ENERGY.has(t.name)) return 0;
    // Darkness: Munkidori's, one is enough; nowhere else
    if (/^Darkness/.test(e)) return H.mover(t) && !has(s, db, H, sl, 'Darkness') ? 90 : 0;
    if (H.mover(t)) return 0;
    if (!line(t)) return;
    if (has(s, db, H, sl, 'Fire') && has(s, db, H, sl, 'Psychic')) return 0;   // loaded: the next Energy goes on another line
    if (e && has(s, db, H, sl, e.split(' ')[0])) return 1;   // the type it has already: Phantom Dive needs the other one
    // the most evolved line first (it attacks sooner), Drakloak and Dragapult ex before Dreepy
    return { bonus: 40 + (t.name === 'Dragapult ex' ? 40 : t.name === 'Drakloak' ? 25 : 0) + sl.energy.length * 20 };
  },
};

// Risky Ruins: once our Bench is set up (three lines, or the Bench full), or against a Stadium of the opponent
function ruinsTime(s, db, p, H) {
  const P = s.players[p], st = s.stadium;
  if (st && st.owner !== p) return true;
  const basicsInHand = P.hand.some(i => { const c = H.card(s, db, i); return H.isBasic(c) && !c.types.includes('Darkness'); });
  return !basicsInHand && (lines(s, db, p, H) >= 3 || P.bench.length >= H.benchMax(s, db, p) - 1);
}
