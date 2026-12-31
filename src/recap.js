// What a player did in the turn that has just ended, in a few words: the attack, the cards played, what entered play and
// what it did to the other side. It only reads the history of the game (moves, their log, the states), it never changes it.
// “Budew di Tu va KO: Prof. Oak prende 1 premio”: read with the names of the two players, which can have spaces
const koOf = (line, names) => {
  for (const p of [0, 1]) { const [card, rest] = line.split(` di ${names[p]} va KO: ${names[1 - p]} prende `); if (rest) return { card, p, prizes: parseInt(rest, 10) }; }
  return null;
};
const count = names => [...names.reduce((m, n) => m.set(n, (m.get(n) || 0) + 1), new Map())].map(([n, k]) => k > 1 ? `${k} ${n}` : n);
const slots = P => [P.active, ...P.bench].filter(Boolean);
const at = (s, ref) => { const [p, z, i] = String(ref).split(':'); return z === 'active' ? s.players[+p].active : s.players[+p].bench[+i]; };

// g: the Game, at the first position of player `me`'s turn; name(iid): the name of a card. null when there is nothing to tell
export function turnRecap(g, me, name) {
  const s = g.state, who = 1 - me;
  if (s.phase !== 'play' || s.current !== me) return null;
  const ids = [];
  for (let n = g.nodes[g.cursor]; n.parent != null; n = g.nodes[n.parent]) { const b = g.stateAt(n.parent); if (b.phase !== 'play' || b.current !== who) break; ids.unshift(n.id); }
  if (!ids.length) return null;
  const start = g.stateAt(g.nodes[ids[0]].parent), you = s.players[me].name, names = s.players.map(P => P.name), top = sl => name(sl.cards[sl.cards.length - 1]);
  const attacks = [], cards = [], bench = [], evolve = [], energy = [], kos = [], notes = []; let hit = null;
  for (const id of ids) {
    const n = g.nodes[id], a = n.action, b = g.stateAt(n.parent);
    if (a.type === 'playTrainer') cards.push(name(a.card));
    else if (a.type === 'bench') bench.push(name(a.card));
    else if (a.type === 'evolve') evolve.push(name(a.card));
    else if (a.type === 'rareCandy') { cards.push(name(a.candy)); evolve.push(name(a.card)); }
    else if (a.type === 'attachEnergy') { const t = at(b, a.target); if (t) energy.push(top(t)); }
    else if (a.type === 'attack' && a.player !== me && b.players[who].active) {
      const foe = b.players[me].active;
      hit = { by: top(b.players[who].active), name: a.name, dmg: 0, to: foe && top(foe), uid: foe && foe.cards[0], ko: false }; attacks.push(hit);
    }
    if (hit && !hit.dmg) {   // with the attack, or after a choice (an attack that copies another one)
      const d = n.log.map(l => /^(\d+) danni a (.+?)(?: \(|$)/.exec(l)).find(m => m && m[2] === hit.to); if (d) hit.dmg = +d[1];
    }
    for (const l of n.log) {
      const k = koOf(l, names);
      if (k) { const mine = k.p === me; if (mine && hit && hit.dmg && !hit.ko && k.card === hit.to && !slots(g.stateAt(id).players[me]).some(x => x.cards[0] === hit.uid)) { hit.ko = true; hit.prizes = k.prizes; } else kos.push({ name: k.card, mine, prizes: k.prizes }); }
      else if (/^Nel prossimo turno /.test(l) || ['scarta', 'rimescola', 'rimette', 'mostra'].some(v => l.startsWith(`${you} ${v} `))) notes.push(l);
    }
  }
  // what the attack does to a Pokémon that has just been Knocked Out no longer matters (“… non può ritirarsi”)
  const gone = attacks.filter(h => h.ko && h.by !== h.to).map(h => h.to), said = notes.filter(l => !gone.some(n => [`Nel prossimo turno ${n} `, `Nel prossimo turno gli attacchi di ${n} `].some(x => l.startsWith(x))));
  // damage on the others of your side: the attack on the Bench, the counters moved by an Ability
  const was = new Map(slots(start.players[me]).map(x => [x.cards[0], x.damage])), other = [];
  const shown = new Map(); attacks.forEach(h => { if (h.dmg) shown.set(h.uid, (shown.get(h.uid) || 0) + h.dmg); });
  for (const x of slots(s.players[me])) { const d = x.damage - (was.get(x.cards[0]) || 0) - (shown.get(x.cards[0]) || 0); if (d > 0) other.push({ name: top(x), dmg: d }); }
  return { ids, end: g.cursor, turn: start.turn, name: s.players[who].name, attacks, cards: count(cards), bench: count(bench), evolve: count(evolve), energy: count(energy), other, kos, notes: said };
}
