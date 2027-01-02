// The beach: the lines traced in the sand, the sea that breaks at the far side, palms and rocks.
import { mescola } from '../campo.js';
const varianti = {
  giorno: { nome: 'Giorno', mare: ['#0f6fc2', '#25a7d8', '#7fe3e0'], sabbia: '#ecd29c', ombraS: '#c9a768', foglia: '#2f9a4c', luce: '#fff8d8', segno: '#8a6433' },
  tramonto: { nome: 'Tramonto', mare: ['#6b3a86', '#d8607a', '#ffb787'], sabbia: '#e0a77a', ombraS: '#a8674f', foglia: '#45603e', luce: '#ffb070', segno: '#6e3436', ombra: '#2a0f2eb0' },
};
function disegna(K, t) {
  const { cx, p, m, caso, v } = K, { a, b, h } = m, L = Math.max(a * 2.6, h * 9), riva = (x, d) => -b - h * (.28 + d) + h * .13 * Math.sin(x / h * .9) + h * .06 * Math.sin(x / h * 2.3 + 1);
  K.sfondo(t.sabbia, mescola(t.sabbia, t.ombraS, .35));
  const linea = d => Array.from({ length: 81 }, (_, i) => { const x = -L + 2 * L * i / 80; return p(x, riva(x, d)); }), acqua = (d, c, al) => K.poligono([[v.W0 + 60, -60], [-60, -60], ...linea(d)], c, al);
  // the sand: wet near the sea, grains, small dunes
  for (let i = 0; i < 100; i++) { const q = p(caso(-L, L), caso(-b, b * 2)), r = caso(.5, 1.6) * h; K.macchia(q[0], q[1], r, r * .28, caso() < .5 ? t.ombraS : '#ffffff', .2); }
  for (let i = 0; i < 2600; i++) { cx.globalAlpha = caso(.15, .5); cx.fillStyle = caso() < .6 ? t.ombraS : '#fff8e6'; cx.fillRect(caso(0, v.W0), caso(0, v.H0), 1.5, 1.5); } cx.globalAlpha = 1;
  acqua(-.34, t.ombraS, .5); acqua(-.18, mescola(t.ombraS, t.mare[2], .4), .6);
  // the sea: deeper further away, with three lines of foam
  const g = cx.createLinearGradient(0, 0, 0, p(0, -b - h * .28)[1]); t.mare.forEach((c, i) => g.addColorStop([0, .55, 1][i], c)); acqua(0, '#ffffff', .95); acqua(.06, g);
  for (const [d, w, al] of [[.3, 5, .8], [.66, 3, .55], [1.1, 2, .4]]) { K.via(linea(d)); cx.strokeStyle = '#fff'; cx.globalAlpha = al; cx.lineWidth = w; cx.lineCap = 'round'; cx.setLineDash([h * 1.3, h * .3, h * .5, h * .5]); cx.stroke(); cx.setLineDash([]); cx.globalAlpha = 1; }
  const yr = p(0, -b - h * .45)[1]; for (let i = 0; i < 120; i++) { const y = caso(0, 1) ** .7 * yr, l = 6 + y / yr * 26; cx.globalAlpha = caso(.15, .5); cx.fillStyle = '#fff'; cx.fillRect(caso(0, v.W0), y, l * caso(.4, 1), 1.6); } cx.globalAlpha = 1;

  // the field traced with a stick: a dark furrow and its light edge
  cx.save(); cx.translate(0, 2); K.segni({ colore: '#fff6df', forza: .8, q: 3 }); cx.restore(); K.segni({ colore: t.segno, forza: .8, q: 3 });
  const stella = (x, y, r, c) => { const q = p(x, y); K.ombra(x, y, r * .7, .3); K.poligono(Array.from({ length: 10 }, (_, i) => { const u = i / 10 * 6.283 + x, R = (i % 2 ? .45 : 1) * r * q[2]; return [q[0] + R * Math.cos(u), q[1] + R * .75 * Math.sin(u)]; }), c); };
  const sasso = (x, y, r, z) => { K.ombra(x, y, r * 1.1, .4); const f = (R, zz) => Array.from({ length: 9 }, (_, i) => p(x + R * (1 + .18 * Math.sin(i * 2.3 + x)) * Math.cos(i * .698), y + R * .8 * Math.sin(i * .698), zz)); K.solido(f(r, 0), f(r * .6, z), '#b7aea6', '#5d5762', '#cfc8c0'); };
  const X = a + h * .25; for (const [x, y, r, z] of [[-a * .8, -b - h * .2, .36, .34], [-a * .95, -b - h * .02, .22, .18], [a * .9, -b - h * .22, .42, .42], [-X - h * .2, b * .9, .3, .25], [X + h * .1, b * .1, .2, .14]]) sasso(x, y, r * h, z * h);
  stella(-a * .42, -b - h * .02, h * .12, '#ff7d5c'); stella(X, -b * .3, h * .14, '#ffb13d'); stella(-X, b * .28, h * .13, '#ff7d5c'); stella(a * .5, b + h * .12, h * .11, '#f58fb5');
  // the palms: a curved trunk, the fan of leaves, and its shadow on the sand
  const palma = (x, y, s, v0) => { const Z = h * 1.25 * s, N = 9, tr = k => p(x + v0 * h * .55 * k * k * s, y, Z * k), c = tr(1), o = p(x + v0 * h * .55 * s + h * .5, y + h * .35); K.macchia(o[0], o[1], h * .95 * s, h * .4 * s, '#000000', .32);
    for (let i = 0; i < N; i++) { const q = tr(i / N), r = tr((i + 1) / N), w = h * .085 * s * (1.25 - i / N * .5) * q[2]; K.poligono([[q[0] - w, q[1]], [r[0] - w * .8, r[1]], [r[0] + w * .8, r[1]], [q[0] + w, q[1]]], i % 2 ? '#a8794a' : '#8d6239'); }
    for (let i = 0; i < 11; i++) { const u = i / 11 * 6.283 + .3, R = h * .95 * s * c[2], ex = c[0] + R * Math.cos(u), ey = c[1] + R * .62 * Math.sin(u) + R * .2, mx = c[0] + R * .55 * Math.cos(u), my = c[1] + R * .4 * Math.sin(u) - R * .24, n = R * .13; cx.fillStyle = mescola(t.foglia, i % 2 ? '#000000' : '#ffffff', .16); cx.beginPath(); cx.moveTo(c[0], c[1]); cx.quadraticCurveTo(mx - n * Math.sin(u), my - n, ex, ey); cx.quadraticCurveTo(mx + n * Math.sin(u), my + n * 1.5, c[0], c[1]); cx.fill(); }
    for (const d of [-.07, .07]) { cx.fillStyle = '#5d3b22'; cx.beginPath(); cx.arc(c[0] + d * h * s, c[1] + 4, h * .065 * s, 0, 7); cx.fill(); } };
  palma(-a - h * .1, -b * .72, 1, -1); palma(a + h * .2, -b * .62, 1.1, 1); palma(a + h * .55, b * 1.02, 1.15, 1); palma(-a - h * .5, b * .98, 1.1, -1);
  cx.globalCompositeOperation = 'lighter'; K.macchia(v.W0 * .5, -30, v.W0 * .6, v.H0 * .5, t.luce, .2); cx.globalCompositeOperation = 'source-over';
}
export default { nome: 'Spiaggia', varianti, disegna, aria: 'flash', ombra: '#3a200a60',
  punti(v, n) { return Array.from({ length: n }, (_, i) => [(i * 0.618 % 1) * v.W0, 12 + (i * .37 % 1) * v.H0 * .1]); } };
