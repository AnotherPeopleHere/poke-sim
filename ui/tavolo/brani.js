// The pieces of the graphic table, all original, and how they are read. Pure: no sound here (see strumenti.js and musica.js).
// A piece is a list of sections. Time is counted in sixteenths, 16 to a bar. In a section:
//   accordi   one chord for each bar; “C,D” = half a bar each; “D/F#” = with that note in the bass
//   canti     [instrument, line, volume, semitones]: lines written by hand, “E5:3” = a note and its length, r = silence, | = bar
//   disegni   [instrument, pattern, lowest note, volume]: a bar repeated on every chord, each digit a note of the chord going up
//             from the lowest note; “-” holds, “.” is silence. For a bass: 1 the root, 5 the fifth, 8 the octave
//   tappeto   [instrument, lowest note, volume]: the whole chord, held
//   ritmo     the drums: x a hit, X a strong one, o a soft one; fine: the drums of the last bar
const ROCK = { cassa: 'X..x..x.X..x....', rullante: '....X..o.o..X..o', piatto: 'x.o.x.o.x.o.x.o.' };
const CORSA = { cassa: 'X...x...X...x.x.', rullante: '....X.......X..o', piatto: 'x.oox.oox.oox.oo' };
const RULLATA = { cassa: 'X...X...X...X...', rullante: 'x.x.x.xxx.xxXXXX', tom: '......x...x.x.x.' };

const TEMA_PARTITA = 'E5:3 B4:1 E5:2 G5:2 F#5:3 E5:1 D5:2 B4:2 | C5:3 E5:1 G5:4 F#5:2 E5:2 D5:2 C5:2 | D5:3 A4:1 D5:2 F#5:2 A5:4 G5:2 F#5:2 | F#5:6 D5:2 B4:8 | E5:3 B4:1 E5:2 G5:2 B5:4 A5:2 G5:2 | G5:3 E5:1 C5:4 E5:2 G5:2 A5:2 G5:2';
const LIRICO = 'D5:6 B4:2 G4:4 B4:2 D5:2 | A5:6 F#5:2 D5:8 | G5:6 E5:2 B4:4 E5:2 G5:2 | E5:4 G5:4 C6:6 B5:2 | B5:6 G5:2 D5:4 G5:2 B5:2 | A5:4 F#5:4 A5:4 D6:4 | C6:4 B5:2 A5:2 G5:4 E5:4 | F#5:6 G5:1 F#5:1 D#5:4 B4:4';
const EROICO = 'B5:6 A5:1 G5:1 D5:4 G5:4 | C#6:6 B5:1 A5:1 E5:4 A5:4 | A5:4 C#6:4 F#5:4 A5:4 | D6:6 C#6:2 B5:8 | B5:3 D6:1 B5:2 G5:2 B5:4 D6:4 | C#6:3 E6:1 C#6:2 A5:2 C#6:4 E6:4 | D6:6 F6:2 D6:4 Bb5:4 | E6:6 D6:2 C6:4 E6:4';
const MINACCIA = 'C5:6 D5:2 Eb5:6 D5:2 | C5:4 G4:4 C5:4 Eb5:4 | Eb5:6 D5:2 C5:4 Eb5:4 | D5:8 B4:4 G4:4 | G5:6 F5:2 Eb5:6 D5:2 | F5:6 Eb5:2 Db5:4 Ab4:4 | F5:4 Ab5:4 C6:6 Bb5:2 | B5:8 G5:4 D5:4';
const FUGA = 'C6:3 Ab5:1 Eb5:4 Ab5:4 C6:4 | D6:3 Bb5:1 F5:4 Bb5:4 D6:4 | Eb6:6 D6:2 C6:4 G5:4 | C6:4 G5:4 Eb5:4 C5:4 | Ab5:6 G5:2 F5:4 Ab5:4 | F5:4 Ab5:4 D6:6 C6:2 | B5:6 C6:1 B5:1 G5:4 D5:4 | G5:2 r:2 G5:2 r:2 B5:2 r:2 D6:4';
const ALLARME = 'Ab5:2 G5:2 Ab5:2 G5:2 Ab5:2 G5:2 Ab5:2 G5:2', ripeti = (x, n) => Array(n).fill(x).join(' | ');

