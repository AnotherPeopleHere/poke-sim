// “Card, then target”: the moves a card in the hand can make now ({ label, action }), sorted by where you tap to make them.
//   slots   ref → the moves on that Pokémon (more than one only with Rare Candy and several Stage 2 in the hand)
//   bench   the move that puts the card on the Bench (any empty place), spot the one on the empty Active Spot
//   free    the moves without a target: a button (“Gioca”)
//   hint    what to do, in Italian, after the name of the card
export function aimPlan(moves, hasActive = true) {
  const put = (ref, m) => { const L = (plan.slots[ref] ||= []); if (!L.some(x => x.label === m.label)) L.push(m); };   // two copies of the same Stage 2: one move
  const plan = { slots: {}, bench: null, spot: null, free: [], hint: '' }, kinds = new Set();
  for (const m of moves) {
    const a = m.action;
    if (a.type === 'bench') { plan.bench = a; kinds.add('bench'); }
    else if (a.type === 'setActive') { if (hasActive) put(`${a.player}:active`, m); else { plan.spot = a; kinds.add('spot'); } }
    else if (a.target != null) { put(a.target, m); kinds.add(a.type); }
    else plan.free.push(m);
  }
  plan.hint = kinds.has('spot') ? 'mettilo nel posto attivo'
    : kinds.has('evolve') || kinds.has('rareCandy') ? 'tocca chi evolve'
    : kinds.has('attachEnergy') || kinds.has('playTrainer') ? 'tocca a chi assegnarla'
    : kinds.has('bench') ? 'tocca un posto in panchina'
    : plan.free.length ? 'premi Gioca' : '';
  return plan;
}
// the same for the retreat: who can come in from the Bench
export const retreatPlan = (p, options) => ({ slots: Object.fromEntries(options.map(a => [`${p}:bench:${a.bench}`, [{ label: 'Entra', action: a }]])), bench: null, spot: null, free: [], hint: '' });
// what the game is waiting for, when the answer is one or more Pokémon in play: an effect (“Boss's Orders”) or the new Active
// Pokémon after a Knock Out. refs: the Pokémon to tap; one: the first tap is the answer, otherwise tap them and confirm.
// spread: counters (or Energy) to share out, every tap puts one more on that Pokémon (the same can come up many times).
// null for everything else (cards, numbers…), which stays in a sheet. mine(p): this player answers here
export function pickPlan(q, benchOf, mine = () => true) {
  if (!q) return null;
  if (q.type === 'promote') { const p = q.players.find(mine); return p == null ? null : { kind: 'promote', player: p, refs: Array.from({ length: benchOf(p) }, (_, i) => `${p}:bench:${i}`), min: 1, max: 1, one: true }; }
  if (q.type !== 'choice' || !['slots', 'spread'].includes(q.kind) || !q.options.length || !mine(q.player)) return null;
  if (q.kind === 'spread') return { kind: 'choose', spread: true, player: q.player, refs: q.options, min: q.total, max: q.total, one: q.total === 1 };
  return { kind: 'choose', player: q.player, refs: q.options, min: q.min, max: q.max, one: q.min === 1 && q.max === 1 };
}
// the move for the Pokémon chosen
export const pickMove = (plan, picks) => plan.kind === 'promote' ? { type: 'promote', player: plan.player, bench: +picks[0].split(':')[2] } : { type: 'choose', picks: [...picks] };
