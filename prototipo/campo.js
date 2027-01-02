// The place where the game is played, drawn around and under the cards with the same camera as the table (the CSS perspective
// of #scena and the tilt of #tavolo). Here there are the camera and the tools; each place is a file in campi/, with its
// variants. It is drawn only when the screen, the place or the score change: at rest it costs nothing.
import { next } from '../src/rng.js';

export const PROSPETTIVA = 1300, OCCHIO_Y = .4;   // the same numbers as #scena in style.css
export const BORDO = 20;   // the canvas is a little larger than the screen: the table shakes when it is hit

// a point of the table (x right, y towards the player, z up) → the screen. v: { W0, H0, cy, rx } with the angle in degrees
export function proietta(v, x, y, z = 0) {
  const a = v.rx * Math.PI / 180, y2 = y * Math.cos(a) - z * Math.sin(a), z2 = y * Math.sin(a) + z * Math.cos(a), k = PROSPETTIVA / Math.max(120, PROSPETTIVA - z2), oy = v.H0 * OCCHIO_Y;
  return [v.W0 / 2 + x * k, oy + (v.cy + y2 - oy) * k, k];
}
export const mescola = (a, b, k) => { const n = [a, b].map(c => parseInt(c.slice(1), 16)), m = s => Math.round((n[0] >> s & 255) * (1 - k) + (n[1] >> s & 255) * k); return `#${[16, 8, 0].map(s => m(s).toString(16).padStart(2, '0')).join('')}`; };
// the edge of the field at an angle, d further out: a rounded rectangle (q: 2 an ellipse, more = squarer)
export const punto = (m, t, d = 0, q = 3.4) => { const e = 2 / q, c = Math.cos(t), s = Math.sin(t); return [(m.a + d) * Math.sign(c) * Math.abs(c) ** e, (m.b + d) * Math.sign(s) * Math.abs(s) ** e]; };
// the smallest convex outline around some points of the screen
function guscio(P) {
  const l = [...P].sort((a, b) => a[0] - b[0] || a[1] - b[1]), giro = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const meta = l => { const r = []; for (const q of l) { while (r.length > 1 && giro(r.at(-2), r.at(-1), q) <= 0) r.pop(); r.push(q); } r.pop(); return r; };
  return [...meta(l), ...meta(l.reverse())];
}

