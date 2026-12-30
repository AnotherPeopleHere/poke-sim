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
