// Inside the crater: a slab of dark rock on the lava, glowing cracks, spikes of stone.
import { mescola, punto } from '../campo.js';
const varianti = {
  lava: { nome: 'Lava', fuoco: ['#7a1206', '#e8420d', '#ffb52e', '#fff1a8'], roccia: '#3a2f35', segno: '#ffcf7a' },
  azzurra: { nome: 'Fiamma azzurra', fuoco: ['#0b1f6e', '#1670e8', '#5fd6ff', '#eafcff'], roccia: '#2c3144', segno: '#a8ecff' },
};
function disegna(K, t) {
  const { cx, p, m, caso, v } = K, { a, b, h } = m, Q = 2.7, [f0, f1, f2, f3] = t.fuoco;
  K.sfondo(f0, f1, f0);
  // the lava: bright currents between darker plates of crust
  for (let i = 0; i < 150; i++) { const r = caso(40, 170); K.macchia(caso(0, v.W0), caso(0, v.H0), r, r * .4, [f1, f2, f0][i % 3], .5); }
  for (let i = 0; i < 130; i++) { const x = caso(-.05, 1.05) * v.W0, y = caso(-.03, 1.03) * v.H0, r = caso(14, 52) * (.5 + y / v.H0); const l = Array.from({ length: 8 }, (_, k) => [x + r * caso(.7, 1.25) * Math.cos(k * .785), y + r * .48 * caso(.7, 1.25) * Math.sin(k * .785)]); cx.shadowColor = f2; cx.shadowBlur = 12 * K.dpr; K.poligono(l, mescola(t.roccia, f0, .45), .8); cx.shadowBlur = 0; }
  // the slab, thick, lit from below
  const su = K.orlo(h * .14, Q, 0, h * .03); K.macchia(v.W0 / 2, p(0, 0)[1], a * 1.45, b * 1.4, f2, .55); K.solido(K.orlo(h * .02, Q, -h * .5, h * .03), su, mescola(t.roccia, f1, .4), mescola(t.roccia, f1, .25));
  cx.save(); K.poligono(su, t.roccia); cx.clip();
  for (let i = 0; i < 150; i++) { const q = p(caso(-a, a) * 1.1, caso(-b, b) * 1.1), r = caso(.15, .6) * h; K.macchia(q[0], q[1], r, r * .5, caso() < .5 ? '#000000' : mescola(t.roccia, '#ffffff', .3), .35); }
  // the cracks: from the edge inwards, never as far as the middle where the cards are
  for (let i = 0; i < 30; i++) { let u = i / 30 * 6.283 + caso(-.1, .1), d = h * .16, l = [punto(m, u, d, Q)]; const n = 4 + Math.floor(caso(0, 5)); for (let k = 0; k < n; k++) { d -= caso(.08, .2) * h; u += caso(-.05, .05); l.push(punto(m, u, d, Q)); } l = l.map(q => p(...q));
    for (const [w, c, al] of [[11, f1, .35], [5, f1, .9], [2, f3, 1]]) { cx.globalAlpha = al; cx.strokeStyle = c; cx.lineWidth = w; cx.lineJoin = cx.lineCap = 'round'; K.via(l); cx.stroke(); } cx.globalAlpha = 1; }
  cx.shadowColor = f1; cx.shadowBlur = 12 * K.dpr; K.segni({ colore: t.segno, forza: .95, bordo: false }); cx.shadowBlur = 0; cx.restore();
  // the spikes, from the farthest
  const P = []; for (let i = 0; i < 40; i++) { const u = (i + caso(-.3, .3)) / 40 * 6.283; P.push([...punto(m, u, h * caso(.5, 1.5), Q), caso(.14, .32), caso(.3, 1.25)]); }
  for (const [x, y, r, z] of P.sort((A, B) => A[1] - B[1])) { const R = r * h, base = Array.from({ length: 8 }, (_, i) => p(x + R * (1 + .2 * Math.sin(i * 2 + x)) * Math.cos(i * .785), y + R * Math.sin(i * .785), -h * .25)), c = p(x, y, -h * .2); K.macchia(c[0], c[1], R * 2.1, R * 1.1, f2, .8); K.solido(base, [p(x + R * .1, y, z * h), p(x + R * .28, y, z * h * .93)], mescola(t.roccia, f1, .42), mescola(t.roccia, '#000000', .45)); }
  cx.globalCompositeOperation = 'lighter'; K.macchia(v.W0 / 2, v.H0, v.W0 * .7, v.H0 * .3, f1, .3); cx.globalCompositeOperation = 'source-over';
}
export default { nome: 'Vulcano', varianti, disegna, aria: 'braci', ombra: '#120306b0' };
