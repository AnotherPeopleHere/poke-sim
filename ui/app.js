// The table: draws the game (state from the engine) and turns taps into actions. Both sides are played by you
// (the hand shown at the bottom is the one of the player whose turn it is, you can look at the other one too),
// or the other side is played by the bot (src/bot.js): its hand and deck stay hidden, its moves appear one at a time.
// Every action goes through Game.try(): if it breaks a rule nothing changes and the reason is shown.
import { createDb, isPokemon, isBasic, isEvolution, isStage2, isEnergy, isBasicEnergy, isTrainer, trainerKind } from '../src/cards.js';
import { parseList, validateDeck, rowsToList } from '../src/deck.js';
import { Game } from '../src/game.js';
import { attacksOf, canAttack, attackCost, damageAgainst, hpOf, apply, RuleError, retreatCost, benchMax } from '../src/engine.js';
import { PRESETS } from './presets.js';
import { aimPlan, retreatPlan, pickPlan, pickMove } from '../src/aim.js';
import { AUTOMATIC, STADIUM_USES } from '../src/effects.js';
import { ABILITIES, ATTACKS } from '../src/pokemon.js';
import { botMove, botNeeds, BOT_LEVELS } from '../src/bot.js';
import { planFor } from '../src/plans/index.js';
import { leggi, salva, stile } from './tavolo/aspetto.js';
import { turnRecap } from '../src/recap.js';
import { say, one, nCards, pileOf, winText, reasonText, isYou, choiceLine } from '../src/words.js';
import { initDeckNotes, onNotes, notesOf, countOf, setDeckNote, removeDeckNote, signedIn } from './decknotes.js';
import { whoAmI, shareGame, loadShared, deleteShared, commentsOf, addComment, deleteComment } from './shared.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SAVE = 'pokesim.game';
const NAMES = ['Blu', 'Rosso'], MODE = 'pokesim.mode', TRAINERS_KEY = 'pokesim.trainers', LEVEL_KEY = 'pokesim.level';
/* the trainers (sprites of Pokémon Showdown): the one of each side, chosen on the start screen; against the bot, the
   difficulty decides its trainer */
// animated sprites (Black 2/White 2, Platinum, HeartGold/SoulSilver, from the archives of Bulbagarden) kept in ui/trainers/;
// the others are the still sprites of Pokémon Showdown
const ANIMATED = new Set(['blue', 'silver', 'barry', 'n', 'red', 'lance', 'steven', 'wallace', 'cynthia', 'alder', 'iris', 'hilbert', 'hilda', 'nate', 'rosa',
  'misty', 'brock', 'cheren', 'bianca', 'hugh', 'colress', 'giovanni', 'cyrus']);
const TRAINERS = [['red', 'Rosso'], ['leaf-gen3', 'Leaf'], ['ethan', 'Ethan'], ['lyra', 'Lyra'], ['brendan', 'Brendan'], ['may', 'Vera'],
  ['lucas', 'Lucas'], ['dawn', 'Lucinda'], ['hilbert', 'Hilbert'], ['hilda', 'Hilda'], ['nate', 'Nate'], ['rosa', 'Rosa'], ['calem', 'Calem'],
  ['serena', 'Serena'], ['elio', 'Elio'], ['selene', 'Selene'], ['victor', 'Victor'], ['gloria', 'Gloria'], ['florian', 'Florian'],
  ['juliana', 'Juliana'], ['ash', 'Ash'], ['misty', 'Misty'], ['brock', 'Brock'], ['iono', 'Kissara'], ['n', 'N'], ['steven', 'Rocco'],
  ['lillie', 'Lylia'], ['nemona-v', 'Nemi'], ['penny', 'Penny'], ['arven-v', 'Arven'], ['lance', 'Lance'], ['blue', 'Blu'], ['cynthia', 'Camilla'], ['oak', 'Prof. Oak'],
  ['cheren', 'Komor'], ['bianca', 'Belle'], ['hugh', 'Hugh'], ['iris', 'Iris'], ['wallace', 'Adriano'], ['colress', 'Acromio'], ['giovanni', 'Giovanni'], ['cyrus', 'Cyrus']]
  .sort((a, b) => ANIMATED.has(b[0]) - ANIMATED.has(a[0]));   // the animated ones first
/* the region chosen in the profile of Poke Report decides who the bot is: Base = the professor of the region,
   Intermedio = the rival or the villain, Avanzato = the champion or the boss after the story */
const REGIONS = {
  kanto: [['oak', 'Prof. Oak'], ['blue', 'Blu'], ['red', 'Rosso']],
  johto: [['elm', 'Prof. Elm'], ['silver', 'Silver'], ['lance', 'Lance']],
  hoenn: [['birch', 'Prof. Birch'], ['wally', 'Valentino'], ['steven', 'Rocco']],
  sinnoh: [['rowan', 'Prof. Rowan'], ['barry', 'Barry'], ['cynthia', 'Camilla']],
  unova: [['juniper', 'Prof.ssa Aralia'], ['n', 'N'], ['alder', 'Nardo']],
  kalos: [['sycamore', 'Prof. Platan'], ['lysandre', 'Elisio'], ['diantha', 'Diantha']],
  alola: [['kukui', 'Prof. Kukui'], ['gladion', 'Iridio'], ['lusamine', 'Samina']],
  galar: [['magnolia', 'Prof.ssa Magnolia'], ['hop', 'Hop'], ['leon', 'Dandel']],
  paldea: [['sada', 'Prof.ssa Olim'], ['nemona-v', 'Nemi'], ['geeta', 'Alisma']],
};
const REGION_IT = { kanto: 'Kanto', johto: 'Johto', hoenn: 'Hoenn', sinnoh: 'Sinnoh', unova: 'Unima', kalos: 'Kalos', alola: 'Alola', galar: 'Galar', paldea: 'Paldea' };
function region() {
  try { const r = localStorage.getItem('pr.region'); if (REGIONS[r]) return r;
    const lists = [JSON.parse(localStorage.getItem('hub.prefs') || 'null')];
    Object.keys(localStorage).filter(k => k.startsWith('pr.cache.')).forEach(k => { try { lists.push((JSON.parse(localStorage.getItem(k)) || {}).prefs); } catch (e) { } });
    for (const pr of lists) if (pr && REGIONS[pr.region]) return pr.region; } catch (e) { }
  return 'kanto';
}
const LEVELS = ['base', 'intermedio', 'avanzato'].map((k, i) => [k, ['Base', 'Intermedio', 'Avanzato'][i], ...REGIONS[region()][i]]);
const trUrl = id => ANIMATED.has(id) ? `ui/trainers/${id}.png` : `https://play.pokemonshowdown.com/sprites/trainers/${id}.png`;
// where the head is in each sprite (x of the head, top of the hair, width of the picture), measured on the pictures:
// in the bars of the game the trainer is shown from the chest up, large
const BUST = Object.fromEntries('alder:36,14,80 barry:45,11,80 bianca:47,19,80 blue:35,4,80 brock:45,21,80 cheren:44,4,80 colress:39,1,80 cynthia:29,1,69 cyrus:40,0,80 giovanni:45,1,80 hilbert:39,10,80 hilda:38,7,80 hugh:36,13,80 iris:41,6,80 lance:37,5,80 misty:33,11,80 n:41,2,80 nate:38,10,80 red:38,11,80 rosa:38,13,80 silver:36,8,80 steven:45,6,80 wallace:44,20,80 arven-v:40,9,80 ash:41,13,80 birch:36,4,80 brendan:42,9,80 calem:39,4,80 dawn:39,14,80 diantha:30,1,80 elio:40,12,80 elm:41,2,80 ethan:39,12,80 geeta:39,1,80 gladion:37,10,80 gloria:42,2,80 hop:37,10,80 iono:35,3,80 juniper:39,6,80 kukui:43,2,80 leaf-gen3:41,13,80 leon:33,0,80 lillie:41,13,80 lucas:37,13,80 lusamine:40,5,80 lyra:41,10,80 lysandre:42,0,80 magnolia:40,4,80 may:39,10,80 nemona-v:44,7,80 oak:41,6,80 penny:39,4,80 rowan:43,1,80 sada:44,3,80 selene:40,10,80 serena:35,8,80 sycamore:43,1,80 victor:38,5,80 wally:40,11,80'.split(' ').map(x => { const [k, v] = x.split(':'); return [k, v.split(',').map(Number)]; }));
function avatar(id, side) {
  const [hx, top, w] = BUST[id] || [40, 6, 80], win = 38;   // a window of 38 px of the sprite: head and shoulders
  return `<span class="tr ${side}" style="--s:calc(var(--av) / ${win});--x:${(hx - win / 2).toFixed(1)};--y:${Math.max(0, top - 3)};--w:${w}"><img src="${trUrl(id)}" alt=""></span>`;
}
const trName = id => (TRAINERS.find(t => t[0] === id) || Object.values(REGIONS).flat().find(t => t[0] === id) || [id, id])[1];
const levelOf = k => LEVELS.find(l => l[0] === k) || LEVELS[2];
// the trainer of each side: the chosen one, or the one of the bot's difficulty
const trainerOf = p => G ? (meta.trainers || ['red', 'blue'])[p] : p === 1 && ui.mode === 'bot' ? levelOf(ui.level)[2] : ui.trainers[p];
const overWhy = s => reasonText(s.winner == null ? '' : s.players[s.winner].name, s.reason);
const nameOf = p => (G && S().players[p].name) || NAMES[p];
const TYPE_IT = { Grass: 'Erba', Fire: 'Fuoco', Water: 'Acqua', Lightning: 'Lampo', Psychic: 'Psico', Fighting: 'Lotta', Darkness: 'Oscurità', Metal: 'Metallo', Dragon: 'Drago', Colorless: 'Incolore', Fairy: 'Folletto' };
const SUB_IT = { Basic: 'Base', 'Stage 1': 'Fase 1', 'Stage 2': 'Fase 2', Supporter: 'Aiuto', Item: 'Strumento', Stadium: 'Stadio', 'Pokémon Tool': 'Oggetto Pokémon', Special: 'speciale', 'ACE SPEC': 'ACE SPEC' };
const ENERGY = Object.fromEntries(['Grass', 'Fire', 'Water', 'Lightning', 'Psychic', 'Fighting', 'Darkness', 'Metal'].map((t, i) => [t, `https://images.pokemontcg.io/sve/${i + 1}.png`]));

let db = null, G = null, meta = { decks: ['', ''] };
const ui = { hand: null, pick: [null, null], paste: ['', ''], sheet: null, trainers: ['red', 'blue'], level: 'intermedio', mode: 'two' };
/* a game shared by the group (Poke Report → Gruppo → Partite), opened with ?partita=<id>: it is reviewed, never changed.
   R.on: in review; R.row: the shared game (title, author…); R.bot: the side of the bot in the original game; R.comments */
const R = { on: false, row: null, bot: null, comments: [] };

/* ---------- small helpers ---------- */
const S = () => G.state;
const C = iid => db.get(S().instances[iid]);
const top = slot => db.get(S().instances[slot.cards[slot.cards.length - 1]]);
const img = (c, cls = 'c') => c && c.image ? `<img class="${cls}" src="${esc(c.image)}" alt="${esc(c.name)}" loading="lazy" draggable="false">` : `<span class="${cls}"></span>`;
const tico = (t, size) => ENERGY[t] ? `<span class="tico" title="${TYPE_IT[t] || t}" style="--s:${size || 15}px;background-image:url(${ENERGY[t]})"></span>` : `<span class="tico x" title="${TYPE_IT[t] || t}" style="--s:${size || 15}px">${t === 'Colorless' ? '' : esc(t[0])}</span>`;
const energyIcon = (c, size) => isBasicEnergy(c) ? tico(c.types[0] || c.name.replace(' Energy', ''), size) : `<span class="tico x" title="${esc(c.name)}" style="--s:${size || 15}px">S</span>`;
const refsOf = (s, p) => [...(s.players[p].active ? [`${p}:active`] : []), ...s.players[p].bench.map((_, i) => `${p}:bench:${i}`)];
const slotOf = (s, ref) => { const [p, z, i] = ref.split(':'); return z === 'active' ? s.players[+p].active : s.players[+p].bench[+i]; };
const where = ref => ref.includes('active') ? 'attivo' : `panchina ${+ref.split(':')[2] + 1}`;
const refName = (s, ref) => `${top(slotOf(s, ref)).name} (${where(ref)})`;
const kindOf = c => isPokemon(c) ? ['Pokémon', ...c.subtypes.filter(x => SUB_IT[x]).map(x => SUB_IT[x]), c.types.map(t => TYPE_IT[t] || t).join('/')].filter(Boolean).join(' · ')
  : isTrainer(c) ? [SUB_IT[trainerKind(c)] || 'Allenatore', c.subtypes.includes('ACE SPEC') ? 'ACE SPEC' : ''].filter(Boolean).join(' · ') : `Energia ${isBasicEnergy(c) ? 'base' : 'speciale'}`;
const REMINDER = /^(You may play (any number|only 1)|You may attach any number|ACE SPEC:|Pokémon ex rule|Mega Evolution ex rule|You can play only one Supporter|Tera:)/i;
// skipAttacks: in the sheet that lists the attacks as buttons, not twice
function cardText(c, skipAttacks) {
  if (isPokemon(c)) {
    const L = [];
    c.abilities.forEach(a => L.push(`Abilità · ${a.name}: ${a.text}`));
    if (!skipAttacks) c.attacks.forEach(a => L.push(`${a.name}${a.damage ? ' · ' + a.damage : ''}${a.text ? ': ' + a.text : ''}`));
    const wr = [c.weakness.length ? 'Debolezza ' + c.weakness.map(w => `${TYPE_IT[w.type] || w.type} ${w.mult ? '×' + w.mult : '+' + w.add}`).join(', ') : '',
      c.resistance.length ? 'Resistenza ' + c.resistance.map(r => `${TYPE_IT[r.type] || r.type} ${r.add}`).join(', ') : '', `Ritirata ${c.retreat}`].filter(Boolean).join(' · ');
    return [...L, wr].join('\n');
  }
  return c.rules.filter(r => !REMINDER.test(r)).join('\n');
}

function toast(msg, err) {
  msg = say(msg);
  const t = $('#toast'); t.textContent = msg; t.className = 'toast' + (err ? ' err' : ''); t.hidden = false;
  placeToast();
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, err ? 3600 : 2200);
}
// phone, at the table: the message goes just above your hand, below the bars with names and counters. Elsewhere (start
// screen, a sheet open, computer) it stays where the stylesheet puts it
function placeToast() {
  const t = $('#toast'), bar = $('.half.bottom .bar'); if (t.hidden) return;
  t.style.top = bar && !ui.sheet && !$('.picking') && innerWidth < 1100 ? Math.round(bar.getBoundingClientRect().bottom + 6) + 'px' : '';
}
function save() { if (R.on) return; try { localStorage.setItem(SAVE, JSON.stringify({ game: G.toJSON(), meta, over: S().phase === 'over' })); } catch (e) { } }

/* every action goes through here */
function act(a, { keepSheet = false, quiet = false } = {}) {
  if (R.on) { toast('È una partita condivisa: tocca “Gioca da qui” per provare un’altra mossa', true); return false; }
  if (botTurn()) { toast('Aspetta: sta giocando il bot', true); return false; }
  const r = G.try(a);
  if (!r.ok) { toast(r.error, true); const q = S().pending; if (q && !ui.sheet) { if (q.type === 'choice') choiceSheet(); else if (q.type === 'promote') promoteSheet(); } return false; }   // refused because something is still to choose: show it
  ui.picks = ui.pickList = null;   // back to this choice later: nothing chosen yet
  save();
  if (!keepSheet) closeSheet();
  if (r.branched) toast('Nuovo ramo: la linea di prima resta nel registro');
  else if (!quiet && r.log.length) toast(r.log[r.log.length - 1]);
  render();
  poi(() => { if (S().pending && S().pending.type === 'choice') choiceSheet();
    else if (S().pending && S().pending.type === 'promote' && !keepSheet) promoteSheet(); });
  return true;
}

/* ---------- the bot ----------
   meta.bot is the side it plays (1, Rosso). It tries its moves in copies of the game (level 2 in src/bot.js), in a Web Worker
   so that the page never freezes, while the move before stays on the screen. It moves only at the end of the line: while you look back at the game it
   waits, and a move of yours from an earlier point opens a new branch from which it goes on. */
const isBot = p => meta.bot != null && p === meta.bot;
// a position where the bot was the one to move: ◀ and ▶ jump over them, so one tap takes back your whole move
const botsMove = () => S().phase === 'play' && botNeeds(S(), meta.bot) && !(S().pending && S().pending.type === 'promote' && S().pending.players.includes(1 - meta.bot));
const atEnd = () => !G.line().future.length;
// the bot has to move now (and you cannot)
const botTurn = () => !!G && meta.bot != null && S().phase === 'play' && atEnd() && botNeeds(S(), meta.bot)
  && !(S().pending && S().pending.type === 'promote' && S().pending.players.includes(1 - meta.bot));
let botMem = {}, botTimer = 0, botJob = 0, botFor = null;
// the bot thinks in a Web Worker (ui/bot-worker.js), so the page never stops while it tries its moves; where a worker
// cannot start (an old browser), here as before. A position that changes while it thinks (a step back) drops the answer.
let botWorker = null, botWait = new Map(), botAsk = 0;
function startBotWorker(pool) {
  try {
    botWorker = new Worker(new URL('./bot-worker.js', import.meta.url), { type: 'module' });
    botWorker.onmessage = e => { const f = botWait.get(e.data.id); if (f) { botWait.delete(e.data.id); f(e.data); } };
    botWorker.onerror = e => { console.warn('bot worker', e.message || e); botWorker = null; const w = [...botWait.values()]; botWait.clear(); w.forEach(f => f({ fail: true })); };
    botWorker.postMessage({ type: 'init', pool });
  } catch (e) { botWorker = null; }
}
function botThink(s, mem, opts) {
  const here = () => { try { return { m: botMove(s, db, meta.bot, mem, opts), mem }; } catch (e) { console.warn('bot', e); return { m: null, mem }; } };
  if (!botWorker) return Promise.resolve(here());
  return new Promise(res => {
    const id = ++botAsk, t = setTimeout(() => { if (botWait.delete(id)) res(here()); }, 15000);   // no answer: it thinks here
    botWait.set(id, d => { clearTimeout(t); res(d.fail || d.err ? (d.err && console.warn('bot', d.err), here()) : { m: d.m, mem: d.mem }); });
    botWorker.postMessage({ type: 'move', id, state: s, p: meta.bot, mem, opts });
  });
}
function scheduleBot() {
  if (!botTurn()) { botJob++; botFor = null; clearTimeout(botTimer); return; }
  if (botFor === G.cursor) return;                  // already thinking (or about to play) for this position
  clearTimeout(botTimer);
  const job = ++botJob, at = botFor = G.cursor, q = S().pending, t0 = performance.now();
  const pace = q ? 450 : S().current === meta.bot && !botMem.at ? 900 : 750;   // the time a move stays on the screen before the next one
  if (botMem.at !== at) botMem = {};                // a new position (your move, or a step back): it starts thinking again
  // the bot knows your archetype (your list, never its order), as on day 2 of a tournament: it chooses who goes first and plays its plan against it
  botThink(S(), structuredClone(botMem), { ...(BOT_LEVELS[meta.level] || BOT_LEVELS.avanzato), openList: true }).then(async ({ m, mem }) => {
    if (job === botJob) await fermo();   // the graphic table is still showing the move before
    if (job !== botJob) return;
    botTimer = setTimeout(() => { if (job !== botJob || G.cursor !== at || !botTurn()) return; botMem = mem; botFor = null; botStep(m); }, Math.max(tav ? 250 : 0, pace - (performance.now() - t0)));
  });
}
function botStep(m) {
  if (!botTurn()) return;
  const s = S(); let r = m ? G.try(m) : { ok: false, error: 'nessuna mossa' };
  if (!r.ok) {                                      // never stuck: whatever happens, the turn goes on
    console.warn('bot', m, r.error);
    if (!s.pending && s.current === meta.bot) r = G.try({ type: 'endTurn', player: meta.bot });
    if (!r.ok) return toast('Il bot non sa cosa fare: continua tu per lui, oppure segnala il problema', true);
  }
  botMem.at = G.cursor;
  save();
  if (ui.sheet && !['log', 'promote'].includes(ui.sheet)) closeSheet();
  const line = r.log.filter(l => !/^Turno \d+$/.test(l)).pop();
  if (line && !(r.log.some(l => /^Turno \d+$/.test(l)) && S().current !== meta.bot)) toast(line);
  render();
  if (ui.sheet === 'log') logSheet();
  const q = S().pending;
  if (q && q.type === 'choice' && !isBot(q.player)) poi(choiceSheet);
  else if (q && q.type === 'promote' && q.players.some(p => !isBot(p))) poi(promoteSheet);
}
// before “Pronti”: the bot prepares its side (Active and Bench face down, like on a real table) on its own
function botSetup() {
  const mem = {};
  for (let k = 0; k < 20 && S().phase === 'setup'; k++) { const m = botMove(S(), db, meta.bot, mem, { openList: true }); if (!m) break; const r = G.try(m); if (!r.ok) break; }
}

