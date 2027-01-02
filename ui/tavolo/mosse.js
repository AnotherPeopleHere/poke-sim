// How an attack is staged, read from its card. Pure. The name says the gesture (in English the last word is the one that counts:
// Thunder FANG, Phantom DIVE) and the element; without a hint the type of the Pokémon decides.
//   gesto: morso, artigli, pugno, carica, tuffo (they go and touch) · raggio, proiettili, onda, mente (from afar) ·
//          aiuto (something for one's own side) · disturbo (an effect on the opponent, without damage)
const parole = (...r) => new RegExp(`^(${r.join('|')})$`);
const GESTI = {
  morso: parole('bites?', 'biting', 'fangs?', 'crunch', 'gnaw', 'chomp', 'incisors?', 'nibble', 'jaws?', 'devour', 'munch', 'chew'),
  artigli: parole('slash\\w*', 'claws?', 'cut\\w*', 'scratch\\w*', 'blades?', 'edge', 'razor', 'scythes?', 'sword', 'swipes?', 'shred', 'slic\\w+', 'axe', 'ripper', 'rend', 'talons?', 'scissors?'),
  tuffo: parole('dive', 'fly', 'flight', 'stomp\\w*', 'stamp', 'drop', 'bounce', 'press', 'flop', 'wings?', 'aerial', 'glide', 'leap', 'jump', 'ascension', 'fall', 'swoop', 'crash'),
  raggio: parole('beams?', 'ray', 'laser', 'cannon', 'blast\\w*', 'breath', 'firebreathing', 'flamethrower', 'pump', 'jet', 'gun', 'buster', 'bolts?', 'thunder\\w*', 'lightning', 'zap', 'volt', 'shock', 'electro\\w*'),
  proiettili: parole('balls?', 'bombs?', 'shots?', 'shoot', 'bullets?', 'seeds?', 'leaf', 'leaves', 'leafage', 'needles?', 'missiles?', 'spheres?', 'spit', 'hurl', 'throw', 'arrows?', 'gems?', 'feathers?', 'barrage', 'pitch', 'coal', 'psyshot', 'sludge', 'icicles?', 'stars?', 'swift', 'electroslug', 'wisps?', 'rocks?', 'singe'),
  onda: parole('waves?', 'surf', 'storm', 'winds?', 'gust', 'gale', 'quake', 'earthquake', 'blizzard', 'hurricane', 'cyclone', 'tornado', 'whirlpool', 'waterfall', 'powder', 'spores?', 'splash\\w*', 'spray', 'rain', 'burst', 'explosion', 'inferno', 'voice', 'roar', 'pulse', 'sonic', 'boom', 'heat', 'aurora', 'eruption', 'combustion', 'gas', 'aroma', 'sand', 'snow', 'flare', 'flames?', 'blaze', 'burn', 'pollen', 'sweep', 'growl'),
  mente: parole('psy\\w*', 'mind', 'zen', 'hypno\\w*', 'dreams?', 'eerie', 'spooky', 'curse\\w*', 'gaze', 'eyes?', 'stare', 'leer', 'magic\\w*', 'perplex\\w*', 'hex', 'mumble', 'kiss', 'nightmare', 'rondo', 'kagura'),
  pugno: parole('punch\\w*', 'fists?', 'knuckles?', 'kicks?', 'chop', 'slap\\w*', 'hammer', 'jab', 'uppercut', 'smack', 'hook', 'knock', 'pound', 'whap', 'beat\\w*', 'strike', 'slam', 'smash\\w*', 'hit', 'tail', 'whip', 'lariat', 'peck', 'horns?', 'stab', 'sting', 'spikes?', 'pierce', 'drill', 'lance', 'lunge', 'arm', 'palm', 'impact', 'swing'),
  carica: parole('tackle', 'headbutt', 'ram\\w*', 'charge', 'rush', 'roll\\w*', 'stampede', 'dash', 'corkscrew', 'spin\\w*', 'attack', 'combat', 'assault'),
};
const ELEMENTI = {
  ghiaccio: parole('ice', 'icy', 'icicles?', 'frost\\w*', 'snow\\w*', 'blizzard', 'freez\\w*', 'frozen', 'chill\\w*', 'cold', 'hail', 'frigid', 'glacial'),
  veleno: parole('poison\\w*', 'toxic', 'venom\\w*', 'venoshock', 'sludge', 'acid', 'gas', 'corrosive', 'smog'),
  Fire: parole('fire\\w*', 'flam\\w*', 'heat\\w*', 'burn\\w*', 'blaz\\w*', 'inferno', 'combustion', 'magma', 'lava', 'singe', 'scorch\\w*', 'searing', 'roasting', 'wisp', 'ember', 'coal'),
  Lightning: parole('thunder\\w*', 'electr\\w*', 'volt\\w*', 'zap', 'sparks?', 'sparking', 'static', 'lightning', 'plasma'),
  Water: parole('water\\w*', 'aqua', 'hydro', 'surf', 'bubbles?', 'rain', 'whirlpool', 'tidal'),
  Grass: parole('leaf\\w*', 'leaves', 'seeds?', 'vines?', 'solar', 'petals?', 'pollen', 'spores?', 'flower', 'bloom'),
  Fighting: parole('rocks?', 'stone', 'mud', 'sand', 'earth\\w*', 'ground', 'boulder', 'mountain'),
  Darkness: parole('dark\\w*', 'shadow\\w*', 'night\\w*'), Psychic: parole('psy\\w*', 'phantom', 'spooky'),
  Metal: parole('metal', 'iron', 'steel', 'magnet\\w*', 'gear'), Dragon: parole('draco', 'dragon'),
};
const TOCCA = new Set(['morso', 'artigli', 'pugno', 'carica', 'tuffo']);

// carta: the card of the attacking Pokémon; nome: the attack; danno: what it really did; ko: it Knocked Out the Defending Pokémon
// → { gesto, tipo (of the Pokémon), elemento (of the blow), tocca, forza (.5 … 1.3), grande }
export function scenaDi(carta, nome, danno = 0, ko = false) {
  const a = carta.attacks.find(x => x.name === nome) || { name: nome, damage: '', text: '' }, P = String(nome).toLowerCase().replace(/['’]s\b/g, '').split(/[^a-zé]+/).filter(Boolean);
  const cerca = T => { for (const p of [...P].reverse()) for (const k in T) if (T[k].test(p)) return k; return null; };
  const tipo = carta.types[0] || 'Colorless', elemento = cerca(ELEMENTI) || tipo;
  let gesto = cerca(GESTI);
  if (!danno && !parseInt(a.damage) && !/\d+ damage to|damage counters? on/.test(a.text)) gesto = /opponent[’']s active|defending|opponent[’']s pok/i.test(a.text) ? 'disturbo' : 'aiuto';
  else if (/damage (to|counters?).{0,40}(of your opponent[’']s|benched)/i.test(a.text) && !parseInt(a.damage) && (!gesto || TOCCA.has(gesto))) gesto = 'proiettili';   // it reaches the Bench: it is thrown
  gesto ||= tipo === 'Psychic' ? 'mente' : 'carica';
  return { gesto, tipo, elemento, tocca: TOCCA.has(gesto), forza: Math.min(1.3, .5 + danno / 300), grande: ko || danno >= 200 };
}
export const NOMI_GESTI = [...Object.keys(GESTI), 'aiuto', 'disturbo'], NOMI_ELEMENTI = [...Object.keys(ELEMENTI), 'Colorless'];
