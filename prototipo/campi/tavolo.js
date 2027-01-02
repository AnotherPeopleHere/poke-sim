// The table at home or at the club: wood, a cloth playmat, a warm lamp, and the things of a real game at the sides.
import { mescola } from '../campo.js';
const varianti = {
  bordeaux: { nome: 'Bordeaux', c1: '#581427', c2: '#a8324a', filo: '#ffd9a0' },
  bosco: { nome: 'Verde', c1: '#123f33', c2: '#2b8a67', filo: '#f2e6b0' },
  notte: { nome: 'Blu notte', c1: '#1c2f6b', c2: '#3b62c9', filo: '#ffd35a' },
  grafite: { nome: 'Grafite', c1: '#1d2026', c2: '#4b515e', filo: '#ff6b5e' },
};
function disegna(K, t) {
  const { cx, p, m, caso, v } = K, { a, b, h } = m, A = a + h * 1.5, B0 = -b - h * .62, B1 = b + h * 1.6;
  K.sfondo('#221a1c', '#120d10');
  for (let i = 0; i < 22; i++) { const q = p(-a * 2.2 + i * a * .2, -b * 2.4), r = p(-a * 2.2 + i * a * .2, b * 2); cx.strokeStyle = '#00000050'; cx.lineWidth = 2; K.via([q, r]); cx.stroke(); }   // the floor of the room
  // the table top: planks with their grain, then the front of the far edge
  K.poligono([p(-A, B0, -14), p(A, B0, -14), p(A, B1, -14), p(-A, B1, -14)], '#2b170d');
  cx.save(); K.poligono([p(-A, B0), p(A, B0), p(A, B1), p(-A, B1)], '#8a5a34'); cx.clip();
  const larg = h * .7; for (let y = B0, i = 0; y < B1; y += larg, i++) { const c = mescola('#9a6539', '#6d4225', caso());
    K.poligono([p(-A, y), p(A, y), p(A, y + larg), p(-A, y + larg)], c);
    for (let k = 0; k < 13; k++) { const y0 = y + caso(0, larg), x0 = caso(-A, A), l = caso(.4, 2.4) * h, o = caso(-5, 5), q = [p(x0, y0), p(x0 + l / 2, y0 + o), p(x0 + l, y0)]; cx.globalAlpha = caso(.1, .34); cx.strokeStyle = '#3d2110'; cx.lineWidth = caso(.6, 2); cx.beginPath(); cx.moveTo(...q[0]); cx.quadraticCurveTo(q[1][0], q[1][1], q[2][0], q[2][1]); cx.stroke(); cx.globalAlpha = 1; }
    cx.strokeStyle = '#2f190cb0'; cx.lineWidth = 1.6; K.via([p(-A, y), p(A, y)]); cx.stroke(); const g = caso(-A, A); K.via([p(g, y), p(g, y + larg)]); cx.stroke(); }
  cx.restore();

  // the playmat: a soft shadow, the cloth in two halves, a fine weave, the stitched edge
  const mat = (d, z = 0) => K.orlo(d, 14, z);
  cx.save(); cx.shadowColor = '#000c'; cx.shadowBlur = 26 * K.dpr; cx.shadowOffsetY = 9 * K.dpr; K.poligono(mat(0), t.c1); cx.restore();
  cx.save(); const su = p(0, -b)[1], giu = p(0, b)[1], g = cx.createLinearGradient(0, su, 0, giu); g.addColorStop(0, t.c1); g.addColorStop(.5, t.c2); g.addColorStop(1, t.c1); K.poligono(mat(0), g); cx.clip();
  for (let i = 0; i < 9; i++) { const x = (i - 4) * a * .3; K.poligono([p(x - a * .05, -b), p(x + a * .05, -b), p(x + a * .25, b), p(x + a * .15, b)], '#ffffff', .045); }
  cx.fillStyle = '#ffffff0b'; for (let y = su; y < giu; y += 3) cx.fillRect(0, y, v.W0, 1);
  K.segni({ colore: mescola(t.filo, '#ffffff', .35), forza: .85, bordo: false }); cx.restore();
  for (const [d, w, tr] of [[-h * .035, 5, []], [-h * .11, 1.6, [7, 5]]]) { cx.strokeStyle = t.filo; cx.globalAlpha = tr.length ? .75 : 1; cx.lineWidth = w * p(0, 0)[2]; cx.setLineDash(tr); K.via(mat(d)); cx.closePath(); cx.stroke(); } cx.setLineDash([]); cx.globalAlpha = 1;

  // the things around the mat: deck boxes, a die, a coin, damage counters, a mug
  const scatola = (x, y, w, l, z, c, giro) => { K.ombra(x, y, Math.max(w, l) * .9, .5); K.solido(K.rett(x, y, w, l, 0, giro), K.rett(x, y, w, l, z, giro), mescola(c, '#000000', .12), mescola(c, '#000000', .5), c); K.poligono(K.rett(x, y, w * .72, l * .72, z, giro), '#ffffff', .16); };
  const y0 = -b - h * .3; scatola(-a * .62, y0, h * .3, h * .2, h * .42, '#c8333f', .12); scatola(a * .6, y0, h * .3, h * .2, h * .42, '#2f6fd0', -.16); scatola(a * .82, y0 + h * .05, h * .11, h * .11, h * .22, '#f4f1e6', .5);
  { const q = p(a * .82, y0 + h * .05, h * .22); cx.fillStyle = '#c8333f'; cx.beginPath(); cx.ellipse(q[0], q[1], 4, 3, 0, 0, 7); cx.fill(); }
  const disco = (x, y, r, z, c) => { K.ombra(x, y, r, .45); K.solido(K.cerchio(x, y, r), K.cerchio(x, y, r, z), mescola(c, '#000000', .2), mescola(c, '#000000', .55), c); K.poligono(K.cerchio(x, y, r * .66, z), '#ffffff', .22); };
  const X = a + h * .55; disco(-a * .28, y0, h * .13, h * .03, '#e8c34a');
  for (const [dx, dy, c] of [[0, -.9, '#e8562f'], [.34, -.72, '#e8562f'], [.1, -.5, '#f0a92c'], [.42, -.34, '#e8562f'], [-.1, -.16, '#f0a92c']]) disco(-X - dx * h * .7, dy * h, h * .1, h * .035, c);
  const tx = X + h * .2, ty = -h * .6; K.ombra(tx, ty, h * .36, .55); K.solido(K.cerchio(tx, ty, h * .24), K.cerchio(tx, ty, h * .28, h * .5), '#f6efe2', '#a59a89', '#fffaf0'); K.poligono(K.cerchio(tx, ty, h * .235, h * .49), '#5b3320'); K.poligono(K.cerchio(tx - 4, ty - 3, h * .1, h * .49), '#8a5636', .6);
  cx.globalCompositeOperation = 'lighter'; K.macchia(v.W0 / 2, v.cy * .8, Math.max(v.W0, v.H0) * .62, v.H0 * .7, '#ffc98a', .2); cx.globalCompositeOperation = 'source-over';
}
export default { nome: 'Tavolo da gioco', varianti, disegna, ombra: '#0a0506d0' };
