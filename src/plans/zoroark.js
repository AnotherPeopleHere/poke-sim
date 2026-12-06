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

  // how much the bot wants a card (searches, discards, Trade)
  want(s, db, p, c, H) {
    if (H.copySource(c)) return H.inPlayOf(s, db, p, H.copySource) ? 7.5 : 10;   // N's Zekrom: the damage of the deck
    if (c.name === 'Night Stretcher') return 7.5;
    // the cards of the knock out (Gravity Mountain, Black Belt's Training, Binding Mochi): kept for their turn, not traded away
    if (ZOROARK.finisher.has(c.name)) return s.players[p].hand.filter(i => H.card(s, db, i).name === c.name).length >= 2 ? 4.5 : 6.5;
    if (H.GUST.has(c.name) && c.name !== 'Cyrano') return 7;   // Boss's Orders: not a card to Trade away
    if (H.pivot(c) && !H.inPlayOf(s, db, p, H.pivot)) return 6.5;   // the first Pecharunt ex: Zoroark comes in for free every turn
    if (H.isEx(c) && H.isBasic(c) && !H.copier(c) && c.hp <= 210 && H.spreadOpp(s, db, p)) return 2;   // Meowth, Pecharunt, Fezandipiti against Dragapult: easy prizes
    if (/Poffin|Nest Ball/.test(c.name) && H.inPlayOf(s, db, p, x => H.copier(x) || H.futureForms(s, db, p, x).some(H.copier)) >= 3) return 1;   // the board is there: the first card to Trade away
  },

  // a Basic Pokémon that waits in the hand instead of going onto the Bench
  spare(s, db, p, c, H) {
    const P = s.players[p], n = P.bench.length, noSource = !H.inPlayOf(s, db, p, H.copySource);
    // Meowth ex (Last-Ditch Catch, a Supporter from the deck): only with a dead hand, no Supporter to play this turn (Vinícius)
    if (searchesSupporter(c)) return !deadHand(s, db, p, H);
    // Budew attacks from the Active Spot (Itchy Pollen): on the Bench it takes the place of a Zorua; never with a dead hand
    if (c.attacks.some(a => H.LOCK.test(a.text || '')) && (n >= 2 || deadHand(s, db, p, H))) return true;
    // the last places of the Bench for Zorua and the Pokémon whose attack Zoroark copies, not for liabilities (one Munkidori is welcome)
    if (n >= H.benchMax(s, db, p) - (noSource ? 2 : 1) && !H.copySource(c) && !H.futureForms(s, db, p, c).some(H.copier) && !(H.mover(c) && !H.inPlayOf(s, db, p, x => x.name === c.name))) return true;
    // against Dragapult small Pokémon ex are easy prizes; the first Pecharunt ex goes down all the same (Vinícius: always Pecharunt and Zekrom on the Bench)
    if (H.spreadOpp(s, db, p) && n >= 2 && H.isEx(c) && c.hp <= 210 && !H.copier(c) && !(H.pivot(c) && !H.inPlayOf(s, db, p, H.pivot))) return true;
    // one N's Zekrom is enough
    if (H.copySource(c) && !noSource && n >= 2) return true;
    return false;
  },

  // cards kept in the hand for the turn they make a knock out (see finisher)
  finisher: new Set(['Gravity Mountain', "Black Belt's Training", 'Binding Mochi']),
  hold: (s, db, p, c) => ZOROARK.finisher.has(c.name),

  // Supporters: Judge in the turn of a knock out against a full hand (the opponent answers with 4 cards and one Pokémon less)
  supScore(s, db, p, c, H) {
    if (c.name !== 'Judge') return;
    const O = s.players[1 - p], me = s.players[p].active ? `${p}:active` : null, opp = O.active ? `${1 - p}:active` : null;
    const ko = me && opp && H.refsOf(s, p).some(r => { const b = H.bestAttack(s, db, p, r, opp); return b && b.ko; });
    if (ko && O.hand.length >= 4) return 9.5;
  },

  // the value of an Energy on this Pokémon: a number replaces the value of the general bot, { bonus } adds to it
  energy(s, db, p, ref, t, H) {
    if (H.copySource(t) && ref.includes('bench')) return 0;   // N's Zekrom lends its attack: it needs no Energy
    if (H.pivot(t)) return 0;   // Pecharunt ex brings Zoroark in, it does not attack
    if (!H.copier(t)) return;
    // the Energy goes on N's Zoroark ex; when one is ready, on the next one (they attack in turns)
    const ready = r => { const x = H.slotOf(s, r), u = H.top(s, db, x); return H.copier(u) && H.attacksOf(s, db, x).some(a => H.COPY_N.has(a.name) && H.canAttack(s, db, x, a)); };
    return { bonus: H.refsOf(s, p).some(r => r !== ref && ready(r)) ? 60 : 25 };
  },
};

const searchesSupporter = c => c.abilities.some(ab => /search your deck for a Supporter/i.test(ab.text || ''));
// no Supporter to play this turn (the gusts do not count: they do not set up)
const deadHand = (s, db, p, H) => { const P = s.players[p];
  return !P.used.supporter && !P.hand.some(i => { const c = H.card(s, db, i); return H.trainerKind(c) === 'Supporter' && !H.GUST.has(c.name); }); };
