// A clearing in the woods: short grass, flowers at the edge, a wall of trees all around.
import { mescola, punto } from '../campo.js';
const varianti = {
  giorno: { nome: 'Giorno', terra: '#2c5a2f', erba: '#62a84a', erba2: '#4d9140', chiome: ['#2f7d3c', '#3f9747', '#256b38', '#57a84b'], fiori: ['#ffffff', '#ffe066', '#ff9ccf'], luce: '#fff3b0', segno: '#fffbe0', aria: 'polline' },
  autunno: { nome: 'Autunno', terra: '#5a3b22', erba: '#a39a4a', erba2: '#8d843d', chiome: ['#d2692a', '#e59a32', '#b5432a', '#c9822c'], fiori: ['#e59a32', '#d2692a', '#b5432a'], luce: '#ffd08a', segno: '#fff3d6', aria: 'foglie' },
  notte: { nome: 'Notte', terra: '#0f2433', erba: '#2b6259', erba2: '#23534e', chiome: ['#153f48', '#1c4f52', '#10333f', '#22605c'], fiori: ['#9fe8ff', '#c7a8ff', '#ffffff'], luce: '#7fd6ff', segno: '#c9f6ff', aria: 'lucciole', ombra: '#020814c8' },
};
function disegna(K, t) {
  const { cx, p, m, caso, v } = K, { a, b, h } = m, Q = 2.8;
  K.sfondo(mescola(t.terra, '#000000', .45), t.terra);
  for (let i = 0; i < 240; i++) K.macchia(caso(0, v.W0), caso(0, v.H0), caso(20, 90), caso(12, 40), caso() < .5 ? t.chiome[2] : mescola(t.terra, '#000000', .3), .35);
  K.poligono(K.orlo(h * .2, Q, 0, h * .035), mescola(t.erba2, t.terra, .55));
  cx.save(); K.poligono(K.orlo(h * .06, Q, 0, h * .035), t.erba); cx.clip();
  // patches of two greens, then the blades of grass, longer towards the player
  for (let i = 0; i < 90; i++) { const q = p(caso(-a, a) * 1.1, caso(-b, b) * 1.1), r = caso(.4, 1.1) * h; K.macchia(q[0], q[1], r, r * .55, caso() < .6 ? t.erba2 : mescola(t.erba, '#ffffff', .25), .5); }
  for (let i = 0; i < 1500; i++) { const x = caso(-a, a) * 1.08, y = caso(-b, b) * 1.08, q = p(x, y), l = caso(3, 8) * q[2]; cx.strokeStyle = caso() < .5 ? mescola(t.erba, '#ffffff', .25) : mescola(t.erba2, '#000000', .25); cx.globalAlpha = .5; cx.lineWidth = 1.3; cx.beginPath(); cx.moveTo(q[0], q[1]); cx.lineTo(q[0] + caso(-3, 3), q[1] - l); cx.stroke(); } cx.globalAlpha = 1;
  K.segni({ colore: t.segno, forza: .85, q: Q }); cx.restore();
  // flowers and tufts on the edge
  for (let i = 0; i < 130; i++) { const u = caso(0, 6.283), q = p(...punto(m, u, caso(-.02, .26) * h, Q)), r = caso(2, 4.2) * q[2], c = t.fiori[i % 3]; cx.fillStyle = c; for (let k = 0; k < 5; k++) { cx.beginPath(); cx.arc(q[0] + r * Math.cos(k * 1.257), q[1] + r * .7 * Math.sin(k * 1.257), r * .62, 0, 7); cx.fill(); } cx.fillStyle = mescola(t.fiori[1], '#ff9a1f', .5); cx.beginPath(); cx.arc(q[0], q[1], r * .5, 0, 7); cx.fill(); }
  // the trees, from the farthest: a trunk and a crown of leaves, in balls that get lighter towards the top
  const alberi = []; for (let giro = 0; giro < 4; giro++) { const n = 30 + giro * 7; for (let i = 0; i < n; i++) { const u = (i + giro * .5 + caso(-.25, .25)) / n * 2 * Math.PI, [x, y] = punto(m, u, h * (.62 + giro * .6 + caso(-.08, .12)), Q); alberi.push([x, y, caso(.8, 1.25), Math.floor(caso(0, 4))]); } }
  for (const [x, y, s, c] of alberi.sort((A, B) => A[1] - B[1])) { const r = h * .36 * s, z = h * .46 * s, q0 = p(x, y, z); if (q0[0] < -r * 2 || q0[0] > v.W0 + r * 2 || q0[1] < -r * 2 || q0[1] > v.H0 + r * 3) continue;
    K.ombra(x, y, r * 1.1, .5); K.solido(K.cerchio(x, y, r * .2, 0, 10), K.cerchio(x, y, r * .15, z, 10), '#7a5233', '#3a2415');
    const col = t.chiome[c]; for (const [dx, dy, dz, k, l] of [[0, 0, 0, 1, -.35], [-.5, .1, .12, .66, -.1], [.5, .14, .1, .64, -.25], [0, .2, .45, .74, .1], [-.18, .1, .85, .48, .28]]) { const q = p(x + dx * r, y + dy * r, z + dz * r), R = r * k * q[2], C = l < 0 ? mescola(col, '#000000', -l) : mescola(col, '#ffffff', l);
      cx.fillStyle = C; cx.beginPath(); for (let i = 0; i <= 26; i++) { const u = i / 26 * 2 * Math.PI, w = R * (1 + .07 * Math.sin(u * 6 + x)); cx.lineTo(q[0] + w * Math.cos(u), q[1] + w * .9 * Math.sin(u)); } cx.fill(); K.macchia(q[0] - R * .3, q[1] - R * .35, R * .65, R * .5, '#ffffff', .16); } }
  cx.globalCompositeOperation = 'lighter'; for (let i = 0; i < 5; i++) { const x = v.W0 * (.02 + i * .2); K.poligono([[x, -20], [x + v.W0 * .05, -20], [x + v.W0 * .3, v.H0 * .85], [x + v.W0 * .16, v.H0 * .85]], t.luce, .055); } K.macchia(v.W0 / 2, v.cy, h * 2.6, h * 1.8, t.luce, .1); cx.globalCompositeOperation = 'source-over';
}
export default { nome: 'Bosco', varianti, disegna, ombra: '#04100a90' };
