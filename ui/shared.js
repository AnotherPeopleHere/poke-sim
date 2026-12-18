// Partite condivise: a game of the simulator shared with the group of Poke Report (same account, same sign-in), to be
// reviewed move by move by the friends, with the notes of the author and comments on the moves. The tables are in
// poke-report/supabase/partite.sql: each game is read only by the members of the group it was shared with.
import { client } from './decknotes.js';

let me = null;   // { id, name, group }
// who is signed in and in which group (null: not signed in)
export async function whoAmI() {
  if (me) return me;
  const c = await client(); if (!c) return null;
  const { data: { session } } = await c.auth.getSession(); if (!session) return null;
  const { data: p } = await c.from('profiles').select('display_name,group_code').eq('id', session.user.id).maybeSingle();
  me = { id: session.user.id, name: (p && p.display_name) || 'Tu', group: (p && p.group_code) || null, groups: [] };
  // the groups of the user (poke-report/supabase/gruppi.sql); before that file only the one of the profile
  const { data: g, error } = await c.from('group_members').select('code,joined_at,groups(name)').eq('user_id', me.id).order('joined_at');
  me.groups = !error && g ? g.map(x => ({ code: x.code, name: (x.groups && x.groups.name) || x.code })) : me.group ? [{ code: me.group, name: me.group }] : [];
  if (!me.groups.some(x => x.code === me.group)) me.group = me.groups.length ? me.groups[0].code : null;
  return me;
}
const fail = (error, what) => { if (error) { console.warn(what, error); throw new Error(error.message || what); } };

// share: the whole saved game ({ game, meta }) with a title; returns the id of the shared game
export async function shareGame({ title, description, decks, result, notes, game, group }) {
  const c = await client(), u = await whoAmI(); if (!c || !u) throw new Error('Accedi a Poke Report per condividere');
  const code = group || u.group; if (!code) throw new Error('Entra in un gruppo da Poke Report per condividere');
  const { data, error } = await c.from('shared_games').insert({ title, description, decks, result, notes, game, group_code: code }).select('id').single();
  fail(error, 'condivisione'); return data.id;
}
// a shared game, with the name of who shared it
export async function loadShared(id) {
  const c = await client(); if (!c) throw new Error('Poke Report non è raggiungibile');
  const { data: { session } } = await c.auth.getSession(); if (!session) throw new Error('Accedi a Poke Report per vedere le partite del gruppo');
  const { data, error } = await c.from('shared_games').select('*').eq('id', id).maybeSingle();
  fail(error, 'partita condivisa');
  if (!data) throw new Error('Questa partita non c’è più, o non è del tuo gruppo');
  const { data: p } = await c.from('profiles').select('display_name').eq('id', data.user_id).maybeSingle();
  return { ...data, author: (p && p.display_name) || 'Un amico', mine: data.user_id === session.user.id };
}
export async function deleteShared(id) { const c = await client(); const { error } = await c.from('shared_games').delete().eq('id', id); fail(error, 'eliminazione'); }
export async function renameShared(id, title, description) { const c = await client(); const { error } = await c.from('shared_games').update({ title, description, updated_at: new Date().toISOString() }).eq('id', id); fail(error, 'modifica'); }

// the comments of a game, the oldest first, with the names of who wrote them
export async function commentsOf(id) {
  const c = await client(); if (!c) return [];
  const { data, error } = await c.from('shared_game_comments').select('id,node,user_id,text,created_at').eq('game_id', id).order('created_at');
  fail(error, 'commenti');
  const ids = [...new Set((data || []).map(x => x.user_id))], names = {};
  if (ids.length) { const { data: ps } = await c.from('profiles').select('id,display_name').in('id', ids); (ps || []).forEach(p => { names[p.id] = p.display_name || 'Amico'; }); }
  const u = await whoAmI();
  return (data || []).map(x => ({ ...x, who: names[x.user_id] || 'Amico', mine: !!u && x.user_id === u.id }));
}
export async function addComment(id, node, text) { const c = await client(); const { error } = await c.from('shared_game_comments').insert({ game_id: id, node, text }); fail(error, 'commento'); }
export async function deleteComment(cid) { const c = await client(); const { error } = await c.from('shared_game_comments').delete().eq('id', cid); fail(error, 'commento'); }