export const BRANI = {
  // a duel still open: brass on the theme, running strings, slap bass
  partita: { bpm: 138, daCapo: 2, sezioni: [
    { accordi: 'Em B7', canti: [['ottoni', 'E4+B4+E5:2 r:4 E4+B4+E5:2 r:4 D4+A4+D5:2 E4+B4+E5:2 | D#4+A4+B4:2 r:4 D#4+A4+B4:2 B4:2 D#5:2 F#5:2 A5:2', .9]],
      disegni: [['basso', '1..1..1.1..1..8.', 'E2', 1], ['spiccato', '0120120120120120', 'E4', .7]], ritmo: { crash: 'X...............', ...ROCK }, fine: RULLATA },
    { accordi: 'Em C D Bm Em C Am B7', canti: [['ottoni', `${TEMA_PARTITA} | A5:4 E5:2 C5:2 A4:2 C5:2 E5:2 A5:2 | F#5:4 D#5:4 B4:2 C#5:2 D#5:2 F#5:2`, 1]],
      disegni: [['basso', '1..1..8.1..1.58.', 'E2', 1], ['spiccato', '0.120.120.120.12', 'E4', .6]], tappeto: ['archi', 'G3', .5], ritmo: { crash: '', ...ROCK } },
    { accordi: 'Em C D Bm Em C Am B7', canti: [['ottoni', `${TEMA_PARTITA} | A5:4 C6:4 B5:2 A5:2 G5:2 F#5:2 | F#5:2 G5:2 A5:2 F#5:2 B5:8`, .9], ['flauto', `${TEMA_PARTITA} | A5:4 C6:4 B5:2 A5:2 G5:2 F#5:2 | F#5:2 G5:2 A5:2 F#5:2 B5:8`, .5, 12],
      ['archi', 'B4:16 | C5:8 G4:8 | A4:16 | F#4:16 | B4:8 G4:8 | C5:16 | C5:8 A4:8 | D#5:8 B4:8', .8]],
      disegni: [['basso', '1..1..8.1..1.58.', 'E2', 1], ['marimba', '0213021302130213', 'E4', .5]], tappeto: ['archi', 'G3', .45], ritmo: { crash: 'x...............', ...ROCK }, fine: RULLATA },
    { accordi: 'G D/F# Em C G D Am7 B7', canti: [['archi', LIRICO, 1.15], ['flauto', LIRICO, .75], ['corno', 'B3:8 D4:8 | A3:8 D4:8 | G3:8 B3:8 | C4:8 E4:8 | D4:8 B3:8 | F#3:8 A3:8 | C4:8 E4:8 | D#4:8 F#4:8', .8]],
      disegni: [['basso', '1-----5-8---5---', 'E2', .95], ['arpa', '0123432101234321', 'G4', .7]], tappeto: ['archi', 'G3', .4], ritmo: { crash: 'x...............', cassa: 'X.....x.X.......', rullante: '....x.......x...', piatto: 'x.o.o.o.x.o.o.o.' }, fine: RULLATA },
    { accordi: 'Em C Am B7', canti: [['ottoni', 'E5+G5:2 r:4 E5+G5:2 r:2 D5+F#5:2 E5+G5:4 | E5+G5:2 r:4 E5+G5:2 r:2 D5+F#5:2 C5+E5:4 | C5+E5:2 r:4 C5+E5:2 r:2 B4+D5:2 C5+E5:4 | B4:2 D#5:2 F#5:2 A5:2 B5:2 A5:2 F#5:2 D#5:2', .9]],
      disegni: [['basso', '1.1.8.1.1.1.8.5.', 'E2', 1], ['spiccato', '0120120120120120', 'E4', .7], ['timpano', '1.......1.....1.', 'E2', .8]], ritmo: CORSA, fine: RULLATA },
  ] },
  // one step from winning: a major key, trumpets and bells, the chords climb
  vicino: { bpm: 150, daCapo: 2, sezioni: [
    { accordi: 'Bb C', canti: [['ottoni', 'F4+Bb4+D5:3 F4+Bb4+D5:1 F4+Bb4+D5:4 Bb4+D5+F5:8 | G4+C5+E5:3 G4+C5+E5:1 G4+C5+E5:4 C5+E5+G5:8', 1]],
      disegni: [['basso', '1.1.1.1.1.1.1.1.', 'E2', 1], ['timpano', '1...1...1.1.1111', 'E2', .9]], tappeto: ['archi', 'G3', .6], ritmo: { crash: 'X...............', ...CORSA }, fine: { crash: 'X...............', ...RULLATA } },
    { accordi: 'D A/C# Bm G D/F# G Em7 A', canti: [['ottoni', 'D5:3 D5:1 A4:2 D5:2 F#5:4 E5:2 D5:2 | E5:6 C#5:2 A4:4 C#5:2 E5:2 | F#5:3 F#5:1 D5:2 F#5:2 B5:4 A5:2 F#5:2 | G5:4 B5:4 D6:6 C#6:1 B5:1 | A5:6 F#5:2 D5:4 F#5:2 A5:2 | B5:4 A5:2 G5:2 D5:4 G5:2 B5:2 | G5:4 F#5:2 E5:2 B4:4 E5:2 G5:2 | A5:6 G5:2 E5:4 C#5:4', 1],
      ['corno', 'F#4:8 A4:8 | E4:8 A4:8 | D4:8 F#4:8 | D4:8 G4:8 | F#4:8 A4:8 | G4:8 B4:8 | G4:8 B4:8 | E4:8 C#4:8', .8]],
      disegni: [['basso', '1.8.1.8.1.8.1.5.', 'E2', 1], ['campanelli', '4...3...2...3...', 'A4', .5], ['spiccato', '0.1.2.1.0.1.2.1.', 'D4', .6]], tappeto: ['archi', 'A3', .5], ritmo: { crash: '', ...CORSA }, fine: RULLATA },
    { accordi: 'G A F#m Bm G A Bb C', canti: [['archi', EROICO, 1.05], ['flauto', EROICO, .55], ['ottoni', EROICO, .9, -12]],
      disegni: [['basso', '1.1.8.1.1.1.8.5.', 'E2', 1], ['arpa', '0123456543210123', 'D4', .55], ['campanelli', '5.......3.......', 'A4', .5]], tappeto: ['coro', 'A3', .5], ritmo: { crash: 'x...............', ...CORSA }, fine: { crash: 'X...............', ...RULLATA } },
  ] },
  // one step from losing: a minor key, hammered strings, a choir, a bell that does not stop
  pericolo: { bpm: 162, daCapo: 2, sezioni: [
    { accordi: 'Cm Db', canti: [['campana', ripeti(ALLARME, 2), .8], ['corno', 'C4+G4:12 r:4 | Db4+Ab4:12 r:4', 1]],
      disegni: [['spiccato', '0010201000102010', 'C4', 1], ['timpano', '1..1..1.1..1..1.', 'C2', 1]], ritmo: { crash: 'X...............', cassa: 'X..X..X.X..X..X.' }, fine: RULLATA },
    { accordi: 'Cm Cm Ab G Cm Db Fm G', canti: [['ottoni', MINACCIA, 1], ['coro', MINACCIA, .55], ['campana', ripeti(ALLARME, 2) + ' | r:16 | r:16 | ' + ALLARME + ' | r:16 | r:16 | r:16', .45]],
      disegni: [['basso', '1.11..1.1.11..8.', 'C2', 1], ['spiccato', '0010201000102010', 'C4', .8], ['timpano', '1.......1.....1.', 'C2', .8]], tappeto: ['archi', 'G3', .45], ritmo: ROCK, fine: RULLATA },
    { accordi: 'Ab Bb Cm Cm Fm Ddim G G7', canti: [['archi', FUGA, 1.1], ['ottoni', FUGA, .85, -12], ['corno', 'Ab3:8 C4:8 | Bb3:8 D4:8 | C4:8 Eb4:8 | G4:8 Eb4:8 | F4:8 C4:8 | D4:8 F4:8 | D4:8 B3:8 | G3:16', .8]],
      disegni: [['basso', '11.11.1.11.11.8.', 'C2', 1], ['spiccato', '0121012101210121', 'C4', .75], ['timpano', '1..1..1.1..1..1.', 'C2', .7]], tappeto: ['coro', 'G3', .6], ritmo: { crash: 'x...............', ...CORSA }, fine: RULLATA },
  ] },
  // won: a fanfare, then a light march
  vittoria: { bpm: 132, daCapo: 4, sezioni: [
    { accordi: 'F Bb Db,Eb F', canti: [['ottoni', 'C5:2 C5:1 C5:1 C5:4 F5:4 A5:4 | Bb5:4 A5:2 G5:2 F5:4 D5:4 | Ab5:4 F5:4 G5:4 Bb5:4 | C6:12 r:4', 1.05], ['corno', 'A4:2 A4:1 A4:1 A4:4 C5:4 F5:4 | D5:8 Bb4:8 | F4:8 G4:8 | A4:12 r:4', .9], ['campanelli', 'r:16 | r:16 | r:16 | F5:1 A5:1 C6:1 F6:1 A6:8 r:4', .6]],
      disegni: [['timpano', '1...1...1.1.1...', 'E2', 1]], tappeto: ['archi', 'A3', .7], ritmo: { crash: 'X...............', rullante: 'x.xxx...x.x.x.xx', cassa: 'X.......X.......' }, fine: { crash: 'X...............', cassa: 'X...............' } },
    { accordi: 'F Dm Bb C F/A Bb Gm7,C F', canti: [['flauto', 'A5:3 G5:1 F5:4 C5:4 F5:4 | A5:3 G5:1 F5:4 D5:8 | F5:3 G5:1 Bb5:4 D6:4 Bb5:4 | C6:4 G5:4 E5:8 | A5:3 G5:1 A5:4 C6:4 A5:4 | Bb5:4 F5:4 D5:4 F5:4 | G5:4 Bb5:4 E5:4 G5:4 | F5:12 r:4', 1.1],
      ['archi', 'C5:8 A4:8 | A4:8 F4:8 | D5:8 F5:8 | E5:8 C5:8 | F5:8 C5:8 | D5:8 Bb4:8 | D5:8 C5:8 | C5:12 r:4', .7]],
      disegni: [['basso', '1...5...1...5...', 'E2', .9], ['pizzicato', '..0.1.2...0.1.2.', 'C4', .8], ['campanelli', '3.......2.......', 'C5', .4]], ritmo: { cassa: 'X.......x.......', rullante: '....o..o....o.oo', piatto: 'o...x...o...x...' } },
  ] },
  // lost: a piano and a flute, and a last chord in major: another game can be played
  sconfitta: { bpm: 76, unaVolta: true, sezioni: [
    { accordi: 'Am F C G/B Dm7 Am Esus4,E A', canti: [['flauto', 'E5:6 D5:2 C5:6 B4:2 | C5:6 A4:2 F4:8 | G4:4 C5:4 E5:6 D5:2 | D5:4 B4:4 G4:8 | F5:6 E5:2 D5:4 A4:4 | E5:6 C5:2 A4:8 | A4:4 B4:4 G#4:4 B4:4 | A4:16', 1]],
      disegni: [['piano', '0-1-2-3-4-3-2-1-', 'A3', .9], ['piano', '1---------------', 'A1', .8]], tappeto: ['archi', 'E3', .55] },
  ] },
};

