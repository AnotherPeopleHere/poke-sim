// The look of the graphic table (ui/tavolo/), chosen from the menu of the simulator: place, time of the day, sleeves. Loaded only
// when this sheet is opened: the rest of the simulator does not depend on it.
import { TAVOLI, VELOCITA, MUSICA, CAMPI, ORE, MOTIVI, TINTE, vistaHtml, dorso, leggi, salva, stile } from './tavolo/aspetto.js';

let avvisa = () => { }, lato = 0, x = leggi();
const tasto = (k, v, testo, su, cls = 'btn', resto = '') => `<button type="button" class="${cls}" data-asp="${k}" data-v="${v}" aria-pressed="${su}" ${resto}>${testo}</button>`;
function corpo() {
  const su = x.tavolo === 'grafico';
  return `<h3>Tavolo</h3><div class="asp-riga larga">${Object.entries(TAVOLI).map(([k, t]) => tasto('tavolo', k, t, k === x.tavolo)).join('')}</div>
    <p class="calc">${su ? 'Le partite si giocano sul campo qui sotto, con le animazioni. Regole, bot e registro sono gli stessi.' : 'Scegli “Grafico” per giocare sui campi animati: le regole e la partita in corso non cambiano.'}</p>
    ${su ? dettagli() : ''}`;
}
function dettagli() {
  const b = x.bustine[lato];
  return `${vistaHtml(x.campo, x.ora).replace('class="vista', 'class="grande vista')}
    <h3>Animazioni</h3><div class="asp-riga larga">${Object.entries(VELOCITA).map(([k, [t]]) => tasto('vel', k, t, k === x.vel)).join('')}</div>
    <h3>Musica</h3><div class="asp-riga larga">${Object.entries(MUSICA).map(([k, t]) => tasto('musica', k, t, k === x.musica)).join('')}</div>
    <p class="calc">Cambia quando a te o all’avversario mancano 2 Premi o meno.</p>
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
  salva(x); ridisegna(k, v); avvisa();
});
document.addEventListener('input', e => { const k = e.target.dataset.aspc; if (!k || !e.target.closest('.asp')) return;
  const b = x.bustine[lato]; b[k] = e.target.value; salva(x); avvisa(); qui().querySelector('.bustina').style.background = dorso(b); });

export async function apri(openSheet, cambiato) {
  avvisa = cambiato;
  await stile('aspetto');
  x = leggi();
  openSheet(`<div class="sh"><b>Aspetto</b><small>il tavolo, il campo e le bustine</small></div><div class="asp">${corpo()}</div>`, 'aspetto');
}
