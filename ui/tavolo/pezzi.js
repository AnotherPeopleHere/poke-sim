// What can move in the picture of each place, measured on its image (1344×756), and how it moves. Pure: campo.js draws it.
//   pezzi: [kind, x, y, rx, ry, px, py]: an ellipse around the thing, and the point it turns on (the foot of a column, the trunk of a palm)
//   fluido: what flows by itself (see the shader of campo.js); cade: what the blow throws in the air, and from where
// kinds: w how fast it swings, c how soon it stops, ang how much it turns (radians), su how much it jumps (px), vento how much it sways by itself
export const MODI = {
  albero: { w: 10, c: 2.3, ang: .12, su: 5, vento: .013 }, palma: { w: 7.5, c: 1.6, ang: .17, su: 5, vento: .024 }, colonna: { w: 27, c: 4.5, ang: .042, su: 2, vento: 0 },
  masso: { w: 24, c: 6, ang: .05, su: 8, vento: 0 }, cristallo: { w: 36, c: 4, ang: .045, su: 3, vento: 0 }, oggetto: { w: 19, c: 5.5, ang: .09, su: 12, vento: 0 },
};
const albero = (x, y, r) => ['albero', x, y, r, r, x, y + r * .9], oggetto = (x, y, rx, ry = rx) => ['oggetto', x, y, rx, ry, x, y + ry * .6], cristallo = (x, y, r) => ['cristallo', x, y, r, r * 1.25, x, y + r];
export const PEZZI = {
  stadio: { fluido: 'folla', pezzi: [], cade: 'coriandoli' },
  tavolo: { fluido: '', cade: 'luccichii', pezzi: [oggetto(106, 150, 66), oggetto(365, 85, 60, 52), oggetto(966, 85, 60, 52), oggetto(1252, 158, 68), oggetto(1302, 283, 66), oggetto(1318, 446, 66, 74), oggetto(536, 102, 34), oggetto(634, 101, 46, 36), oggetto(689, 102, 32), oggetto(1072, 98, 38),
    oggetto(79, 259, 30), oggetto(57, 303, 32), oggetto(64, 342, 30), oggetto(34, 490, 60, 92)] },
  corona: { fluido: 'nubi', cade: 'neve', pezzi: [[222, 110, 52, 76, 240, 158], [300, 78, 66, 100, 334, 158], [428, 118, 36, 48, 428, 158], [927, 90, 46, 86, 917, 160], [1021, 127, 40, 46, 1018, 163], [1125, 75, 72, 100, 1098, 162], [99, 235, 60, 70, 118, 290], [1224, 235, 52, 54, 1208, 275], [57, 453, 58, 60, 78, 495], [1290, 424, 60, 64, 1262, 470]].map(x => ['colonna', ...x]) },
  bosco: { fluido: '', cade: 'foglie', pezzi: [[148, 35, 62], [269, 35, 56], [141, 108, 66], [42, 92, 56], [233, 78, 42], [113, 155, 56], [57, 205, 66], [28, 297, 62], [424, 35, 60], [537, 42, 48], [760, 35, 48], [905, 35, 60], [1033, 71, 54], [1132, 78, 56], [1075, 138, 46], [1245, 155, 66], [1273, 66, 66], [1290, 226, 54], [1315, 297, 50], [99, 658, 62], [35, 594, 56], [170, 705, 68], [354, 735, 56], [1231, 680, 66], [1132, 722, 62], [1290, 610, 56]].map(x => albero(...x)) },
  spiaggia: { fluido: 'mare', cade: 'spruzzi', pezzi: [['palma', 78, 105, 112, 108, 168, 182], ['palma', 1282, 105, 112, 108, 1190, 206], ['palma', 20, 262, 66, 64, 4, 310], ['palma', 1330, 262, 62, 64, 1340, 310], ['masso', 290, 92, 52, 46, 290, 125], ['masso', 1103, 92, 60, 54, 1103, 130], ['masso', 215, 116, 34, 28, 215, 134], ['masso', 1261, 388, 36, 28, 1261, 404], ['masso', 32, 634, 48, 48, 32, 668], ['masso', 104, 664, 34, 26, 104, 680], ['masso', 1225, 680, 36, 26, 1225, 696]] },
  vulcano: { fluido: 'lava', cade: 'lava', pezzi: [['masso', 431, 57, 50, 52, 431, 100], ['masso', 262, 64, 40, 44, 262, 98], ['masso', 1174, 148, 52, 50, 1170, 190], ['masso', 62, 190, 62, 64, 50, 240], ['masso', 312, 40, 40, 46, 312, 78]] },
  fiamma: { fluido: 'azzurra', cade: 'azzurre', pezzi: [['colonna', 415, 82, 44, 62, 415, 134], ['colonna', 937, 74, 48, 68, 930, 138], ['colonna', 304, 76, 40, 62, 308, 134], ['colonna', 1040, 84, 44, 60, 1030, 134], ['colonna', 96, 233, 52, 56, 110, 274], ['colonna', 1224, 226, 46, 50, 1210, 262], ['colonna', 86, 462, 48, 46, 100, 492], ['colonna', 1246, 434, 46, 44, 1232, 462]] },
  cristalli: { fluido: 'cristalli', cade: 'schegge', pezzi: [cristallo(173, 82, 54), cristallo(1170, 70, 52), cristallo(127, 662, 58), cristallo(1217, 652, 58), cristallo(102, 187, 28), cristallo(1255, 181, 36), cristallo(434, 35, 26), cristallo(922, 32, 30)] },
  rovine: { fluido: 'acqua', cade: 'sassi', pezzi: [['colonna', 1001, 32, 48, 66, 1001, 84], ['colonna', 588, 52, 30, 50, 588, 92], ['colonna', 757, 48, 32, 52, 757, 90], ['colonna', 562, 706, 32, 60, 562, 752], ['colonna', 782, 706, 32, 60, 782, 752], ['masso', 1050, 120, 56, 52, 1060, 164], ['masso', 1118, 162, 42, 40, 1118, 190], ['masso', 1234, 636, 56, 40, 1234, 664]] },
};
export const QUANTI = 28;   // as many as the shader can hold

// a thing that swings after a blow: a spring that stops by itself. stato: { a: angle, v } → moved on by dt seconds
export function molla(x, M, dt) { const n = Math.max(1, Math.ceil(dt / .008)), h = dt / n; for (let i = 0; i < n; i++) { x.v += (-M.w * M.w * x.a - M.c * x.v) * h; x.a += x.v * h; } return x; }
