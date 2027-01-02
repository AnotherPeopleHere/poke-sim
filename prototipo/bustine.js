// The sleeves: a colour, a second colour and a pattern for each player, as real card sleeves. The colour is also the thin
// edge seen around the front of the card. The choices are kept in their own place, apart from the game of the simulator.
import { CAMPI } from './campi/index.js';
export const CHIAVE = 'pokesim.prototipo';
export const MOTIVI = { tinta: 'Tinta unita', righe: 'Righe', sfumata: 'Sfumata', angoli: 'Cornice', ball: 'Sfera', olo: 'Olografica' };
export const TINTE = [['Nero', '#1b1d25'], ['Bianco', '#eef1f6'], ['Rosso', '#c8232f'], ['Arancio', '#ee7a1c'], ['Giallo', '#f2c11d'], ['Verde', '#1f8f4e'], ['Turchese', '#13a5a5'], ['Blu', '#1f55c4'], ['Viola', '#6b36b8'], ['Rosa', '#ee6fae']];
export const DI_SERIE = { campo: 'stadio', varianti: { ...Object.fromEntries(Object.entries(CAMPI).map(([k, c]) => [k, Object.keys(c.varianti)[0]])), stadio: 'finale' }, bustine: [{ motivo: 'tinta', c1: '#1f55c4', c2: '#f2c11d' }, { motivo: 'tinta', c1: '#1b1d25', c2: '#c8232f' }] };

const colore = (x, se) => /^#[0-9a-f]{6}$/i.test(x) ? x : se;
// whatever was saved (or nothing) → a complete set of choices
export function normalizza(x) {
  const o = x && typeof x === 'object' ? x : {};
  return { campo: Object.hasOwn(CAMPI, o.campo) ? o.campo : DI_SERIE.campo,
    varianti: Object.fromEntries(Object.entries(CAMPI).map(([k, c]) => [k, Object.hasOwn(c.varianti, o.varianti?.[k]) ? o.varianti[k] : DI_SERIE.varianti[k]])),
    bustine: DI_SERIE.bustine.map((d, p) => { const b = (Array.isArray(o.bustine) && o.bustine[p]) || {}; return { motivo: Object.hasOwn(MOTIVI, b.motivo) ? b.motivo : d.motivo, c1: colore(b.c1, d.c1), c2: colore(b.c2, d.c2) }; }) };
}
export const leggi = () => { try { return normalizza(JSON.parse(localStorage.getItem(CHIAVE))); } catch (e) { return normalizza(null); } };
export const salva = x => { try { localStorage.setItem(CHIAVE, JSON.stringify(x)); } catch (e) { } };
