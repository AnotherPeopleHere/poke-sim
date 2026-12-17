// The notes of the decks. Every note written on a move in the simulator is kept with the deck of the player who made that
// move (a note on a move of the bot Zoroark goes with N's Zoroark), to read again in the next games with that deck.
// Where: in the account of Poke Report (same site, same sign-in), as one hidden row of the table of the decks for each deck
// (id simnotes:<deck>, the notes in its "cards"), the way the site keeps the deck of a live tournament. With no sign-in they
// stay on this device; the notes of the device join the account at the first sign-in.
const LS = 'pokesim.deckNotes';
const PRE = 'simnotes:';
const keyOf = name => String(name || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'mazzo';

let data = read();                 // { key: { name, notes: [{ id, deck, vs, who, turn, move, note, date, edited }] } }
let sb = null, uid = null;
const listeners = [], timers = {};

function read() { try { return JSON.parse(localStorage.getItem(LS) || '{}') || {}; } catch (e) { return {}; } }
function keep() { try { localStorage.setItem(LS, JSON.stringify(data)); } catch (e) { } }
const emit = () => listeners.forEach(f => { try { f(); } catch (e) { } });

export const onNotes = f => listeners.push(f);
export const signedIn = () => !!uid;
// the notes of a deck, the newest first
export function notesOf(name) { const d = data[keyOf(name)]; return d ? [...d.notes].sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id)) : []; }
export const countOf = name => (data[keyOf(name)] || { notes: [] }).notes.length;
// a note written, changed or cleared (an empty note takes it away)
export function setDeckNote(entry) {
  const k = keyOf(entry.deck), d = data[k] || (data[k] = { name: entry.deck, notes: [] }), old = d.notes.find(n => n.id === entry.id);
  d.notes = d.notes.filter(n => n.id !== entry.id);
  if (entry.note) d.notes.push({ ...entry, date: old ? old.date : entry.date, edited: new Date().toISOString() });
  keep(); emit(); push(k);
}
export function removeDeckNote(deck, id) { const k = keyOf(deck), d = data[k]; if (!d) return; d.notes = d.notes.filter(n => n.id !== id); keep(); emit(); push(k); }

// the account: the client of Poke Report (same library, same saved sign-in)
export async function client() {
  if (sb) return sb;
  const C = window.HUB_CONFIG; if (!C || !C.supabaseUrl) return null;
  if (!window.supabase) await new Promise(res => { const s = document.createElement('script'); s.src = '../poke-report/assets/vendor/supabase-2.118.0.js'; s.onload = res; s.onerror = res; document.head.appendChild(s); });
  if (!window.supabase) return null;
  sb = window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey, { auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
  return sb;
}
// at the start: the notes of the account joined with the ones of this device (a note changed in both places: the newest)
export async function initDeckNotes() {
  try {
    const c = await client(); if (!c) return;
    const { data: { session } } = await c.auth.getSession(); if (!session) return;
    uid = session.user.id;
    const { data: rows, error } = await c.from('decks').select('id,name,cards').eq('user_id', uid).like('id', PRE + '%');
    if (error) { uid = null; return; }
    const remote = {}; (rows || []).forEach(r => { remote[r.id.slice(PRE.length)] = { name: r.name, notes: Array.isArray(r.cards) ? r.cards : [] }; });
    const send = new Set();
    for (const [k, d] of Object.entries(data)) { const r = remote[k]; if (!r || d.notes.some(n => { const o = r.notes.find(x => x.id === n.id); return !o || (n.edited || '') > (o.edited || ''); })) send.add(k); }
    for (const [k, r] of Object.entries(remote)) {
      const d = data[k], m = new Map(r.notes.map(n => [n.id, n]));
      if (d) d.notes.forEach(n => { const o = m.get(n.id); if (!o || (n.edited || '') > (o.edited || '')) m.set(n.id, n); });
      data[k] = { name: r.name || (d && d.name) || k, notes: [...m.values()] };
    }
    keep(); emit(); send.forEach(push);
  } catch (e) { console.warn('note dei mazzi: account non raggiungibile', e); }
}
// a deck changed: its row in the account, a moment later (several notes in a row: one write)
function push(k) {
  if (!uid || !sb) return;
  clearTimeout(timers[k]);
  timers[k] = setTimeout(async () => {
    const d = data[k];
    try {
      if (!d || !d.notes.length) await sb.from('decks').delete().eq('user_id', uid).eq('id', PRE + k);
      else await sb.from('decks').upsert({ user_id: uid, id: PRE + k, name: d.name, cards: d.notes, updated_at: new Date().toISOString() });
    } catch (e) { console.warn('note dei mazzi: salvataggio non riuscito', e); }
  }, 600);
}
