// N's Zoroark ex: the plan of the deck, from the guide of a friend of the group and from the interview of Vinícius
// Fernandez (1st at LAIC São Paulo 2026 with this list). Night Joker copies the attack of a benched N's Pokémon:
// Zorua lines on the Bench first, one N's Zekrom as the attack to copy (it needs no Energy), the Energy on Zoroark,
// Pecharunt ex on the Bench to bring Zoroark in for free every turn, Trade never discards the key pieces.
// Every hook gets (s, db, p, …, H): H holds the helpers of the bot. A hook that returns undefined leaves the choice to
// the general bot.
export const ZOROARK = {
  id: 'zoroark',
  name: "N's Zoroark",
  status: 'dev',   // 'dev': being written · 'pro': complete and checked by playing against it
  sources: ['Guida a Zoroark (amico del gruppo)', 'Vinícius Fernandez, intervista dopo il LAIC 2026'],
  match: names => names.has("N's Zoroark ex"),

  // who goes first, knowing the opponent's archetype (Vinícius): first against Alakazam, Slowking, Hydreigon and Hydrapple
  // (no Budew of theirs to fear, Zoroark evolves before them, a turn 2 Judge and knock out); second against everything else
  // (no Itchy Pollen on turn 1 from Dragapult, no attack on turn 1 from Talonflame, the mirror broken with Budew)
  goFirst: (s, db, p, H) => H.oppSeen(s, db, p).some(c => /Alakazam|Slowking|Hydreigon|Hydrapple/.test(c.name)),

  // how much the bot wants a card (searches, discards, Trade)
  want(s, db, p, c, H, iid) {
    // Zorua first, always: evolved into N's Zoroark ex it is the engine (Trade) and the attacker of the deck; N's Zekrom
    // (the damage Zoroark copies) after the first Zorua (a note of the group: Poké Pad took Zekrom with no Zorua in play)
    // Zorua is searched first until two are in play or in the hand (counted with the hand: extra copies are ordinary cards)
    const zHand = s.players[p].hand.filter(i => { const h = H.card(s, db, i); return H.isBasic(h) && H.futureForms(s, db, p, h).some(H.copier); }).length;
    if (H.isBasic(c) && H.futureForms(s, db, p, c).some(H.copier) && lines(s, db, p, H) + zHand < 2) return 9.5;
    if (H.copySource(c)) return H.inPlayOf(s, db, p, H.copySource) ? 7.5 : lines(s, db, p, H) + zHand >= 1 ? 10 : 8.5;   // N's Zekrom: the damage of the deck
    // while no Zoroark ex is loaded the deck is still setting up: Lillie's Determination (6 or 8 new cards, the Zorua and the
    // Basic Pokémon still missing) comes before the cards of a knock out that is not there yet (a note of the group: Meowth ex
    // took Black Belt's Training on turn 4 with no knock out on Dragapult ex in sight)
    if (c.name === "Lillie's Determination" && !readyLines(s, db, p, H)) return 8.5;
    if (c.name === "Black Belt's Training" && !readyLines(s, db, p, H) && !s.players[p].hand.some(i => H.card(s, db, i).name === c.name)) return 5;
    // a hand left empty with no Supporter for next turn: Meowth ex (Last-Ditch Catch, a Supporter from the deck: Lillie's
    // Determination) before a second Zorua, also on turn 1 going first (a note of the group: turn 1 ended with no cards)
    if (searchesSupporter(c) && !H.inPlayOf(s, db, p, searchesSupporter) && deadHand(s, db, p, H) && s.players[p].hand.length <= 1
      && s.players[p].bench.length < H.benchMax(s, db, p)) return 9.7;
    // otherwise Meowth ex only with a dead hand: no Supporter and nothing left to go on with the setup (Poffin, Ultra Ball,
    // Poké Pad, Secret Box); an Ultra Ball spent on it early is better spent on Budew (a note of the group)
    if (searchesSupporter(c) && !(deadHand(s, db, p, H) && !s.players[p].hand.some(i => SETUP.test(H.card(s, db, i).name)))) return 3;
    // Yveltal (in the lists from December 2026): Clutch and Dark Feather (110, not a Pokémon ex) are the damage against Crustle
    // (Mysterious Rock Inn); otherwise it comes after the Zorua: Poké Pad took it instead of N's Zorua on turn 2 and the first
    // N's Zoroark ex came on turn 14 (a log of the group against Dragapult, 20/12)
    if (c.name === 'Yveltal') return rockInn(s, db, p, H) ? 8 : lines(s, db, p, H) + zHand >= 2 ? 5.5 : 4;
    // Budew early in the game: Itchy Pollen locks the Items the opponent sets up with (Poké Pad, Fighting Gong, Premium Power Pro…)
    if (s.turn <= 6 && c.attacks.some(a => H.LOCK.test(a.text || '')) && !H.inPlayOf(s, db, p, x => x.name === c.name)) return 9;
    // against Crustle (Mysterious Rock Inn: no damage from Pokémon ex) the damage is Shred (70, copied by Night Joker) and
    // Munkidori moving 3 damage counters every turn (a note of the group): one Munkidori in play, never discarded
    // (only with a free place on the Bench: an Ultra Ball for a Munkidori that cannot go down is two cards lost, a log of the group)
    if (H.mover(c) && rockInn(s, db, p, H) && H.inPlayOf(s, db, p, H.mover) < 1 && s.players[p].bench.length < H.benchMax(s, db, p)) return 9;
    // and a second one: two Adrena-Brain a turn, six damage counters (the same game: both Munkidori on the Bench by turn 3)
    if (H.mover(c) && rockInn(s, db, p, H) && H.inPlayOf(s, db, p, H.mover) < 2 && s.players[p].bench.length < H.benchMax(s, db, p)) return 7;
    // otherwise Munkidori after the first two Zorua: a tie at 9.5 gave Poké Pad to Munkidori on turn 2 (a log of the group)
    if (H.mover(c) && !rockInn(s, db, p, H) && lines(s, db, p, H) + zHand < 2) return 6.5;
    if (c.name === 'Night Stretcher') return 7.5;
    // the Energy of the second attacker: kept and taken back (Night Stretcher) while fewer than two Zoroark are loaded
    // the Energy of this turn (not attached yet) is never what Trade or Ultra Ball throws away
    // only the first copies in the hand: with three Darkness Energy in the hand the third one is what Ultra Ball discards, not
    // Judge and the second Ultra Ball (a log of the group against Dragapult, 20/12: turn 2 with one Zorua and no Supporter)
    if (c.supertype === 'Energy' && /Darkness/.test(c.name)) { const dk = s.players[p].hand.filter(i => /Darkness/.test(H.card(s, db, i).name)), k = dk.indexOf(iid);
      if (k >= 2 || (k === 1 && readyLines(s, db, p, H) >= 1)) return 4.5; }
    if (c.supertype === 'Energy' && /Darkness/.test(c.name) && !s.players[p].used.energy) return 8.5;
    if (c.supertype === 'Energy' && /Darkness/.test(c.name) && readyLines(s, db, p, H) < 2) return 8;
    // the cards of the knock out (Gravity Mountain, Black Belt's Training, Binding Mochi): kept for their turn, not traded away
    // Against a Pokémon that Rampaging Thunder (250) does not knock out by itself (Dragapult ex, 320) they are the knock out:
    // both copies of Binding Mochi kept, no Ultra Ball discards them (a note of the group: two Mochi discarded on turn 6,
    // and no knock out on Dragapult ex later)
    if (ZOROARK.finisher.has(c.name)) { const two = s.players[p].hand.filter(i => H.card(s, db, i).name === c.name).length >= 2;
      return bigOpp(s, db, p, H) ? (two ? 6.5 : 7.5) : two ? 4.5 : 6.5; }
    if (H.GUST.has(c.name) && c.name !== 'Cyrano') return 7;   // Boss's Orders: not a card to Trade away
    if (H.pivot(c) && !H.inPlayOf(s, db, p, H.pivot)) return 6.5;
    // N's PP Up: the Energy of the deck from the discard pile, for the whole game. Discarded (Secret Box, Trade) only once
    // a search has shown that copies are left in the deck: before, the others may be prized (a note of the group)
    if (c.name === "N's PP Up") { const k = H.deckLeft(s, db, p, c.name), h = s.players[p].hand.filter(i => H.card(s, db, i).name === c.name).length;
      return k === null ? (h >= 3 ? 5.5 : 6.5) : k >= 2 ? 4.5 : k === 1 ? (h >= 2 ? 5.5 : 6.5) : 7; }
    // more N's Zoroark ex in the hand than Zorua to evolve (in play and in the hand): the extra copies are what to discard
    if (H.copier(c) && !H.isBasic(c)) { const P = s.players[p], inHand = P.hand.filter(i => H.card(s, db, i).name === c.name).length;
      const targets = H.inPlayOf(s, db, p, x => x.name === c.evolvesFrom) + P.hand.filter(i => H.card(s, db, i).name === c.evolvesFrom).length;
      if (inHand > Math.max(1, targets)) return 3.5; }
    if (H.isEx(c) && H.isBasic(c) && !H.copier(c) && c.hp <= 210 && H.spreadOpp(s, db, p)) return 2;   // Meowth, Pecharunt, Fezandipiti against Dragapult: easy prizes
    if (/Poffin|Nest Ball/.test(c.name) && lines(s, db, p, H) >= 3) return 1;   // the board is there: the first card to Trade away
    // the pieces of the knock out are in the prizes (seen in a search of the deck): the damage comes from Munkidori and Binding Mochi
    const pr = H.prized(s, db, p), lost = ['Gravity Mountain', "Black Belt's Training"].filter(n => pr.has(n)).length;
    if (lost && (H.mover(c) || c.name === 'Binding Mochi')) return 6.5 + lost;
  },

  // a Basic Pokémon that waits in the hand instead of going onto the Bench
  // kept once in play: a second Pecharunt ex is a Bench place and two prizes for nothing
  pivot1: (s, db, p, c, H) => H.pivot(c) && H.inPlayOf(s, db, p, H.pivot) > 0,

  spare(s, db, p, c, H) {
    const P = s.players[p], n = P.bench.length, noSource = !H.inPlayOf(s, db, p, H.copySource);
    // Meowth ex (Last-Ditch Catch, a Supporter from the deck): only with a dead hand, no Supporter to play this turn (Vinícius)
    // and never under Team Rocket's Watchtower, which takes that Ability away (see skip)
    if (searchesSupporter(c)) return !deadHand(s, db, p, H) || stadiumIs(s, db, H, "Team Rocket's Watchtower");
    // Budew attacks from the Active Spot (Itchy Pollen): on the Bench it takes the place of a Zorua; never with a dead hand
    if (c.attacks.some(a => H.LOCK.test(a.text || '')) && (n >= 2 || deadHand(s, db, p, H))) return true;
    // the last places of the Bench for Zorua and the Pokémon whose attack Zoroark copies, not for liabilities (one Munkidori is welcome)
    if (n >= H.benchMax(s, db, p) - (noSource ? 2 : 1) && !H.copySource(c) && !H.futureForms(s, db, p, c).some(H.copier) && !(H.mover(c) && H.inPlayOf(s, db, p, x => x.name === c.name) < (rockInn(s, db, p, H) ? 2 : 1))) return true;
    // against Dragapult small Pokémon ex are easy prizes; the first Pecharunt ex goes down all the same (Vinícius: always Pecharunt and Zekrom on the Bench)
    if (H.spreadOpp(s, db, p) && n >= 2 && H.isEx(c) && c.hp <= 210 && !H.copier(c) && !(H.pivot(c) && !H.inPlayOf(s, db, p, H.pivot))) return true;
    // against Crustle the last place of the Bench is Munkidori's: no other Basic Pokémon ex (Fezandipiti, Meowth) takes it
    if (crowdsRockInn(s, db, p, c, H)) return true;
    // one Pecharunt ex is enough: a second one is a Bench place and two prizes for nothing
    if (H.pivot(c) && H.inPlayOf(s, db, p, H.pivot)) return true;
    // one N's Zekrom is enough
    if (H.copySource(c) && !noSource && n >= 2) return true;
    return false;
  },

  // moves never made: Meowth ex onto the Bench when its Ability can do nothing (Team Rocket's Watchtower in play, or the
  // Supporter of the turn already played): there it is only two prizes for the opponent (a note of the group)
  // N's Zekrom gets no Energy from the hand while a Zorua or a Zoroark ex still needs one for Night Joker: its own attack
  // (Shred) knocks out nothing without a Boss's Orders, the Energy is worth more on the attacker of next turn (a note of the group)
  skip(s, db, p, a, H) {
    // against Crustle no attack that knocks out Azurill (see spareTarget)
    // nor the knock out of a Pokémon ex stuck in the Active Spot: with one Energy more it still cannot attack nor retreat, so it
    // stays there, Crustle waits behind it and Munkidori moves the damage counters of N's Zoroark ex onto it, healing while it
    // hits (a note of the group, 21/12: Mega Kangaskhan ex at 250 of 300, finished by Munkidori two turns later).
    // A knock out that wins the game is always taken
    if (a.type === 'attack') { const O = s.players[1 - p], P = s.players[p], oa = `${1 - p}:active`;
      if (!O.active || !P.active || !rockInn(s, db, p, H)) return false;
      // attack by attack: only the one that knocks it out is left out, another one (Shred instead of Rampaging Thunder) is fine
      const b = H.attackResult(s, db, p, `${p}:active`, oa, a.name); if (!b || !b.ko || b.prizes >= P.prizes.length) return false;
      // Azurill in the Active Spot only with Gravity Gemstone: with its free retreat it is just a wall that moves away (in games
      // against the list with no Gemstone, leaving it there cost a game in seven)
      if (ZOROARK.spareTarget(s, db, p, oa, H)) return O.active.tools.some(i => H.card(s, db, i).name === 'Gravity Gemstone');
      const t = H.top(s, db, O.active), e = O.active.energy.length + 1;
      const stuck = H.isEx(t) && t.attacks.every(x => x.cost.filter(c => c !== 'Free').length > e) && H.retreatCost(s, db, O.active) > e;
      const munk = H.refsOf(s, p).some(r => { const x = H.slotOf(s, r); return H.mover(H.top(s, db, x)) && x.energy.length > 0; });
      return stuck && munk; }
    if (a.type === 'attachEnergy') { const t = H.top(s, db, H.slotOf(s, a.target));
      // never on Budew: Itchy Pollen costs nothing and it retreats for free (a note of the group)
      if (t.attacks.some(x => H.LOCK.test(x.text || ''))) return true;
      // nor Meowth ex and Pecharunt ex on the Bench: they never attack (a note of the group: a Darkness Energy on Meowth ex)
      if (a.target.includes('bench') && (searchesSupporter(t) || H.pivot(t))) return true;
      // nor Yveltal while a Zorua or a Zoroark ex still misses the Energy of Night Joker (except against Crustle: Dark Feather)
      if (t.name === 'Yveltal' && !rockInn(s, db, p, H) && H.refsOf(s, p).some(r => { const x = H.slotOf(s, r), u = H.top(s, db, x); return (H.copier(u) || H.futureForms(s, db, p, u).some(H.copier)) && x.energy.length < 2; })) return true;
      return H.copySource(t) && H.refsOf(s, p).some(r => { const x = H.slotOf(s, r), u = H.top(s, db, x); return (H.copier(u) || H.futureForms(s, db, p, u).some(H.copier)) && x.energy.length < 2; }); }
    // Trade (discard 1, draw 2) stops when the deck is almost over: the game was lost by having no card to draw on turn 23
    // after Trade on turn 22 drew nothing (a log of the group)
    // nor when the hand is just the Energy of this turn: Trade would discard it, and with it the retreat of a stuck Active
    // (Meowth ex brought in by Boss's Orders) and the attack of a loaded Zoroark ex (a note of the group: Trade discarded the
    // only Darkness Energy, then four turns with Meowth ex stuck in the Active Spot)
    if (a.type === 'ability' && a.name === 'Trade') { const P = s.players[p];
      return P.deck.length <= 4 || (!P.used.energy && P.hand.length === 1 && H.card(s, db, P.hand[0]).supertype === 'Energy'); }
    if (a.type !== 'bench') return false;
    const c = H.card(s, db, a.card);
    // also when the bot tries its moves in copies of the game (level 2): there Fezandipiti ex went onto the Bench for Flip the
    // Script and took the place of N's Zekrom, then discarded by Trade (a log of the group against Crustle, 20/12)
    if (crowdsRockInn(s, db, p, c, H)) return true;
    return searchesSupporter(c) && (stadiumIs(s, db, H, "Team Rocket's Watchtower") || !!s.players[p].used.supporter);
  },

  // cards kept in the hand for the turn they make a knock out (see finisher)
  finisher: new Set(['Gravity Mountain', "Black Belt's Training", 'Binding Mochi']),
  hold(s, db, p, c, H) {
    if (ZOROARK.finisher.has(c.name)) return true;
    const P = s.players[p], O = s.players[1 - p], tower = oppColorlessAbility(s, db, p, H);
    // Team Rocket's Watchtower only against Colorless Pokémon with Abilities (Kangaskhan, Talonflame, Meowth…): it never touches Zoroark
    // and after Meowth ex: played first, the Stadium takes away the Ability Meowth is played for (a note of the group)
    if (c.name === "Team Rocket's Watchtower") return !tower || meowthFirst(s, db, p, H);
    // N's PP Up gives an Energy to a Benched N's Pokémon: kept until a Zorua or a Zoroark ex on the Bench can use it, never
    // on N's Zekrom (a note of the group: N's PP Up on Zekrom with no Zoroark left)
    if (c.name === "N's PP Up") return !s.players[p].bench.some(sl => { const u = H.top(s, db, sl); return H.copier(u) || H.futureForms(s, db, p, u).some(H.copier); });
    // N's Castle (no Retreat Cost for N's Pokémon) is the Stadium of every other turn
    if (c.name === "N's Castle") return tower && P.hand.some(i => H.card(s, db, i).name === "Team Rocket's Watchtower");
    // Special Red Card: against a hand worth taking away (3 cards back in exchange)
    if (c.name === 'Special Red Card') return O.hand.length < 4 || (P.used.supporter && O.hand.length <= 4);
    return false;
  },

  // Supporters: Judge in the turn of a knock out against a full hand (the opponent answers with 4 cards and one Pokémon less)
  supScore(s, db, p, c, H) {
    if (c.name !== 'Judge') return;
    const O = s.players[1 - p], me = s.players[p].active ? `${p}:active` : null, opp = O.active ? `${1 - p}:active` : null;
    const ko = me && opp && H.refsOf(s, p).some(r => { const b = H.bestAttack(s, db, p, r, opp); return b && b.ko; });
    if (ko && O.hand.length >= 4) return 9.5;
    // behind in the prize race, against a full hand: the comeback of the deck (Judge, Special Red Card, Watchtower)
    if (s.players[p].prizes.length > O.prizes.length && O.hand.length >= 5) return 8.5;
  },

  // a Pokémon left alone against Crustle: Azurill (no damage, one prize) is not on the way to the six prizes (the two Mega
  // Kangaskhan ex); in the Active Spot with Gravity Gemstone it makes the opponent spend an Energy to retreat it instead of
  // giving it to Crustle, while N's Zoroark switches for free (Pecharunt ex, N's Castle): a note of the group, 21/12
  spareTarget(s, db, p, ref, H) {
    if (!rockInn(s, db, p, H)) return false;
    const t = H.top(s, db, H.slotOf(s, ref));
    return !!t && !H.isEx(t) && !t.attacks.some(x => (parseInt(x.damage, 10) || 0) > 0);
  },

  // against Crustle the prizes are the Mega Kangaskhan ex (three each): Boss's Orders brings one in even with no knock out,
  // Rampaging Thunder (250, copied by Night Joker) leaves it stuck in the Active Spot (Retreat 3, Run Errand off under Team
  // Rocket's Watchtower) and Munkidori, Shred or Black Belt's Training finish it (a game of the group, 21/12: the two Mega
  // Kangaskhan ex were five of the six prizes)
  gustTo(s, db, p, H) {
    if (!rockInn(s, db, p, H) || !s.players[p].active) return null;
    const O = s.players[1 - p]; let best = null, bv = 0;
    O.bench.forEach((sl, k) => { const t = H.top(s, db, sl), r = `${1 - p}:bench:${k}`; if (!H.isEx(t)) return;
      const b = H.bestAttack(s, db, p, `${p}:active`, r); if (!b || b.dmg < 150) return;
      const v = b.prizes * 100 + H.retreatCost(s, db, sl) * 20 + b.dmg / 10; if (v > bv) { bv = v; best = r; } });
    return best;
  },

  // a Benched Pokémon worth more in the Active Spot than its damage says: Budew early in the game, Itchy Pollen locks the
  // opponent's Items (Poffin, Ultra Ball, Crushing Hammer) for a turn; worth a cheap retreat (a note of the group)
  activeBonus(s, db, p, ref, H) {
    const t = H.top(s, db, H.slotOf(s, ref));
    // Pecharunt ex in the Active Spot against an Active of the type of its Weakness (Fighting: Mega Lucario ex) is a knock out and
    // two prizes for the opponent: it stays on the Bench, where Subjugating Chains brings Zoroark in (a note of the group)
    if (H.pivot(t)) { const O = s.players[1 - p], oa = O.active && H.top(s, db, O.active);
      if (oa && (t.weakness || []).some(w => oa.types.includes(w.type))) return -150; }
    // and later too while no Zoroark ex is ready to attack: it slows the opponent while the deck sets up again (a note of the group)
    if ((s.turn <= 8 || !readyLines(s, db, p, H)) && t.attacks.some(a => H.LOCK.test(a.text || ''))) return 80;
  },

  // the first knock outs, from a log of the group against Dragapult (20/12): a knock out on a 1-prize Pokémon (Moltres) while
  // a Zoroark ex is ready to knock out a Pokémon ex next turn only gives the opponent Unfair Stamp (their hand and ours shuffled
  // back, ours to 2 cards: the Boss's Orders and the pieces of the big knock out gone). Itchy Pollen again instead, as long as
  // the opponent has a Pokémon ex in play to take two prizes from. With no Pokémon ex to aim at, the 1-prize knock out is taken:
  // the prize map goes from 2-2-2 to 2-1-1-2
  attackBonus(s, db, p, attRef, defRef, atk, e, H) {
    if (!e.ko || e.prizes !== 1 || H.LOCK_ATK(atk)) return;
    const O = s.players[1 - p];
    if (![O.active, ...O.bench].some(sl => sl && H.isEx(H.top(s, db, sl)))) return;
    if (!H.oppHas(s, db, p, 'Unfair Stamp') || !H.inPlayOf(s, db, p, c => c.attacks.some(H.LOCK_ATK)) || !readyLines(s, db, p, H)) return;
    return -1000;
  },

  // Binding Mochi only on a Zorua or a Zoroark ex: the attacker that plays every turn (not on N's Zekrom, a note of the group)
  toolOn(s, db, p, c, ref, H) {
    if (/Mochi/.test(c.name)) return H.futureForms(s, db, p, H.top(s, db, H.slotOf(s, ref))).some(H.copier) || H.copier(H.top(s, db, H.slotOf(s, ref)));
    return true;
  },

  // the value of an Energy on this Pokémon: a number replaces the value of the general bot, { bonus } adds to it
  energy(s, db, p, ref, t, H) {
    // N's Zekrom lends its attack: it needs no Energy, on the Bench nor in the Active Spot while a Zorua or a Zoroark ex can take
    // it (a note of the group: a Darkness Energy on the Active Zekrom, with no Boss's Orders for a knock out)
    if (H.copySource(t) && (ref.includes('bench') || lines(s, db, p, H))) return 0;
    if (H.pivot(t)) return 0;   // Pecharunt ex brings Zoroark in, it does not attack
    // Munkidori (one Darkness Energy for Adrena-Brain) after the first attacker: the Energy is short in this deck
    if (H.mover(t) && !H.slotOf(s, ref).energy.length && rockInn(s, db, p, H)) return { bonus: 60 };
    if (H.mover(t) && !H.slotOf(s, ref).energy.length && !readyLines(s, db, p, H)) return 5;
    if (!H.copier(t) && !H.futureForms(s, db, p, t).some(H.copier)) return;
    // the Energy goes on N's Zoroark ex (or the Zorua that becomes one); when one is ready for next turn, on the next one:
    // Rampaging Thunder stops the attacker for a turn, two loaded Zoroark attack in turns
    const others = readyLines(s, db, p, H, ref);
    if (H.slotOf(s, ref).energy.length >= 2) return others ? 0 : 1;   // a third Energy waits for nothing
    return { bonus: others ? 60 : 25 };
  },
};

