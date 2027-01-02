// The top of Mount Coronet: a terrace of ancient stone above the clouds, its broken columns, the snow in the joints.
import { mescola, punto } from '../campo.js';
const varianti = {
  alba: { nome: 'Alba', cielo: ['#6d7fd0', '#f0a9a8', '#ffe2c2'], nube: '#fff3ec', buio: '#c98fa8', pietra: '#a9a3b3', fuga: '#575068', luce: '#ffd7a8', segno: '#fff6de' },
  giorno: { nome: 'Giorno', cielo: ['#3f86d8', '#8cc4f2', '#d9f0ff'], nube: '#ffffff', buio: '#9dbbdc', pietra: '#aab2bd', fuga: '#5b6675', luce: '#ffffff', segno: '#ffffff' },
  notte: { nome: 'Notte', cielo: ['#0c0f33', '#2a2466', '#4f3d8c'], nube: '#8d86cf', buio: '#332c6b', pietra: '#6a6a92', fuga: '#2b2950', luce: '#8fb6ff', segno: '#9fe8ff', stelle: true },
};
function disegna(K, t) {
  const { cx, p, m, caso, v } = K, { a, b, h } = m, Q = 2.9;
  K.sfondo(...t.cielo);
  if (t.stelle) for (let i = 0; i < 160; i++) { cx.globalAlpha = caso(.3, 1); cx.fillStyle = '#fff'; const r = caso(.5, 1.7); cx.fillRect(caso(0, v.W0), caso(0, v.H0 * .4), r, r); } cx.globalAlpha = 1;
  // the other peaks that come out of the clouds
  for (const [x, l, y] of [[.1, .2, .17], [.3, .13, .13], [.72, .15, .12], [.93, .22, .18]]) { const X = x * v.W0, Y = y * v.H0 + 30, w = l * Math.max(700, v.W0), H = w * .5;
    K.poligono([[X - w / 2, Y], [X - w * .2, Y - H * .6], [X, Y - H], [X + w * .17, Y - H * .55], [X + w / 2, Y]], mescola(t.fuga, t.cielo[1], .35)); K.poligono([[X - w * .2, Y - H * .6], [X, Y - H], [X + w * .17, Y - H * .55], [X + w * .07, Y - H * .5], [X, Y - H * .66], [X - w * .08, Y - H * .48]], t.nube, .92); }
  for (let i = 0; i < 60; i++) { const r = caso(50, 120); K.macchia(i / 59 * v.W0, v.H0 * .2 + caso(-18, 40), r, r * .45, t.nube, .9); }   // their feet in the mist
  // the sea of clouds: far ones small and pale, near ones large; each is lit from above
  for (let i = 0; i < 190; i++) { const k = i / 190, y = v.H0 * (.1 + k * .98), x = caso(-.06, 1.06) * v.W0, r = (30 + k * 110) * caso(.6, 1.3); K.macchia(x, y + r * .3, r * 1.35, r * .6, t.buio, .6); K.macchia(x, y, r, r * .52, t.nube, .85); }

  // the terrace: two steps of stone, thick, over the void
  const passo = (d, z0, z1, c) => { const su = K.orlo(d, Q, z1, h * .012); K.solido(K.orlo(d * .9, Q, z0), su, mescola(c, '#000000', .35), mescola(c, '#000000', .62)); K.poligono(su, c); };
  passo(h * .46, -h * 1.5, -h * .14, mescola(t.pietra, t.fuga, .35)); passo(h * .16, -h * .16, 0, t.pietra);
  cx.save(); K.poligono(K.orlo(h * .16, Q, 0, h * .012), t.pietra); cx.clip();
  // the paving: rings of slabs around the centre, each one a little different, with snow in some joints
  const E = a / b; for (let r = 0, n = 0; r < b * 1.75; r += h * .46, n++) { const r1 = r + h * .46, q = Math.max(1, Math.round((r + r1) * 3.1 / (h * .95))), g0 = n % 2 * .3;
    for (let i = 0; i < q; i++) { const t0 = (i + g0) / q * 2 * Math.PI, t1 = (i + 1 + g0) / q * 2 * Math.PI, N = Math.max(3, Math.ceil(24 / q)), arco = (R, da, al) => Array.from({ length: N + 1 }, (_, k) => { const u = da + (al - da) * k / N, S = 1 + (E - 1) * Math.min(1, R / b); return p(R * S * Math.cos(u), R * Math.sin(u)); });
      const l = [...arco(r, t0, t1), ...arco(r1, t1, t0)]; K.poligono(l, mescola(t.pietra, caso() < .5 ? '#ffffff' : t.fuga, caso(0, .22))); cx.strokeStyle = t.fuga; cx.globalAlpha = .75; cx.lineWidth = 1.8; cx.stroke(); cx.globalAlpha = 1;
      if (caso() < .2) { const c = l[Math.floor(caso(0, l.length))]; let [x, y] = c; cx.strokeStyle = t.fuga; cx.globalAlpha = .6; cx.lineWidth = 1.2; cx.beginPath(); cx.moveTo(x, y); for (let k = 0; k < 4; k++) { x += caso(-16, 16); y += caso(-9, 9); cx.lineTo(x, y); } cx.stroke(); cx.globalAlpha = 1; } } }
  for (let i = 0; i < 46; i++) { const u = caso(0, 6.283), q = p(...punto(m, u, -caso(0, h * .3), Q)), r = caso(.12, .4) * h; K.macchia(q[0], q[1], r, r * .5, '#ffffff', t.stelle ? .45 : .85); }
  cx.globalCompositeOperation = 'lighter'; K.macchia(v.W0 / 2, v.cy, h * 2.2, h * 1.6, t.luce, .16); cx.globalCompositeOperation = 'source-over';
  K.segni({ colore: t.segno, forza: .95, q: Q });
  // the signs carved in the circle: small marks all around, as old writing
  for (let i = 0; i < 32; i++) { const u = i / 32 * 2 * Math.PI, r0 = h * .925, r1 = h * (i % 4 ? .965 : 1.0); cx.strokeStyle = t.segno; cx.lineWidth = i % 4 ? 2 : 4; cx.globalAlpha = .8; K.via([p(r0 * Math.cos(u), r0 * Math.sin(u)), p(r1 * Math.cos(u), r1 * Math.sin(u))]); cx.stroke(); } cx.globalAlpha = 1;
  cx.restore();

  // the columns on the lower step, from the farthest: some whole, some broken, some fallen
  const col = [[-.9, 1.5], [-.72, 2.3], [-.5, .8], [.5, 1.7], [.72, .55], [.9, 2.1]].map(([x, z]) => [x * a, -b - h * (.02 - Math.abs(x) * .1), z]).concat([[-a - h * .33, -b * .42, 1.3], [a + h * .33, -b * .5, .5], [-a - h * .36, b * .35, .4], [a + h * .36, b * .25, 1]]).sort((A, B) => A[1] - B[1]);
  for (const [x, y, z] of col) { const r = h * .17, Z = h * z * .62, z0 = -h * .14, chiaro = mescola(t.pietra, '#ffffff', .4), scuro = mescola(t.pietra, t.fuga, .75);
    K.ombra(x, y, r * 1.6, .45); K.solido(K.cerchio(x, y, r * 1.35, z0), K.cerchio(x, y, r * 1.35, z0 + h * .09), chiaro, scuro, t.pietra);
    const su = K.cerchio(x, y, r, Z).map((q, i) => [q[0], q[1] + (z < 1.6 ? Math.sin(i * 1.9) * h * .035 : 0)]); K.solido(K.cerchio(x, y, r, z0 + h * .09), su, chiaro, scuro, mescola(t.pietra, '#ffffff', .3));
    for (const k of [-.55, -.1, .4]) { const q0 = p(x + r * k, y + r * .85, z0 + h * .1), q1 = p(x + r * k, y + r * .85, Z * .97); cx.strokeStyle = t.fuga; cx.globalAlpha = .4; cx.lineWidth = 2; K.via([q0, q1]); cx.stroke(); cx.globalAlpha = 1; }
    if (z >= 1.6) K.solido(K.cerchio(x, y, r * 1.1, Z), K.cerchio(x, y, r * 1.4, Z + h * .1), chiaro, scuro, mescola(t.pietra, '#ffffff', .55)); const c = p(x, y, Z + (z >= 1.6 ? h * .1 : 0)); K.macchia(c[0], c[1], r * 1.1, r * .5, '#ffffff', .9); }
}
export default { nome: 'Monte Corona', varianti, disegna, aria: 'neve', ombra: '#0d0a2a80' };