const SCALA = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, TIPI = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], dim: [0, 3, 6], sus4: [0, 5, 7] };
export function altezza(nota) {   // “C#5” → its number, as in MIDI
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(nota); if (!m) throw new Error(`nota sconosciuta: ${nota}`);
  return 12 * (+m[3] + 1) + SCALA[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}
export function accordo(nome) {   // → { note: pitch classes from the root, basso }
  const m = /^([A-G][#b]?)(m7|m|7|dim|sus4|)(?:\/([A-G][#b]?))?$/.exec(nome); if (!m) throw new Error(`accordo sconosciuto: ${nome}`);
  const r = altezza(m[1] + '0') % 12; return { note: TIPI[m[2]].map(x => (r + x) % 12), basso: m[3] ? altezza(m[3] + '0') % 12 : r };
}
export const leggiRiga = riga => { const out = []; let t = 0; for (const x of riga.split(/[\s|]+/).filter(Boolean)) { const [n, l] = x.split(':'); if (n !== 'r') for (const y of n.split('+')) out.push({ passo: t, alta: altezza(y), lunga: +l }); t += +l; } return out; };
const sopra = (classe, minima) => minima + ((classe - minima) % 12 + 12) % 12;   // the first note of that name from `minima` up
const COLPO = { X: 1, x: .75, o: .35 };
// a piece → for each sixteenth its notes: { voce, alta, lunga, forza }
export function spartito(b) {
  const passi = [];
  for (const z of b.sezioni) {
    const battute = z.accordi.split(' ').map(x => x.split(',').map(accordo)), inizio = passi.length, n = battute.length; for (let i = 0; i < n * 16; i++) passi.push([]);
    const metti = (t, voce, alta, lunga, forza) => passi[inizio + t].push({ voce, alta, lunga, forza });
    for (const [voce, riga, forza = 1, sposta = 0] of z.canti || []) for (const x of leggiRiga(riga)) metti(x.passo, voce, x.alta + sposta, x.lunga, forza);
    battute.forEach((A, k) => {
      const qui = i => A[Math.floor(i * A.length / 16)], parte = 16 / A.length;
      if (z.tappeto) A.forEach((a, j) => a.note.forEach(c => metti(k * 16 + j * parte, z.tappeto[0], sopra(c, altezza(z.tappeto[1])), parte, z.tappeto[2])));
      for (const [voce, disegno, bassa, forza] of z.disegni || []) for (let i = 0; i < 16; i++) { const c = disegno[i]; if (c === '.' || c === '-') continue;
        const a = qui(i), min = altezza(bassa); let lunga = 1, alta; while (disegno[i + lunga] === '-') lunga++;
        if (/basso|timpano/.test(voce) || disegno === '1---------------') alta = sopra(a.basso, min) + (c === '8' ? 12 : c === '5' ? (a.note[2] - a.basso + 12) % 12 : 0);
        else { const scala = [0, 12, 24, 36].flatMap(o => a.note.map(x => sopra(x, min) + o)).sort((x, y) => x - y); alta = scala[+c]; }
        metti(k * 16 + i, voce, alta, lunga, forza); }
      const R = k === n - 1 && z.fine || z.ritmo || {};
      for (const [voce, d] of Object.entries(R)) { if (voce === 'crash' && k && R !== z.fine) continue; for (let i = 0; i < d.length; i++) if (COLPO[d[i]]) metti(k * 16 + i, voce, null, 1, COLPO[d[i]]); }
    });
  }
  return passi;
}
