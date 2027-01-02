// The look of the graphic table: the place (an image in campi/), the time of the day and the sleeves. Chosen in the menu of the
// simulator (ui/aspetto.js), read here. The choices are kept in their own place, apart from the saved game.
export const CHIAVE = 'pokesim.prototipo';

// The images are 1344×756 and all drawn for the same camera (see QUADRO in tavolo.js): the cards fall on their painted places.
// luci: what shines by itself (lava, crystals) stays bright at night. buio: how dark the night is. aria: what moves in the air
export const CAMPI = {
  stadio: { nome: 'Stadio', aria: 'flash', buio: 0.95 },
  tavolo: { nome: 'Tavolo da gioco', buio: 1.05 },
  corona: { nome: 'Monte Corona', aria: 'neve', buio: 0.74 },
  bosco: { nome: 'Bosco', aria: 'polline', notte: 'lucciole', buio: 0.84 },
  spiaggia: { nome: 'Spiaggia', buio: 0.72 },
  vulcano: { nome: 'Vulcano', aria: 'braci', buio: 0.8, luci: true },
  fiamma: { nome: 'Vulcano azzurro', aria: 'scintille', buio: 0.8, luci: true },
  cristalli: { nome: 'Grotta di cristalli', aria: 'scintille', buio: 0.95, luci: true },
  rovine: { nome: 'Rovine nascoste', aria: 'polline', notte: 'lucciole', buio: 1.15 },
};
export const TAVOLI = { classico: 'Classico', grafico: 'Grafico' };
export const VELOCITA = { lenta: ['Lente', .6], normale: ['Normali', 1], rapida: ['Rapide', 1.8] };
export const MUSICA = { spenta: 'Spenta', bassa: 'Bassa', alta: 'Alta' };
export const ORE = { alba: 'Alba', giorno: 'Giorno', notte: 'Notte' };
export const immagine = (campo, mini) => new URL(`campi/${mini ? 'mini/' : ''}${campo}.webp`, import.meta.url).href;
// the picture of a place at a time of the day: its light is in aspetto.css. Under the large image there is the small one, seen while
// the large one arrives
export const vistaHtml = (campo, ora, mini) => `<span class="vista${CAMPI[campo].luci ? ' luci' : ''}" data-ora="${ora}" style="--img:${mini ? '' : `url('${immagine(campo)}'),`}url('${immagine(campo, true)}');--buio:${CAMPI[campo].buio}"><i></i><i></i><i></i></span>`;

// the pattern of a sleeve: from its two colours to the CSS drawn over the first one
export const MOTIVI = {
  tinta: { nome: 'Tinta unita', css: () => '' },
  righe: { nome: 'Righe', css: (a, b) => `repeating-linear-gradient(125deg,transparent 0 11%,${b} 11% 15%,transparent 15% 19%)` },
  sfumata: { nome: 'Sfumata', css: (a, b) => `linear-gradient(160deg,transparent 12%,${b} 92%)` },
  angoli: { nome: 'Cornice', css: (a, b) => `linear-gradient(${a},${a}) 50% 50%/76% 83% no-repeat,linear-gradient(${b},${b}) 50% 50%/82% 87.5% no-repeat` },
  ball: { nome: 'Sfera', css: (a, b) => `radial-gradient(circle closest-side,${b} 0 14%,${a} 15% 23%,transparent 24%),linear-gradient(transparent 48.3%,${a} 48.3% 51.7%,transparent 51.7%),radial-gradient(circle closest-side,${b} 0 62%,transparent 63%)` },
  olo: { nome: 'Olografica', css: (a, b) => `repeating-linear-gradient(115deg,#ff4d8d66 0,#ffe14d66 8%,#4dffb866 16%,#4da3ff66 24%,#c14dff66 32%,#ff4d8d66 40%),radial-gradient(circle at 50% 50%,${b},transparent 70%)` },
};
export const dorso = ({ motivo, c1, c2 }) => { const x = MOTIVI[motivo].css(c1, c2); return `${x ? x + ',' : ''}linear-gradient(${c1},${c1})`; };
export const TINTE = [['Nero', '#1b1d25'], ['Bianco', '#eef1f6'], ['Rosso', '#c8232f'], ['Arancio', '#ee7a1c'], ['Giallo', '#f2c11d'], ['Verde', '#1f8f4e'], ['Turchese', '#13a5a5'], ['Blu', '#1f55c4'], ['Viola', '#6b36b8'], ['Rosa', '#ee6fae']];
export const DI_SERIE = { tavolo: 'classico', vel: 'normale', musica: 'bassa', campo: 'stadio', ora: 'giorno', bustine: [{ motivo: 'tinta', c1: '#1f55c4', c2: '#f2c11d' }, { motivo: 'tinta', c1: '#1b1d25', c2: '#c8232f' }] };

const colore = (x, se) => /^#[0-9a-f]{6}$/i.test(x) ? x : se, una = (lista, x, se) => Object.hasOwn(lista, x) ? x : se;
// whatever was saved (or nothing) → a complete set of choices
export function normalizza(x) {
  const o = x && typeof x === 'object' ? x : {};
  return { tavolo: una(TAVOLI, o.tavolo, DI_SERIE.tavolo), vel: una(VELOCITA, o.vel, DI_SERIE.vel), musica: una(MUSICA, o.musica, DI_SERIE.musica), campo: una(CAMPI, o.campo, DI_SERIE.campo), ora: una(ORE, o.ora, DI_SERIE.ora),
    bustine: DI_SERIE.bustine.map((d, p) => { const b = (Array.isArray(o.bustine) && o.bustine[p]) || {}; return { motivo: una(MOTIVI, b.motivo, d.motivo), c1: colore(b.c1, d.c1), c2: colore(b.c2, d.c2) }; }) };
}
export const leggi = () => { try { return normalizza(JSON.parse(localStorage.getItem(CHIAVE))); } catch (e) { return normalizza(null); } };
export const salva = x => { try { localStorage.setItem(CHIAVE, JSON.stringify(x)); } catch (e) { } };
// a style sheet of this folder, loaded the first time it is needed
const stili = {};
export const stile = nome => stili[nome] ||= new Promise((ok, no) => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL(`${nome}.css`, import.meta.url).href; l.onload = ok; l.onerror = () => { delete stili[nome]; no(new Error(nome)); }; document.head.append(l); });
