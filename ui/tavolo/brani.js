// The pieces of the graphic table, all original, and how they are read. Pure: no sound here (see strumenti.js and musica.js).
// A piece is a list of sections. Time is counted in sixteenths, 16 to a bar. In a section:
//   accordi   one chord for each bar; “C,D” = half a bar each; “D/F#” = with that note in the bass
//   canti     [instrument, line, volume, semitones]: lines written by hand, “E5:3” = a note and its length, r = silence, | = bar
//   disegni   [instrument, pattern, lowest note, volume]: a bar repeated on every chord, each digit a note of the chord going up
//             from the lowest note; “-” holds, “.” is silence. For a bass: 1 the root, 5 the fifth, 8 the octave
//   tappeto   [instrument, lowest note, volume]: the whole chord, held
//   ritmo     the drums: x a hit, X a strong one, o a soft one; a list: one for each bar, over and over; fine: the last bar
//   forza     [from, to]: the section grows or fades; taglio: in the last bar everything but the drums stops at this sixteenth
// In a line “~” slides into the note from below and “!” strikes it.
const ROCK = [
  { crash: 'X...............', cassa: 'X..x..x.X..x....', rullante: '....X..o.o..X..o', piatto: 'x.o.x.o.x.o.x.o.' },
  { cassa: 'X..x..x...xx..x.', rullante: '....X..o....X.oo', piatto: 'x.o.x.o.x.o.x...', aperto: '..............x.' },
  { cassa: 'X..x..x.X..x....', rullante: '....X..o.o..X..o', piatto: 'x.o.x.o.x.o.x.o.' },
  { cassa: 'X..x..x.X.......', rullante: '....X..o..x.X.xX', piatto: 'x.o.x.o.........', tom: '........x.xx....' },
];
const CORSA = [
  { crash: 'X...............', cassa: 'X...x...X...x.x.', rullante: '....X.......X..o', piatto: 'x.oox.oox.oox.oo' },
  { cassa: 'X...x..xX...x...', rullante: '....X..o....X.o.', piatto: 'x.oox.oox.oox...', aperto: '..............x.' },
  { cassa: 'X...x...X.x.x.x.', rullante: '....X.......X..o', piatto: 'x.oox.oox.oox.oo' },
  { cassa: 'X...x...X...X...', rullante: '....X..x.x..XxXX', tom: '........x.x..x..', piatto: 'x.oox.oo........' },
];
const RULLATA = { cassa: 'X...X...X...X...', rullante: 'o.o.x.xxx.xxXXXX', tom: '......x...x.x.x.' }, SALITA = { rullante: 'oooooooxxxxxXXXX', inverso: '.......X........', cassa: 'X...x...X...X.X.' };
const BOTTA = { crash: 'X...............', cassa: 'X...............', rullante: 'X...............' };

