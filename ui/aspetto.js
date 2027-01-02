// The look of the graphic table (prototipo/), chosen from the menu of the simulator: place, time of the day, sleeves. Loaded only
// when this sheet is opened: the rest of the simulator does not depend on it.
import { CAMPI, ORE, MOTIVI, TINTE, vistaHtml, dorso, leggi, salva } from '../prototipo/aspetto.js';

let lato = 0, x = leggi();
const tasto = (k, v, testo, su, cls = 'btn', resto = '') => `<button type="button" class="${cls}" data-asp="${k}" data-v="${v}" aria-pressed="${su}" ${resto}>${testo}</button>`;
function corpo() {
  const b = x.bustine[lato];
  return `${vistaHtml(x.campo, x.ora).replace('class="vista', 'class="grande vista')}
    <a class="btn p vai" href="prototipo/">Apri il tavolo grafico (prova)</a>
    <h3>Momento del giorno</h3><div class="asp-riga larga">${Object.entries(ORE).map(([k, t]) => tasto('ora', k, t, k === x.ora)).join('')}</div>
    <h3>Campo</h3><div class="asp-campi">${Object.entries(CAMPI).map(([k, c]) => tasto('campo', k, vistaHtml(k, x.ora, true) + c.nome, k === x.campo, '')).join('')}</div>
    <h3>Bustine</h3><div class="asp-riga larga">${tasto('lato', 0, 'Le tue', !lato)}${tasto('lato', 1, 'Avversario', !!lato)}</div>
    <div class="asp-bust"><span class="bustina" style="background:${dorso(b)}"></span><div>
      <div class="asp-riga">${Object.entries(MOTIVI).map(([k, m]) => tasto('motivo', k, m.nome, k === b.motivo, 'btn small')).join('')}</div>
      <div class="asp-tinte">${TINTE.map(([t, c]) => tasto('c1', c, '', c === b.c1, '', `style="background:${c}" aria-label="${t}" title="${t}"`)).join('')}</div>
      <label>Colore <input type="color" data-aspc="c1" value="${b.c1}"></label>
      <label>Secondo colore <input type="color" data-aspc="c2" value="${b.c2}" ${b.motivo === 'tinta' ? 'disabled' : ''}></label></div></div>`;
}
const qui = () => document.querySelector('#sheet .asp');
function ridisegna(k, v) { const e = qui(); if (!e) return; e.innerHTML = corpo(); e.querySelector(`[data-asp="${k}"][data-v="${v}"]`)?.focus({ preventScroll: true }); }

document.addEventListener('click', e => {
  const t = e.target.closest('.asp [data-asp]'); if (!t) return;
  const { asp: k, v } = t.dataset, b = x.bustine[lato];
  if (k === 'lato') lato = +v; else if (k === 'motivo' || k === 'c1') b[k] = v; else x[k] = v;
  salva(x); ridisegna(k, v);
});
document.addEventListener('input', e => { const k = e.target.dataset.aspc; if (!k || !e.target.closest('.asp')) return;
  const b = x.bustine[lato]; b[k] = e.target.value; salva(x); qui().querySelector('.bustina').style.background = dorso(b); });

export async function apri(openSheet) {
  if (!document.querySelector('#css-aspetto')) await new Promise(ok => { const l = document.createElement('link'); l.id = 'css-aspetto'; l.rel = 'stylesheet'; l.href = new URL('../prototipo/aspetto.css', import.meta.url).href; l.onload = l.onerror = ok; document.head.append(l); });
  x = leggi();
  openSheet(`<div class="sh"><b>Aspetto</b><small>vale per il tavolo grafico in prova</small></div><div class="asp">${corpo()}</div>`, 'aspetto');
}