/* ---------- the start: choose the two decks ---------- */
function myDecks() {
  // decks saved in Poke Report (same site, same browser): the guest list and the cached account lists
  const out = [], seen = new Set();
  try {
    const lists = [JSON.parse(localStorage.getItem('hub.decks') || '[]')];
    Object.keys(localStorage).filter(k => k.startsWith('pr.cache.')).forEach(k => { try { lists.push((JSON.parse(localStorage.getItem(k)) || {}).decks || []); } catch (e) { } });
    lists.flat().forEach(d => { if (d && d.id && !seen.has(d.id) && !String(d.id).startsWith('live:') && (d.cards || []).length) { seen.add(d.id); out.push(d); } });
  } catch (e) { }
  return out;
}
// Poke Report card keys ("SET-NUM", "SET-NUM~2") → card ids of the simulator
function fromKeys(keys) {
  const cards = [], unknown = [];
  for (const k of keys) {
    const m = String(k).replace(/~\d+$/, '').match(/^(.+)-([^-]+)$/);
    const c = m && db.byPrint(m[1], m[2]);
    if (c) cards.push(c.id); else unknown.push(k);
  }
  return { cards, unknown };
}
// “Allenati” in Poke Report: the deck and the opponent chosen there (same site, handed over in localStorage, used once)
function fromReport(A) {
  if (location.hash !== '#allenati') return;
  let h = null; try { h = JSON.parse(localStorage.getItem('pokesim.start') || 'null'); localStorage.removeItem('pokesim.start'); } catch (e) { }
  history.replaceState(null, '', location.pathname);
  if (!h || Date.now() - (h.at || 0) > 600000) return;
  ui.given = ui.given || [];
  const side = (x, p) => {
    if (!x) return false;
    if (x.kind === 'arch' && A.arch.some(d => d.id === x.id)) { ui.pick[p] = { kind: 'arch', id: x.id }; return true; }
    if (x.cards && x.cards.length) { ui.given[p] = { kind: 'given', id: 'given' + p, name: x.name || 'Il tuo mazzo', sub: 'da Poke Report', ...fromKeys(x.cards) }; ui.pick[p] = { kind: 'given', id: 'given' + p }; return true; }
    return false;
  };
  side(h.me, 0);
  side(h.opp, 1);   // without an opponent: the one of last time, to change with a tap
  G = null;   // a new game: the start screen with the two decks ready
}
/* deck sprites: the same pixel sprites as Poke Report (same site), chosen by the user there or taken from the deck */
const SPR = '../poke-report/assets/spr/';
const words = n => n.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean);
function spriteUrl(c) {
  const w = words(c.name);
  if (w.includes('mega')) { const rest = w.filter(x => !['mega', 'ex'].includes(x)), xy = ['x', 'y'].includes(rest[rest.length - 1]) ? rest.pop() : '', base = rest.pop(); if (base) return `${SPR}mega-${base}${xy ? '-' + xy : ''}.png?v=1`; }
  return c.dex ? `${SPR}${c.dex}.png?v=1` : '';
}
function chosenSprites() {
  const out = {};
  try { const lists = [JSON.parse(localStorage.getItem('hub.prefs') || 'null')];
    Object.keys(localStorage).filter(k => k.startsWith('pr.cache.')).forEach(k => { try { lists.push((JSON.parse(localStorage.getItem(k)) || {}).prefs); } catch (e) { } });
    lists.forEach(pr => Object.assign(out, (pr && pr.sprites) || {})); } catch (e) { }
  return out;
}
function iconSprites(icons, ids) {
  const mons = [...new Set(ids.map(id => db.get(id)).filter(c => c && isPokemon(c)).map(c => c.name))].map(n => db.byName(n));
  return (icons || []).map(ic => { const [base, ...mods] = ic.split('-'), mega = mods.includes('mega');
    return mons.filter(c => { const w = words(c.name); return w.includes(base) && mega === w.includes('mega'); })
      .sort((a, b) => (b.subtypes.includes('ex') - a.subtypes.includes('ex')) || (isStage2(b) - isStage2(a)))[0]; }).filter(Boolean).slice(0, 2);
}
// the same without the list (a deck of a tournament whose cards are not here yet): among every Pokémon there is
let everyMon = null; const iconMemo = new Map();
function iconsAlone(icons) {
  const k = (icons || []).join(); if (!iconMemo.has(k)) { everyMon = everyMon || db.names().filter(isPokemon).map(c => c.id); iconMemo.set(k, iconSprites(icons, everyMon)); }
  return iconMemo.get(k);
}
// the archetype of a list: the one of the meta whose icons all match its Pokémon (the most specific, then the most played)
function archOfIds(ids) {
  const names = new Set(ids.map(id => db.get(id)).filter(c => c && isPokemon(c)).map(c => words(c.name).join(' ')));
  const has = ic => { const [base, ...mods] = ic.split('-'), mega = mods.includes('mega'); return [...names].some(n => { const w = n.split(' '); return w.includes(base) && mega === w.includes('mega'); }); };
  return ARCH.filter(a => a.icons && a.icons.length && a.icons.every(has)).sort((a, b) => b.icons.length - a.icons.length || b.share - a.share)[0] || null;
}
function deckSprites(ids, deckId, icons) {
  const ch = deckId && chosenSprites()[deckId];
  if (Array.isArray(ch) && ch.length) return ch.map(n => db.byName(n)).filter(Boolean).slice(0, 2);
  const ic = icons || (archOfIds(ids) || {}).icons, viaIcons = ic ? iconSprites(ic, ids) : [];
  if (viaIcons.length) return viaIcons;
  const cnt = new Map();
  ids.forEach(id => { const c = db.get(id); if (c && isPokemon(c)) cnt.set(c.name, (cnt.get(c.name) || 0) + 1); });
  const star = c => c.subtypes.includes('ex') || c.subtypes.includes('Stage 2') || c.subtypes.includes('MEGA');
  const L = [...cnt.keys()].map(n => db.byName(n)).filter(Boolean).sort((a, b) => (star(b) - star(a)) || cnt.get(b.name) - cnt.get(a.name));
  const stars = L.filter(star);
  return (stars.length ? stars : L).slice(0, 2);
}
// Pokémon Showdown id of a card name: "Mega Rayquaza ex" → rayquaza-mega, "N's Zoroark ex" → zoroark, "Alolan Vulpix" → vulpix-alola
const REG = { alolan: 'alola', galarian: 'galar', hisuian: 'hisui', paldean: 'paldea' }, ROTOM = ['heat', 'wash', 'frost', 'fan', 'mow'];
function showdownId(name) {
  let w = words(name.replace(/^[A-Za-zÀ-ÿ.\- ]+'s /, '')).filter(x => !['ex', 'v', 'vmax', 'vstar', 'gx'].includes(x)), suf = '';
  if (w[0] === 'mega') { w = w.slice(1); const xy = ['x', 'y'].includes(w[w.length - 1]) ? w.pop() : ''; suf = '-mega' + xy; }
  if (REG[w[0]]) { suf = '-' + REG[w[0]] + suf; w = w.slice(1); }
  if (w[1] === 'mask' && w.length > 2) { suf = w[0] === 'teal' ? '' : '-' + w[0]; w = w.slice(2); }
  if (w[0] === 'bloodmoon') { suf = '-bloodmoon'; w = w.slice(1); }
  if (w[1] === 'rotom' && ROTOM.includes(w[0])) { suf = '-' + w[0]; w = w.slice(1); }
  return w.join('') + suf;
}
// animated sprite; where Showdown has none (the newest Pokémon), the pixel sprite with a gentle idle movement
// the animated sprite of Pokémon Showdown where there is one, else the still one (small: in the tiles of the decks)
const aniHtml = (cards, small) => cards.map((c, i) => { const st = spriteUrl(c);
  return `<img class="spr ani${small ? ' sm' : ''}" style="--d:${i * .35}s" src="https://play.pokemonshowdown.com/sprites/ani/${showdownId(c.name)}.gif" alt="${esc(c.name)}" loading="lazy" ${st ? `data-fb="${st}"` : ''}
    onerror="if(this.dataset.fb){this.src=this.dataset.fb;this.removeAttribute('data-fb');this.classList.add('idle')}else this.remove()">`; }).join('');
const sprHtml = cards => cards.map(c => { const u = spriteUrl(c); if (!u) return '';
  const fb = c.dex ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${c.dex}.png` : '';
  return `<img class="spr" src="${u}" alt="" loading="lazy" ${fb ? `data-fb="${fb}"` : ''} onerror="if(this.dataset.fb){this.src=this.dataset.fb;this.removeAttribute('data-fb')}else this.remove()">`; }).join('');

// the typical list of every archetype of the meta, made every day by Poke Report from the online tournaments (same site)
let ARCH = [];
/* the first 8 of the last big tournaments (Poke Report keeps them up to date): names and places at once, the lists of a
   tournament only when one of its decks is opened */
let TOPS = [];
const topLists = new Map();
async function loadTops() {
  try { const r = await fetch('../poke-report/data/tourneys.json', { cache: 'no-cache' }); if (r.ok) TOPS = (await r.json()).filter(t => /\/(\d+)\/?$/.test(t.url || '') && (t.top || []).length); } catch (e) { TOPS = []; }
}
const topId = (t, x) => `${t.url.match(/(\d+)\/?$/)[1]}:${x.rank}`;
async function topDeck(id) {
  const [tid, rank] = id.split(':'), t = TOPS.find(t => topId(t, { rank }) === id), x = t && t.top.find(x => x.rank === +rank); if (!x) return null;
  if (!topLists.has(tid)) { const r = await fetch(`../poke-report/data/tours/reg-${tid}.json`, { cache: 'no-cache' }); if (!r.ok) return null; topLists.set(tid, (await r.json()).rows || []); }
  const row = topLists.get(tid).find(y => y[0] === x.rank && y[1] === x.player); if (!row || !row[5]) return null;
  return { kind: 'given', id, top: id, name: x.deck, icons: x.icons, sub: `${x.rank}° · ${t.name}`, from: `lista di ${x.player}, ${x.rank}° a ${t.name} (${dayIt(t.date)})`, ...parseList(rowsToList(row[5]), db) };
}
// one deck of a tournament: `then` gets it when its list is here (nothing, if you have left the list of the decks meanwhile)
async function withTop(btn, then) {
  if (btn.getAttribute('aria-busy')) return;
  const id = btn.dataset.famous || btn.dataset.seefamous; btn.setAttribute('aria-busy', 'true');
  let d = null; try { d = await topDeck(id); } catch (e) { }
  btn.removeAttribute('aria-busy'); if (!btn.isConnected || ui.sheet !== 'decks') return;
  if (!d) return toast('Questa lista non è raggiungibile adesso: riprova tra poco', true);
  then(d);
}
const dayIt = d => new Date(d + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });
async function loadArch() {
  try { const r = await fetch('../poke-report/data/arch_lists.json', { cache: 'no-cache' }); if (r.ok) ARCH = (await r.json()).decks || []; } catch (e) { ARCH = []; }
}
const pctIt = x => (x * 100).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + '%';
// every deck you can pick: { kind, id, name, sub, cards (ids), unknown, deckId }
let deckCache = null;
function allDecks() {
  if (deckCache) return deckCache;
  const mine = myDecks().map(d => ({ kind: 'pr', id: d.id, name: d.name || 'Senza nome', sub: 'Poke Report', deckId: d.id, ...fromKeys(d.cards) }));
  const arch = ARCH.map(d => ({ kind: 'arch', id: d.id, name: d.name, sub: `${pctIt(d.share)} dei tornei online`, icons: d.icons,
    from: `lista di ${d.from.player}, ${d.from.placing ? d.from.placing + '° · ' : ''}${d.from.record} a ${d.from.tournament}`, ...parseList(d.list, db) }));
  const pre = PRESETS.map(x => ({ kind: 'preset', id: x.id, name: x.name, sub: x.sub, ...parseList(x.text, db) }));
  return (deckCache = { mine, arch, pre });
}
function pickedDeck(p) {
  const x = ui.pick[p]; if (!x) return null;
  if (x.kind === 'given') return ui.given[p] || null;
  if (x.kind === 'paste') { const r = parseList(ui.paste[p], db); return { kind: 'paste', id: 'paste', name: 'Lista incollata', sub: 'incollata da te', ...r }; }
  const A = allDecks(); return [...A.mine, ...A.arch, ...A.pre].find(d => d.kind === x.kind && d.id === x.id) || null;
}
/* the last two decks, and the ones played lately: the start screen opens with them. Kept on this device */
const DECKS_KEY = 'pokesim.decks';
let kept = { pick: [], recent: [] };
try { const k = JSON.parse(localStorage.getItem(DECKS_KEY) || 'null'); if (k && Array.isArray(k.pick) && Array.isArray(k.recent)) kept = k; } catch (e) { }
const packDeck = p => { const x = ui.pick[p], d = pickedDeck(p); if (!d) return null;
  return { kind: x.kind, id: x.id, name: d.name, ...(x.kind === 'paste' ? { text: ui.paste[p] } : x.kind === 'given' ? { cards: d.cards, sub: d.sub, ...(d.top ? { top: d.top, icons: d.icons, from: d.from } : {}) } : {}) }; };
// puts a remembered deck on a side; false if it does not exist any more (deleted, or out of the meta)
function useDeck(p, x) {
  if (!x) return false;
  if (x.kind === 'paste') { ui.paste[p] = x.text || ''; ui.pick[p] = { kind: 'paste', id: 'paste' }; }
  else if (x.kind === 'given') { ui.given = ui.given || []; ui.given[p] = { kind: 'given', id: 'given' + p, name: x.name, sub: x.sub || '', cards: x.cards || [], unknown: x.unknown || [], ...(x.top ? { top: x.top, icons: x.icons, from: x.from } : {}) }; ui.pick[p] = { kind: 'given', id: 'given' + p }; }
  else ui.pick[p] = { kind: x.kind, id: x.id };
  const d = pickedDeck(p); return !!(d && d.cards.length);
}
const deckKey = x => x.kind === 'paste' ? 'paste:' + x.text : x.kind === 'given' ? 'given:' + x.name + (x.cards || []).join() : x.kind + ':' + x.id;
function keepDecks(played) {
  const now = [0, 1].map(packDeck); kept.pick = now;
  if (played) { const seen = new Set(); kept.recent = [...now, ...kept.recent].filter(x => x && !seen.has(deckKey(x)) && seen.add(deckKey(x))).slice(0, 6); }
  try { localStorage.setItem(DECKS_KEY, JSON.stringify(kept)); } catch (e) { }
}
const recentDeck = x => x.kind === 'paste' ? { ...parseList(x.text || '', db), kind: 'paste', name: x.name, sub: 'incollata da te' } : x.kind === 'given' ? { ...x, unknown: [] }
  : (A => [...A.mine, ...A.arch, ...A.pre].find(d => d.kind === x.kind && d.id === x.id))(allDecks());
// an opponent from the meta, by chance: the more a deck is played, the more often it comes out
function surprise() {
  const now = ui.pick[1], L = allDecks().arch.filter(d => d.cards.length === 60 && !(now && now.kind === 'arch' && now.id === d.id));
  if (!L.length) return toast('I mazzi del meta non sono raggiungibili adesso', true);
  const share = new Map(ARCH.map(a => [a.id, a.share || 0])), tot = L.reduce((n, d) => n + share.get(d.id), 0);
  let x = Math.random() * tot; const d = L.find(d => (x -= share.get(d.id)) < 0) || L[L.length - 1];
  ui.pick[1] = { kind: 'arch', id: d.id }; keepDecks(); renderStart();
}

const problemsOf = d => !d ? 'Scegli un mazzo' : [d.cards.length !== 60 ? `${d.cards.length} carte invece di 60` : '', ...(d.cards.length === 60 ? validateDeck(d.cards, db) : []),
  d.unknown && d.unknown.length ? `${d.unknown.length} carte non riconosciute` : ''].filter(Boolean).join(' · ');

// the archetype plan of a deck (src/plans): the bot plays it its own way. A small mark on the tiles and on the card of the bot
const planOfDeck = d => d && d.cards.length ? planFor(new Set(d.cards.map(id => (db.get(id) || {}).name))) : null;
const planTag = d => { const pl = planOfDeck(d); return pl ? `<span class="plan-tag ${pl.status}" title="${esc(pl.status === 'pro' ? 'Il bot gioca questo mazzo con un piano completo, scritto da guide e giocatori top' : 'Il bot gioca questo mazzo con un piano dedicato, ancora in sviluppo')}">${pl.status === 'pro' ? 'Piano pro' : 'Piano in sviluppo'}</span>` : ''; };
/* the theme: light, dark or the one of the system, shared with Poke Report (same site: the same saved choice, hub.theme) */
const THEMES = [['light', 'Chiaro', '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg>'],
  ['system', 'Sistema', '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17z" fill="currentColor" stroke="none"/></svg>'],
  ['dark', 'Scuro', '<svg viewBox="0 0 24 24"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>']];
const themeGet = () => { try { return JSON.parse(localStorage.getItem('hub.theme') || '"system"') || 'system'; } catch (e) { return 'system'; } };
function themeSet(t) { try { localStorage.setItem('hub.theme', JSON.stringify(t)); } catch (e) { }
  if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t); else document.documentElement.removeAttribute('data-theme'); }
const themeSeg = cls => { const now = themeGet(); return `<span class="seg theme-seg ${cls || ''}" role="group" aria-label="Tema">${THEMES.map(([k, l, ic]) =>
  `<button type="button" data-do="theme" data-theme="${k}" aria-pressed="${now === k}" title="Tema: ${l}" aria-label="Tema ${l}">${ic}<span>${l}</span></button>`).join('')}</span>`; };
function renderStart() {
  if (tav) tav.via();
  let saved = null; try { saved = JSON.parse(localStorage.getItem(SAVE) || 'null'); } catch (e) { }
  const bot = ui.mode === 'bot';
  const row = p => {
    const d = pickedDeck(p), prob = d && problemsOf(d), n = d ? countOf(d.name) : 0;
    return `<div class="dk ${p ? 'opp' : 'me'}"><span class="dk-lab">${p ? (bot ? `Contro ${esc(levelOf(ui.level)[3])}, il bot` : 'Il mazzo avversario · Rosso') : bot ? 'Il tuo mazzo' : 'Il tuo mazzo · Blu'}</span>
      <button type="button" class="dk-row" data-side="${p}"><span class="dk-spr">${d && d.cards.length ? aniHtml(deckSprites(d.cards, d.deckId, d.icons)) : ''}</span>
      <span class="dk-n"><b>${esc(d ? d.name : 'Scegli un mazzo')}</b>${prob ? `<small class="bad">${esc(prob)}</small>` : `<small>${esc(d ? d.kind === 'pr' ? 'da Poke Report' : d.sub : '')}</small>`}</span><span class="dk-chg">Cambia</span></button>
      <span class="dk-x">${d && d.cards.length ? `<button type="button" class="dk-see" data-seeside="${p}">${CARDS_IC}Vedi la lista</button>` : ''}${n ? `<button type="button" class="vs-notes" data-do="deckNotes" data-deck="${esc(d.name)}">✎ ${n} ${n === 1 ? 'nota' : 'note'}</button>` : ''}</span></div>`;
  };
  const ok = [0, 1].every(p => { const d = pickedDeck(p); return d && d.cards.length === 60; });
  $('#app').innerHTML = `<div class="start">
    <header class="st-h"><div><span class="st-top"><a class="back-pr" href="../poke-report/">← Poke Report</a><span class="st-tools"><button type="button" class="st-help st-set" data-do="settings" title="Impostazioni" aria-label="Impostazioni"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/><circle cx="12" cy="12" r="6.6"/></svg></button><button type="button" class="st-help${guideSeen() ? '' : ' new'}" data-do="guide" title="Guida a questa schermata" aria-label="Guida a questa schermata">?</button></span></span><h1>Simulatore</h1></div>
      ${saved && saved.game ? `<button type="button" class="btn resume" data-do="resume"><b>↺ ${saved.over ? 'Rivedi l’ultima partita' : 'Riprendi la partita'}</b><small>${esc((saved.meta.decks || []).join(' vs '))}</small></button>` : ''}</header>
    <div class="dks">${row(0)}${row(1)}</div>
    ${bot ? `<div class="seg lvl" role="group" aria-label="Difficoltà del bot">${LEVELS.map(([k, l]) => `<button type="button" data-do="level" data-level="${k}" aria-pressed="${ui.level === k}">${l}</button>`).join('')}</div>` : ''}
    <button type="button" class="btn p go" data-do="new" ${ok ? '' : 'disabled'}>Gioca</button>
    <div class="st-alt"><button type="button" class="btn" data-do="surprise">Mazzo a sorpresa</button><button type="button" class="btn" data-do="mode" data-mode="${bot ? 'two' : 'bot'}">${bot ? 'Gioco entrambi i lati' : 'Gioco contro il bot'}</button></div></div>`;
}
/* the list of a deck as pictures: how many of each card, in the order of a printed list. From the list of the decks it goes
   back to where you were (same tab, same search, same point) */
const CARDS_IC = '<svg class="ic-cards" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="6.5" width="11" height="14" rx="2"/><path d="M8.5 6V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-1"/></svg>';
const KIND_ORDER = ['Supporter', 'Item', 'Pokémon Tool', 'Stadium'];
function deckView(d, side, use) {
  const sh = $('#sheet'), q = sh.querySelector('.dsearch'), back = ui.sheet === 'decks' ? { top: sh.scrollTop, q: q ? q.value : '' } : null;
  const n = new Map(); d.cards.forEach(id => n.set(id, (n.get(id) || 0) + 1));
  const L = [...n].map(([id, k]) => [db.get(id), k]).filter(([c]) => c);
  const kind = c => { const i = KIND_ORDER.indexOf(trainerKind(c)); return i < 0 ? 9 : i; };
  const parts = [['Pokémon', L.filter(([c]) => isPokemon(c))], ['Allenatori', L.filter(([c]) => isTrainer(c)).sort((a, b) => kind(a[0]) - kind(b[0]))], ['Energie', L.filter(([c]) => isEnergy(c))]].filter(([, x]) => x.length);
  const prob = problemsOf(d);
  ui.view = { side, use, back };
  openSheet(`<div class="sh"><b>${esc(d.name)}</b><small>${esc(d.kind === 'pr' ? 'da Poke Report' : d.sub || '')}</small></div>
    ${d.from ? `<p class="calc" style="margin:-2px 0 0">${esc(d.from.charAt(0).toUpperCase() + d.from.slice(1))}</p>` : ''}${prob ? `<p class="calc why">${esc(prob)}</p>` : ''}
    <p class="dl-k">${parts.map(([l, x]) => `<b>${x.reduce((a, [, k]) => a + k, 0)}</b> ${l}`).join(' · ')}</p>
    <div class="dl">${parts.flatMap(([, x]) => x).map(([c, k]) => `<button type="button" data-zoom="${esc(c.id)}" aria-label="${k} ${esc(c.name)}">${c.image ? img(c, '') : `<span class="dl-n">${esc(c.name)}</span>`}<em>${k}</em></button>`).join('')}</div>
    <div class="row dl-b">${back ? '<button type="button" class="btn" data-do="viewBack">Indietro</button>' : ''}${use && !prob ? `<button type="button" class="btn p" data-do="viewUse">${side ? 'Gioca contro questo' : 'Usa questo mazzo'}</button>` : ''}${!back ? '<button type="button" class="btn" data-close="1">Chiudi</button>' : ''}</div>`, 'decklist');
  sh.scrollTop = 0;
}
function viewBack() {
  const { side, back } = ui.view; deckSheet(side); const q = document.querySelector('#sheet .dsearch');
  if (q && back.q) { q.value = back.q; q.dispatchEvent(new Event('input', { bubbles: true })); }
  $('#sheet').scrollTop = back.top;
}

// the list of the decks, for one side
function deckSheet(p) {
  const A = allDecks(), side = ui.side = p;
  const tile = (d, attrs, see = `data-see="${d.kind}" data-id="${esc(d.id)}"`) => { const on = ui.pick[side] && ui.pick[side].kind === d.kind && (d.kind === 'paste' ? ui.paste[side] === d.text : ui.pick[side].id === d.id);
    return `<div class="dt-w"><button type="button" class="dtile" ${attrs || `data-pick="${side}" data-kind="${d.kind}" data-id="${esc(d.id)}"`} data-q="${esc(d.name.toLowerCase())}" aria-pressed="${!!on}">
      <span class="dt-spr">${aniHtml(deckSprites(d.cards, d.deckId, d.icons), true)}</span><span class="dt-n"><b>${esc(d.name)}</b>${side === 1 && ui.mode === 'bot' ? planTag(d) : ''}<small>${esc(d.kind === 'pr' ? `${d.cards.length} carte` : d.sub)}</small></span></button><button type="button" class="dt-see" ${see} aria-label="Vedi la lista di ${esc(d.name)}" title="Vedi la lista">${CARDS_IC}</button></div>`; };
  const tabs = [A.mine.length ? ['pr', `I miei mazzi · ${A.mine.length}`] : null, A.arch.length ? ['arch', `Archetipi · ${A.arch.length}`] : null, ['preset', 'Liste famose'], ['paste', 'Incolla lista']].filter(Boolean);
  if (!tabs.some(([k]) => k === ui.tab)) ui.tab = tabs[0][0];
  const listOf = { pr: A.mine, arch: A.arch, preset: A.pre }[ui.tab] || [];
  const rec = kept.recent.map((x, i) => [recentDeck(x), i, x]).filter(([d]) => d && d.cards.length === 60).slice(0, 4);
  // the famous lists: a section for each tournament, the newest open
  const now = pickedDeck(side), open = ui.topOpen = ui.topOpen || new Set(TOPS.slice(0, 1).map(t => t.url));
  const topTile = (t, x) => { const id = topId(t, x);
    return `<div class="dt-w"><button type="button" class="dtile" data-famous="${esc(id)}" data-q="${esc(`${x.deck} ${x.player} ${t.name}`.toLowerCase())}" aria-pressed="${!!(now && now.top === id)}"><span class="dt-spr">${aniHtml(iconsAlone(x.icons), true)}</span><span class="dt-n"><b>${esc(x.deck)}</b><small>${x.rank}° · ${esc(x.player)}</small></span></button><button type="button" class="dt-see" data-seefamous="${esc(id)}" aria-label="Vedi la lista di ${esc(x.deck)}, ${x.rank}° posto" title="Vedi la lista">${CARDS_IC}</button></div>`; };
  const tops = () => `<input class="dsearch" type="search" placeholder="Mazzo, giocatore o torneo…" aria-label="Cerca nelle liste famose" data-dsearch="1" autocomplete="off">
    <p class="calc" style="margin:-2px 0 4px">I primi 8 degli ultimi grandi tornei, dal più recente.</p>
    ${TOPS.map(t => `<details class="more top-t" data-tour="${esc(t.url)}" ${open.has(t.url) ? 'open' : ''}><summary><span><b>${esc(t.name)}</b><small>${dayIt(t.date)} · ${(+t.players || 0).toLocaleString('it-IT', { useGrouping: 'always' })} giocatori</small></span></summary><div class="dgrid">${t.top.map(x => topTile(t, x)).join('')}</div></details>`).join('')}`;
  const list = ui.tab === 'preset' && TOPS.length ? tops() : ui.tab === 'paste'
    ? `<textarea data-paste="${side}" aria-label="Lista del mazzo" placeholder="Incolla la lista nel formato di Pokémon TCG Live:&#10;Pokémon: 17&#10;4 N's Zorua JTG 97&#10;…">${esc(ui.paste[side])}</textarea>
       <div class="row"><button type="button" class="btn p" data-usepaste="${side}">Usa questa lista</button></div>`
    : `${listOf.length > 6 ? `<input class="dsearch" type="search" placeholder="${ui.tab === 'arch' ? 'Cerca un archetipo…' : 'Cerca un mazzo…'}" aria-label="Cerca un mazzo" data-dsearch="1" autocomplete="off">` : ''}
       ${ui.tab === 'arch' ? '<p class="calc" style="margin:-2px 0 10px">Per ogni archetipo, la lista vera più vicina a quella media dei tornei online (aggiornata ogni giorno).</p>' : ''}
       <div class="dgrid">${listOf.map(d => tile(d)).join('')}</div>`;
  openSheet(`<div class="sh"><b>${side ? 'Il mazzo avversario' : 'Il tuo mazzo'}</b></div>
    ${rec.length ? `<div class="lab">Usati di recente</div><div class="dgrid">${rec.map(([d, i, x]) => tile({ ...d, text: x.text }, `data-recent="${i}"`, `data-seerecent="${i}"`)).join('')}</div><div class="lab">Tutti i mazzi</div>` : ''}
    <div class="pk-h"><div class="seg">${tabs.map(([k, l]) => `<button type="button" data-tab="${k}" aria-pressed="${ui.tab === k}">${l}</button>`).join('')}</div></div><div class="pk-l">${list}</div>`, 'decks');
  if (ui.fade) { ui.fade = false; window.fadeIn && window.fadeIn(document.querySelector('#sheet .pk-l')); }
}
// the saved game. A game saved with an older version of the simulator is opened as far as its moves still follow the
// rules of now (the moves after are left out, with a message); one that cannot be opened at all is dropped, with a message
function resume(draw) {
  let sv = null; try { sv = JSON.parse(localStorage.getItem(SAVE) || 'null'); } catch (e) { }
  if (!sv || !sv.game) { if (draw) { toast('Non c’è una partita da riprendere', true); renderStart(); } return; }
  try {
    const g = Game.fromJSON(db, sv.game); void g.state;
    meta = sv.meta || { decks: ['', ''] }; G = g;
    if (g.dropped) { save(); setTimeout(() => toast(`Il simulatore è stato aggiornato: la partita riprende da prima di ${g.dropped === 1 ? 'una mossa che' : g.dropped + ' mosse che'} con le regole nuove non ${g.dropped === 1 ? 'vale' : 'valgono'} più`), 300); }
    if (draw) { render(); if (S().pending && S().pending.type === 'choice') choiceSheet(); }
  } catch (e) {
    console.warn('partita salvata non valida', e); G = null;
    try { localStorage.removeItem(SAVE); } catch (_) { }
    if (draw) { toast('Questa partita è stata salvata con una versione vecchia del simulatore e non si può riaprire', true); renderStart(); }
  }
}
// “Segnala un problema” (../poke-report/assets/segnala.js): the message, a screenshot and the whole game, to replay it
function report() {
  if (!window.Segnala) return toast('Le segnalazioni non sono raggiungibili adesso: riprova tra poco', true);
  const v = (document.querySelector('script[src*="ui/app.js"]') || {}).src || '';
  window.Segnala.open({ app: 'sim', version: 'app ' + ((v.match(/v=(\d+)/) || [])[1] || '?'), page: () => 'poke-sim/' + (G ? '(partita)' : '(scelta dei mazzi)'),
    game: () => G ? { ...G.toJSON(), meta } : null,
    log: () => G ? G.line().past.slice(-40).map(id => G.nodes[id].log.join(' · ')).filter(Boolean) : [],
    extra: () => G ? { turn: S().turn, phase: S().phase, current: S().current, decks: meta.decks, bot: meta.bot ?? null, pending: S().pending ? { kind: S().pending.kind, type: S().pending.type } : null } : { decks: [0, 1].map(p => { const d = pickedDeck(p); return d && d.name; }) } });
}
/* the guide of the start screen (the “?” at the top), as the guides of Poke Report: each step lights up one part of the
   screen with a short explanation; the steps whose part is not on screen are skipped */
const GUIDE_KEY = 'pokesim.guide';
const guideSeen = () => { try { return !!localStorage.getItem(GUIDE_KEY); } catch (e) { return true; } };
function guideSteps() {
  const bot = ui.mode === 'bot';
  return [
    ['.dk.me', 'Il tuo mazzo', 'Ritrovi l’ultimo che hai usato. Toccalo per cambiarlo: i mazzi giocati di recente, i tuoi di Poke Report, gli archetipi del meta, le liste famose oppure una lista incollata da Pokémon TCG Live.'],
    ['.dk.opp', bot ? 'Il mazzo del bot' : 'Il mazzo avversario', bot ? 'Il mazzo contro cui giochi. Il bot conosce il tuo archetipo, come nel giorno 2 di un torneo, ma non vede la tua mano.' : 'Toccalo per scegliere il mazzo contro cui giocare.'],
    ['.lvl', 'La difficoltà del bot', 'Base gioca semplice, Intermedio pensa a volte qualche mossa in più, Avanzato valuta ogni mossa prima di farla. Gli allenatori cambiano con la regione che scegli nel profilo di Poke Report.'],
    ['.start .go', 'Gioca', 'Parte la partita, con lancio della moneta e mano iniziale. In partita il bordo verde indica ciò che puoi usare adesso, e “Fine turno” diventa giallo quando non hai altre mosse.'],
    ['[data-do=surprise]', 'Mazzo a sorpresa', 'Sceglie un avversario dal meta: i mazzi più giocati escono più spesso. Toccalo di nuovo per cambiarlo.'],
    ['.st-alt [data-do=mode]', bot ? 'Gioco entrambi i lati' : 'Gioco contro il bot', bot ? 'Muovi tu tutti e due i mazzi, per provare sequenze e combo.' : 'L’altro mazzo gioca da solo, senza vedere la tua mano.'],
    ['.resume', 'Riprendi', 'La partita lasciata a metà resta salvata sul telefono: riprendila da dove eri rimasto.'],
    ['.st-set', 'Impostazioni', 'Il tuo allenatore, il tema (chiaro, scuro o quello del telefono, lo stesso di Poke Report) e “Segnala un problema”: insieme al messaggio arriva la partita intera, così possiamo rigiocarla mossa per mossa.'],
  ].filter(([sel]) => { const el = document.querySelector(sel); if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4; });
}
let gd = null;
function guide() {
  const steps = guideSteps(); if (!steps.length) return;
  try { localStorage.setItem(GUIDE_KEY, '1'); } catch (e) { }
  document.querySelectorAll('.st-help').forEach(b => b.classList.remove('new'));
  if (!gd) {
    gd = { el: document.createElement('div') };
    gd.el.className = 'guide'; gd.el.hidden = true;
    gd.el.innerHTML = '<div class="g-hole"></div><div class="g-tip" role="dialog" aria-live="polite"></div>';
    document.body.appendChild(gd.el);
    gd.el.addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (b) { const a = b.dataset.g; return a === 'next' ? guideGo(gd.at + 1) : a === 'prev' ? guideGo(gd.at - 1) : guideEnd(); } if (!e.target.closest('.g-tip')) guideEnd(); });
    document.addEventListener('keydown', e => { if (gd.el.hidden) return; if (e.key === 'Escape') guideEnd(); if (e.key === 'ArrowRight') guideGo(gd.at + 1); if (e.key === 'ArrowLeft') guideGo(gd.at - 1); });
    addEventListener('resize', () => { if (!gd.el.hidden) guidePlace(); });
    addEventListener('scroll', () => { if (!gd.el.hidden) guidePlace(); }, { passive: true });
  }
  gd.steps = steps; gd.el.hidden = false; requestAnimationFrame(() => gd.el.classList.add('on')); guideGo(0);
}
function guideGo(i) {
  if (i >= gd.steps.length) return guideEnd(); gd.at = Math.max(0, i);
  const [sel, title, text] = gd.steps[gd.at], el = document.querySelector(sel);
  if (!el) return guideEnd();
  el.scrollIntoView({ block: el.getBoundingClientRect().height > innerHeight * .6 ? 'start' : 'center', behavior: motion() ? 'smooth' : 'auto' });
  gd.el.querySelector('.g-tip').innerHTML = `<div class="g-h"><b>${esc(title)}</b><span>${gd.at + 1}/${gd.steps.length}</span></div><p>${esc(text)}</p>
    <div class="g-a"><button type="button" class="btn small" data-g="end">Chiudi</button><span></span>${gd.at ? '<button type="button" class="btn small" data-g="prev">Indietro</button>' : ''}<button type="button" class="btn small p" data-g="next">${gd.at === gd.steps.length - 1 ? 'Fine' : 'Avanti'}</button></div>`;
  guidePlace(); setTimeout(guidePlace, 350);
}
function guidePlace() {
  const el = document.querySelector(gd.steps[gd.at][0]); if (!el) return;
  const r = el.getBoundingClientRect(), pad = 6, hole = gd.el.querySelector('.g-hole'), tip = gd.el.querySelector('.g-tip');
  const top = Math.max(4, r.top - pad), bottom = Math.min(innerHeight - 4, r.bottom + pad);
  Object.assign(hole.style, { left: (r.left - pad) + 'px', top: top + 'px', width: (r.width + pad * 2) + 'px', height: Math.max(20, bottom - top) + 'px' });
  const tw = Math.min(340, innerWidth - 24), th = tip.offsetHeight || 150;
  let x = Math.min(Math.max(12, r.left + r.width / 2 - tw / 2), innerWidth - tw - 12), y = bottom + 12;
  if (y + th > innerHeight - 12) y = top - th - 12;
  if (y < 12) y = Math.max(12, innerHeight - th - 20);
  Object.assign(tip.style, { left: x + 'px', top: y + 'px', width: tw + 'px' });
}
function guideEnd() { if (!gd) return; gd.el.classList.remove('on'); setTimeout(() => { if (!gd.el.classList.contains('on')) gd.el.hidden = true; }, 220); }
function trainerSheet(p) {
  const cur = ui.trainers[p];
  openSheet(`<div class="sh"><b>${p ? 'L’allenatore avversario' : 'Il tuo allenatore'}</b><small>compare accanto al mazzo e in partita</small></div>
    <div class="trgrid">${TRAINERS.map(([id, n]) => `<button type="button" data-settr="${p}:${id}" aria-pressed="${cur === id}"><img src="${trUrl(id)}" alt="" loading="lazy"><small>${esc(n)}</small></button>`).join('')}</div>`, 'trainer');
}
function newGame() {
  const d = [0, 1].map(pickedDeck);
  const vsBot = ui.mode === 'bot';
  const lv = levelOf(ui.level);
  keepDecks(true);
  startGame(d.map(x => x.cards), vsBot ? ['Tu', lv[3]] : NAMES, { decks: d.map(x => x.name), setupSide: 0, trainers: [ui.trainers[0], vsBot ? lv[2] : ui.trainers[1]], ...(vsBot ? { bot: 1, level: lv[0] } : {}) });
}
// “Rivincita”: the same two lists, names and level of the game on the table (also one opened from a file)
const rematch = () => startGame(G.setup.decks, G.setup.names, { decks: meta.decks, setupSide: 0, trainers: meta.trainers, ...(meta.bot != null ? { bot: meta.bot, level: meta.level } : {}) });
function startGame(decks, names, m) {
  const vsBot = m.bot != null;
  meta = m;
  G = new Game(db, { decks, names, seed: crypto.getRandomValues(new Uint32Array(1))[0] || 1 });
  botMem = {}; botJob++; botFor = null; clearTimeout(botTimer);
  act({ type: 'start' }, { quiet: true });
  if (vsBot && S().coinWinner === meta.bot) {   // the bot won the coin flip: it chooses (to go second, to attack first)
    const m = botMove(S(), db, meta.bot, {}, { openList: true }); if (m && m.type === 'chooseFirst') G.do(m); save(); render();
    return toast(`Il bot ha vinto la moneta: inizia ${S().players[S().first].name}`);
  }
  const L = G.nodes[G.cursor].log, mull = L.filter(l => /mulligan/.test(l)).length;
  if (mull) toast(`${mull} mulligan: le mani mostrate sono nel registro`);
  poi(firstSheet);
}

/* ---------- the end of the game ---------- */
function overSheet() {
  const s = S(), all = G.line().all, me = meta.bot != null ? 1 - meta.bot : 0, got = p => 6 - s.players[p].prizes.length;
  openSheet(`<div class="ov"><h2>${s.winner == null ? 'Pareggio' : esc(winText(s.players[s.winner].name))}</h2><p>${esc(s.winner == null ? say(s.reason) : overWhy(s))}</p>
    <div class="ov-k"><div><b>${got(me)} a ${got(1 - me)}</b>premi presi</div><div><b>${s.turn}</b>${s.turn === 1 ? 'turno' : 'turni'}</div><div><b>${all.length - 1}</b>mosse</div></div>
    <p>${esc(meta.decks[me])} contro ${esc(meta.decks[1 - me])}${meta.level ? ` · ${esc(levelOf(meta.level)[1])}` : ''}</p>
    <div class="acts"><button type="button" class="btn full p" data-do="rematch">Rivincita</button><button type="button" class="btn full" data-do="review">Rivedi la partita</button><button type="button" class="btn full" data-do="restart">Cambia mazzi</button></div></div>`, 'over');
}
// it opens by itself once, a moment after the last move has been seen on the table
function overSoon() {
  try { localStorage.setItem(PLAYED, '1'); } catch (e) { }   // from now on it may offer to install the app
  const g = G, at = G.cursor; if (R.on || (overSoon.g === g && overSoon.at === at)) return;
  overSoon.g = g; overSoon.at = at;
  fermo().then(() => setTimeout(() => { if (G === g && G.cursor === at && !ui.sheet) overSheet(); }, 1200));
}

/* ---------- the table ---------- */
// the Pokémon Tool tucked under the card, like on a real table: its tab sticks out at the top with its picture and name
const toolTab = c => `<span class="tool" title="Oggetto Pokémon: ${esc(c.name)}"><i style="background-image:url('${esc(c.image)}')"></i><b>${esc(c.name)}</b></span>`;
function slotHtml(s, ref, big) {
  const slot = ref && slotOf(s, ref);
  if (!slot) return `<div class="slot${big ? ' big empty' : ''}"></div>`;
  const t = top(slot), c = slot.cond, conds = [c.rot && { asleep: 'Sonno', confused: 'Confuso', paralyzed: 'Paralisi' }[c.rot], c.poisoned && 'Veleno', c.burned && 'Brucia'].filter(Boolean);
  return `<button type="button" class="slot${big ? ' big' : ''}" data-ref="${ref}" data-k="s${slot.cards[0]}" aria-label="${esc(t.name)}">${img(t)}
    ${slot.damage ? `<span class="dmg">${slot.damage}</span>` : ''}${slot.tools.map(i => toolTab(C(i))).join('')}
    ${conds.length ? `<span class="conds">${conds.map(x => `<span>${x}</span>`).join('')}</span>` : ''}
    ${slot.energy.length ? `<span class="en">${slot.energy.map(e => energyIcon(C(e))).join('')}</span>` : ''}</button>`;
}
function bar(s, p) {
  const P = s.players[p], turn = s.phase === 'play' && s.current === p;
  return `<div class="bar"><div class="who">${avatar(trainerOf(p), p ? 'opp' : 'me')}<div><b>${esc(P.name)}${turn ? '<span class="turnmark">turno</span>' : ''}</b><small>${esc(meta.decks[p] || '')}</small></div></div>
    <div class="st"><button type="button" data-zone="${p}:hand">${P.hand.length}<i>mano</i></button><button type="button" class="mob" data-zone="${p}:deck">${P.deck.length}<i>mazzo</i></button><button type="button" class="mob" data-zone="${p}:discard">${P.discard.length}<i>scarti</i></button></div>
    <button type="button" class="prz mob" data-zone="${p}:prizes" aria-label="Premi rimasti: ${P.prizes.length}">${Array.from({ length: 6 }, (_, i) => `<i class="${i < P.prizes.length ? 'on' : ''}"></i>`).join('')}</button></div>`;
}
// the places of the Bench: 5, or as many as it can hold now (8 with Area Zero Underdepths and a Tera Pokémon in play);
// more than 5 places make the Benched cards smaller, so all of them stay on the table
const bench = (s, p) => { const n = Math.max(5, s.players[p].bench.length, benchMax(s, db, p));
  return `<div class="bench${n > 5 ? ' wide' : ''}" style="--bn:${n}">${Array.from({ length: n }, (_, i) => slotHtml(s, s.players[p].bench[i] ? `${p}:bench:${i}` : null)).join('')}</div>`; };
function actRow(s, p) {
  const P = s.players[p];
  return `<div class="act-row"><div class="aside"></div>${slotHtml(s, P.active ? `${p}:active` : null, true)}<div class="aside"></div></div>`;
}
// the Stadium is shared by both players: in the middle of the table, on the turn bar
function stadiumChip(s) {
  if (!s.stadium) return '';
  const c = C(s.stadium.card);
  const can = STADIUM_USES[c.name] && s.phase === 'play' && !s.pending && !why({ type: 'useStadium' });   // it can be used now: say so on the chip
  return `<button type="button" class="stad-chip${can ? ' can' : ''}" data-stadium="1" title="${esc(c.name)} · ${isYou(s.players[s.stadium.owner].name) ? 'tuo' : 'di ' + esc(s.players[s.stadium.owner].name)}"><span class="stad-img">${img(c, '')}</span><span class="stad-n"><small>${can ? '<span class="t-long">Stadio · tocca per usarlo</span><span class="t-short">Usalo</span>' : 'Stadio'}</small><b>${esc(c.name)}</b></span></button>`;
}
// computer: the prizes as face-down cards on the left, deck and discard pile on the right
const back = (extra = '') => `<span class="back"${extra}><i></i></span>`;
function prizesDesk(s, p) {
  const n = s.players[p].prizes.length;
  return `<button type="button" class="prizes desk" data-zone="${p}:prizes" aria-label="Premi: ${n}"><span class="pz-grid">${Array.from({ length: 6 }, (_, i) => i < n ? back() : '<span class="back gone"></span>').join('')}</span><span class="pl">Premi · ${n}</span></button>`;
}
function pilesDesk(s, p) {
  const P = s.players[p], layers = Math.min(6, Math.ceil(P.deck.length / 8)), last = P.discard.length ? C(P.discard[P.discard.length - 1]) : null;
  const shadow = Array.from({ length: layers }, (_, i) => `${i + 1}px ${i + 1}px 0 #0a1030`).join(',');
  return `<div class="piles desk">
    <button type="button" class="pile" data-zone="${p}:deck" aria-label="Mazzo: ${nCards(P.deck.length)}">${P.deck.length ? back(` style="box-shadow:${shadow || 'none'}"`) : '<span class="back gone"></span>'}<em>${P.deck.length}</em><span class="pl">Mazzo</span></button>
    <button type="button" class="pile" data-zone="${p}:discard" aria-label="Scarti: ${nCards(P.discard.length)}">${last ? img(last, 'face') : '<span class="back gone"></span>'}${P.discard.length ? `<em>${P.discard.length}</em>` : ''}<span class="pl">Scarti</span></button></div>`;
}
function mid(s) {
  if (s.phase === 'setup') { const sd = meta.setupSide || 0, P = s.players[sd];
    const extra = Math.max(0, s.players[1 - sd].mulligans - P.mulligans) - P.drawnExtra;
    return `<div class="mid setup"><div><b>Preparazione · ${esc(nameOf(sd))}</b><span class="muted" style="font-size:11.5px;display:block">${P.active ? `panchina se vuoi, poi “${sd || meta.bot != null ? 'Pronti' : 'Fatto'}” in basso ↘` : 'tocca un Pokémon Base, poi il posto attivo'}</span></div>
      <div class="chk">${extra > 0 ? `<button type="button" class="btn small p" data-a='${esc(JSON.stringify({ type: 'mulliganDraw', player: sd, n: extra }))}'>+${extra} ${extra === 1 ? 'carta' : 'carte'} (mulligan avv.)</button>` : ''}
      <button type="button" class="btn small" data-do="whoFirst">${esc(say(`Inizia: ${s.players[s.first].name}`))}</button></div></div>`; }
  if (s.phase === 'over') return `<div class="mid"><b>Partita finita</b>${stadiumChip(s)}<span class="muted" style="font-size:11.5px">${esc(overWhy(s))}</span></div>`;
  if (s.attacked && s.again) return `<div class="mid"><b>Turno ${s.turn} · primo attacco fatto</b>${stadiumChip(s)}<span class="muted" style="font-size:11.5px">Festival Lead: tocca il Pokémon attivo per attaccare di nuovo, oppure “Fine turno”</span></div>`;
  if (s.attacked) return `<div class="mid"><b>Turno ${s.turn} · attacco fatto</b>${stadiumChip(s)}${s.pending ? '' : `<span class="muted" style="font-size:11.5px">fai gli effetti dell’attacco (danni, segnalini, carte), poi “Fine turno”</span>`}</div>`;
  const P = s.players[s.current], u = P.used;
  return `<div class="mid"><b>T<span class="t-long">urno </span>${s.turn} · ${isYou(nameOf(s.current)) ? '<span style="white-space:nowrap">tocca a te</span>' : 'tocca a ' + esc(nameOf(s.current))}</b>${stadiumChip(s)}<div class="chk"><span class="${u.energy ? 'ok' : ''}">Energia${u.energy ? ' ✓' : ''}</span><span class="${u.supporter ? 'ok' : ''}">Aiuto${u.supporter ? ' ✓' : ''}</span><span class="${u.retreat ? 'ok' : ''}">Ritirata${u.retreat ? ' ✓' : ''}</span></div></div>`;
}
// the Stadium as the background of the board: only its artwork (the top part of the card, without name and text), scaled
// so that it covers the whole board and centred on the picture
function fitStadium() {
  const bg = $('.stadium-bg'), art = bg && bg.querySelector('.stadium-art'); if (!art) return;
  const W = bg.clientWidth, H = bg.clientHeight, ART_W = .84, ART_H = .42 * 88 / 63;   // the artwork: 84% of the width, 42% of the height of the card
  const w = Math.max(W / ART_W, H / ART_H) * 1.04;                                      // card width so that the artwork covers the board
  art.style.width = w + 'px'; art.style.left = (W - w) / 2 + 'px'; art.style.top = (H / 2 - w * 88 / 63 * .32) + 'px';   // the artwork centre is at 32% of the card
}
// phone: fit the table to the screen exactly: the cards shrink if the bottom bar would be cut, grow if there is empty space
function fit() {
  const t = $('.table'), tb = $('.tb'); if (!t || !tb || innerWidth >= 1100) return;
  t.style.removeProperty('--ch');
  const sp = $('.spacer'), big = $('.slot.big'); if (!big) return;
  // too tall: shrink; empty space left: grow (up to a size that still leaves room for the five Benched Pokémon in the width)
  const maxW = (Math.min(innerWidth, 560) - 20 - 4 * 6) / 5 / .716;
  // the size comes from the Active Spot (1.38 times a Benched card): a Bench of 8 has cards of another size; a few steps, because its cards stop shrinking at 40 px
  for (let i = 0; i < 4; i++) {
    const over = Math.max(0, tb.getBoundingClientRect().bottom - innerHeight) - (sp ? Math.max(0, sp.offsetHeight - 6) : 0);
    if (Math.abs(over) < 3) return;
    t.style.setProperty('--ch', Math.max(38, Math.min(big.offsetHeight / 1.38 - over / 4.8 - 1, maxW, 112)) + 'px');
  }
}
// how much the cards of the hand overlap, so that all of them fit in the width (at least a strip of each stays visible)
function handOverlap(n) {
  if (n < 2) return 0;
  const desk = innerWidth >= 1100, hh = desk ? (document.querySelector('.hand button') || { offsetHeight: 110 }).offsetHeight : Math.max(84, Math.min(innerHeight * .15, 118)), w = hh * .716, room = Math.min(innerWidth, 1100) - 24;
  const ov = (n * w - room) / (n - 1);
  return Math.max(desk ? 12 : 6, Math.min(ov, w - 22));
}
// the hand at the bottom is always the one of the side you are playing now
const shownHand = s => meta.bot != null ? 1 - meta.bot : s.phase === 'setup' ? (meta.setupSide || 0) : s.current;
/* ---------- moves you can see ----------
   Before the table is drawn again, where every card was; after, each card glides from there to where it is now: drawn
   cards come out of the deck, played ones go to the Bench, to a Pokémon or to the discard pile, a hand shuffled into
   the deck flies into it, the Active and the Bench swap places. Hidden cards travel face down. */
const motion = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
function locOf(s, iid) {
  for (const p of [0, 1]) { const P = s.players[p];
    for (const [z, k] of [['hand', 'h'], ['deck', 'd'], ['discard', 'x'], ['prizes', 'p'], ['lost', 'l']]) if (P[z].includes(iid)) return { p, z, k: k + p };
    for (const sl of [P.active, ...P.bench]) if (sl && (sl.cards.includes(iid) || sl.energy.includes(iid) || sl.tools.includes(iid))) return { p, z: 'slot', k: 's' + sl.cards[0], base: sl.cards[0], top: sl.cards[sl.cards.length - 1] === iid }; }
  return null;
}
const visibleEl = sel => [...document.querySelectorAll(sel)].find(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
function snapshot() {
  if (!G || tav || !motion() || !document.querySelector('.table')) return null;
  const rects = new Map(); document.querySelectorAll('.table [data-k], .table [data-zone]').forEach(e => { const r = e.getBoundingClientRect(); if (r.width) rects.set(e.dataset.k || 'z' + e.dataset.zone, r); });
  return { s: S(), rects, shown: shownHand(S()) };
}
// where a card is drawn on the table (its own picture, its Pokémon, its pile)
function rectOf(info, rects, loc, iid) {
  if (!loc) return null;
  const get = k => rects ? rects.get(k) : (visibleEl(k[0] === 'z' ? `[data-zone="${k.slice(1)}"]` : `[data-k="${k}"]`) || null)?.getBoundingClientRect();
  if (loc.z === 'slot') return get('s' + loc.base);
  if (loc.z === 'hand') return (loc.p === info.shown && get('h' + iid)) || get(`z${loc.p}:hand`);
  if (loc.z === 'lost') return get(`z${loc.p}:discard`);
  return get(`z${loc.p}:${loc.z}`);
}
const PUBLIC = (loc, shown) => loc && (loc.z === 'slot' || loc.z === 'discard' || loc.z === 'lost' || (loc.z === 'hand' && loc.p === shown && meta.bot !== loc.p));
function ghost(fromR, toR, faceUp, iid, delay) {
  const g = document.createElement('div'); g.className = 'ghost'; g.innerHTML = faceUp ? img(C(iid), '') : '<span class="back"><i></i></span>';
  const w = Math.max(28, Math.min(fromR.width, 90)), h = w / .716;
  Object.assign(g.style, { left: fromR.left + fromR.width / 2 - w / 2 + 'px', top: fromR.top + fromR.height / 2 - h / 2 + 'px', width: w + 'px', height: h + 'px' });
  document.body.appendChild(g);
  const dx = toR.left + toR.width / 2 - (fromR.left + fromR.width / 2), dy = toR.top + toR.height / 2 - (fromR.top + fromR.height / 2), sc = Math.max(.35, Math.min(1.4, toR.width / w));
  g.animate([{ transform: 'none', opacity: .95 }, { transform: `translate(${dx}px,${dy}px) scale(${sc})`, opacity: .9, offset: .85 }, { transform: `translate(${dx}px,${dy}px) scale(${sc})`, opacity: 0 }],
    { duration: 420, delay, easing: 'cubic-bezier(.3,.7,.2,1)', fill: 'backwards' }).onfinish = () => g.remove();
}
function animateFrom(before) {
  if (!before) return;
  const s = S(), info = { shown: shownHand(s) }, moved = new Set();
  // the cards and Pokémon still on the table: from their old place
  document.querySelectorAll('.table [data-k]').forEach(el => {
    const k = el.dataset.k, o = before.rects.get(k), r = el.getBoundingClientRect(); if (!r.width) return;
    if (o) { const dx = o.left - r.left, dy = o.top - r.top; if (Math.abs(dx) + Math.abs(dy) > 3) el.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.2,.8,.2,1)' }); return; }
    // new on the table: from where the card was (the deck for a drawn card, the hand for a Pokémon put into play)
    const iid = k.slice(1), from = rectOf(before, before.rects, locOf(before.s, iid), iid); moved.add(iid);
    if (from) { const dx = from.left + from.width / 2 - (r.left + r.width / 2), dy = from.top + from.height / 2 - (r.top + r.height / 2), sc = Math.max(.3, Math.min(1.5, from.width / r.width));
      el.animate([{ transform: `translate(${dx}px,${dy}px) scale(${sc})`, opacity: .4 }, { transform: 'none', opacity: 1 }], { duration: 380, delay: 40 * Math.min(moved.size, 8), easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }); }
    else el.animate([{ transform: 'scale(.7)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260 });
  });
  // the other cards that changed place: a card flying from the old place to the new one
  let n = 0; const grew = new Set();
  for (const iid of Object.keys(s.instances)) {
    if (moved.has(iid)) continue;
    const a = locOf(before.s, iid), b = locOf(s, iid); if (!a || !b || a.k === b.k) continue;
    if (b.z === 'slot' && b.top && a.z === 'slot') continue;            // the Pokémon itself moved: done above
    if (b.z === 'hand' && b.p === info.shown && document.querySelector(`.table [data-k="h${iid}"]`)) continue;
    const from = rectOf(before, before.rects, a, iid), to = rectOf(info, null, b, iid); if (!from || !to || n > 14) continue;
    ghost(from, to, PUBLIC(a, before.shown) || PUBLIC(b, info.shown), iid, 45 * n++);
    if (b.z === 'deck') grew.add(b.p);
  }
  // a deck that got cards back is shuffled
  for (const p of grew) { const d = visibleEl(`.table [data-zone="${p}:deck"]`); if (d) setTimeout(() => d.animate([{ transform: 'none' }, { transform: 'translateX(-3px) rotate(-2deg)' }, { transform: 'translateX(3px) rotate(2deg)' }, { transform: 'none' }], { duration: 320, iterations: 2 }), 420 + 45 * n); }
}
function render() {
  if (!G) return renderStart();
  const before = snapshot();
  const s = S(), hp = shownHand(s), H = s.players[hp].hand, line = G.line(), atEnd = !line.future.length;
  const idx = line.past.length - 1, total = line.all.length - 1;
  const rep = replaying(), last = rep && ui.replay.i === ui.replay.r.ids.length - 1, recap = recapHtml();
  if (recap) { clearTimeout(toast.t); $('#toast').hidden = true; }   // it already says it
  const main = rep ? `<button type="button" class="btn p" data-do="replayNext">${last ? 'Tocca a me' : 'Avanti ▶'}</button>` : R.on ? `<button type="button" class="btn p" data-do="playHere">Gioca da qui</button>`
    : meta.bot != null && s.phase === 'setup' ? `<button type="button" class="btn p" data-do="readyBot">Pronti: si gioca</button>`
    : botTurn() ? `<button type="button" class="btn p botbusy" disabled><span class="dots"><i></i><i></i><i></i></span> Gioca il bot</button>`
    : s.phase === 'setup' ? ((meta.setupSide || 0) === 0 ? `<button type="button" class="btn p" data-do="setupNext">Fatto: tocca a ${esc(nameOf(1))}</button>` : `<button type="button" class="btn p" data-do="ready">Pronti: si gioca</button>`)
    : s.phase === 'over' ? `<button type="button" class="btn p" data-do="over">Riepilogo</button>` : `<button type="button" class="btn p calm" data-do="end">Fine turno</button>`;
  // the table turns with the turn: the side you are playing now is always at the bottom, next to its hand
  const half = (p, isTop) => isTop
    ? `<section class="half top" data-p="${p}">${bar(s, p)}<div class="field">${prizesDesk(s, p)}<div class="center">${bench(s, p)}${actRow(s, p)}</div>${pilesDesk(s, p)}</div></section>`
    : `<section class="half bottom" data-p="${p}"><div class="field">${prizesDesk(s, p)}<div class="center">${actRow(s, p)}${bench(s, p)}</div>${pilesDesk(s, p)}</div>${bar(s, p)}</section>`;
  const turned = ui.lastBottom != null && ui.lastBottom !== hp; ui.lastBottom = hp;
  const keepScroll = $('.logpanel') ? $('.logpanel').scrollTop : 0;
  const st = s.stadium ? C(s.stadium.card) : null, stBg = st ? `<div class="stadium-bg${ui.lastStadium !== st.id ? ' new' : ''}" aria-hidden="true"><img class="stadium-art" src="${esc(st.imageBig || st.image)}" alt=""></div>` : '';
  ui.lastStadium = st ? st.id : null;
  $('#app').innerHTML = `<div class="table"><div class="board">${stBg}
    ${R.on ? sharedBanner() : atEnd || rep ? '' : `<div class="banner"><span>Stai rivedendo la mossa <b>${idx}</b> di ${total}.<span class="more"> Una mossa nuova da qui apre un ramo: la linea di prima resta.</span></span><button type="button" class="btn small" data-do="toEnd">Torna all’ultima</button></div>`}
    ${s.phase === 'over' ? `<div class="over">${s.winner == null ? `<b>Pareggio</b> · ${esc(s.reason)}` : `<b>${esc(winText(s.players[s.winner].name))}</b> · ${esc(overWhy(s))}`}</div>` : ''}
    <div class="field-all${turned ? ' turned' : ''}">${half(1 - hp, true)}${mid(s)}${half(hp, false)}</div>
    <div class="spacer"></div>
    <div class="handwrap">${recap}<div class="handlab"><span>${meta.bot != null ? '<b style="color:var(--me-t)">La tua mano</b>' : isYou(nameOf(hp)) ? `<b style="color:${hp ? 'var(--opp-t)' : 'var(--me-t)'}">La tua mano</b>` : `Mano di <b style="color:${hp ? 'var(--opp-t)' : 'var(--me-t)'}">${esc(nameOf(hp))}</b>`} · ${nCards(H.length)}</span>${s.phase === 'setup' && (meta.setupSide || 0) === 1 ? `<button type="button" class="linkbtn" data-do="setupBack">◀ torna alla preparazione di ${esc(nameOf(0))}</button>` : ''}</div>
      <div class="hand" style="--ov:${handOverlap(H.length)}px">${H.length ? H.map(iid => `<button type="button" data-card="${iid}" data-owner="${hp}" data-k="h${iid}">${img(C(iid), '')}</button>`).join('') : '<span class="empty">Nessuna carta in mano</span>'}</div></div>
    <div class="tb"><button type="button" class="btn" data-do="${rep ? 'replayPrev' : 'back'}" aria-label="Mossa precedente" ${(rep ? ui.replay.i > 0 : line.past.length > 1) ? '' : 'disabled'}>◀</button>
      <button type="button" class="btn lg mob" data-do="log">Registro <em>${total}</em></button><span class="lg desk"></span>
      ${atEnd || rep ? '' : '<button type="button" class="btn" data-do="fwd" aria-label="Mossa successiva">▶</button>'}
      <button type="button" class="btn" data-do="menu" aria-label="Altro">⋯</button>${main}</div></div>
    <aside class="logpanel">${logHtml()}</aside></div>`;
  fit(); fitStadium(); placeToast();
  if (before && !turned) try { animateFrom(before); } catch (e) { console.warn('animazione', e); }
  if (aimOn()) aimShow(); else ui.aim = null;
  pickShow();
  if (tav) tav.disegna(G, hp);
  if (meta.bot != null) scheduleBot();
  lightTable();
  if (s.phase === 'over' && atEnd) overSoon();
  const lp = $('.logpanel');
  if (lp && getComputedStyle(lp).display !== 'none') { lp.scrollTop = keepScroll; const c = lp.querySelector('.lr.cur'); if (c) { const r = c.getBoundingClientRect(), R = lp.getBoundingClientRect(); if (r.top < R.top + 140 || r.bottom > R.bottom) c.scrollIntoView({ block: 'center' }); } }
}

/* ---------- sheets ---------- */
function openSheet(html, name) {
  ui.sheet = name || 'x'; clearTimeout(closeSheet.t); $('#sheet').classList.remove('closing'); $('#sheetBack').classList.remove('closing');
  $('#sheet').innerHTML = `<div class="grab"></div>${html}`; $('#sheet').hidden = false; $('#sheetBack').hidden = false;
  placeToast();
}
// the back button of the Android app asks this first: an open sheet (menu, log, choices…) closes, otherwise the page goes back
window.__prBack = () => { const z = document.getElementById('zoom'); if (z && !z.hidden) { z.hidden = true; return true; } const sh = document.getElementById('sheet'); if (ui.sheet && sh && !sh.hidden) { dismiss(); return true; } if (aimOn()) { aimEnd(); return true; } if (pickNow()) { toast('Prima scegli il Pokémon, oppure tocca “Indietro”', true); return true; } if (replaying()) { replayEnd(); return true; } return false; };
// closed by the player (✕, outside tap, Esc, Back). The choice asked by an effect cannot be closed: without it the game would look stuck
function dismiss() {
  if (pickNow()) { ui.pickList = null; pickShow(); }   // from the list back to the table
  else if (ui.sheet === 'choice') return toast('Prima completa la scelta, oppure tocca “Torna indietro”', true);
  closeSheet();
  if (G && !R.on && S().pending && S().pending.type === 'choice') choiceSheet();
}
function closeSheet() { ui.sheet = null; ui.more = null; placeToast(); const sh = $('#sheet'), bk = $('#sheetBack');
  if (!sh.hidden && !matchMedia('(prefers-reduced-motion: reduce)').matches) { sh.classList.add('closing'); bk.classList.add('closing'); clearTimeout(closeSheet.t);
    closeSheet.t = setTimeout(() => { if (ui.sheet) return; sh.hidden = true; bk.hidden = true; sh.classList.remove('closing'); bk.classList.remove('closing'); }, 230); }
  else { sh.hidden = true; bk.hidden = true; } document.querySelectorAll('.hand .sel').forEach(x => x.classList.remove('sel')); if (aimOn()) aimShow(); }
const autoTag = c => isTrainer(c) && ['Item', 'Supporter'].includes(trainerKind(c)) ? (AUTOMATIC.has(c.name) ? '<span class="autotag on">effetto automatico</span>' : '<span class="autotag">effetto da fare a mano</span>') : '';
const pv = (c, sub, text) => `<div class="pv"><button type="button" data-zoom="${esc(c.id)}" aria-label="Ingrandisci">${img(c, '')}</button><div class="pvb"><b>${esc(c.name)}</b><small>${esc(sub || kindOf(c))}</small>${autoTag(c)}<div class="txt">${esc(text ?? cardText(c))}</div></div></div>`;
// would the engine accept this action now? null = yes, otherwise the reason (in Italian)
function why(a) { try { apply(S(), a, db); return null; } catch (e) { if (e instanceof RuleError) return e.message; throw e; } }
// a set of offered actions: only the allowed ones become buttons, the reasons of the others are shown once
function offers() {
  const btn = [], no = new Set();
  return { add(label, action, cls) { const w = why(action); if (w) no.add(w); else btn.push(B(label, action, cls)); },
    get html() { return btn.join(''); }, get size() { return btn.length; }, get reasons() { return [...no]; } };
}
const B = (label, action, cls = '') => `<button type="button" class="btn ${cls}" data-a='${esc(JSON.stringify(action))}'>${label}</button>`;

// everything a card in the hand could do now, as add(label, action, class): used by its sheet and by the light on the cards
function handMoves(s, p, iid, out) {
  const c = C(iid), P = s.players[p], mineTurn = s.phase === 'play' && s.current === p;
  const own = refsOf(s, p);
  if (s.phase === 'setup' && isBasic(c)) {
    if (!P.active) out.add('Pokémon attivo', { type: 'setActive', player: p, card: iid }, 'p full');
    else { out.add('In panchina', { type: 'bench', player: p, card: iid }, 'p'); out.add('Diventa l’attivo', { type: 'setActive', player: p, card: iid }); }
  }
  if (mineTurn) {
    if (isBasic(c)) out.add('In panchina', { type: 'bench', player: p, card: iid }, 'p full');
    if (isEvolution(c)) own.filter(r => top(slotOf(s, r)).name === c.evolvesFrom).forEach(r => out.add(`Evolvi ${esc(refName(s, r))}`, { type: 'evolve', card: iid, target: r }, 'p full'));
    const candies = P.hand.filter(x => C(x).name === 'Rare Candy');
    if (isStage2(c) && candies.length) {
      const mid = db.byName(c.evolvesFrom);
      own.filter(r => mid && top(slotOf(s, r)).name === mid.evolvesFrom).forEach(r => out.add(`Rare Candy su ${esc(refName(s, r))}`, { type: 'rareCandy', candy: candies[0], card: iid, target: r }, 'full'));
    }
    if (c.name === 'Rare Candy') P.hand.filter(x => isStage2(C(x))).forEach(x => { const st2 = C(x), mid = db.byName(st2.evolvesFrom);
      own.filter(r => mid && top(slotOf(s, r)).name === mid.evolvesFrom).forEach(r => out.add(`${esc(st2.name)} su ${esc(refName(s, r))}`, { type: 'rareCandy', candy: iid, card: x, target: r }, 'p full')); });
    c.abilities.filter(ab => (ABILITIES[`${c.name}|${ab.name}`] || {}).trigger === 'fromHand').forEach(ab => out.add(`Usa ${esc(ab.name)}`, { type: 'ability', card: iid, name: ab.name }, 'p full'));
    if (isEnergy(c)) own.forEach(r => out.add(`Assegna a ${esc(refName(s, r))}`, { type: 'attachEnergy', card: iid, target: r }, r.includes('active') ? 'p full' : 'full'));
    if (isTrainer(c)) {
      const k = trainerKind(c);
      if (k === 'Pokémon Tool') own.forEach(r => out.add(`Assegna a ${esc(refName(s, r))}`, { type: 'playTrainer', card: iid, target: r }, 'full'));
      else if (c.name !== 'Rare Candy') out.add(k === 'Stadium' ? 'Gioca lo Stadio' : 'Gioca', { type: 'playTrainer', card: iid }, 'p full');
    }
  }
}
/* the turn of the bot in short, when yours begins: above your hand until the first touch anywhere. “Rivedi” goes through
   that turn one move at a time (ui.replay), then comes back here */
const replaying = () => !!ui.replay && ui.replay.g === G;
function recapHtml() {
  if (replaying()) {
    const { r, i } = ui.replay, n = G.nodes[r.ids[i]];
    return `<div class="recap"><div class="rc-h"><b>Mossa ${i + 1} di ${r.ids.length}</b><button type="button" class="btn small" data-do="replayEnd">Chiudi</button></div><p>${logLines(moveLog(n)) || 'Sceglie'}</p></div>`;
  }
  if (R.on || meta.bot == null || !atEnd() || S().pending || (ui.recapOff && ui.recapOff.g === G && ui.recapOff.at === G.cursor)) return '';
  const r = turnRecap(G, 1 - meta.bot, iid => C(iid).name); if (!r) return '';
  ui.recap = r;
  const and = L => L.length < 2 ? L.join('') : L.slice(0, -1).join(', ') + ' e ' + L[L.length - 1], prize = n => `${n} ${n === 1 ? 'premio' : 'premi'}`;
  const head = r.attacks.map(a => `<b>${esc(a.by)}</b> usa ${esc(a.name)}${a.dmg ? `: ${a.dmg} danni a ${esc(a.to)}` : ''}${a.ko ? `, <b class="rc-ko">KO</b> e prende ${prize(a.prizes)}` : ''}`);
  const more = [...r.other.map(o => `${o.dmg} danni a ${esc(o.name)}`), ...r.kos.map(k => `<b class="rc-ko">KO</b> ${k.mine ? 'il tuo' : 'il suo'} ${esc(k.name)}: ${k.mine ? 'prende' : 'prendi'} ${prize(k.prizes)}`)];
  const field = [r.bench.length ? `in panchina ${esc(and(r.bench))}` : '', r.evolve.length ? `evolve in ${esc(and(r.evolve))}` : '', r.energy.length ? `Energia a ${esc(and(r.energy))}` : ''].filter(Boolean).join(' · ');
  const cards = r.cards.length > 5 ? [...r.cards.slice(0, 4), `altre ${r.cards.length - 4}`] : r.cards;
  const rest = [cards.length ? `gioca ${esc(and(cards))}` : '', field].filter(Boolean).join(' · ');
  // nothing happened to you: one line, the table stays in sight (“Tutto” opens the rest)
  const quiet = !head.length && !more.length && !r.notes.length;
  return `<div class="recap${quiet ? ' quiet' : ''}" role="status"><div class="rc-h"><b>${quiet ? `<span class="rc-lg">${esc(r.name)} non attacca</span><span class="rc-sm">Non attacca</span>` : `<span class="rc-of">Turno di </span>${esc(r.name)}`}</b>${rest ? '<button type="button" class="btn small rc-all" data-do="recapAll" aria-label="Mostra tutto il riassunto">Tutto</button>' : ''}<button type="button" class="btn small" data-do="replay">Rivedi</button><button type="button" class="btn small rc-x" data-do="recapOff" aria-label="Chiudi il riassunto">✕</button></div>
    ${quiet ? '' : `<p>${head.length ? head.join('<br>') : 'Non attacca'}${more.length ? `<br>${more.join(' · ')}` : ''}</p>`}${r.notes.map(l => `<p class="rc-n">${esc(say(l))}</p>`).join('')}
    ${rest ? `<p class="rc-rest">${rest.charAt(0).toUpperCase() + rest.slice(1)}</p>` : ''}</div>`;
}
// the first touch outside closes it (and does what it would do anyway)
document.addEventListener('click', e => { const x = document.querySelector('.recap'); if (!x || !G) return;
  if (replaying()) { if (e.target.closest('.table') && !e.target.closest('.recap,.tb,.logpanel')) { e.stopPropagation(); e.preventDefault(); } return; }   // only looking: nothing on the table can be played
  if (!e.target.closest('.recap')) { ui.recapOff = { g: G, at: G.cursor }; x.remove(); } }, true);
function replayGo(i) { const { r } = ui.replay; if (i >= r.ids.length) return replayEnd(); ui.replay.i = Math.max(0, i); G.goto(r.ids[ui.replay.i]); render(); }
function replayEnd() { const { r } = ui.replay; ui.replay = null; G.goto(r.end); render(); }

/* what can be played now: a green light on the cards of the hand and on the Pokémon with an attack or an Ability ready,
   and “Fine turno” in yellow only when nothing is left to do (not advice: only “no other moves”). It tries the moves
   with the engine after the table has been drawn, a little at a time, and remembers the result of the position */
const LIT = { g: null, at: -1, on: null, end: false, job: 0 };
// true as soon as one of the moves is allowed
const anyMove = fill => { const no = new Set(); let ok = false; fill({ add(label, a) { if (ok) return; const k = JSON.stringify(a); if (no.has(k)) return; if (why(a)) no.add(k); else ok = true; } }); return ok; };
function lightTable() {
  const s = S(), p = shownHand(s), job = ++LIT.job;
  if (LIT.g === G && LIT.at === G.cursor && LIT.p === p) return lightShow();
  if (R.on || s.pending || botTurn() || !(s.phase === 'setup' || s.phase === 'play' && s.current === p)) return;
  if (LIT.g === G && LIT.turn === s.turn && s.phase === 'play') lightShow();   // the lights of a moment ago, until the new ones are ready: no flicker
  const g = G, at = G.cursor, P = s.players[p], on = new Set(), same = new Map(), todo = []; let left = false;
  P.hand.forEach(iid => todo.push(() => { const k = C(iid).id; if (!same.has(k)) same.set(k, anyMove(o => handMoves(s, p, iid, o))); if (same.get(k)) { on.add('h' + iid); left = true; } }));
  if (s.phase === 'play') {
    refsOf(s, p).forEach(ref => todo.push(() => {
      const sl = slotOf(s, ref), c = top(sl), abs = c.abilities.map(a => [a, ABILITIES[`${c.name}|${a.name}`]]).filter(([, f]) => !(f || {}).passive), use = a => !why({ type: 'ability', target: ref, name: a.name });
      if (abs.some(([a, f]) => f && use(a))) on.add('s' + sl.cards[0]); else if (abs.some(([a, f]) => !f && use(a))) left = true;   // done by hand: no light, but it may be a move
      if (ref.endsWith(':active') && attacksOf(s, db, sl).some(a => canAttack(s, db, sl, a) && !why({ type: 'attack', name: a.name, ...(/[+×x]/.test(a.damage) ? { damage: 0 } : {}) }))) on.add('s' + sl.cards[0]);
      if (on.has('s' + sl.cards[0])) left = true;
    }));
    todo.push(() => { if (!left && P.active) { const n = retreatCost(s, db, P.active); left = P.bench.some((_, i) => !why({ type: 'retreat', bench: i, energies: P.active.energy.slice(0, n) })); } });
    todo.push(() => { if (!left && s.stadium) left = !why({ type: 'useStadium' }); });
  }
  const step = () => {
    if (job !== LIT.job || G !== g || G.cursor !== at) return;
    for (const t0 = performance.now(); todo.length && performance.now() - t0 < 12;) todo.shift()();
    if (todo.length) return setTimeout(step, 0);
    Object.assign(LIT, { g, at, p, on, turn: s.turn, end: s.phase === 'play' && !left }); lightShow();
  };
  setTimeout(step, 30);
}
function lightShow() {
  document.querySelectorAll('.table [data-k]').forEach(x => x.classList.toggle('can', LIT.on.has(x.dataset.k)));
  const e = $('.tb [data-do=end]'); if (e) e.classList.toggle('calm', !LIT.end);
}

/* card, then target: a tap on a card of the hand lifts it and lights up where it can go; the second tap plays it. The bar at
   the bottom becomes “Annulla · Leggi · Gioca” (Gioca only for what has no target). A long press, or “Leggi”, opens the card.
   The same for who comes in when the Active Pokémon retreats. It lasts until the position changes */
const aimOn = () => !!ui.aim && !!G && ui.aim.g === G && ui.aim.at === G.cursor && !R.on && !replaying();
function aimCard(p, iid) {
  const s = S(), c = C(iid), moves = [];
  aimEnd();
  if (!R.on) handMoves(s, p, iid, { add(label, action) { if (!why(action)) moves.push({ label, action }); } });
  if (!moves.length) { const b = $(`.hand [data-card="${iid}"]`); if (b) b.classList.add('sel'); return handSheet(p, iid); }   // nothing to do with it now: its text, and why
  const plan = aimPlan(moves, !!s.players[p].active);
  if (trainerKind(c) === 'Pokémon Tool') plan.hint = 'tocca a chi assegnarlo';
  ui.aim = { g: G, at: G.cursor, p, iid, plan, name: c.name }; aimShow();
}
function aimRetreat(ref) {
  const s = S(), slot = slotOf(s, ref), p = +ref[0]; closeSheet(); if (!slot) return;
  const need = retreatCost(s, db, slot), pay = slot.energy.slice(0, need);
  aimEnd(); ui.aim = { g: G, at: G.cursor, p, iid: null, name: 'Chi entra?', plan: { ...retreatPlan(p, s.players[p].bench.map((_, i) => ({ type: 'retreat', bench: i, energies: pay })).filter(a => !why(a))), hint: need ? `scarti ${need} ${need === 1 ? 'Energia' : 'Energie'}` : 'ritirata gratis' } };
  aimShow();
}
function aimShow() {
  const { plan, iid, name } = ui.aim, tb = $('.tb'), lab = $('.handlab'), T = $('.table'); if (!T) return;
  T.classList.add('aiming'); T.classList.toggle('aim-d', !!(plan.bench || plan.spot || Object.keys(plan.slots).length));
  T.querySelectorAll('.half.bottom .slot').forEach(x => x.classList.toggle('aim-t', x.dataset.ref ? !!plan.slots[x.dataset.ref] : x.closest('.bench') ? !!plan.bench : !!plan.spot));
  T.querySelectorAll('.hand [data-card]').forEach(x => x.classList.toggle('sel', x.dataset.card === iid));
  if (ui.aim.tb === tb) return;   // the bar is already there
  ui.aim.tb = tb; ui.aim.old = [[...tb.childNodes], [...lab.childNodes]];
  const free = [...plan.free.map(m => ({ label: m.label === 'Gioca lo Stadio' ? 'Gioca' : m.label, action: m.action })), ...(plan.free.length ? [] : plan.spot ? [{ label: 'Attivo', action: plan.spot }] : plan.bench ? [{ label: 'In panchina', action: plan.bench }] : [])];
  tb.innerHTML = `<button type="button" class="btn lg" data-do="aimOff">Annulla</button>${iid ? '<button type="button" class="btn lg" data-do="aimRead">Leggi</button>' : ''}${free.map(m => B(m.label, m.action, 'p')).join('')}`;
  lab.innerHTML = `<span class="aim-h" role="status"><b>${esc(name)}</b> · ${esc(plan.hint)}</span>`;
}
function aimEnd() {
  const a = ui.aim; ui.aim = null; if (!a) return;
  const T = $('.table'); if (!T) return;
  T.classList.remove('aiming', 'aim-d'); T.querySelectorAll('.aim-t').forEach(x => x.classList.remove('aim-t')); T.querySelectorAll('.hand .sel').forEach(x => x.classList.remove('sel'));
  if (a.tb && a.tb.isConnected) { a.tb.replaceChildren(...a.old[0]); $('.handlab').replaceChildren(...a.old[1]); if (LIT.g === G && LIT.at === G.cursor) lightShow(); }
}
// the tap on the table while a card is lifted: true if it was for it
function aimTap(t) {
  if (!aimOn() || !t.closest('.table')) return false;
  const { plan, iid } = ui.aim, x = t.closest('.aim-t');
  if (x) {
    const L = x.dataset.ref ? plan.slots[x.dataset.ref] : [{ action: plan.bench && x.closest('.bench') ? plan.bench : plan.spot }];
    if (L.length === 1) { aimEnd(); doAction(L[0].action); return true; }
    openSheet(`<div class="sh"><b>Quale mossa?</b></div><div class="acts">${L.map(m => B(m.label, m.action, 'p full')).join('')}</div>`, 'aim'); return true;
  }
  const c = t.closest('.hand [data-card]'); if (c && c.dataset.card === iid) { aimEnd(); return true; }   // the same card again: put it back
  if (!t.closest('button,.tb,.handlab,.logpanel')) { aimEnd(); return true; }                            // the empty table
  return false;   // another card, a Pokémon to look at, a pile: as always
}
/* a Pokémon asked by an effect, or the new Active Pokémon: tap it on the table. It is there as long as the game waits for the
   answer (render draws it), and cannot be put down: “◀ Indietro” takes back the move. “Elenco” opens the list, with the HP */
const pickNow = () => !G || R.on || replaying() || S().phase !== 'play' ? null : pickPlan(S().pending, p => S().players[p].bench.length, p => !isBot(p));
const wantList = () => !!ui.pickList && ui.pickList.g === G && ui.pickList.at === G.cursor;
function pickShow() {
  const T = $('.table'), k = pickNow(); if (!T || !k) return;
  freshPicks();
  const s = S(), q = s.pending, n = k.spread ? ui.spread.length : ui.picks.size, who = nameOf(k.player), card = k.kind === 'choose' ? C(q.card) : null, ask = card ? say(q.prompt) : 'Scegli il nuovo Pokémon attivo';
  T.classList.add('aiming', 'picking');
  T.querySelectorAll('.slot[data-ref]').forEach(x => { const on = k.refs.includes(x.dataset.ref), sel = ui.picks.has(x.dataset.ref); x.classList.toggle('aim-t', on); x.classList.toggle('aim-s', sel); if (on && !k.one && !k.spread) x.setAttribute('aria-pressed', sel); if (on && k.spread) spreadTag(s, q, x); });
  $('.tb').innerHTML = `${G.line().past.length > 1 ? `<button type="button" class="btn lg${k.spread && !k.one ? ' ico' : ''}" data-do="back" aria-label="Indietro">◀${k.spread && !k.one ? '' : ' Indietro'}</button>` : ''}<button type="button" class="btn lg" data-do="pickList">Elenco</button>${k.spread && !k.one ? `<button type="button" class="btn lg" data-do="unspread" ${n ? '' : 'disabled'}>Togli</button>` : ''}${k.one ? '' : `<button type="button" class="btn p" data-do="choose" ${n >= k.min && n <= k.max ? '' : 'disabled'}>${n && !k.spread ? `Conferma (${n})` : k.min ? 'Conferma' : 'Nessuno'}</button>`}`;
  let h = $('.pick-h'); if (!h) { h = document.createElement('div'); h.className = 'pick-h'; h.setAttribute('role', 'status'); $('.handwrap').append(h); }
  h.innerHTML = `${card ? img(card, '') : ''}<div>${card || !isYou(who) ? `<small>${[card && esc(card.name), !isYou(who) && esc(who), k.spread && !k.one && (q.cards ? n < k.max && `ora: ${esc(C(q.cards[n]).name)}` : '1 tocco = 1 segnalino')].filter(Boolean).join(' · ')}</small>` : ''}<b>${esc(ask)}</b></div>${k.one ? '' : `<em>${n}/${k.max}</em>`}`;
  placeToast();   // not over what is asked
}
// how many counters go on this Pokémon: the damage they are, and if they Knock it Out
function spreadTag(s, q, x) {
  const r = x.dataset.ref, n = ui.spread.filter(y => y === r).length, sl = slotOf(s, r); x.classList.toggle('aim-c', !!n);
  let b = x.querySelector('.aim-n'); if (!n) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement('span'); b.className = 'aim-n'; x.append(b); }
  const ko = !q.unit && sl.damage + 10 * n >= hpOf(s, db, sl); b.innerHTML = `+${q.unit ? n : 10 * n}${ko ? '<i>KO</i>' : ''}`;
}
// the tap on one of them
function pickTap(t) {
  const x = t.closest('.picking .aim-t'), k = x && pickNow(); if (!k) return false;
  const r = x.dataset.ref; if (k.one) { doAction(pickMove(k, [r])); return true; }
  if (k.spread) { if (ui.spread.length < k.max) ui.spread.push(r); else toast('Li hai messi tutti: “Togli” per cambiare, poi “Conferma”', true); pickShow(); return true; }
  if (ui.picks.has(r)) ui.picks.delete(r); else { if (k.max === 1) ui.picks.clear(); if (ui.picks.size < k.max) ui.picks.add(r); else toast(`Ne puoi scegliere ${k.max}: tocca uno di quelli scelti per cambiarlo`, true); }
  pickShow(); return true;
}
// long press (or the right button of the mouse) on a card of the hand: read it
const press = { t: 0, fired: false, x: 0, y: 0 };
const cardOf = e => e.target.closest && e.target.closest('.hand [data-card]');
function pressRead(c) { clearTimeout(press.t); if (replaying() || !c.isConnected || ui.sheet) return; press.fired = true; if (!aimOn() || ui.aim.iid !== c.dataset.card) aimEnd(); c.classList.add('sel'); handSheet(+c.dataset.owner, c.dataset.card); }
document.addEventListener('pointerdown', e => { clearTimeout(press.t); press.fired = false; const c = cardOf(e); if (!c || e.button) return; press.x = e.clientX; press.y = e.clientY; press.t = setTimeout(() => pressRead(c), 450); }, true);
document.addEventListener('pointermove', e => { if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) clearTimeout(press.t); }, { capture: true, passive: true });
['pointerup', 'pointercancel'].forEach(k => document.addEventListener(k, () => clearTimeout(press.t), true));
document.addEventListener('contextmenu', e => { const c = cardOf(e); if (!c) return; e.preventDefault(); if (!press.fired) pressRead(c); });
document.addEventListener('click', e => { if (!press.fired) return; press.fired = false; e.stopPropagation(); e.preventDefault(); }, true);   // the finger that lifts after a long press is not a tap

// a card in the hand: what you can do with it now
function handSheet(p, iid) {
  const s = S(), c = C(iid), mineTurn = s.phase === 'play' && s.current === p, out = offers();
  handMoves(s, p, iid, out);
  const mv = [B('Scarta', { type: 'move', player: p, card: iid, from: 'hand', to: 'discard' }), B('In fondo al mazzo', { type: 'move', player: p, card: iid, from: 'hand', to: 'deckBottom' }),
    B('In cima al mazzo', { type: 'move', player: p, card: iid, from: 'hand', to: 'deck' })];
  if (isBasic(c) && s.phase === 'play' && !mineTurn) mv.unshift(B('In panchina (effetto)', { type: 'toBench', player: p, card: iid, from: 'hand' }));
  const why0 = !out.size && out.reasons.length ? `<p class="calc why">${esc(say(out.reasons[0]))}</p>` : '';
  openSheet(`${pv(c)}${out.size ? `<div class="lab">Cosa puoi fare</div><div class="acts">${out.html}</div>` : s.phase === 'play' && !mineTurn ? '<p class="calc">Non è il turno di questo giocatore.</p>' : why0}
    <div class="lab">Sposta (per gli effetti delle carte)</div><div class="acts">${mv.join('')}</div>`, 'hand');
}

// after an Item or a Supporter: its text, and the tools to do its effect by hand
function effectSheet(p, c) {
  const n = [1, 2, 3, 4, 5, 6, 7].map(k => `<button type="button" class="btn small" data-a='${esc(JSON.stringify({ type: 'drawCards', player: p, n: k, why: c.name }))}'>${k}</button>`).join('');
  openSheet(`${pv(c, 'Giocata: ora fai il suo effetto')}
    <div class="lab">Strumenti</div><div class="acts"><button type="button" class="btn full" data-search="${p}">Cerca nel mazzo</button>
      ${B('Rimescola il mazzo', { type: 'shuffle', player: p })}${B('Mano nel mazzo e rimescola', { type: 'shuffleHandIntoDeck', player: p })}
      <button type="button" class="btn" data-top="${p}:3">Guarda le prime 3</button>${B('Lancia una moneta', { type: 'coin', why: c.name })}</div>
    <div class="lab">Pesca</div><div class="dmgctl">${n}</div>
    <div class="row"><button type="button" class="btn p" data-close="1">Fatto</button></div>`, 'effect');
}

// a closed part of a sheet with what is needed rarely. It stays as the player leaves it until the sheet is closed
const moreBox = (key, title, what, html, open) => `<details class="more" data-more="${key}"${(ui.more && ui.more[key]) ?? open ? ' open' : ''}><summary><span><b>${title}</b><small>${what}</small></span></summary>${html}</details>`;
document.addEventListener('toggle', e => { const d = e.target; if (!d.dataset || !d.dataset.more || !ui.sheet) return; ui.more = { ...ui.more, [d.dataset.more]: d.open }; }, true);
// something to do by hand now: an attack that waits for its effects, a card without an automatic effect played this turn, or an Ability done by hand
const handDue = t => { const s = S(); if (s.phase !== 'play') return false; return !!s.attacked || (ui.handAt && ui.handAt.g === G && ui.handAt.turn === s.turn) || t.abilities.some(a => !ABILITIES[`${t.name}|${a.name}`]); };
// a Pokémon in play
function slotSheet(ref) {
  const s = S(), [p0, zone] = ref.split(':'), p = +p0, slot = slotOf(s, ref); if (!slot) return closeSheet();
  const t = top(slot), hp = hpOf(s, db, slot), O = s.players[1 - p], mineTurn = s.phase === 'play' && s.current === p, P = s.players[p];
  const atkNo = zone === 'active' && mineTurn && t.attacks.length ? why({ type: 'attack', name: t.attacks[0].name, force: true }) : null;
  const listed = zone === 'active' && mineTurn && t.attacks.length && !atkNo;
  let html = pv(t, `${zone === 'active' ? 'Attivo' : where(ref)} · ${Math.max(0, hp - slot.damage)}/${hp} PS${slot.cards.length > 1 ? ` · evoluto da ${slot.cards.slice(0, -1).map(i => C(i).name).join(' → ')}` : ''}`, cardText(t, listed));
  const passives = t.abilities.filter(a => (ABILITIES[`${t.name}|${a.name}`] || {}).passive);
  if (passives.length) html += `<p class="calc">${passives.map(a => `<b>${esc(a.name)}</b> è sempre attiva`).join(' · ')}</p>`;
  if (zone === 'active' && mineTurn && t.attacks.length && atkNo) html += `<div class="lab">Attacchi</div><p class="calc why">${esc(atkNo)}</p>`;
  if (listed) {
    // Mew ex, Memory Helix: the attacks of the Benched Pokémon too (the Energy is paid by Mew ex)
    const helix = t.abilities.some(x => x.name === 'Memory Helix') && P.bench.length && top(P.bench[0]).attacks.length && !why({ type: 'attack', name: top(P.bench[0]).attacks[0].name, force: true, from: `${p}:bench:0` });
    const list = [...attacksOf(s, db, slot).map((a, i) => ({ a, i, from: '', src: a.by && a.by !== t.name ? a.by : '' })), ...(helix ? P.bench.flatMap((b, k) => top(b).attacks.map((a, i) => ({ a, i, from: `${p}:bench:${k}`, src: top(b).name }))) : [])];
    html += `<div class="lab">Attacchi</div>` + list.map(({ a, i, from, src }, n) => {
      const pay = canAttack(s, db, slot, a), base = parseInt(a.damage, 10) || 0;
      let calc = '';
      if (O.active && base) { const d = damageAgainst(s, db, slot, O.active, base), left = hpOf(s, db, O.active) - O.active.damage, tg = top(O.active);
        calc = `<span class="calc">${d.dmg}${/[+×x]/.test(a.damage) ? '+' : ''} a ${esc(tg.name)}${d.notes.length ? ` (${d.notes.join(', ')})` : ''} · ${d.dmg >= left ? 'KO' : `restano ${left - d.dmg} PS`}</span>`;
        if (d.dmg >= left) calc += '';
      }
      const ko = O.active && base && damageAgainst(s, db, slot, O.active, base).dmg >= hpOf(s, db, O.active) - O.active.damage;
      return `${from && !list[n - 1]?.from ? '<div class="lab">Attacchi della panchina (Memory Helix)</div>' : ''}<button type="button" class="atk${pay ? '' : ' off'}" data-atk="${i}"${from ? ` data-from="${from}"` : ''}><span class="cost">${attackCost(s, db, slot, a).map(x => tico(x, 16)).join('') || '<span class="calc" style="margin:0">gratis</span>'}</span><span><b>${esc(a.name)}</b>${src ? ` <small style="display:inline">di ${esc(src)}</small>` : ''}${a.text ? `<small>${esc(a.text)}</small>` : ''}${calc}</span><span class="d">${esc(a.damage)}</span>${ko ? '<span class="ko">KO</span>' : ''}</button>`;
    }).join('') + (t.attacks.some(a => !canAttack(s, db, slot, a)) ? '<p class="calc">Bordo tratteggiato: mancano Energie.</p>' : '');
  }
  const acts = offers(); let retreat = '';
  if (mineTurn) {
    t.abilities.filter(a => !(ABILITIES[`${t.name}|${a.name}`] || {}).passive).forEach(a => acts.add(`Usa ${esc(a.name)}${ABILITIES[`${t.name}|${a.name}`] ? '' : ' (a mano)'}`, { type: 'ability', target: ref, name: a.name }, 'full'));
    P.hand.filter(x => isEvolution(C(x)) && C(x).evolvesFrom === t.name).forEach(x => acts.add(`Evolvi in ${esc(C(x).name)}`, { type: 'evolve', card: x, target: ref }, 'p full'));
    if (zone === 'active' && P.bench.length) {
      const need = retreatCost(s, db, slot), acti = i => ({ type: 'retreat', bench: i, energies: slot.energy.slice(0, need) }), ok = P.bench.map((_, i) => i).filter(i => !why(acti(i)));
      const cost = need ? ` · scarta ${need} ${need === 1 ? 'Energia' : 'Energie'}` : ' · gratis';
      if (!ok.length) acts.add('', acti(0));   // only for the reason
      else if (ok.length === 1) retreat = B(`Ritirati: entra ${esc(top(P.bench[ok[0]]).name)}${cost}`, acti(ok[0]), 'full');
      else retreat = `<button type="button" class="btn full" data-retreat="${ref}">Ritirati${cost}</button>`;
    }
  }
  const actNo = acts.reasons.filter(r => r !== atkNo);
  if (acts.size || retreat || actNo.length) html += `<div class="lab">Azioni</div>${acts.size || retreat ? `<div class="acts">${acts.html}${retreat}</div>` : ''}${actNo.length ? `<p class="calc why">${esc(actNo.map(say).join(' · '))}</p>` : ''}`;
  const att = [...slot.energy, ...slot.tools];
  if (slot.tools.length) html += `<p class="calc">Oggetto assegnato: ${slot.tools.map(e => `<b>${esc(C(e).name)}</b>`).join(', ')}</p>`;
  // the tools for what the simulator does not do by itself: closed, unless something has to be done by hand now
  let hand = '';
  if (s.phase === 'play') {
    if (zone === 'bench') hand += `<div class="acts">${B('Diventa il Pokémon attivo', { type: 'switch', player: p, bench: +ref.split(':')[2] }, 'full')}</div>`;
    hand += `<div class="lab">Danni · ${slot.damage}</div><div class="dmgctl">${[-50, -10].map(v => B(String(v), { type: 'damage', target: ref, amount: v }, 'small')).join('')}<b>${slot.damage}</b>${[10, 30, 50, 100].map(v => B('+' + v, { type: 'damage', target: ref, amount: v }, 'small')).join('')}</div>`;
    if (zone === 'active') {
      const c = slot.cond, on = k => k === 'poisoned' || k === 'burned' ? c[k] : c.rot === k;
      hand += `<div class="lab">Condizioni speciali</div><div class="cond">${[['asleep', 'Addormentato'], ['confused', 'Confuso'], ['paralyzed', 'Paralizzato'], ['poisoned', 'Avvelenato'], ['burned', 'Bruciato']].map(([k, l]) =>
        `<button type="button" class="btn small" aria-pressed="${on(k)}" data-a='${esc(JSON.stringify({ type: 'condition', target: ref, cond: k, on: !on(k) }))}'>${l}</button>`).join('')}</div>`;
    }
  }
  if (att.length) hand += `<div class="lab">Carte assegnate</div><div class="list">${att.map(e => `<div class="li">${img(C(e), '')}<div class="n"><b>${esc(C(e).name)}</b></div><div class="bs">
    ${B('Scarta', { type: 'move', player: p, card: e, from: 'attached', target: ref, to: 'discard' }, 'small')}${B('In mano', { type: 'move', player: p, card: e, from: 'attached', target: ref, to: 'hand' }, 'small')}</div></div>`).join('')}</div>`;
  if (hand) html += moreBox('hand', 'Correggi a mano', ['danni', zone === 'active' ? 'condizioni' : '', att.length ? 'carte assegnate' : ''].filter(Boolean).join(', '), hand, handDue(t));
  openSheet(html, 'slot:' + ref);
}

// deck, discard pile, Lost Zone, prizes, hand of the other player
function zoneSheet(p, zone) {
  const s = S(), P = s.players[p];
  if (isBot(p) && ['hand', 'deck', 'prizes'].includes(zone)) return toast(`${zone === 'hand' ? `La mano del bot è nascosta (${nCards(P.hand.length)})` : zone === 'deck' ? `Il mazzo del bot è coperto (${nCards(P.deck.length)})` : `I premi del bot sono coperti (${P.prizes.length} rimasti)`}`);
  if (zone === 'hand') { if (p === shownHand(s)) return closeSheet(); return listSheet(p, 'hand', { title: esc(pileOf('Mano', P.name)) }); }
  if (zone === 'deck') {
    return openSheet(`<div class="sh"><b>${esc(pileOf('Mazzo', P.name))}</b><small>${nCards(P.deck.length)}</small></div>
      <div class="acts">${B('Pesca 1 carta', { type: 'drawCards', player: p, n: 1 }, 'p')}<button type="button" class="btn" data-search="${p}">Cerca nel mazzo</button>
      <button type="button" class="btn" data-top="${p}:1">Guarda la prima</button><button type="button" class="btn" data-top="${p}:3">Guarda le prime 3</button>
      <button type="button" class="btn" data-top="${p}:7">Guarda le prime 7</button>${B('Rimescola', { type: 'shuffle', player: p })}${B('Lancia una moneta', { type: 'coin' }, 'full')}</div>`, 'deck');
  }
  if (zone === 'prizes') {
    return openSheet(`<div class="sh"><b>${esc(pileOf('Premi', P.name))}</b><small>${P.prizes.length} rimasti</small></div>
      <div class="acts">${B('Prendi 1 premio', { type: 'takePrize', player: p, n: 1 }, 'p')}<button type="button" class="btn" data-list="${p}:prizes">Guarda i premi</button></div>
      <p class="calc">I premi si prendono da soli quando un Pokémon va KO. Guardarli serve solo per studiare la partita.</p>`, 'prizes');
  }
  listSheet(p, zone);
}
const ZONE_IT = { deck: 'Mazzo', discard: 'Scarti', lost: 'Lost Zone', prizes: 'Premi', hand: 'Mano' };
function listSheet(p, zone, opts = {}) {
  const s = S(), P = s.players[p], ids = opts.only || P[zone];
  ui.list = { p, zone, opts };
  const grid = ids.map(iid => `<button type="button" data-pickcard="${iid}" aria-label="${esc(C(iid).name)}">${img(C(iid), '')}</button>`).join('');
  openSheet(`<div class="sh"><b>${opts.title || esc(pileOf(ZONE_IT[zone], P.name))}</b><small>${nCards(ids.length)} · tocca una carta</small></div>
    ${ids.length ? `<div class="grid">${grid}</div>` : '<p class="calc">Nessuna carta.</p>'}
    ${zone === 'deck' ? `<div class="row">${B('Rimescola e chiudi', { type: 'shuffle', player: p }, 'p')}</div>` : '<div class="row"><button type="button" class="btn" data-close="1">Chiudi</button></div>'}`, 'list');
}
// one card picked from a pile: where it goes
function pileCardSheet(p, zone, iid) {
  const s = S(), c = C(iid), mv = to => ({ type: 'move', player: p, card: iid, from: zone, to });
  const o = [];
  if (zone !== 'hand') o.push(B('In mano', mv('hand'), 'p'));
  if (isBasic(c) && s.phase === 'play') o.push(B('In panchina', { type: 'toBench', player: p, card: iid, from: zone }, 'p'));
  if (zone !== 'discard') o.push(B('Negli scarti', mv('discard')));
  if (zone !== 'deck') o.push(B('In cima al mazzo', mv('deck')));
  o.push(B('In fondo al mazzo', mv('deckBottom')));
  if (s.phase === 'play' && (isEnergy(c) || trainerKind(c) === 'Pokémon Tool')) refsOf(s, p).forEach(r => o.push(B(`Assegna a ${esc(refName(s, r))}`, { ...mv('attached'), toTarget: r }, 'full')));
  openSheet(`${pv(c, `${kindOf(c)} · da: ${ZONE_IT[zone].toLowerCase()}`)}<div class="lab">Sposta</div><div class="acts">${o.join('')}</div>
    <div class="row"><button type="button" class="btn" data-back-list="1">Indietro</button></div>`, 'pile');
}
function firstSheet() {
  const s = S(); if (s.phase !== 'setup') return;
  if (isBot(s.coinWinner)) return toast(`La moneta l’ha vinta il bot e ha scelto: inizia ${s.players[s.first].name}`);
  openSheet(`<div class="sh"><b>Chi inizia?</b><small>${isYou(s.players[s.coinWinner].name) ? 'hai vinto la moneta: scegli tu' : `la moneta l’ha vinta ${esc(s.players[s.coinWinner].name)}, che sceglie`}</small></div>
    <p class="calc">Chi inizia non può attaccare né giocare carte Aiuto nel primo turno, ma pesca e gioca per primo.</p>
    <div class="acts">${[0, 1].map(p => B(isYou(s.players[p].name) ? 'Inizi tu' : `Inizia ${esc(s.players[p].name)}`, { type: 'chooseFirst', player: p }, s.first === p ? 'p' : '')).join('')}</div>`, 'first');
}
function promoteSheet() {
  const s = S(); if (!s.pending || s.pending.players.every(isBot)) return;
  if (!wantList()) return pickShow();
  const html = s.pending.players.filter(p => !isBot(p)).map(p => `<div class="sh"><b>${isYou(s.players[p].name) ? 'Scegli' : `${esc(s.players[p].name)}: scegli`} il nuovo Pokémon attivo</b></div><div class="list">${s.players[p].bench.map((b, i) =>
    `<div class="li">${img(top(b), '')}<div class="n"><b>${esc(top(b).name)}</b><small>${Math.max(0, hpOf(s, db, b) - b.damage)} PS rimasti</small></div><div class="bs">${B('Promuovi', { type: 'promote', player: p, bench: i }, 'p small')}</div></div>`).join('')}</div>`).join('');
  openSheet(html, 'promote');
}
// a choice asked by an automatic effect: the possible cards or Pokémon, pick and confirm
// cards attached to Pokémon to choose from (Crushing Hammer, Energy Switch…): grouped under the Pokémon that holds them, with
// where it is (Active, Bench 2) and whose it is, so two Pokémon with the same name are never confused
function attachedGroups(s, q) {
  const groups = [];
  for (const p of [0, 1]) for (const r of refsOf(s, p)) { const sl = slotOf(s, r), list = q.options.filter(i => sl.energy.includes(i) || sl.tools.includes(i)); if (list.length) groups.push({ p, r, sl, list }); }
  const both = new Set(groups.map(g => g.p)).size > 1 || groups.some(g => g.p !== q.player);
  return `<div class="att-groups">${groups.map(({ p, r, sl, list }) => { const t = top(sl);
    return `<div class="att-g${p === q.player ? ' mine' : ' theirs'}"><div class="att-h"><span class="att-t">${img(t, '')}</span><span class="att-n"><b>${esc(t.name)}</b>${both ? `<small>${p === q.player ? 'tuo' : isYou(S().players[p].name) ? 'tuo' : 'di ' + esc(S().players[p].name)}</small>` : ''}</span>
      <span class="att-w${r.includes('active') ? ' act' : ''}">${r.includes('active') ? 'Attivo' : 'Panchina ' + (+r.split(':')[2] + 1)}</span></div>
      <div class="grid">${list.map(i => `<button type="button" data-pk="${i}" aria-pressed="${ui.picks.has(i)}" title="${esc(C(i).name)} su ${esc(t.name)} (${where(r)})">${img(C(i), '')}</button>`).join('')}</div></div>`; }).join('')}</div>`;
}
function freshPicks() { if (!ui.picks || ui.picks.key !== `${G.cursor}`) { ui.picks = Object.assign(new Set(), { key: `${G.cursor}` }); ui.spread = []; } if (!Array.isArray(ui.spread)) ui.spread = []; }
function choiceSheet() {
  const s = S(), q = s.pending; if (!q || q.type !== 'choice' || isBot(q.player)) return;
  freshPicks();
  if (pickNow() && !wantList()) return pickShow();
  if (q.kind === 'spread' && !Array.isArray(ui.spread)) ui.spread = [];
  const card = C(q.card), n = q.kind === 'spread' ? ui.spread.length : ui.picks.size, ok = q.kind === 'spread' ? n === q.total : n >= q.min && n <= q.max;
  const cnt = r => (ui.spread || []).filter(x => x === r).length;
  const body = q.kind === 'number'
    ? `<div class="nums">${q.options.map(v => `<button type="button" class="btn" data-pk="${v}">${v}</button>`).join('')}</div>`
    : q.kind === 'option'
    ? `<div class="opts-l">${q.options.map((v, i) => `<button type="button" class="btn" data-pk="${esc(v)}">${esc((q.labels || [])[i] || v)}</button>`).join('')}</div>`
    : q.kind === 'spread'
    ? `<div class="list">${q.options.map(r => { const sl = slotOf(s, r), t = top(sl);
        return `<div class="li">${img(t, '')}<span class="n"><b>${esc(t.name)}</b><small>${where(r)} · ${Math.max(0, hpOf(s, db, sl) - sl.damage)} PS</small></span>
          <span class="bs spr-ctl"><button type="button" class="btn small" data-sp="-${r}" ${cnt(r) ? '' : 'disabled'}>−</button><b>${cnt(r)}</b><button type="button" class="btn small" data-sp="+${r}" ${n < q.total ? '' : 'disabled'}>+</button></span></div>`; }).join('')}</div>
       <p class="calc">${n} di ${q.total} ${q.unit ? esc(q.unit) + ' assegnate' : 'segnalini messi'}</p>`
    : q.kind === 'slots'
    ? `<div class="list">${q.options.map(r => { const sl = slotOf(s, r), t = top(sl);
        return `<button type="button" class="li pick" data-pk="${r}" aria-pressed="${ui.picks.has(r)}">${img(t, '')}<span class="n"><b>${esc(t.name)}</b><small>${where(r)} · ${Math.max(0, hpOf(s, db, sl) - sl.damage)} PS${sl.energy.length ? ` · ${sl.energy.length === 1 ? '1 Energia' : sl.energy.length + ' Energie'}` : ''}</small></span></button>`; }).join('')}</div>`
    : q.options.length && q.zone === 'attached' ? attachedGroups(s, q)
    : q.options.length && q.shown ? `<p class="calc">${q.zone === 'hand' ? 'La mano dell’avversario' : 'Le carte guardate'} (${q.shown.length}): tocca quelle che puoi scegliere</p><div class="grid">${q.shown.map(i => q.options.includes(i)
        ? `<button type="button" data-pk="${i}" aria-pressed="${ui.picks.has(i)}" title="${esc(C(i).name)}">${img(C(i), '')}</button>`
        : `<button type="button" class="no-pk" disabled title="${esc(C(i).name)} (non si può scegliere)">${img(C(i), '')}</button>`).join('')}</div>`
    : q.options.length ? `<div class="grid">${q.options.map(i => `<button type="button" data-pk="${i}" aria-pressed="${ui.picks.has(i)}" title="${esc(C(i).name)}">${img(C(i), '')}</button>`).join('')}</div>`
    : `<p class="calc">Nessuna carta adatta${q.zone === 'deck' ? ' nel mazzo' : ''}.</p>`;
  const range = q.kind === 'spread' ? `${q.total} ${q.unit ? esc(q.unit) : 'segnalini'}` : q.kind === 'number' ? 'scegli un numero' : q.kind === 'option' ? (q.options[0] === 'si' ? 'sì o no' : 'scegli un attacco') : q.min === q.max ? `scegli ${q.min}` : q.min ? `da ${q.min} a ${q.max}` : `fino a ${q.max}`;
  openSheet(`<div class="ch-h">${img(card, 'ch-card')}<div><small>${esc(card.name)} · ${esc(s.players[q.player].name)}</small><b>${esc(say(q.prompt))}</b><span class="calc">${range}${q.zone === 'deck' ? ' · dal mazzo' : q.zone === 'discard' ? ' · dagli scarti' : ''}</span></div></div>
    ${body}
    <div class="row ch-r">${G.line().past.length > 1 ? '<button type="button" class="btn" data-do="back">◀ Torna indietro</button>' : ''}${q.kind === 'number' || q.kind === 'option' ? '' : `<button type="button" class="btn p" data-do="choose" ${ok ? '' : 'disabled'}>${n ? `Conferma (${n})` : q.min ? 'Conferma' : 'Nessuna, continua'}</button>`}</div>`, 'choice');
}
function stadiumSheet() {
  const s = S(); if (!s.stadium) return;
  const c = C(s.stadium.card);
  const usable = STADIUM_USES[c.name] && s.phase === 'play', no = usable ? why({ type: 'useStadium' }) : null;
  const use = usable ? (no ? `<p class="calc why">${esc(say(no))}</p>` : '') + `<div class="acts">${no ? '' : B(isYou(s.players[s.current].name) ? 'Usa lo Stadio' : `Usa lo Stadio (${esc(s.players[s.current].name)})`, { type: 'useStadium' }, 'p')}` : '<div class="acts">';
  openSheet(`${pv(c, say(`Stadio in gioco · di ${s.players[s.stadium.owner].name}`))}${use}${B('Scarta lo Stadio', { type: 'move', player: s.stadium.owner, card: s.stadium.card, from: 'stadium', to: 'discard' })}</div>`, 'stadium');
}

/* ---------- the log ---------- */
// the lines of a move: the name of who made it in the colour of that side (or the verb, when it is you: “Metti…”)
// what a move says in the log. Most choices write nothing by themselves (the effect does, when it is complete): here they say what was chosen
function moveLog(n) {
  if (n.log.length || !n.action || n.action.type !== 'choose') return n.log;
  const s = G.stateAt(n.parent), q = s.pending; if (!q || q.type !== 'choice') return n.log;
  return [choiceLine(s.players[q.player].name, q, n.action.picks || [], x => q.kind === 'cards' ? C(x).name : q.options.includes(x) && /^[01]:/.test(x) ? top(slotOf(s, x)).name : x, isBot(q.player))];
}
function logLines(log) {
  const html = log.map(l => esc(say(l))).join('<br>'), raw = log[0] || '', p = [0, 1].find(k => new RegExp(`^${nameOf(k).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'u').test(raw));
  if (p == null) return html;
  const name = esc(nameOf(p)), first = html.startsWith(name) ? name : html.startsWith('Il tuo ') ? 'Il tuo' : html.split(' ')[0];
  return `<span class="${p ? 'op' : 'me'}">${first}</span>${html.slice(first.length)}`;
}
function logHtml() {
  const line = G.line(), cur = G.cursor;
  let html = `<div class="logtop"><div class="sh"><b>Registro</b><small>${one(line.all.length - 1 + ' mosse')} · tocca una mossa per tornarci</small></div>
    <input class="scrub" type="range" min="0" max="${line.all.length - 1}" value="${line.past.length - 1}" data-scrub="1" aria-label="Scorri la partita">
    <div class="row" style="margin-top:4px"><button type="button" class="btn" data-do="back">◀ Indietro</button><button type="button" class="btn" data-do="fwd">Avanti ▶</button></div>
    <div class="row" style="margin-top:6px">${R.on ? `<button type="button" class="btn" data-do="comment">💬 Commenta${cmtCount(cur) ? ` (${cmtCount(cur)})` : ''}</button>` : '<button type="button" class="btn" data-do="note">✎ Nota su questa mossa</button>'}<button type="button" class="btn" data-do="logExport">⇩ Esporta</button>${line.future.length ? '<button type="button" class="btn p" data-do="toEnd">Vai all’ultima</button>' : ''}</div></div><div class="logl">`;
  let lastTurn = -1, lastWho = -1;
  line.all.forEach((id, k) => {
    if (!k) return;
    const n = G.nodes[id], before = G.stateAt(n.parent);
    const turn = before.phase === 'play' ? before.turn : 0, who = before.current;
    if (turn !== lastTurn || (turn && who !== lastWho)) { html += `<div class="turn">${turn ? `Turno ${turn} · ${esc(before.players[who].name)}` : 'Preparazione'}</div>`; lastTurn = turn; lastWho = who; }
    const kids = G.children(n.parent).length, fut = line.future.includes(id);
    const text = logLines(moveLog(n));
    html += `<button type="button" class="lr${id === cur ? ' cur' : ''}${fut ? ' fut' : ''}" data-goto="${id}"><span class="t">${k}</span><span>${text}${kids > 1 ? `<span class="br" data-branch="${n.parent}">${kids} linee</span>` : ''}${n.note ? `<span class="note">✎ ${esc(n.note)}</span>` : ''}${R.on ? cmtsOf(id).map(c => `<span class="cmt">💬 <b>${esc(c.who)}</b> ${esc(c.text)}</span>`).join('') : ''}</span></button>`;
  });
  return html + '</div>';
}
function logSheet() {
  openSheet(logHtml(), 'log');
  const c = $('#sheet .lr.cur'); if (c) c.scrollIntoView({ block: 'center' });
}
const afterLog = () => { render(); if (ui.sheet === 'log') logSheet(); else if (!R.on && S().pending && S().pending.type === 'choice') poi(choiceSheet); };   // in a shared game the choices are only looked at
// switch to the next line that starts at a node
function nextBranch(parent) {
  const kids = G.children(parent), now = G.nodes[parent].next, i = kids.indexOf(now), nx = kids[(i + 1) % kids.length];
  G.nodes[parent].next = nx; G.goto(nx); G.toEnd(); save();
}

/* the log in words, to keep or send: the line you are on, turn by turn, with the notes */
function logText() {
  const line = G.line(), end = G.stateAt(line.all[line.all.length - 1]);
  const ini = line.all.map(id => G.stateAt(id)).find(x => x.phase === 'play');
  const out = [`POKE REPORT · SIMULATORE`, `${new Date().toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })}`, '',
    `${nameOf(0)}: ${meta.decks[0] || ''}`, `${nameOf(1)}: ${meta.decks[1] || ''}`, ini ? say(`Inizia: ${ini.players[ini.first].name}`) : '',
    end.phase === 'over' ? `Risultato: ${end.winner == null ? 'pareggio' : winText(end.players[end.winner].name)} (${overWhy(end)})` : `Partita in corso: ${one(line.all.length - 1 + ' mosse')}`, ''].filter(x => x !== null);
  let last = '';
  line.all.forEach((id, k) => {
    if (!k) return;
    const n = G.nodes[id], before = G.stateAt(n.parent), turn = before.phase === 'play' ? `TURNO ${before.turn} · ${before.players[before.current].name.toUpperCase()}` : 'PREPARAZIONE';
    if (turn !== last) { out.push('', turn); last = turn; }
    moveLog(n).forEach((l, i) => out.push(`${i ? '    ' : String(k).padStart(3) + '. '}${say(l)}`));
    if (G.children(n.parent).length > 1) out.push(`     ⑂ da qui è stata provata anche un’altra linea`);
    if (n.note) out.push(`     ✎ NOTA: ${n.note}`);
  });
  const notes = line.all.filter(id => G.nodes[id].note).length;
  out.push('', `${notes ? `${notes} ${notes === 1 ? 'nota' : 'note'} · ` : ''}poke-report · anotherpeoplehere.github.io/poke-sim`);
  return out.join('\n');
}
function exportSheet() {
  openSheet(`<div class="sh"><b>Esporta il registro</b><small>la linea che stai guardando, turno per turno, con le note</small></div>
    <div class="acts"><button type="button" class="btn p" data-do="logCopy">Copia il testo</button><button type="button" class="btn" data-do="logTxt">Scarica (.txt)</button>
    <button type="button" class="btn full" data-do="logPrint">Stampa o salva in PDF</button></div>
    <p class="calc">Il testo si incolla dove vuoi (WhatsApp, note, email). Per riaprire la partita nel simulatore usa invece “Salva la partita” dal menu ⋯.</p>
    <pre class="logpre">${esc(logText())}</pre>`, 'export');
}
/* the report of the game to print or save as PDF: who played what, the result, the numbers, the race of the prizes turn by
   turn, the key moments (knock outs and notes), then the whole log turn by turn in the colours of the players */
function gameReport() {
  const line = G.line(), ids = line.all, end = G.stateAt(ids[ids.length - 1]);
  const ini = ids.map(id => G.stateAt(id)).find(x => x.phase === 'play');
  const abs = u => { try { return new URL(u, location.href).href; } catch (e) { return u; } };
  const players = [0, 1].map(p => { const cards = (G.setup.decks || [])[p] || [];
    const spr = cards.length ? deckSprites(cards).map(c => spriteUrl(c)).filter(Boolean).map(abs) : [];
    return { name: nameOf(p), deck: meta.decks[p] || '', spr, taken: 6 - end.players[p].prizes.length, kos: 0 }; });
  const turns = [], keys = [], race = []; let cur = null, nNotes = 0;
  ids.forEach((id, k) => {
    if (!k) return;
    const n = G.nodes[id], before = G.stateAt(n.parent), after = G.stateAt(id);
    const key = before.phase === 'play' ? `t${before.turn}` : 'setup';
    if (!cur || cur.key !== key) { cur = { key, turn: before.phase === 'play' ? before.turn : 0, p: before.phase === 'play' ? before.current : null, rows: [] }; turns.push(cur); }
    const ko = n.log.filter(l => / va KO/.test(l));
    ko.forEach(l => { const who = players.findIndex(pl => l.includes(` di ${pl.name} va KO`)); if (who >= 0) players[1 - who].kos++; keys.push({ kind: 'ko', turn: cur.turn, p: who >= 0 ? 1 - who : cur.p, text: say(l) }); });
    if (n.note) { nNotes++; keys.push({ kind: 'note', turn: cur.turn, p: cur.p, text: n.note, move: say(moveLog(n)[0]) }); }
    cur.rows.push({ k, lines: moveLog(n).map(say), ko: ko.length > 0, prize: n.log.some(l => /prende \d+ prem/.test(l)), note: n.note || '', branch: G.children(n.parent).length > 1 });
    if (after.phase === 'play' || after.phase === 'over') { const last = race[race.length - 1], t = after.phase === 'over' ? (last ? last.t : 1) : after.turn;
      const pt = { t, a: 6 - after.players[0].prizes.length, b: 6 - after.players[1].prizes.length };
      if (last && last.t === pt.t) Object.assign(last, pt); else race.push(pt); }
  });
  const result = end.phase === 'over' ? (end.winner == null ? { text: 'Pareggio', why: end.reason, p: null } : { text: winText(end.players[end.winner].name), why: overWhy(end), p: end.winner })
    : { text: 'Partita in corso', why: `${one(ids.length - 1 + ' mosse')} finora`, p: null };
  return { players, result, first: ini ? ini.first : null, turns, keys, race, nNotes, nTurns: end.turn || 0, moves: ids.length - 1 };
}
// the race of the prizes as a small chart: prizes taken by each player at the end of every turn
function raceSvg(race) {
  if (race.length < 2) return '';
  const W = 640, H = 150, L = 28, R = 10, T = 10, B = 24, maxT = race[race.length - 1].t, minT = race[0].t;
  const x = t => L + (W - L - R) * (maxT === minT ? 0 : (t - minT) / (maxT - minT)), y = v => T + (H - T - B) * (1 - v / 6);
  const path = k => race.map((r, i) => `${i ? 'L' : 'M'}${x(r.t).toFixed(1)},${y(r[k]).toFixed(1)}`).join(' ');
  const grid = [0, 2, 4, 6].map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="g"/><text x="${L - 8}" y="${y(v) + 4}" class="ax" text-anchor="end">${v}</text>`).join('');
  const ticks = [...new Set(race.map(r => r.t))].filter((t, i, a) => a.length < 14 || i % 2 === 0).map(t => `<text x="${x(t)}" y="${H - 6}" class="ax" text-anchor="middle">${t}</text>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="race" role="img" aria-label="Premi presi turno per turno">${grid}${ticks}
    <path d="${path('a')}" class="la"/><path d="${path('b')}" class="lb"/></svg>`;
}
function printLog() {
  const r = gameReport(), P = r.players, side = p => p === 0 ? 'a' : p === 1 ? 'b' : 'n';
  const date = new Date().toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
  const who = p => p == null ? '' : `<span class="who ${side(p)}">${esc(P[p].name)}</span>`;
  const deckBox = p => `<div class="deck ${side(p)}"><div class="spr">${P[p].spr.map(u => `<img src="${esc(u)}" alt="">`).join('')}</div>
    <div><small>${meta.bot != null ? (p === meta.bot ? 'Il bot' : 'Il tuo mazzo') : p === 0 ? 'Blu' : 'Rosso'}${r.first === p ? ' · inizia' : ''}</small><b>${esc(P[p].name)}</b><span>${esc(P[p].deck)}</span></div></div>`;
  const stats = [['Turni', r.nTurns], ['Premi presi', `${P[0].taken} – ${P[1].taken}`], ['KO', `${P[0].kos} – ${P[1].kos}`], ['Mosse', r.moves], ['Note', r.nNotes]];
  const keys = r.keys.map(k => k.kind === 'ko' ? `<li class="ko"><span class="t">T${k.turn}</span>${who(k.p)}<span>${esc(k.text)}</span></li>`
    : `<li class="nt"><span class="t">T${k.turn}</span>${who(k.p)}<span><b>✎ ${esc(k.text)}</b><small>${esc(k.move)}</small></span></li>`).join('');
  const turns = r.turns.map(t => `<section class="turn ${side(t.p)}"><h3>${t.turn ? `Turno ${t.turn}` : 'Preparazione'}${t.p != null ? ` · ${esc(P[t.p].name)}` : ''}</h3>
    ${t.rows.map(x => `<div class="row${x.ko ? ' ko' : ''}${x.prize ? ' pz' : ''}"><span class="k">${x.k}</span><div>${x.lines.map((l, i) => `<p${i ? ' class="sub"' : ''}>${esc(l)}</p>`).join('')}
      ${x.branch ? '<p class="br">⑂ da qui è stata provata anche un’altra linea</p>' : ''}${x.note ? `<p class="note">✎ ${esc(x.note)}</p>` : ''}</div></div>`).join('')}</section>`).join('');
  const html = (`<!doctype html><html lang="it"><head><meta charset="utf-8"><title>Partita · ${esc(P.map(p => p.deck).join(' vs '))}</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&family=Outfit:wght@800;900&display=swap" rel="stylesheet"><style>
  :root{--a:#2b7fd4;--b:#d3303f;--red:#dc2a3a;--yel:#ffcb05;--ink:#1b1e28;--mut:#5f6678;--line:#e2e6ee;--soft:#f3f5f9}
  *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  body{margin:0;font:12.5px/1.45 Inter,system-ui,sans-serif;color:var(--ink);background:#fff}
  .wrap{max-width:780px;margin:0 auto;padding:0 18px 28px}
  header{background:var(--red);color:#fff;padding:18px 22px 20px;border-radius:0 0 22px 22px;box-shadow:inset 0 -5px 0 #b51d2c;margin:0 -18px 16px;display:flex;justify-content:space-between;align-items:flex-end;gap:12px}
  header h1{font:900 26px Outfit,sans-serif;margin:0;letter-spacing:-.02em} header small{opacity:.88;font-weight:600}
  .match{display:grid;grid-template-columns:1fr auto 1fr;gap:12px;align-items:center}
  .deck{display:flex;align-items:center;gap:10px;border:2px solid var(--line);border-radius:16px;padding:10px 12px;position:relative;overflow:hidden}
  .deck::before{content:'';position:absolute;left:0;top:0;bottom:0;width:6px;background:var(--c)} .deck.a{--c:var(--a)} .deck.b{--c:var(--b)}
  .deck .spr{display:flex;min-width:56px} .deck .spr img{width:52px;height:52px;object-fit:contain;image-rendering:pixelated} .deck .spr img+img{margin-left:-18px}
  .deck small{display:block;color:var(--c);font-weight:700;font-size:10.5px;text-transform:uppercase;letter-spacing:.08em} .deck b{display:block;font:800 17px Outfit,sans-serif} .deck span{color:var(--mut)}
  .vs{font:900 22px Outfit,sans-serif;color:var(--mut)}
  .result{margin:14px 0 10px;padding:12px 16px;border-radius:14px;background:var(--soft);border:2px solid var(--line);display:flex;align-items:baseline;gap:10px}
  .result b{font:900 20px Outfit,sans-serif} .result.a b{color:var(--a)} .result.b b{color:var(--b)} .result span{color:var(--mut)}
  .stats{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-bottom:14px}
  .stats div{border:2px solid var(--line);border-radius:12px;padding:8px 10px} .stats small{display:block;color:var(--mut);font-size:10.5px;text-transform:uppercase;letter-spacing:.06em;font-weight:700} .stats b{font:900 19px Outfit,sans-serif}
  h2{font:800 12px Inter,sans-serif;text-transform:uppercase;letter-spacing:.08em;color:var(--mut);margin:18px 0 8px;display:flex;align-items:center;gap:8px}
  h2::before{content:'';width:10px;height:10px;border-radius:50%;background:var(--red)}
  .race{width:100%;height:auto;border:2px solid var(--line);border-radius:14px;background:var(--soft)} .race .g{stroke:#d9dee8} .race .ax{font:600 10px Inter,sans-serif;fill:var(--mut)}
  .race .la,.race .lb{fill:none;stroke-width:3;stroke-linejoin:round} .race .la{stroke:var(--a)} .race .lb{stroke:var(--b)}
  .legend{display:flex;gap:14px;color:var(--mut);font-size:11px;margin-top:4px} .legend i{display:inline-block;width:14px;height:3px;border-radius:2px;margin-right:5px;vertical-align:middle}
  ul.keys{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:5px}
  ul.keys li{display:flex;gap:8px;align-items:baseline;padding:6px 10px;border-radius:10px;background:var(--soft)} ul.keys li.nt{background:#fff6d1;border-left:4px solid var(--yel)} ul.keys li.ko{border-left:4px solid var(--b)}
  ul.keys .t{font:800 11px Inter;color:var(--mut);min-width:26px} ul.keys small{display:block;color:var(--mut)}
  .who{font-weight:800} .who.a{color:var(--a)} .who.b{color:var(--b)}
  .turn{border:2px solid var(--line);border-radius:14px;margin:0 0 8px;overflow:hidden;break-inside:avoid;page-break-inside:avoid}
  .turn h3{margin:0;padding:6px 12px;font:800 12px Inter,sans-serif;text-transform:uppercase;letter-spacing:.06em;background:var(--soft);border-bottom:2px solid var(--line)}
  .turn.a h3{background:color-mix(in srgb,var(--a) 12%,#fff);color:#1d5fa3} .turn.b h3{background:color-mix(in srgb,var(--b) 10%,#fff);color:#a4202d}
  .row{display:flex;gap:10px;padding:4px 12px;border-top:1px solid var(--soft)} .row:first-of-type{border-top:0}
  .row .k{color:var(--mut);font:600 10.5px Inter;min-width:24px;padding-top:2px;text-align:right} .row p{margin:0} .row p.sub{color:var(--mut);padding-left:10px}
  .row.ko{background:#fdecee} .row.ko p:not(.sub){font-weight:700} .row.pz p.sub{color:var(--ink)}
  .row p.note{margin:4px 0 2px;padding:5px 9px;background:#fff6d1;border-left:4px solid var(--yel);border-radius:6px;font-weight:600}
  .row p.br{color:var(--mut);font-size:11px}
  footer{margin-top:16px;color:var(--mut);font-size:11px;text-align:center}
  @page{size:A4;margin:12mm} @media print{ header{margin-top:0} }
</style></head><body><div class="wrap">
<header><div><small>Poke Report · Simulatore</small><h1>Resoconto della partita</h1></div><small>${esc(date)}</small></header>
<div class="match">${deckBox(0)}<span class="vs">VS</span>${deckBox(1)}</div>
<div class="result ${side(r.result.p)}"><b>${esc(r.result.text)}</b><span>${esc(r.result.why || '')}</span></div>
<div class="stats">${stats.map(([l, v]) => `<div><small>${l}</small><b>${v}</b></div>`).join('')}</div>
${r.race.length > 1 ? `<h2>La corsa ai premi</h2>${raceSvg(r.race)}<div class="legend"><span><i style="background:var(--a)"></i>${esc(P[0].name)}</span><span><i style="background:var(--b)"></i>${esc(P[1].name)}</span><span>premi presi alla fine di ogni turno</span></div>` : ''}
${keys ? `<h2>Momenti chiave</h2><ul class="keys">${keys}</ul>` : ''}
<h2>Il registro, turno per turno</h2>${turns}
<footer>poke-report · anotherpeoplehere.github.io/poke-sim</footer>
</div></body></html>`);
  const title = `Partita · ${P.map(p => p.deck).join(' vs ')}`;
  // inside the Android app the print service of the phone (also “Save as PDF”): the browser of the app has no print
  const F = nativeFiles();
  if (F) { F.print({ html, name: title }).catch(() => toast('Non riesco ad aprire la stampa', true)); return; }
  const w = open('', '_blank'); if (!w) return toast('Il browser ha bloccato la finestra di stampa', true);
  w.document.write(html.replace('</body>', `<script>addEventListener('load',()=>setTimeout(()=>print(),400))<\/script></body>`));
  w.document.close();
}
/* files inside the Android app (android-app: FilesPlugin in poke-report): the browser of the app cannot download a file,
   the app saves it in Download/Poke Report. Outside the app (or with an app too old for it) the browser downloads it. */
function nativeFiles() { const C = window.Capacitor; return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.Files || null; }
async function saveFile(blob, name) {
  const F = nativeFiles();
  if (F) { try { const data = await new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = ko; r.readAsDataURL(blob); });
      const r = await F.save({ data, name, mime: (blob.type || 'application/octet-stream').split(';')[0] }); toast(r && r.folder ? `Salvato nel telefono: ${r.folder}` : 'Fatto'); }
    catch (e) { toast('Non sono riuscito a salvare il file', true); } return; }
  const u = URL.createObjectURL(blob), x = document.createElement('a'); x.href = u; x.download = name; document.body.appendChild(x); x.click(); x.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
}
/* the notes of the decks (decknotes.js): a note on a move also goes with the deck of the player who made it */
function recordDeckNote(id, text) {
  const n = G.nodes[id]; if (!n || n.parent == null) return;
  const before = G.stateAt(n.parent), p = before.phase === 'play' ? before.current : n.action && n.action.player != null ? n.action.player : null;
  if (p == null) return;
  if (!meta.gid) meta.gid = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  setDeckNote({ id: `${meta.gid}:${id}`, deck: meta.decks[p] || 'Mazzo', vs: meta.decks[1 - p] || '', who: nameOf(p), bot: meta.bot === p,
    turn: before.phase === 'play' ? before.turn : 0, move: say(moveLog(n)[0]), note: String(text || '').trim(), date: new Date().toISOString().slice(0, 10) });
}
const fmtDay = d => { try { return new Date(d + 'T12:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }); } catch (e) { return d; } };
// the notes of one deck, grouped by the deck it played against (the one of this game first)
function deckNotesSheet(name, keepOpen) {
  ui.notesDeck = name;
  const L = notesOf(name), vsNow = G ? meta.decks[1 - meta.decks.indexOf(name)] : null;
  const groups = new Map(); L.forEach(n => { const k = n.vs || 'altro mazzo'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(n); });
  const order = [...groups.keys()].sort((a, b) => (b === vsNow) - (a === vsNow) || groups.get(b).length - groups.get(a).length);
  const other = G && meta.decks.filter(x => x && x !== name)[0];
  const body = L.length ? order.map(vs => `<div class="dn-g"><h4>Contro ${esc(vs)} <small>${groups.get(vs).length}</small>${vs === vsNow ? '<span class="dn-now">questa partita</span>' : ''}</h4>
      ${groups.get(vs).map(n => `<div class="dn"><p>${esc(n.note)}</p><small>${n.turn ? `Turno ${n.turn}` : 'Preparazione'} · ${esc(n.who)}${n.bot ? ' (bot)' : ''}${n.move ? ` · ${esc(n.move)}` : ''} · ${esc(fmtDay(n.date))}</small>
        <button type="button" class="dn-x" data-do="dnDel" data-deck="${esc(name)}" data-id="${esc(n.id)}" aria-label="Elimina la nota">✕</button></div>`).join('')}</div>`).join('')
    : `<p class="calc">Ancora nessuna nota su questo mazzo. Durante una partita tocca “✎ Nota su questa mossa” nel registro: la nota resta qui, con il mazzo di chi ha fatto la mossa.</p>`;
  openSheet(`<div class="sh"><b>Note su ${esc(name)}</b><small>${L.length} ${L.length === 1 ? 'nota' : 'note'} · ${signedIn() ? 'salvate nel tuo account di Poke Report' : 'su questo dispositivo: accedi a Poke Report per ritrovarle ovunque'}</small></div>
    ${other ? `<div class="seg dn-tabs">${meta.decks.filter(Boolean).map(d => `<button type="button" data-do="deckNotes" data-deck="${esc(d)}" aria-pressed="${d === name}">${esc(d)} · ${countOf(d)}</button>`).join('')}</div>` : ''}
    <div class="dn-list">${body}</div>`, 'decknotes');
}
// the settings of the simulator (the gear at the top of the start screen, as the profile of Poke Report): the theme, a problem to
// report, and where the notes of the decks are kept
function settingsSheet() {
  openSheet(`<div class="sh"><b>Impostazioni</b><small>il tema vale anche per Poke Report</small></div>
    <div class="acts">${(ui.mode === 'bot' ? [0] : [0, 1]).map(p => `<button type="button" class="btn full tr-set" data-trainer="${p}"><img src="${trUrl(ui.trainers[p])}" alt=""><span>${p ? 'Allenatore avversario' : 'Il tuo allenatore'}: ${esc(trName(ui.trainers[p]))}</span></button>`).join('')}
    <div class="full theme-row"><span>Tema</span>${themeSeg('wide')}</div>
    <button type="button" class="btn full" data-do="aspetto">Aspetto: tavolo, campo e bustine</button>
    <button type="button" class="btn full" data-do="bug">Segnala un problema</button></div>
    <p class="calc">${signedIn() ? 'Le note dei mazzi sono salvate nel tuo account di Poke Report: le ritrovi su ogni dispositivo.' : 'Le note dei mazzi sono su questo dispositivo: <a href="../poke-report/" class="lk">accedi a Poke Report</a> per ritrovarle ovunque.'}</p>`, 'settings');
}
/* the graphic table (ui/tavolo/): another look for this same table, chosen in “Aspetto”. render() draws as always and then hands
   over to it; without it (the classic table) nothing of it is even loaded */
let tav = null, tavPronto = null;   // the one in use; the one already loaded
async function scegliTavolo() {
  const su = leggi().tavolo === 'grafico';
  if (su && !tav) {
    try {
      const [m] = await Promise.all([import('./tavolo/tavolo.js'), ...['aspetto', 'tavolo'].map(stile)]);
      tav = tavPronto ||= m.creaTavolo({ db, icona: c => energyIcon(c, 15), tuo: isYou }); return true;
    } catch (e) { console.warn('tavolo grafico', e); toast('Non riesco ad aprire il tavolo grafico: uso quello classico', true); return false; }
  }
  if (!su && tav) { tav.via(); tav = null; return true; }
  return false;
}
const fermo = () => tav ? tav.fermo() : Promise.resolve();
// what opens by itself after a move: at once, or when the graphic table has finished showing that move
function poi(f) { if (!tav) return f(); const g = G, at = G.cursor; fermo().then(() => { if (G === g && G.cursor === at) f(); }); }
// the look of the graphic table (ui/tavolo/): place, time of the day, sleeves. Loaded only when it is asked for
const aspettoSheet = () => import('./aspetto.js').then(m => m.apri(openSheet, async () => { if (await scegliTavolo()) { if (G) render(); } else if (tav) tav.vesti(); })).catch(e => { console.warn('aspetto', e); toast('Non riesco ad aprire l’aspetto: controlla la connessione', true); });
function menuSheet() {
  if (R.on) return sharedMenu();
  const s = S(), playing = s.phase === 'play';
  openSheet(`<div class="sh"><b>Partita</b></div><div class="acts">
    <button type="button" class="btn full" data-do="deckNotes" data-deck="${esc(meta.decks[meta.bot === 0 ? 1 : 0] || '')}">✎ Note dei mazzi</button>
    <button type="button" class="btn full" data-do="shareSheet">Condividi con il gruppo</button>
    ${tav ? `<button type="button" class="btn full" data-do="musica">Musica: ${leggi().musica === 'spenta' ? 'spenta' : 'accesa'}</button>` : ''}
    <button type="button" class="btn${playing ? '' : ' full'}" data-do="restart">Nuova partita</button>
    ${playing ? B(isYou(s.players[s.current].name) ? 'Arrenditi' : `Si arrende: ${esc(s.players[s.current].name)}`, { type: 'concede', player: s.current }, 'bad') : ''}</div>
    ${moreBox('menu', 'Altro', 'moneta, aspetto, salva, esporta, tema, segnala', `<div class="acts">
    ${B('Lancia una moneta', { type: 'coin' }, 'full')}
    <button type="button" class="btn full" data-do="aspetto">Aspetto: tavolo, campo e bustine</button>
    <button type="button" class="btn" data-do="export">Salva la partita</button><button type="button" class="btn" data-do="import">Apri una partita</button>
    <button type="button" class="btn full" data-do="logExport">Esporta il registro (testo, PDF)</button>
    <button type="button" class="btn full" data-do="bug">Segnala un problema</button>
    <div class="full theme-row"><span>Tema</span>${themeSeg('wide')}</div></div>
    <p class="calc">La partita si salva da sola su questo dispositivo, registro e note compresi. “Salva la partita” crea un file da riaprire qui (anche su un altro dispositivo); “Esporta il registro” crea un testo da leggere o mandare.</p>`, false)}`, 'menu');
}

/* ---------- partite condivise (ui/shared.js) ---------- */
const cmtsOf = id => R.comments.filter(c => c.node === id);
const cmtCount = id => cmtsOf(id).length;
const shareUrl = id => new URL(`?partita=${id}`, location.href.split(/[?#]/)[0]).href;
// open a shared game: reviewed from its first move along the line the author left, with the bot side played by nobody
async function openShared(id) {
  try {
    const row = await loadShared(id), sv = row.game || {};
    const g = Game.fromJSON(db, sv.game); void g.state;
    R.on = true; R.row = row; R.bot = sv.meta ? sv.meta.bot ?? null : null;
    meta = { ...(sv.meta || { decks: row.decks || ['', ''] }), bot: null };
    // from the first turn (setup and coin flip are before: ◀ goes back to them)
    // a game against the bot is written for who played it (“Tu”): the friends read the name of the author
    R.names = g.setup.names || []; if (!row.mine && R.names.some(isYou)) g.rename(R.names.map(n => isYou(n) ? row.author : n));
    G = g; G.goto(0); const first = G.line().all.find(n => G.stateAt(n).phase === 'play'); if (first != null) G.goto(first);
    reloadComments().then(() => { if (R.on) { render(); if (ui.sheet === 'log') logSheet(); } });
  } catch (err) {
    console.warn('partita condivisa', err); R.on = false; G = null;
    history.replaceState(null, '', location.pathname);
    setTimeout(() => toast(err.message || 'Non riesco ad aprire la partita condivisa', true), 300);
  }
}
async function reloadComments() { if (!R.on) return; try { R.comments = await commentsOf(R.row.id); } catch (err) { toast(err.message, true); } }
function sharedBanner() {
  const r = R.row, n = R.comments.length;
  return `<div class="banner shared"><span>Partita di <b>${esc(r.author)}</b> · ${esc(r.title)}${n ? ` · 💬 ${n}` : ''}</span><button type="button" class="btn small" data-do="menu">Dettagli</button></div>`;
}
function sharedMenu() {
  const r = R.row;
  openSheet(`<div class="sh"><b>${esc(r.title)}</b><small>condivisa da ${esc(r.author)} con il gruppo · ${esc(new Date(r.created_at).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' }))}</small></div>
    ${r.description ? `<p class="shr-desc">${esc(r.description)}</p>` : ''}
    <p class="calc">${esc((r.decks || []).filter(Boolean).join(' contro '))}${r.result ? ` · ${esc(r.result)}` : ''}. Vai avanti e indietro con ◀ ▶ o dal Registro: vedi tutte le carte, le linee provate e le note dell’autore. Su ogni mossa puoi lasciare un commento.</p>
    <div class="acts"><button type="button" class="btn full p" data-do="playHere">Gioca da qui</button>
    <button type="button" class="btn full" data-do="comment">💬 Commenta questa mossa</button>
    <button type="button" class="btn full" data-do="shareLink" data-id="${esc(r.id)}">Copia il link</button>
    <button type="button" class="btn full" data-do="logExport">Esporta il registro (testo, PDF)</button>
    ${r.mine ? '<button type="button" class="btn full bad" data-do="sharedDel">Togli dal gruppo</button>' : ''}
    <button type="button" class="btn full" data-do="sharedExit">Esci</button>
    <div class="full theme-row"><span>Tema</span>${themeSeg('wide')}</div></div>
    <p class="calc">“Gioca da qui” copia la partita sul tuo dispositivo, dalla mossa che stai guardando: l’originale del gruppo non cambia.</p>`, 'menu');
}
function commentSheet(node) {
  const n = G.nodes[node], L = cmtsOf(node), first = say(moveLog(n)[0]) || (node ? '' : 'Inizio della partita');
  openSheet(`<div class="sh"><b>Commenti sulla mossa</b><small>${esc(first)}</small></div>
    ${n.note ? `<p class="note shr-note">✎ <b>${esc(R.row.author)}</b> ${esc(n.note)}</p>` : ''}
    <div class="cmts">${L.length ? L.map(c => `<div class="cm"><p><b>${esc(c.who)}</b> ${esc(c.text)}</p><small>${esc(new Date(c.created_at).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</small>${c.mine ? `<button type="button" class="dn-x" data-do="cmtDel" data-id="${esc(c.id)}" data-node="${node}" aria-label="Elimina il commento">✕</button>` : ''}</div>`).join('') : '<p class="calc">Ancora nessun commento su questa mossa.</p>'}</div>
    <div class="shr"><textarea id="cmtText" maxlength="1000" rows="3" placeholder="Per esempio: qui Boss su Budew chiudeva prima"></textarea>
    <div class="row"><button type="button" class="btn" data-do="log">◀ Registro</button><button type="button" class="btn p" data-do="cmtSend" data-node="${node}">Invia</button></div></div>`, 'comment');
}
async function sendComment(node) {
  const v = ($('#cmtText') || {}).value || ''; if (!v.trim()) return toast('Scrivi qualcosa prima di inviare', true);
  try { await addComment(R.row.id, node, v.trim()); await reloadComments(); render(); commentSheet(node); toast('Commento inviato'); } catch (err) { toast(err.message, true); }
}
// leave the review: the game becomes yours, from the move on screen (the saved game of this device is replaced)
function playHere() {
  let had = null; try { had = JSON.parse(localStorage.getItem(SAVE) || 'null'); } catch (e) { }
  if (had && had.game && !confirm('La partita salvata su questo dispositivo verrà sostituita da questa. Continuare?')) return;
  const at = G.cursor, json = JSON.parse(JSON.stringify(G.toJSON()));
  meta = { ...meta, bot: R.bot }; R.on = false; R.comments = [];
  G = Game.fromJSON(db, json); if (R.names.some(isYou)) G.rename(R.names);   // from here on “Tu” is who plays
  G.goto(at);
  history.replaceState(null, '', location.pathname);
  save(); closeSheet(); render(); toast('La partita è tua: prova un’altra linea da qui');
}
function sharedExit() { R.on = false; R.row = null; R.comments = []; G = null; closeSheet(); history.replaceState(null, '', location.pathname); renderStart(); }
function copyLink(id) { const u = shareUrl(id); (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => toast('Link copiato: funziona per chi è nel tuo gruppo'), () => prompt('Copia il link', u)); }
// share the game of now with the group: a title, a few words, then the whole game (lines and notes too)
async function shareSheet() {
  openSheet(`<div class="sh"><b>Condividi con il gruppo</b><small>controllo il tuo account…</small></div>`, 'share');
  const u = await whoAmI().catch(() => null);
  if (ui.sheet !== 'share') return;
  if (!u || !u.group) return openSheet(`<div class="sh"><b>Condividi con il gruppo</b></div>
    <p class="calc">${!u ? 'Per condividere una partita accedi a Poke Report con la tua email: poi torna qui.' : 'Non sei ancora in un gruppo: in Poke Report apri Gruppo e inserisci il codice dei tuoi amici.'}</p>
    <div class="acts"><a class="btn full p" href="../poke-report/#gruppo">Apri Poke Report</a></div>`, 'share');
  const end = G.stateAt(G.line().all[G.line().all.length - 1]);
  const title = (meta.decks || []).filter(Boolean).join(' contro ') || 'Partita';
  const notes = G.nodes.filter(n => n.note).length;
  const gname = (u.groups.find(g => g.code === u.group) || { name: u.group }).name;
  openSheet(`<div class="sh"><b>Condividi con il gruppo</b><small>${u.groups.length > 1 ? 'scegli il gruppo qui sotto' : 'gruppo ' + esc(gname)}</small></div>
    <div class="shr">${u.groups.length > 1 ? `<label>Gruppo<select id="shrGroup">${u.groups.map(g => `<option value="${esc(g.code)}"${g.code === u.group ? ' selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>` : ''}<label>Titolo<input id="shrTitle" maxlength="120" value="${esc(title)}"></label>
    <label>Due parole per gli amici (facoltativo)<textarea id="shrDesc" maxlength="500" rows="3" placeholder="Per esempio: al turno 4 non so se era meglio Boss o Night Stretcher"></textarea></label></div>
    <p class="calc">La vedono solo i membri ${u.groups.length > 1 ? 'del gruppo scelto' : 'del tuo gruppo'}: tutte le carte (mani e premi compresi), le linee che hai provato e ${notes ? `le tue ${notes === 1 ? 'nota' : notes + ' note'}` : 'le note che scriverai'}. ${end.phase === 'over' ? '' : 'La partita non è finita: si condivide fin qui.'}</p>
    <div class="acts"><button type="button" class="btn full p" data-do="shareGo">Condividi</button></div>`, 'share');
}
async function shareGo(btn) {
  const title = (($('#shrTitle') || {}).value || '').trim(), description = (($('#shrDesc') || {}).value || '').trim();
  if (!title) return toast('Dai un titolo alla partita', true);
  btn.disabled = true; btn.textContent = 'Condivido…';
  const end = G.stateAt(G.line().all[G.line().all.length - 1]);
  const result = end.phase === 'over' ? (end.winner == null ? 'Pareggio' : isYou(end.players[end.winner].name) ? 'Vinta contro il bot' : `Vince ${end.players[end.winner].name}`) : end.phase === 'play' ? `Fino al turno ${end.turn}` : 'Preparazione';
  try {
    const id = await shareGame({ title, description, decks: meta.decks || [], result, notes: G.nodes.filter(n => n.note).length, game: { game: G.toJSON(), meta }, group: ($('#shrGroup') || {}).value });
    openSheet(`<div class="sh"><b>Partita condivisa</b><small>${esc(title)}</small></div>
      <p class="calc">I tuoi amici la trovano in Poke Report → Gruppo → Partite, e possono commentare ogni mossa. Le note e le mosse che aggiungi da ora restano solo qui: per mandarle condividi di nuovo.</p>
      <div class="acts"><button type="button" class="btn full p" data-do="shareLink" data-id="${esc(id)}">Copia il link</button><button type="button" class="btn full" data-close>Fatto</button></div>`, 'share');
  } catch (err) { btn.disabled = false; btn.textContent = 'Condividi'; toast(err.message || 'Non riesco a condividere: riprova', true); }
}

function zoom(c) {
  const z = $('#zoom'); z.innerHTML = `<button type="button" class="x" aria-label="Chiudi">✕</button><img src="${esc(c.imageBig || c.image)}" alt="${esc(c.name)}">`; z.hidden = false;
}

/* ---------- taps ---------- */
function refreshSheet() {
  const k = ui.sheet; if (!k) return;
  if (k === 'log') logSheet(); else if (k.startsWith('slot:')) slotSheet(k.slice(5)); else if (k === 'list' && ui.list) listSheet(ui.list.p, ui.list.zone, ui.list.opts);
}
function doAction(a) {
  const keep = ['damage', 'condition', 'drawCards', 'coin', 'shuffleHandIntoDeck'].includes(a.type) && ['slot', 'effect'].some(x => (ui.sheet || '').startsWith(x));
  const isList = ui.sheet === 'pile' && ui.list && ui.list.zone !== 'prizes';
  const played = a.type === 'playTrainer' ? C(a.card) : null;
  const pl = a.player ?? S().current;
  const ok = act(a, { keepSheet: keep });
  if (!ok) return;
  if (keep) refreshSheet();
  if (isList && a.type !== 'shuffle') listSheet(ui.list.p, ui.list.zone, ui.list.opts);
  if (played && ['Item', 'Supporter'].includes(trainerKind(played)) && !AUTOMATIC.has(played.name)) { ui.handAt = { g: G, turn: S().turn }; poi(() => effectSheet(pl, played)); }
  // “when you play this Pokémon from your hand onto your Bench / to evolve”: open it, with the Ability ready
  const ref = a.type === 'bench' && S().phase === 'play' ? `${pl}:bench:${S().players[pl].bench.length - 1}` : ['evolve', 'rareCandy'].includes(a.type) ? a.target : null;
  if (ref && !S().pending && slotOf(S(), ref)) { const t = top(slotOf(S(), ref));
    const ab = t.abilities.find(x => { const f = ABILITIES[`${t.name}|${x.name}`]; return f && f.trigger && !why({ type: 'ability', target: ref, name: x.name }); });
    if (ab) poi(() => { slotSheet(ref); toast(`Puoi usare ${ab.name}`); }); }
}

document.addEventListener('click', e => {
  const t = e.target;
  if (t.closest('#zoom')) { $('#zoom').hidden = true; return; }
  if (t.closest('.sheet.closing')) return;   // more taps while the sheet slides away: the first one counted
  if (t.id === 'sheetBack') return ui.sheet === 'choice' && !pickNow() ? undefined : dismiss();
  const z = t.closest('[data-zoom]'); if (z) return zoom(db.get(z.dataset.zoom));
  const a = t.closest('[data-a]'); if (a) { const br = t.closest('[data-branch]'); if (!br) return doAction(JSON.parse(a.dataset.a)); }
  const br = t.closest('[data-branch]'); if (br) { e.stopPropagation(); nextBranch(+br.dataset.branch); return afterLog(); }
  const go = t.closest('[data-goto]'); if (go) { G.goto(+go.dataset.goto); save(); return afterLog(); }
  const rt = t.closest('[data-retreat]'); if (rt) return aimRetreat(rt.dataset.retreat);
  if (t.closest('[data-close]')) return dismiss();
  if (t.closest('[data-back-list]') && ui.list) return listSheet(ui.list.p, ui.list.zone, ui.list.opts);
  const pk = t.closest('[data-pick]');
  if (pk) { ui.pick[+pk.dataset.pick] = { kind: pk.dataset.kind, id: pk.dataset.id }; keepDecks(); closeSheet(); return renderStart(); }
  const ss = t.closest('[data-seeside]'); if (ss) return deckView(pickedDeck(+ss.dataset.seeside), +ss.dataset.seeside);
  const sr = t.closest('[data-seerecent]'); if (sr) { const x = kept.recent[+sr.dataset.seerecent]; return deckView(recentDeck(x), ui.side, () => useDeck(ui.side, x)); }
  const tf = t.closest('[data-famous]'); if (tf) return withTop(tf, d => { useDeck(ui.side, d); keepDecks(); closeSheet(); renderStart(); });
  const sf = t.closest('[data-seefamous]'); if (sf) return withTop(sf, d => deckView(d, ui.side, () => useDeck(ui.side, d)));
  const sv = t.closest('[data-see]'); if (sv) { const A = allDecks(), x = { kind: sv.dataset.see, id: sv.dataset.id }; return deckView([...A.mine, ...A.arch, ...A.pre].find(d => d.kind === x.kind && d.id === x.id), ui.side, () => { ui.pick[ui.side] = x; }); }
  const rc = t.closest('[data-recent]'); if (rc) { useDeck(ui.side, kept.recent[+rc.dataset.recent]); keepDecks(); closeSheet(); return renderStart(); }
  const sd = t.closest('[data-side]'); if (sd) { const p = +sd.dataset.side, A = allDecks(); ui.tab = p && A.arch.length ? 'arch' : A.mine.length ? 'pr' : A.arch.length ? 'arch' : 'preset'; return deckSheet(p); }
  const trp = t.closest('[data-trainer]'); if (trp) return trainerSheet(+trp.dataset.trainer);
  const st = t.closest('[data-settr]'); if (st) { const [p, id] = st.dataset.settr.split(':'); ui.trainers[+p] = id; try { localStorage.setItem(TRAINERS_KEY, JSON.stringify(ui.trainers)); } catch (_) { } return settingsSheet(); }
  const tb = t.closest('[data-tab]'); if (tb) { if (ui.tab !== tb.dataset.tab) ui.fade = true; ui.tab = tb.dataset.tab; return deckSheet(ui.side); }
  const up = t.closest('[data-usepaste]'); if (up) { const p = +up.dataset.usepaste, d = parseList(ui.paste[p], db); if (d.cards.length !== 60) return toast(problemsOf(d) || 'Lista non valida', true); ui.pick[p] = { kind: 'paste', id: 'paste' }; keepDecks(); closeSheet(); return renderStart(); }
  const at = t.closest('[data-atk]');
  if (at) {
    const ref = ui.sheet.slice(5), slot = slotOf(S(), ref), from = at.dataset.from || undefined, srcC = from ? top(slotOf(S(), from)) : top(slot), atk = (from ? srcC.attacks : attacksOf(S(), db, slot))[+at.dataset.atk];
    const afx = ATTACKS[`${atk.by || srcC.name}|${atk.name}`] || null;
    let damage;
    if (/[+×x]/.test(atk.damage) && !(afx && (afx.damage || afx.manual))) { const v = prompt(`${atk.name}: quanti danni fa in tutto? (prima di debolezza e resistenza)`, parseInt(atk.damage, 10) || 0); if (v === null) return; damage = +v || 0; }
    const force = at.classList.contains('off');
    if (force && !confirm(`${top(slot).name} non ha le Energie per ${atk.name}. Attaccare comunque (per l’effetto di una carta)?`)) return;
    act({ type: 'attack', name: atk.name, damage, force, from });
    if (atk.text && !afx) toast(`Effetto di ${atk.name} (da fare a mano): ${atk.text}`);
    return;
  }
  if (pickTap(t) || aimTap(t)) return;
  const ref = t.closest('[data-ref]'); if (ref) return slotSheet(ref.dataset.ref);
  const card = t.closest('.hand [data-card]'); if (card) return aimCard(+card.dataset.owner, card.dataset.card);
  const zn = t.closest('[data-zone]'); if (zn) { const [p, zone] = zn.dataset.zone.split(':'); return zoneSheet(+p, zone); }
  if (t.closest('[data-stadium]')) return stadiumSheet();
  const se = t.closest('[data-search]'); if (se) return listSheet(+se.dataset.search, 'deck', { title: 'Cerca nel mazzo' });
  const tp = t.closest('[data-top]'); if (tp) { const [p, n] = tp.dataset.top.split(':').map(Number); return listSheet(p, 'deck', { only: S().players[p].deck.slice(0, n), title: `Le prime ${n} carte del mazzo` }); }
  const ls = t.closest('[data-list]'); if (ls) { const [p, zone] = ls.dataset.list.split(':'); return listSheet(+p, zone); }
  const pc = t.closest('[data-pickcard]'); if (pc && ui.list) return pileCardSheet(ui.list.p, ui.list.zone, pc.dataset.pickcard);
  const sp = t.closest('[data-sp]');
  if (sp && S().pending && S().pending.kind === 'spread') { const v = sp.dataset.sp, r = v.slice(1); if (v[0] === '+') ui.spread.push(r); else ui.spread.splice(ui.spread.indexOf(r), 1); return choiceSheet(); }
  const pkc = t.closest('[data-pk]');
  if (pkc && S().pending && S().pending.type === 'choice') { const q = S().pending, id = pkc.dataset.pk;
    if (ui.picks.has(id)) ui.picks.delete(id); else { if (q.max === 1) ui.picks.clear(); if (ui.picks.size < q.max) ui.picks.add(id); }
    if (q.kind === 'number' || q.kind === 'option') return act({ type: 'choose', picks: [id] });
    if (q.min === 1 && q.max === 1 && ui.picks.size === 1) return act({ type: 'choose', picks: [...ui.picks] });   // a single pick: no need to confirm
    return choiceSheet(); }
  const d = t.closest('[data-do]'); if (!d) return;
  const k = d.dataset.do;
  if (k === 'new') return newGame();
  if (k === 'resume') return resume(true);
  if (k === 'guide') return guide();
  if (k === 'bug') { const had = !!ui.sheet; closeSheet(); return setTimeout(report, had ? 260 : 0); }
  if (k === 'setupNext') { if (!S().players[0].active) return toast('Prima scegli il tuo Pokémon attivo', true); meta.setupSide = 1; save(); closeSheet(); return render(); }
  if (k === 'whoFirst') return firstSheet();
  if (k === 'setupBack') { meta.setupSide = 0; save(); return render(); }
  if (k === 'ready') return act({ type: 'ready' });
  if (k === 'readyBot') { if (!S().players[1 - meta.bot].active) return toast('Prima scegli il tuo Pokémon attivo', true);
    if (!atEnd()) G.toEnd();
    const at = G.cursor; botSetup(); if (!act({ type: 'ready' })) { G.goto(at); save(); render(); } return; }
  if (k === 'aimOff') return aimEnd();
  if (k === 'unspread') { ui.spread.pop(); return pickShow(); }
  if (k === 'pickList') { ui.pickList = { g: G, at: G.cursor }; return S().pending.type === 'promote' ? promoteSheet() : choiceSheet(); }
  if (k === 'aimRead') return handSheet(ui.aim.p, ui.aim.iid);
  if (k === 'replay') { ui.replay = { g: G, r: ui.recap, i: 0 }; return replayGo(0); }
  if (k === 'recapAll') { d.closest('.recap').classList.add('all'); return; }
  if (k === 'recapOff') { ui.recapOff = { g: G, at: G.cursor }; return d.closest('.recap').remove(); }
  if (k === 'replayNext') return replayGo(ui.replay.i + 1);
  if (k === 'replayPrev') return replayGo(ui.replay.i - 1);
  if (k === 'replayEnd') return replayEnd();
  if (replaying()) replayEnd();   // the log, the menu…: back to now first
  if (k === 'viewBack') return viewBack();
  if (k === 'viewUse') { ui.view.use(); keepDecks(); closeSheet(); return renderStart(); }
  if (k === 'surprise') return surprise();
  if (k === 'over') return overSheet();
  if (k === 'rematch') return rematch();
  if (k === 'review') { const first = G.line().all.find(id => G.stateAt(id).phase === 'play'); if (first != null) G.goto(first); save(); closeSheet(); render(); return toast('Vai avanti con ▶, oppure salta a una mossa dal Registro'); }
  if (k === 'level') { ui.level = d.dataset.level; try { localStorage.setItem(LEVEL_KEY, ui.level); } catch (_) { } return renderStart(); }
  if (k === 'mode') { ui.mode = d.dataset.mode; try { localStorage.setItem(MODE, ui.mode); } catch (_) { } return renderStart(); }
  if (k === 'end') return act({ type: 'endTurn' });
  if (k === 'back') { if (ui.sheet === 'choice') closeSheet(); G.back(); if (meta.bot != null) while (G.line().past.length > 1 && botsMove()) G.back(); save(); return afterLog(); }
  if (k === 'fwd') { G.forward(); if (meta.bot != null) while (G.line().future.length && botsMove()) G.forward(); save(); return afterLog(); }
  if (k === 'toEnd') { G.toEnd(); save(); return afterLog(); }
  if (k === 'log') return logSheet();
  if (k === 'menu') return menuSheet();
  if (k === 'deckNotes') return deckNotesSheet(d.dataset.deck);
  if (k === 'dnDel') { if (!confirm('Eliminare questa nota?')) return; removeDeckNote(d.dataset.deck, d.dataset.id); return deckNotesSheet(d.dataset.deck); }
  if (k === 'settings') return settingsSheet();
  if (k === 'aspetto') return aspettoSheet();
  if (k === 'musica') { const x = leggi(); salva({ ...x, musica: x.musica === 'spenta' ? 'bassa' : 'spenta' }); if (tav) tav.vesti(); return menuSheet(); }
  if (k === 'theme') { themeSet(d.dataset.theme); return ui.sheet === 'settings' ? settingsSheet() : G && ui.sheet ? menuSheet() : G ? render() : renderStart(); }
  if (k === 'choose') { const q = S().pending, picks = q && q.kind === 'spread' ? ui.spread : [...(ui.picks || [])]; ui.spread = null; return act({ type: 'choose', picks }); }
  if (k === 'logExport') return exportSheet();
  if (k === 'shareSheet') return shareSheet();
  if (k === 'shareGo') return shareGo(d);
  if (k === 'shareLink') return copyLink(d.dataset.id);
  if (k === 'comment') return commentSheet(G.cursor);
  if (k === 'cmtSend') return sendComment(+d.dataset.node);
  if (k === 'cmtDel') { if (!confirm('Eliminare il tuo commento?')) return; return deleteComment(d.dataset.id).then(() => reloadComments()).then(() => commentSheet(+d.dataset.node)).catch(err => toast(err.message, true)); }
  if (k === 'playHere') return playHere();
  if (k === 'sharedExit') return sharedExit();
  if (k === 'sharedDel') { if (!confirm('Togliere questa partita dal gruppo? Anche i commenti degli amici vanno persi.')) return;
    return deleteShared(R.row.id).then(() => { toast('Partita tolta dal gruppo'); sharedExit(); }).catch(err => toast(err.message, true)); }
  if (k === 'logCopy') { const t = logText(); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('Registro copiato: incollalo dove vuoi'), () => toast('Non riesco a copiare: usa “Scarica”', true)); return; }
  if (k === 'logTxt') return saveFile(new Blob([logText()], { type: 'text/plain;charset=utf-8' }), `registro-${meta.decks.join('-vs-').replace(/[^a-z0-9-]+/gi, '-').toLowerCase()}.txt`);
  if (k === 'logPrint') return printLog();
  if (k === 'note') { const n = G.nodes[G.cursor], v = prompt('Nota su questa mossa (per esempio: “qui era meglio Boss su Budew”)', n.note || ''); if (v === null) return; G.setNote(G.cursor, v); recordDeckNote(G.cursor, v); save(); return afterLog(); }
  if (k === 'restart') { if (G && S().phase !== 'over' && !confirm('Iniziare una nuova partita? Quella attuale resta salvata finché non ne inizi un’altra.')) return; closeSheet(); G = null; setTimeout(() => { if (!G) askInstall(); }, 1200); deckCache = null; return renderStart(); }
  if (k === 'export') return saveFile(new Blob([JSON.stringify({ game: G.toJSON(), meta })], { type: 'application/json' }), `partita-${meta.decks.join('-vs-').replace(/[^a-z0-9-]+/gi, '-').toLowerCase()}.json`);
  if (k === 'import') { const f = document.createElement('input'); f.type = 'file'; f.accept = '.json,application/json'; f.onchange = async () => { try { const sv = JSON.parse(await f.files[0].text()); meta = sv.meta; G = Game.fromJSON(db, sv.game); save(); closeSheet(); render(); toast('Partita aperta'); } catch (err) { toast('Non riesco a leggere questo file', true); } }; f.click(); }
});
// long press on a grey attack = attack anyway (also handled by the confirm on tap)
document.addEventListener('input', e => {
  const p = e.target.closest('[data-paste]'); if (p) ui.paste[+p.dataset.paste] = p.value;
  const ds = e.target.closest('[data-dsearch]'); if (ds) { const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), q = plain(ds.value.trim()); document.querySelectorAll('.dtile').forEach(x => { x.hidden = !!q && !plain(x.dataset.q).includes(q); });
    document.querySelectorAll('.top-t').forEach(x => { const any = !!x.querySelector('.dtile:not([hidden])'); x.hidden = !any; x.open = q ? any : ui.topOpen.has(x.dataset.tour); }); }
  const sc = e.target.closest('[data-scrub]'); if (sc) { const line = G.line(); G.goto(line.all[+sc.value]); save(); if (ui.sheet !== 'log') return render(); render(); clearTimeout(sc._t); sc._t = setTimeout(() => { if (ui.sheet === 'log') logSheet(); }, 250); }
});
// which tournaments are open, to find them again after looking at a list (while you search they all open by themselves)
document.addEventListener('toggle', e => { const x = e.target; if (!x.classList || !x.classList.contains('top-t') || !x.isConnected) return; const q = document.querySelector('#sheet .dsearch');
  if (!q || !q.value.trim()) ui.topOpen[x.open ? 'add' : 'delete'](x.dataset.tour); }, true);
document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; const z = $('#zoom'); if (!z.hidden) z.hidden = true; else if (ui.sheet) dismiss(); else if (aimOn()) aimEnd(); });

/* ---------- start ---------- */
(async () => {
  // the cards of Poke Report (same site, updated every day); the copy in this repository only if that one cannot be read
  let pool = null;
  try { const r = await fetch('../poke-report/data/cards.json'); if (r.ok) pool = await r.json(); } catch (e) { }
  if (!pool) pool = await (await fetch('data/cards.json')).json();
  db = createDb(pool);
  startBotWorker(pool);
  // the notes of the decks from the account (or this device); a change redraws what shows them
  onNotes(() => { if (ui.sheet === 'decknotes' && ui.notesDeck) deckNotesSheet(ui.notesDeck, true); else if (!G) renderStart(); });
  initDeckNotes();
  await scegliTavolo();
  if (location.hash === '#riprendi') resume(false);
  await Promise.all([loadArch(), loadTops()]);
  const A = allDecks();
  ui.pick = [A.mine.length ? { kind: 'pr', id: A.mine[0].id } : A.arch.length ? { kind: 'arch', id: A.arch[0].id } : { kind: 'preset', id: PRESETS[0].id },
    A.arch.length ? { kind: 'arch', id: (A.arch[1] || A.arch[0]).id } : { kind: 'preset', id: PRESETS[1].id }];
  // the decks of last time, if they still exist
  for (const p of [0, 1]) { const first = ui.pick[p]; if (!useDeck(p, kept.pick[p])) ui.pick[p] = first; }
  ui.tab = 'pr'; ui.side = 0;
  try { ui.mode = localStorage.getItem(MODE) === 'two' ? 'two' : 'bot'; } catch (_) { ui.mode = 'bot'; }
  try { ui.level = levelOf(localStorage.getItem(LEVEL_KEY) || 'intermedio')[0]; } catch (_) { ui.level = 'intermedio'; }
  try { const t = JSON.parse(localStorage.getItem(TRAINERS_KEY) || 'null'); ui.trainers = Array.isArray(t) && t.length === 2 ? t : ['ethan', 'blue']; } catch (_) { ui.trainers = ['ethan', 'blue']; }
  fromReport(A);
  const sid = new URLSearchParams(location.search).get('partita');
  if (sid) await openShared(sid);
  render();
  if (location.hash === '#aspetto') { history.replaceState(null, '', location.pathname + location.search); return aspettoSheet(); }   // from the old page of the prototype
  if (G && S().pending && S().pending.type === 'choice') choiceSheet();   // a game saved in the middle of an effect: go on with its choice
  else setTimeout(askInstall, 1200);
})();

/* ---------- the simulator as an app on the phone ----------
   On a phone or tablet, in the browser, it offers to add it to the home screen: it then opens
   full screen, without the bar of the browser. Asked once per device, after the first game played to the end; never inside an app (the simulator itself or Poke Report). */
const INSTALL = 'pokesim.installAsked', PLAYED = 'pokesim.played';
let installEv = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEv = e; if (ui.sheet === 'install') installSheet(); });
addEventListener('appinstalled', () => { installEv = null; try { localStorage.setItem(INSTALL, '1'); } catch (e) { } });
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));
// inside the Android app of Poke Report the simulator is already an app: no “install it” prompt
const standalone = () => !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform()) || matchMedia('(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)').matches || navigator.standalone === true;
const ios = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function askInstall() {
  let asked = false; try { asked = !!localStorage.getItem(INSTALL) || !localStorage.getItem(PLAYED); } catch (e) { return; }
  if (asked || standalone() || !matchMedia('(pointer: coarse)').matches || ui.sheet) return;
  try { localStorage.setItem(INSTALL, '1'); } catch (e) { }
  installSheet();
}
function installSheet() {
  const how = installEv ? '' : ios()
    ? '<p class="inst-how">Su iPhone e iPad: tocca <b>Condividi</b> <span aria-hidden="true">⎙</span> in basso, poi <b>Aggiungi alla schermata Home</b>.</p>'
    : '<p class="inst-how">Apri il menu del browser <b>⋮</b> e scegli <b>Installa app</b> (o <b>Aggiungi a schermata Home</b>).</p>';
  openSheet(`<div class="inst"><img src="ui/icons/icon-192.png" alt="" width="64" height="64">
    <h3>Installa il simulatore sul telefono</h3>
    <p>Lo trovi tra le app e si apre a tutto schermo, senza la barra del browser: le partite sono più comode e fluide.</p>
    <p class="calc">Resta un sito web: niente store e niente da scaricare, si aggiorna da solo e le tue partite restano dove sono.</p>
    ${how}<div class="row">${installEv ? '<button type="button" class="btn p" data-install="go">Installa</button>' : ''}<button type="button" class="btn" data-close>${installEv ? 'Non ora' : 'Ho capito'}</button></div></div>`, 'install');
}
document.addEventListener('click', async e => {
  if (!e.target.closest('[data-install="go"]') || !installEv) return;
  const ev = installEv; installEv = null; closeSheet();
  try { await ev.prompt(); const r = await ev.userChoice; if (r && r.outcome === 'accepted') toast('Fatto: trovi il simulatore tra le app'); } catch (err) { }
});
// the hand and the board depend on the size of the screen (rotating the phone, resizing the window)
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (G) { if (tav) tav.misura(); render(); } }, 150); });