const DURO = 'E5:3! D5:1 E5:2 B5:4! A5:2 G5:2 F#5:2 | ~G5:6 E5:2 C5:2 r:2 E5:2 G5:2 | A5:3! G5:1 A5:2 D6:4! C6:2 B5:2 A5:2 | ~B5:6 F#5:2 D5:2 r:2 F#5:4 | E5:3! D5:1 E5:2 B5:4! A5:2 G5:2 B5:2 | ~C6:6 B5:2 G5:2 r:2 E5:2 G5:2';
const RIFF = 'E3:3! E3:1 G3:2 E3:2 A3:3! E3:1 Bb3:1 A3:1 G3:2';
const LIRICO_1 = 'D5:6 B4:2 G4:4 B4:2 D5:2 | ~A5:6 F#5:2 D5:8 | G5:6 E5:2 B4:4 E5:2 G5:2 | E5:4 G5:4 ~C6:6 B5:2', LIRICO_2 = '~B5:6 G5:2 D5:4 G5:2 B5:2 | A5:4 F#5:4 A5:4 ~D6:4 | C6:4! B5:2 A5:2 G5:4 E5:4 | F#5:6 G5:1 F#5:1 D#5:4 B4:4';
const SLANCIO = 'D5:3! D5:1 A4:2 D5:2 ~F#5:4 E5:2 D5:2 | E5:6 C#5:2 A4:4 C#5:2 E5:2 | F#5:3! F#5:1 D5:2 F#5:2 ~B5:4 A5:2 F#5:2 | G5:4 B5:4 ~D6:6 C#6:1 B5:1 | A5:6! F#5:2 D5:4 F#5:2 A5:2 | B5:4! A5:2 G5:2 D5:4 G5:2 B5:2 | G5:4 F#5:2 E5:2 B4:4 E5:2 G5:2 | ~A5:6 G5:2 E5:4 C#5:4';
const EROICO = '~B5:6 A5:1 G5:1 D5:4 G5:4 | ~C#6:6 B5:1 A5:1 E5:4 A5:4 | A5:4 C#6:4! F#5:4 A5:4 | ~D6:6 C#6:2 B5:8 | B5:3! D6:1 B5:2 G5:2 B5:4 D6:4! | C#6:3! E6:1 C#6:2 A5:2 C#6:4 E6:4! | ~D6:6 F6:2 D6:4 Bb5:4 | ~E6:6 D6:2 C6:4 E6:4!';
const MARCIA = 'A5:3! G5:1 F5:4 C5:4 F5:4 | A5:3! G5:1 F5:4 D5:8 | F5:3 G5:1 ~Bb5:4 D6:4! Bb5:4 | C6:4 G5:4 ~E5:8 | A5:3! G5:1 A5:4 C6:4! A5:4 | Bb5:4 F5:4 D5:4 F5:4 | G5:4 Bb5:4! E5:4 G5:4 | ~F5:12 r:4';
// the alarm of “pericolo”: two beeps and two a step away, without rest, climbing with the chords
const ALLARME = (...coppie) => coppie.map(x => { const [a, b] = x.split(' '), due = n => `${n}:1! r:1 ${n}:1 r:1`; return `${due(a)} ${due(b)} ${due(a)} ${due(b)}`; }).join(' | ');
const FUGA = '~C6:6! Bb5:2 Ab5:4 Eb5:4 | ~D6:6! C6:2 Bb5:4 F5:4 | ~D6:4! F6:4! D6:4 B5:4 | ~Eb6:8! D6:2 C6:2 G5:4 | F6:4! Db6:4 Ab5:4 F5:4 | ~Ab5:4 Db6:4 ~F6:8! | F#6:4! D6:4 A5:4 C6:4 | ~G6:6! F6:2 D6:2 B5:2 G5:4';