const searchesSupporter = c => c.abilities.some(ab => /search your deck for a Supporter/i.test(ab.text || ''));
// the opponent plays Crustle (Mysterious Rock Inn), seen or in the open list
const rockInn = (s, db, p, H) => H.oppSeen(s, db, p).some(c => c.abilities.some(a => a.name === 'Mysterious Rock Inn'));
// against Crustle the last places of the Bench are for N's Zekrom (Shred, the damage that goes through Mysterious Rock Inn)
// and one Munkidori, while they are not in play: no other Basic Pokémon ex (Fezandipiti, Meowth) takes them
function crowdsRockInn(s, db, p, c, H) {
  if (!rockInn(s, db, p, H) || !H.isEx(c) || !H.isBasic(c) || H.copier(c) || H.futureForms(s, db, p, c).some(H.copier) || H.pivot(c) || H.copySource(c) || H.mover(c)) return false;
  if (searchesSupporter(c) && deadHand(s, db, p, H)) return false;   // Meowth ex with a dead hand: the Supporter comes first
  const free = (H.inPlayOf(s, db, p, H.copySource) ? 0 : 1) + (H.inPlayOf(s, db, p, H.mover) ? 0 : 1);
  return free > 0 && s.players[p].bench.length + free >= H.benchMax(s, db, p);
}
const SETUP = /Poffin|Ultra Ball|Poké Pad|Nest Ball|Secret Box/;
const stadiumIs = (s, db, H, name) => !!s.stadium && H.card(s, db, s.stadium.card).name === name;
// Meowth ex in the hand, about to be played for its Supporter (a hand with no Supporter, a free place on the Bench)
const meowthFirst = (s, db, p, H) => { const P = s.players[p];
  return !P.used.supporter && P.bench.length < H.benchMax(s, db, p) && deadHand(s, db, p, H) && P.hand.some(i => searchesSupporter(H.card(s, db, i))); };
