// The card database. The engine does not ship its own: it takes the card pool that Poke Report already builds every
// day (data/cards.json there, one entry per card name with all its prints) and turns it into the shape it needs.
//
// A card here:
//   { id, name, supertype: 'Pokemon'|'Trainer'|'Energy', subtypes: [...], hp, types, evolvesFrom,
//     attacks: [{name, cost, damage, text}], abilities: [{name, text}], weakness: [{type, mult|add}],
//     resistance: [{type, add}], retreat, rules: [...], image, set, number }
// id is "Name|SET NUM" (the print), so two prints of the same card are different ids with the same name.

const SUPER = { P: 'Pokemon', T: 'Trainer', E: 'Energy' };

// "Fire ×2" → {type:'Fire', mult:2}; "Fighting -30" → {type:'Fighting', add:-30}; "Grass +20" → {type:'Grass', add:20}
function parseWR(s) {
  const m = String(s).match(/^(\w+)\s*([×x*+\-−])\s*(\d+)/);
  if (!m) return null;
  const n = +m[3];
  if (m[2] === '×' || m[2] === 'x' || m[2] === '*') return { type: m[1], mult: n };
  return { type: m[1], add: m[2] === '+' ? n : -n };
}

function imageUrl(key, big) {
  if (!key) return '';
  if (key.startsWith('td:')) return `https://assets.tcgdex.net/en/${key.slice(3)}/${big ? 'high' : 'low'}.webp`;
  if (key.startsWith('x:')) return `https://images.scrydex.com/pokemon/${key.slice(2)}/${big ? 'large' : 'small'}`;
  return `https://images.pokemontcg.io/${key}${big ? '_hires' : ''}.png`;
}

export function createDb(pool) {
  const byId = new Map(), byPrint = new Map(), byName = new Map();
  for (const c of pool) {
    const base = {
      name: c.n,
      supertype: SUPER[c.s] || c.s,
      subtypes: c.st || [],
      hp: +c.hp || 0,
      types: c.t || [],
      evolvesFrom: c.ef || '',
      attacks: (c.at || []).map(([name, cost, damage, text]) => ({ name, cost: cost || [], damage: String(damage || ''), text: text || '' })),
      abilities: (c.ab || []).map(([name, text, kind]) => ({ name, text: text || '', kind: kind || 'Ability' })),
      weakness: (c.w || []).map(parseWR).filter(Boolean),
      resistance: (c.r || []).map(parseWR).filter(Boolean),
      retreat: +c.rc || 0,
      rules: c.ru || [],
      dex: +c.dex || 0,
    };
    const prints = c.p && c.p.length ? c.p : [['', '', '', '', '', '', '']];
    prints.forEach((p, i) => {
      const id = `${c.n}|${p[0]} ${p[1]}`.trim();
      const card = { ...base, id, set: p[0], number: p[1], image: imageUrl(p[6] || ''), imageBig: imageUrl(p[6] || '', true) };
      byId.set(id, card);
      if (p[0]) byPrint.set(`${p[0]} ${p[1]}`.toUpperCase(), card);
      if (i === 0 && !byName.has(c.n.toLowerCase())) byName.set(c.n.toLowerCase(), card);
    });
  }
  return {
    get: id => byId.get(id),
    byPrint: (set, number) => byPrint.get(`${set} ${String(number).replace(/^0+(?=\d)/, '')}`.toUpperCase()) || byPrint.get(`${set} ${number}`.toUpperCase()),
    byName: name => byName.get(String(name).toLowerCase()),
    // every different card with this name (one print each): same name, different Abilities or attacks
    cardsNamed: name => [...new Map([...byId.values()].filter(c => c.name === name).map(c => [JSON.stringify([c.abilities, c.attacks, c.hp]), c])).values()],
    names: () => [...byName.values()],   // one card for each name
    size: byId.size,
  };
}

// helpers on a card
export const isPokemon = c => c.supertype === 'Pokemon';
export const isBasic = c => isPokemon(c) && c.subtypes.includes('Basic');
export const isEvolution = c => isPokemon(c) && (c.subtypes.includes('Stage 1') || c.subtypes.includes('Stage 2'));
export const isStage2 = c => c.subtypes.includes('Stage 2');
export const isEnergy = c => c.supertype === 'Energy';
export const isBasicEnergy = c => isEnergy(c) && c.subtypes.includes('Basic');
export const isTrainer = c => c.supertype === 'Trainer';
export const trainerKind = c => ['Supporter', 'Item', 'Stadium', 'Pokémon Tool'].find(k => c.subtypes.includes(k)) || '';
export const isAceSpec = c => c.subtypes.includes('ACE SPEC');
// prizes the opponent takes when this Pokémon is Knocked Out
export const prizeValue = c => (c.subtypes.includes('MEGA') || /^Mega /.test(c.name)) && c.subtypes.includes('ex') ? 3
  : c.subtypes.includes('ex') || c.subtypes.includes('V') || c.subtypes.includes('GX') ? 2 : 1;
// the energy types a card provides (basic Energy: its type; special Energy: Colorless unless handled by an effect)
export const energyProvides = c => isBasicEnergy(c) ? [c.types[0] || c.name.replace(' Energy', '')] : ['Colorless'];