export const BRANI = {
  // a duel still open: a guitar riff, brass and an electric guitar on the theme, a quiet middle that grows again
  partita: { bpm: 144, daCapo: 4, sezioni: [
    { accordi: 'Em Em', forza: [.8, .9], canti: [['chitarra', `${RIFF} | ${RIFF}`, 1], ['basso', `${RIFF} | ${RIFF}`, 1, -12], ['botta', 'E4:2! r:14 | E4:2! r:10 G4:2! r:2', 1]],
      disegni: [['timpano', '1.............11', 'E2', .8]], ritmo: [{ ...BOTTA, piatto: '....x...x...x...' }] },
    { accordi: 'Em B7', forza: [.9, 1.15], taglio: 14, canti: [['chitarra', `${RIFF} | B2:3! B2:1 D#3:2 B2:2 F#3:3! B2:1 A3:1 F#3:1 D#3:2`, 1], ['basso', `${RIFF} | B2:3! B2:1 D#3:2 B2:2 F#3:3! B2:1 A3:1 F#3:1 D#3:2`, 1, -12], ['archi', 'r:16 | ~B4:4 ~D#5:4 ~F#5:4 ~A5:4', 1]],
      disegni: [['spiccato', '0120120120120120', 'E4', .8]], ritmo: [ROCK[0]], fine: SALITA },
    { accordi: 'Em C D Bm Em C Am7 B7', forza: [1, 1.08], canti: [['ottoni', `${DURO} | A5:2! r:1 A5:1 C6:2 B5:2 A5:2 G5:2 E5:4 | F#5:2! r:1 F#5:1 A5:2 F#5:2 ~D#5:4 B4:4`, 1.05], ['botta', 'E4:2 r:14 | r:12 C4:2 r:2 | D4:2 r:14 | r:12 B3:2 r:2 | E4:2 r:14 | r:12 C4:2 r:2 | A3:2 r:14 | B3:2 r:1 B3:2 r:11', .7]],
      disegni: [['basso', '1.11..8.1..1.58.', 'E2', 1], ['chitarra', '1.....1...1.....', 'E2', .6], ['spiccato', '0.12.120.12.1212', 'E4', .55]], ritmo: ROCK },
    { accordi: 'Em C D Bm Em C Am7 B7', forza: [1.08, 1.2], taglio: 12, canti: [['solista', `${DURO} | C6:4! B5:2 A5:2 ~E6:4! D6:2 C6:2 | ~B5:10! r:6`, 1], ['ottoni', `${DURO} | C6:4! B5:2 A5:2 ~E6:4! D6:2 C6:2 | ~B5:10! r:6`, .7, -12],
      ['archi', 'B4:6 E5:10 | ~G5:8 E5:8 | A4:6 D5:10 | ~F#5:8 D5:8 | B4:6 E5:10 | ~G5:8 C5:8 | A4:8 C5:8 | D#5:8 F#5:8', .9]],
      disegni: [['basso', '1.11.18.1.11.58.', 'E2', 1], ['chitarra', '1--1--1---1-1---', 'E2', .75]], ritmo: ROCK, fine: RULLATA },
    { accordi: 'G D/F# Em C', forza: [.55, .7], canti: [['flauto', LIRICO_1, 1]], disegni: [['arpa', '0123432101234321', 'G3', .9], ['basso', '1---------------', 'E2', .7]], tappeto: ['archi', 'G3', .55], fine: { inverso: '.......x........' } },
    { accordi: 'G D Am7 B7', forza: [.75, 1.15], canti: [['archi', LIRICO_2, 1.15], ['flauto', LIRICO_2, .7], ['corno', 'D4:8 B3:8 | F#3:8 A3:8 | C4:8 E4:8 | D#4:8 F#4:8', .9]],
      disegni: [['basso', '1---1---5---8-5-', 'E2', .9], ['arpa', '0123456543214321', 'G3', .7], ['timpano', '1.......1.......', 'E2', .6]], tappeto: ['coro', 'G3', .5], ritmo: [{ cassa: 'X.......x.......', rullante: 'o.o.o.ooo.o.o.oo' }, { cassa: 'X.......x...x...', rullante: 'o.o.ooooo.o.xoxo' }], fine: SALITA },
    { accordi: 'Em Em C B7', forza: [1.1, 1.2], taglio: 13, canti: [['chitarra', `${RIFF} | ${RIFF} | C3:3! C3:1 E3:2 C3:2 G3:3! C3:1 A3:1 G3:1 E3:2 | B2:2! r:2 B2:2! r:2 B2:1 B2:1 B2:1 B2:1 B2:4!`, 1], ['botta', 'E4:2! r:6 E4:2 r:6 | r:4 E4:2 r:6 G4:2! r:2 | C4:2! r:6 C4:2 r:6 | B3:2! r:2 B3:2! r:2 r:4 B3:4!', 1], ['ottoni', 'r:8 E5+G5:2! r:2 E5+G5:1 D5+F#5:1 E5+G5:2 | r:8 G5+B5:2! r:2 G5+B5:1 F#5+A5:1 G5+B5:2 | r:8 E5+G5:2! r:2 C5+E5:1 D5+F#5:1 E5+G5:2 | D#5+F#5:2! r:2 F#5+A5:2! r:2 B4:1 D#5:1 F#5:1 A5:1 ~B5:4!', .9]],
      disegni: [['basso', '1.11.111.1.11.8.', 'E2', 1]], ritmo: [ROCK[0], { ...ROCK[3], tom: 'x..x..x.x.xx....' }], fine: { crash: 'X...X...........', cassa: 'X...X...xxxxX...', rullante: 'X...X...xxxxX...' } },
  ] },
  // one step from winning: a major key, trumpets and bells, a held breath, then the chords climb
  vicino: { bpm: 156, daCapo: 2, sezioni: [
    { accordi: 'Bb C', forza: [.8, 1.15], taglio: 13, canti: [['ottoni', 'F4+Bb4+D5:3! F4+Bb4+D5:1 F4+Bb4+D5:4 Bb4+D5+F5:8! | G4+C5+E5:3! G4+C5+E5:1 G4+C5+E5:4 C5+E5+G5:8!', 1], ['archi', '~D5:8 ~F5:8 | ~E5:8 ~G5:8', .8]],
      disegni: [['basso', '1.1.1.1.1.1.1.1.', 'E2', 1], ['timpano', '1...1...1.1.1111', 'E2', 1]], ritmo: [CORSA[0]], fine: SALITA },
    { accordi: 'D A/C# Bm G D/F# G Em7 A', forza: [.85, 1.05], canti: [['ottoni', SLANCIO, 1.05], ['corno', 'F#4:8 A4:8 | E4:8 A4:8 | D4:8 F#4:8 | D4:8 G4:8 | F#4:8 A4:8 | G4:8 B4:8 | G4:8 B4:8 | E4:8 C#4:8', .8], ['campanelli', 'r:16 | r:12 A5:1 C#6:1 E6:2 | r:16 | r:12 B5:1 D6:1 G6:2 | r:16 | r:12 B5:1 D6:1 G6:2 | r:16 | r:12 A5:1 C#6:1 E6:2', .9]],
      disegni: [['basso', '1.81.18.1.81.58.', 'E2', 1], ['pizzicato', '0.1.2.1.0.1.2.1.', 'D4', .7]], ritmo: CORSA },
    { accordi: 'Bm G', forza: [.5, .6], canti: [['flauto', '~F#5:6 D5:2 B4:8 | ~G5:6 D5:2 B4:8', 1], ['campanelli', 'B5:2 D6:2 F#6:2 D6:2 B5:2 D6:2 F#6:2 D6:2 | B5:2 D6:2 G6:2 D6:2 B5:2 D6:2 G6:2 D6:2', .8]], tappeto: ['coro', 'A3', .8], ritmo: [{ cassa: 'X.....x.........' }] },
    { accordi: 'Em7 A', forza: [.7, 1.2], taglio: 12, canti: [['archi', '~G5:4 B5:4 ~D6:4 B5:4 | ~C#6:4 ~E6:8 r:4', 1.1], ['ottoni', 'E4+G4:8 G4+B4:8 | A4+C#5:4 C#5+E5:8 r:4', .9]], disegni: [['timpano', '1.1.1.1.11111111', 'E2', .9], ['basso', '1.1.1.1.1111....', 'E2', .9]], ritmo: [{ rullante: 'o.o.o.o.oooooooo', cassa: 'X...x...X...x...' }], fine: SALITA },
    { accordi: 'G A F#m Bm G A Bb C', forza: [1.1, 1.22], taglio: 14, canti: [['archi', EROICO, 1.05], ['solista', EROICO, .6], ['ottoni', EROICO, 1, -12]],
      disegni: [['basso', '1.11.11.1.11.18.', 'E2', 1], ['chitarra', '1--1--1-1--1--1-', 'E2', .6], ['arpa', '0123456543210123', 'D4', .6], ['campanelli', '5.....3.....4...', 'A4', .6]], tappeto: ['coro', 'A3', .6], ritmo: CORSA, fine: RULLATA },
  ] },
  // one step from losing: an alarm that never stops, a nervous bass, blows of the orchestra, and everything climbs by semitones
  pericolo: { bpm: 174, daCapo: 2, sezioni: [
    { accordi: 'Cm Db/C', forza: [.9, 1.15], taglio: 14, canti: [['allarme', ALLARME('C6 B5', 'Db6 C6'), 1.1], ['botta', 'C4:2! r:10 C4:2! r:2 | Db4:2! r:4 Db4:2! r:4 Db4:2! r:2', 1]],
      disegni: [['basso', '1.11.8.1.11.8.58', 'C2', 1], ['timpano', '1..1..1.1..1.111', 'C2', 1]], ritmo: [{ crash: 'X...............', cassa: 'X..X..X.X..X..X.' }], fine: SALITA },
    { accordi: 'Cm Db/C Cm Ddim Cm Db/C Fm G7', forza: [1, 1.15], taglio: 13, canti: [['allarme', ALLARME('C6 B5', 'Db6 C6', 'C6 B5', 'D6 Db6', 'C6 B5', 'Db6 C6', 'F6 E6', 'D6 Eb6'), .9],
      ['ottoni', 'C5+Eb5:2! r:1 C5+Eb5:1 r:2 G4+C5:2 r:2 C5+Eb5:2! D5:2 Eb5:2 | Db5+F5:2! r:1 Db5+F5:1 r:2 Db5:2 r:2 F5:2! Eb5:2 Db5:2 | Eb5+G5:2! r:1 Eb5+G5:1 r:2 Eb5:2 r:2 G5:2! F5:2 Eb5:2 | ~Ab5:6! F5:2 D5:4 B4:2 D5:2 | ~G5:3! Ab5:1 G5:2 Eb5:2 C5:4 Eb5:2 G5:2 | ~Ab5:6! F5:2 Db5:4 F5:2 Ab5:2 | C6:3! Bb5:1 Ab5:2 F5:2 ~C6:4! Ab5:2 F5:2 | B5:2! r:2 B5:2! r:2 D6:2! B5:2 G5:4', 1.05],
      ['botta', 'C4:2! r:14 | r:12 Db4:2! r:2 | C4:2! r:14 | D4:2! r:6 D4:2! r:6 | C4:2! r:14 | r:12 Db4:2! r:2 | F4:2! r:14 | G3:2! r:2 G3:2! r:2 G3:2! r:6', .8]],
      disegni: [['basso', '1.11.8.1.11.8.58', 'C2', 1], ['chitarra', '1..1..1...1.1...', 'E2', .7], ['spiccato', '0010201000102010', 'C4', .6]], ritmo: ROCK, fine: RULLATA },
    { accordi: 'Ab Bb Bdim Cm Db Db D7 G7', forza: [1.05, 1.25], taglio: 14, canti: [['archi', FUGA, 1.15], ['solista', FUGA, .72, -12], ['allarme', ALLARME('Eb6 D6', 'F6 E6', 'F6 Gb6', 'G6 Gb6', 'Ab6 G6', 'Ab6 G6', 'A6 Ab6', 'B6 Bb6'), .55],
      ['corno', 'Ab3:8 C4:8 | Bb3:8 D4:8 | B3:8 D4:8 | C4:8 Eb4:8 | Db4:8 F4:8 | Ab4:8 F4:8 | D4:8 F#4:8 | D4:8 B3:8', .9]],
      disegni: [['basso', '11.11.8.11.11.8.', 'C2', 1], ['chitarra', '1--1--1-1--1--1-', 'E2', .75], ['timpano', '1..1..1.1..1..1.', 'C2', .7]], tappeto: ['coro', 'G3', .7], ritmo: CORSA, fine: RULLATA },
    // everything stops: the alarm and a heartbeat
    { accordi: 'Cm Cm', forza: [.75, .85], canti: [['allarme', ALLARME('C6 B5', 'C6 B5'), 1.1], ['botta', 'C4:2! r:14 | r:16', 1.1], ['corno', 'C4+Eb4:16 | C4+Eb4:16', .7]], disegni: [['timpano', '1..1....1..1....', 'C2', 1.1]], tappeto: ['coro', 'C3', .6] },
    { accordi: 'Ddim G7', forza: [.85, 1.25], taglio: 13, canti: [['allarme', ALLARME('D6 Db6', 'F6 E6'), 1], ['archi', '~D5:4 ~F5:4 ~Ab5:4 ~D6:4! | ~G5:4 ~B5:4 ~D6:4! ~F6:4!', 1.2], ['ottoni', 'D4+F4:8 F4+Ab4:8 | G4+B4:8 B4+D5:8!', 1]],
      disegni: [['timpano', '1.1.1.1.11111111', 'C2', 1], ['basso', '1.1.1.1.11111111', 'C2', 1]], ritmo: [{ cassa: 'X...x...X...x...', rullante: 'o.o.o.o.oooooooo' }], fine: SALITA },
  ] },
  // won: a fanfare, then a march, first light and then with the whole band
  vittoria: { bpm: 138, daCapo: 4, sezioni: [
    { accordi: 'F Bb Db,Eb F', forza: [1, 1.2], canti: [['ottoni', 'C5:2! C5:1 C5:1 C5:4! F5:4 A5:4! | ~Bb5:4 A5:2 G5:2 F5:4 D5:4 | Ab5:4! F5:4 G5:4! Bb5:4 | ~C6:12! r:4', 1.1], ['corno', 'A4:2 A4:1 A4:1 A4:4 C5:4 F5:4 | D5:8 Bb4:8 | F4:8 G4:8 | A4:12 r:4', 1], ['botta', 'F4:2! r:14 | Bb3:2! r:14 | Db4:2! r:6 Eb4:2! r:6 | F4:2! r:14', 1], ['campanelli', 'r:16 | r:16 | r:16 | F5:1 A5:1 C6:1 F6:1 A6:8 r:4', .9]],
      disegni: [['timpano', '1...1...1.1.1111', 'E2', 1]], tappeto: ['archi', 'A3', .8], ritmo: [{ crash: 'X...............', rullante: 'X.xxx...x.x.x.xx', cassa: 'X.......X.......' }], fine: { ...BOTTA, inverso: '.......X........' } },
    { accordi: 'F Dm Bb C F/A Bb Gm7,C F', forza: [.6, .8], canti: [['flauto', MARCIA, 1.15]],
      disegni: [['basso', '1...5...1...5...', 'E2', .9], ['pizzicato', '..0.1.2...0.1.2.', 'C4', 1], ['marimba', '0..2..1...2.1...', 'C5', .7]], ritmo: [{ cassa: 'X.......x.......', rullante: '....o..o....o.oo', piatto: 'o...x...o...x...' }, { cassa: 'X.......x.....x.', rullante: '....o.oo....ooo.', piatto: 'o...x...o...x.o.' }], fine: SALITA },
    { accordi: 'F Dm Bb C F/A Bb Gm7,C F', forza: [1.1, 1.2], canti: [['ottoni', MARCIA, 1.1], ['flauto', MARCIA, .5, 12], ['archi', 'C5:4 F5:8 C5:4 | D5:4 F5:8 A4:4 | D5:4 ~F5:12 | E5:4 ~G5:12 | F5:4 C5:12 | D5:4 ~F5:12 | D5:8 C5:8 | ~A5:12 r:4', 1]],
      disegni: [['basso', '1..15..11..15.8.', 'E2', 1], ['campanelli', '3..4..5...4.3...', 'C5', .5], ['timpano', '1.......1...1...', 'E2', .7]], ritmo: CORSA, fine: { ...BOTTA, tom: '........x.x.xxxx' } },
  ] },
  // lost: a piano alone, a flute that joins, the strings that swell, and a last chord in major: another game can be played
  sconfitta: { bpm: 72, unaVolta: true, sezioni: [
    { accordi: 'Am F', forza: [.55, .65], canti: [['piano', 'E5:6 D5:2 C5:6 B4:2 | C5:6 A4:2 F4:8', 1.1]], disegni: [['piano', '0---1---2---1---', 'A3', .7], ['piano', '1---------------', 'A1', .9]] },
    { accordi: 'C G/B', forza: [.7, .85], canti: [['flauto', 'G4:4 C5:4 ~E5:6 D5:2 | D5:4 B4:4 G4:8', 1.1]], disegni: [['piano', '0-1-2-3-4-3-2-1-', 'A3', .9], ['piano', '1---------------', 'A1', .9]], tappeto: ['archi', 'E3', .5] },
    { accordi: 'Dm7 Am', forza: [.95, 1.15], canti: [['archi', '~F5:6 E5:2 D5:4 A4:4 | ~E5:6 C5:2 A4:8', 1.2], ['flauto', '~F5:6 E5:2 D5:4 A4:4 | ~E5:6 C5:2 A4:8', .8], ['corno', 'A3:8 D4:8 | C4:8 E4:8', .9]], disegni: [['piano', '0123432101234321', 'A3', .9], ['piano', '1---------------', 'A1', 1], ['timpano', '1.............1.', 'E2', .5]], tappeto: ['coro', 'E3', .5] },
    { accordi: 'Esus4,E A', forza: [.8, .5], canti: [['flauto', 'A4:4 B4:4 G#4:4 B4:4 | ~A4:16', 1.1]], disegni: [['piano', '0-1-2-3-4-3-2-1-', 'A3', .9], ['piano', '1---------------', 'A1', .9]], tappeto: ['archi', 'E3', .7] },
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
export const leggiRiga = riga => { const out = []; let t = 0; for (const x of riga.split(/[\s|]+/).filter(Boolean)) { const [, su, n, l, forte] = /^(~?)([^:]+):(\d+)(!?)$/.exec(x); if (n !== 'r') for (const y of n.split('+')) out.push({ passo: t, alta: altezza(y), lunga: +l, ...(su && { scivola: true }), ...(forte && { forte: true }) }); t += +l; } return out; };
const sopra = (classe, minima) => minima + ((classe - minima) % 12 + 12) % 12;   // the first note of that name from `minima` up
const COLPO = { X: 1, x: .75, o: .35 };
// a piece → for each sixteenth its notes: { voce, alta, lunga, forza }
export function spartito(b) {
  const passi = [];
  for (const z of b.sezioni) {
    const battute = z.accordi.split(' ').map(x => x.split(',').map(accordo)), inizio = passi.length, n = battute.length; for (let i = 0; i < n * 16; i++) passi.push([]);
    const [da, a] = z.forza || [1, 1], chiude = z.taglio ? (n - 1) * 16 + z.taglio : n * 16;
    const metti = (t, voce, alta, lunga, forza, resto) => { if (alta != null) { if (t >= chiude) return; lunga = Math.min(lunga, chiude - t); } passi[inizio + t].push({ voce, alta, lunga, forza: forza * (da + (a - da) * t / (n * 16)), ...resto }); };
    for (const [voce, riga, forza = 1, sposta = 0] of z.canti || []) { const L = leggiRiga(riga), media = L.reduce((m, x) => m + x.alta, 0) / L.length;
      // a line breathes: louder on the beat and going up, softer on the notes in passing
      for (const x of L) metti(x.passo, voce, x.alta + sposta, x.lunga, forza * (x.forte ? 1.25 : 1) * (x.passo % 8 === 0 ? 1.06 : x.passo % 4 === 0 ? 1 : x.lunga > 2 ? .96 : .84) * Math.max(.85, Math.min(1.15, 1 + (x.alta - media) * .012)), x.scivola && { scivola: true }); }
    battute.forEach((A, k) => {
      const qui = i => A[Math.floor(i * A.length / 16)], parte = 16 / A.length;
      if (z.tappeto) A.forEach((a, j) => a.note.forEach(c => metti(k * 16 + j * parte, z.tappeto[0], sopra(c, altezza(z.tappeto[1])), parte, z.tappeto[2])));
      for (const [voce, disegno, bassa, forza] of z.disegni || []) for (let i = 0; i < 16; i++) { const c = disegno[i]; if (c === '.' || c === '-') continue;
        const a = qui(i), min = altezza(bassa); let lunga = 1, alta; while (disegno[i + lunga] === '-') lunga++;
        if (/basso|timpano|chitarra/.test(voce) || disegno === '1---------------') alta = sopra(a.basso, min) + (c === '8' ? 12 : c === '5' ? (a.note[2] - a.basso + 12) % 12 : 0);
        else { const scala = [0, 12, 24, 36].flatMap(o => a.note.map(x => sopra(x, min) + o)).sort((x, y) => x - y); alta = scala[+c]; }
        metti(k * 16 + i, voce, alta, lunga, forza * (i % 8 === 0 ? 1.12 : i % 4 === 0 ? 1 : .78)); }
      const giri = [].concat(z.ritmo || {}), R = k === n - 1 && z.fine || giri[k % giri.length];
      for (const [voce, d] of Object.entries(R)) { if (voce === 'crash' && k && R !== z.fine) continue; for (let i = 0; i < d.length; i++) if (COLPO[d[i]]) metti(k * 16 + i, voce, null, 1, COLPO[d[i]]); }
    });
  }
  return passi;
}