// no Supporter to play this turn (the gusts do not count: they do not set up)
const deadHand = (s, db, p, H) => { const P = s.players[p];
  return !P.used.supporter && !P.hand.some(i => { const c = H.card(s, db, i); return H.trainerKind(c) === 'Supporter' && !H.GUST.has(c.name); }); };
// the lines of N's Zoroark ex in play (Zorua and Zoroark)
// the opponent's deck has a Pokémon ex that the copied attack (250) does not knock out alone
const bigOpp = (s, db, p, H) => H.oppSeen(s, db, p).some(c => H.isEx(c) && (c.hp || 0) > 250);
// Zorua and Zoroark ex with the two Energy of Night Joker and free to attack next turn (not stopped by Rampaging Thunder)
const readyLines = (s, db, p, H, skip) => H.refsOf(s, p).filter(r => { if (r === skip) return false; const x = H.slotOf(s, r), u = H.top(s, db, x);
  return (H.copier(u) || H.futureForms(s, db, p, u).some(H.copier)) && x.energy.length >= 2 && (x.fx || {}).noAttackOn !== s.turn + 2; }).length;
const lines = (s, db, p, H) => H.inPlayOf(s, db, p, x => H.copier(x) || H.futureForms(s, db, p, x).some(H.copier));
// a Colorless Pokémon of the opponent in play with an Ability (Team Rocket's Watchtower takes it away)
const oppColorlessAbility = (s, db, p, H) => { const O = s.players[1 - p];
  return [O.active, ...O.bench].some(sl => { if (!sl) return false; const t = H.top(s, db, sl); return t.types.includes('Colorless') && t.abilities.length > 0; }); };