export function creaCampo(canvas, CAMPI) {
  const cx = canvas.getContext('2d'); let m = null, campo = Object.values(CAMPI)[0], variante = Object.values(campo.varianti)[0], tab = { nomi: ['', ''], premi: [6, 6] };

  function strumenti(v) {
    const dpr = canvas.width / (v.W0 + 2 * BORDO), p = (x, y, z) => proietta(v, x, y, z); let seme = 23;
    const caso = (a = 0, b = 1) => { const r = next(seme); seme = r.seed; return a + r.value * (b - a); };
    const via = l => { cx.beginPath(); l.forEach((q, i) => i ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1])); };
    const K = { cx, v, m, dpr, tab, p, caso, via,
      base() { cx.setTransform(dpr, 0, 0, dpr, BORDO * dpr, BORDO * dpr); },
      tutto(c) { cx.fillStyle = c; cx.fillRect(-BORDO, -BORDO, v.W0 + 2 * BORDO, v.H0 + 2 * BORDO); },
      sfondo(...c) { const g = cx.createLinearGradient(0, 0, 0, v.H0); c.forEach((x, i) => g.addColorStop(i / Math.max(1, c.length - 1), x)); K.tutto(g); },
      poligono(l, c, al = 1) { via(l); cx.closePath(); cx.globalAlpha = al; cx.fillStyle = c; cx.fill(); cx.globalAlpha = 1; },
      orlo(d = 0, q, z = 0, mosso = 0) { const n = 180, o = Array.from({ length: n }, (_, i) => i / n * 2 * Math.PI); return o.map(t => p(...punto(m, t, d + mosso * (Math.sin(t * 7 + 1) + .7 * Math.sin(t * 13 + 2) + .5 * Math.sin(t * 29)), q), z)); },
      cerchio(x, y, r, z = 0, n = 40) { return Array.from({ length: n }, (_, i) => p(x + r * Math.cos(i / n * 2 * Math.PI), y + r * Math.sin(i / n * 2 * Math.PI), z)); },
      rett(x, y, a, b, z = 0, giro = 0) { const c = Math.cos(giro), s = Math.sin(giro); return [[-a, -b], [a, -b], [a, b], [-a, b]].map(([i, j]) => p(x + i * c - j * s, y + i * s + j * c, z)); },
      // a soft spot, in pixels of the screen or on the ground
      macchia(x, y, rx, ry, c, al = 1) { cx.save(); cx.translate(x, y); cx.scale(1, ry / rx); const g = cx.createRadialGradient(0, 0, 0, 0, 0, rx); g.addColorStop(0, c); g.addColorStop(1, c.slice(0, 7) + '00'); cx.globalAlpha = al; cx.fillStyle = g; cx.beginPath(); cx.arc(0, 0, rx, 0, 7); cx.fill(); cx.restore(); },
      ombra(x, y, r, al = .4) { const q = p(x, y); K.macchia(q[0] + r * .25, q[1] + r * .1, r * 1.5 * q[2], r * 1.05 * q[2], '#000000', al); },
      // a solid from an outline below to one above (a column, a box, a rock): the sides in the light from the left, then the top
      solido(sotto, sopra, chiaro, scuro, cima) { const g0 = guscio([...sotto, ...sopra]), xs = g0.map(q => q[0]), g = cx.createLinearGradient(Math.min(...xs), 0, Math.max(...xs), 0); g.addColorStop(0, chiaro); g.addColorStop(1, scuro); K.poligono(g0, g); if (cima) K.poligono(sopra, cima); },
      // the lines of the field: half way, circle, the areas of the two Benches. porte: also the two half circles at the sides
      segni({ colore, forza = 1, porte = false, bordo = true, q }) {
        const { a, h, mezzo } = m, linea = (pts, sp, al, chiusa) => { const l = pts.map(t => p(...t)); via(l); if (chiusa) cx.closePath(); cx.globalAlpha = al * forza; cx.lineWidth = sp * l[0][2]; cx.strokeStyle = colore; cx.lineJoin = 'round'; cx.stroke(); cx.globalAlpha = 1; };
        const arco = (x, y, r, da = 0, al = 2 * Math.PI) => Array.from({ length: 73 }, (_, i) => { const t = da + (al - da) * i / 72; return [x + r * Math.cos(t), y + r * Math.sin(t)]; }), R = h * 1.02, r = h * .3;
        if (bordo) linea(Array.from({ length: 200 }, (_, i) => punto(m, i / 200 * 2 * Math.PI, -h * .12, q)), 3.4, .82, true);
        linea([[-a + h * .12, 0], [-R, 0]], 3.4, .82); linea([[R, 0], [a - h * .12, 0]], 3.4, .82); linea([[-R, 0], [-r, 0]], 3.4, .82); linea([[r, 0], [R, 0]], 3.4, .82);
        K.poligono(arco(0, 0, R).map(t => p(...t)), colore, .08 * forza); linea(arco(0, 0, R), 5, .82); linea(arco(0, 0, R * .9), 2, .5); linea(arco(0, 0, r), 5, .82);
        for (const s of [-1, 1]) { linea([[-mezzo, s * h * 1.13], [mezzo, s * h * 1.13], [mezzo, s * h * 1.98], [-mezzo, s * h * 1.98]], 2.4, .5, true);
          if (porte) linea(arco(s * (a - h * .12), 0, h * .5, s > 0 ? Math.PI / 2 : -Math.PI / 2, s > 0 ? Math.PI * 1.5 : Math.PI / 2), 3, .6); } },
    };
    return K;
  }

  return {
    // misure: { a, b, h, mezzo }: half width and half height of the field, height of a card, half width of a Bench
    prepara(misure) { m = misure; },
    scegli(k, x) { campo = CAMPI[k]; variante = campo.varianti[x]; },
    tabellone(t) { tab = t; },
    disegna(v) {
      const dpr = Math.min(2, devicePixelRatio || 1), W = Math.round((v.W0 + 2 * BORDO) * dpr), H = Math.round((v.H0 + 2 * BORDO) * dpr);
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      const K = strumenti(v); K.base(); campo.disegna(K, variante); K.base();
      // darker corners, so that the eye stays on the cards
      const o = variante.ombra || campo.ombra || '#05081490', g = cx.createRadialGradient(v.W0 / 2, v.cy, Math.min(v.W0, v.H0) * .35, v.W0 / 2, v.cy, Math.hypot(v.W0, v.H0) * .62); g.addColorStop(0, o.slice(0, 7) + '00'); g.addColorStop(1, o); K.tutto(g);
    },
    // what moves in the air: a class of style.css, and the points where it appears if they matter
    aria: v => ({ tipo: variante.aria ?? campo.aria ?? '', punti: campo.punti ? campo.punti(v, 16, proietta) : null }),
    festa: v => campo.festa ? { colori: campo.festa(variante), punti: campo.punti(v, 46, proietta) } : null,
  };
}
