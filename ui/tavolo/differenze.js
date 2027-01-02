// What changed between two states of the engine, as a list of things to show on the table. Pure: it knows nothing of the page.
// A Pokémon in play is followed by its first card (slot.cards[0]), which never changes while it stays in play.

// where a card is: { p, z, i, n } in a zone, or { p, z:'slot', key, parte, top, i } on a Pokémon; stadium: { z:'stadium' }
export function posizioni(s) {
  const m = new Map();
  s.players.forEach((P, p) => {
    for (const z of ['hand', 'deck', 'discard', 'prizes', 'lost']) P[z].forEach((iid, i) => m.set(iid, { p, z, i, n: P[z].length }));
    [P.active, ...P.bench].forEach((sl, b) => { if (!sl) return;
      const posto = b === 0 ? 'active' : 'bench', dove = { p, z: 'slot', key: sl.cards[0], posto, b: b - 1 };
      sl.cards.forEach((iid, i) => m.set(iid, { ...dove, parte: 'cards', i, top: i === sl.cards.length - 1 }));
      for (const parte of ['energy', 'tools']) sl[parte].forEach((iid, i) => m.set(iid, { ...dove, parte, i })); });
  });
  if (s.stadium) m.set(s.stadium.card, { p: s.stadium.owner, z: 'stadium' });
  return m;
}
export const pokemonInGioco = s => new Map(s.players.flatMap((P, p) => [[P.active, `${p}:active`], ...P.bench.map((sl, i) => [sl, `${p}:bench:${i}`])].filter(([sl]) => sl).map(([sl, ref]) => [sl.cards[0], { slot: sl, ref, p }])));

// → { danni: [{key, n}], ko: [{key, p, carte}], premi: [{p, iid}], mosse: [{iid, da, a}] } ; a prize taken or a card of a
// Knocked Out Pokémon is not also in `mosse`, so every card is shown moving once
export function differenze(prima, dopo) {
  const A = pokemonInGioco(prima), B = pokemonInGioco(dopo), da = posizioni(prima), a = posizioni(dopo);
  const danni = [], ko = [], premi = [], mosse = [], viste = new Set();
  for (const [key, x] of A) {
    const y = B.get(key);
    if (y) { const n = y.slot.damage - x.slot.damage; if (n) danni.push({ key, n }); continue; }
    if (prima.effect?.kind === 'rule') continue;   // discarded because Area Zero Underdepths ended: cards that move, not a Knock Out
    if (a.get(key)?.z !== 'discard') continue;   // back to the hand or the deck: not a Knock Out
    const carte = [...x.slot.cards, ...x.slot.energy, ...x.slot.tools]; carte.forEach(i => viste.add(i)); ko.push({ key, p: x.p, carte });
  }
  for (const [iid, x] of da) {
    const y = a.get(iid); if (!y || viste.has(iid)) continue;
    if (x.z === 'prizes' && y.z === 'hand') { premi.push({ p: x.p, iid }); continue; }
    if (x.z !== y.z || x.p !== y.p || (x.z === 'slot' && (x.key !== y.key || x.posto !== y.posto))) mosse.push({ iid, da: x, a: y });
  }
  return { danni, ko, premi, mosse };
}
