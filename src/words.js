// Against the bot the player is called “Tu”: the log is written in the third person (“Tu mette…”), and here it becomes the
// second one (“Metti…”). It works on the finished sentence, when it is shown: games already saved read well too, and
// whatever reads the raw log (the bot, the report of the knock outs) does not change.
const YOU = 'Tu';
const VERBS = { ha: 'hai', può: 'puoi', deve: 'devi', assegna: 'assegni', evolve: 'evolvi', gioca: 'giochi', mette: 'metti', mostra: 'mostri', pesca: 'peschi',
  prende: 'prendi', promuove: 'promuovi', rimescola: 'rimescoli', riprende: 'riprendi', ritira: 'ritiri', scarta: 'scarti', sceglie: 'scegli', sposta: 'sposti',
  termina: 'termini', trova: 'trovi', usa: 'usi', vince: 'vinci' };
const V = `(${Object.keys(VERBS).join('|')})(?![\\p{L}])`;
const SUBJECT = new RegExp(`(?<![\\p{L}])Tu ((?:non |ne )?)${V}`, 'u');
const NEXT = new RegExp(`( e (?:li |ne )?|, |: |· |\\()${V}`, 'gu');   // the other verbs of the same sentence: “scarta X e pesca 3 carte”
const up = t => t.charAt(0).toUpperCase() + t.slice(1);
const second = t => t.replace(NEXT, (_, a, v) => a + VERBS[v]).replace('i suoi Pokémon', 'i tuoi Pokémon');

// the engine writes “pesca 1 carte”: with one, the noun (and its verb) becomes singular
const ONE = [[/(?<![\d.,])1 (nuov)i premi(?!\p{L})/gu, '1 $1o premio'], [/(?<![\d.,])1 premi(?!\p{L})/gu, '1 premio'], [/(?<![\d.,])1 carte(?!\p{L})/gu, '1 carta'], [/(?<![\d.,])1 mosse(?!\p{L})/gu, '1 mossa'],
  [/(?<![\d.,])1 Energie(?!\p{L})/gu, '1 Energia'], [/(?<![\d.,])1 segnalini(?!\p{L})/gu, '1 segnalino'], [/^Le altre 1 carta vanno/, 'L’altra carta va'], [/(?<![\d.,])1 Energia tornano/g, '1 Energia torna']];
export const one = t => ONE.reduce((x, [a, b]) => x.replace(a, b), t);
export const nCards = n => `${n} ${n === 1 ? 'carta' : 'carte'}`;

export function say(line) {
  let t = one(String(line == null ? '' : line));
  if (!/(?<![\p{L}])Tu(?![\p{L}])/u.test(t)) return t;
  // whose: “X di Tu” → “il tuo X”
  t = t.replace(/nella panchina di Tu$/, 'nella tua panchina').replace('è il turno di Tu', 'è il tuo turno').replace(/dei Pokémon (\S+) di Tu /, 'dei tuoi Pokémon $1 ')
    .replace(/^(.+?) di Tu (va KO|non è più)/, 'Il tuo $1 $2').replace(/ su (.+?) di Tu$/, ' sul tuo $1').replace(/ (torna|tornano) in mano a Tu$/, ' ti $1 in mano')
    .replace(/ a Tu$/, ' a te').replace(/· di Tu(?![\p{L}])/u, '· tuo').replace(/ di Tu(?![\p{L}])/u, ' (tuo)');
  // both players in the same sentence (a name can have more words: “Prof. Oak”)
  t = t.replace(/^(Prima )?(Tu e [^\s:]+(?: [^\s:]+){0,2}|[^\s:]+(?: [^\s:]+){0,2} e Tu) (deve|non ha) /, (_, b, w, v) => `${b || ''}${w} ${v === 'deve' ? 'dovete' : 'non avete'} `);
  // the verb before the name
  t = t.replace(/la vince Tu(.*)$/, (_, r) => 'la vinci tu' + second(r)).replace(/([Ii])nizia:? Tu$/, '$1nizi tu');
  t = t.replace(/Tu si arrende/, 'Ti arrendi');
  const m = SUBJECT.exec(t);
  if (m) { const head = t.slice(0, m.index), verb = m[1] + VERBS[m[2]]; t = head + (head ? verb : up(verb)) + second(t.slice(m.index + m[0].length)); }
  else if (/^Tu: .+ (usa|diventa) /.test(t)) t = 'Il tuo ' + t.slice(4);
  else if (/^Tu: nessun/.test(t)) t = up(second(t.slice(4)));
  else if (/^Tu · moneta/.test(t)) t = second(t);
  else if (/^Tu: (scarta|quale)/.test(t)) t = up(t.slice(4));   // a request to the player: already in the second person
  return t;
}
// the title of a pile: “Il tuo mazzo”, “Mazzo di Avversario”
const MINE = { Mazzo: 'Il tuo mazzo', Scarti: 'I tuoi scarti', 'Lost Zone': 'La tua Lost Zone', Premi: 'I tuoi premi', Mano: 'La tua mano' };
export const pileOf = (what, name) => name === YOU ? MINE[what] || what : `${what} di ${name}`;
export const winText = name => name === YOU ? 'Hai vinto' : `${name} vince`;
// why the game ended, next to who won
export const reasonText = (winner, why) => winner === YOU ? say(why).replace(/^ha /, 'hai ') : say(why);
export const isYou = name => name === YOU;

// the log line of a choice, for the moves that write nothing by themselves (“Tu sceglie: Budew ×2, Munkidori”): q is the
// request, name() turns a pick into words. With hidden, cards from the deck or the hand are only counted: the bot does not show them.
export function choiceLine(who, q, picks, name, hidden) {
  const say1 = t => `${who} sceglie${t}`, n = picks.length;
  if (!n) return say1(': nessuna scelta');
  if (hidden && q.kind === 'cards' && (q.zone === 'deck' || q.zone === 'hand')) return say1(n === 1 ? ' 1 carta' : ` ${n} carte`);
  if (q.kind === 'number') return say1(`: ${picks[0]}`);
  if (q.kind === 'option') return say1(`: ${picks.map(p => (q.labels || [])[q.options.indexOf(p)] || p).map(l => l.split(' — ')[0]).join(', ')}`);
  const cnt = new Map(); picks.map(name).forEach(x => cnt.set(x, (cnt.get(x) || 0) + 1));
  return say1(`: ${[...cnt].map(([x, k]) => k > 1 ? `${x} ×${k}` : x).join(', ')}`);
}
