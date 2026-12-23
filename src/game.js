// A game with its history: every action is a node, the game is a tree of them. Going back and forward just moves a
// cursor; doing something new from a past moment starts a new branch ("riprova da qui") and the old line stays,
// so the two can be compared. Each node can carry a note. The whole thing is plain JSON: it can be saved, shared with
// the group and opened again exactly as it was (the shuffles come from the seed, so nothing else is needed).
import { newState, apply, RuleError } from './engine.js';

export class Game {
  // setup: { decks: [[ids], [ids]], names: [..], seed }
  constructor(db, setup, saved) {
    this.db = db;
    this.setup = setup;
    this.nodes = saved ? saved.nodes : [{ id: 0, parent: null, action: null, log: ['Partita creata'], note: '', next: null }];
    this.cursor = saved ? saved.cursor : 0;
    this.cache = new Map([[0, newState(setup)]]);
  }

  // the state at a node, rebuilt from the nearest cached ancestor
  stateAt(id) {
    if (this.cache.has(id)) return this.cache.get(id);
    const path = [];
    let n = id;
    while (!this.cache.has(n)) { path.push(n); n = this.nodes[n].parent; }
    let s = this.cache.get(n);
    for (const k of path.reverse()) { s = apply(s, this.nodes[k].action, this.db).state; this.cache.set(k, s); }
    return s;
  }
  get state() { return this.stateAt(this.cursor); }

  // do an action at the cursor. Throws RuleError (with a message to show) if it breaks a rule.
  do(action) {
    const { state, log } = apply(this.state, action, this.db);
    const parent = this.nodes[this.cursor];
    const id = this.nodes.length;
    this.nodes.push({ id, parent: parent.id, action, log, note: '', next: null });
    parent.next = id;                  // "forward" follows the line you are on (the newest branch from here)
    this.cache.set(id, state);
    this.cursor = id;
    return { state, log, branched: this.children(parent.id).length > 1 };
  }
  // same as do(), but returns the error message instead of throwing
  try(action) {
    try { return { ok: true, ...this.do(action) }; }
    catch (e) { if (e instanceof RuleError) return { ok: false, error: e.message }; throw e; }
  }

  children(id) { return this.nodes.filter(n => n.parent === id).map(n => n.id); }
  back() { const p = this.nodes[this.cursor].parent; if (p != null) this.cursor = p; return this.cursor; }
  forward() { const n = this.nodes[this.cursor].next; if (n != null) this.cursor = n; return this.cursor; }
  goto(id) { if (!this.nodes[id]) throw new Error('mossa inesistente'); this.cursor = id; return id; }
  toStart() { this.cursor = 0; return 0; }
  toEnd() { while (this.nodes[this.cursor].next != null) this.cursor = this.nodes[this.cursor].next; return this.cursor; }

  // the line through the cursor: from the start to the end of the branch you are on (later moves are "future")
  line() {
    const past = [];
    for (let n = this.cursor; n != null; n = this.nodes[n].parent) past.unshift(n);
    const future = [];
    for (let n = this.nodes[this.cursor].next; n != null; n = this.nodes[n].next) future.push(n);
    return { past, future, all: [...past, ...future] };
  }
  // the other lines that start from a node (for "you tried something else here")
  branchesAt(id) { return this.children(id); }

  setNote(id, text) { this.nodes[id].note = String(text || ''); }

  // other names for the players (a shared game: “Tu” is the author, for who watches). The moves are played again, so that
  // the log says the new names; moves, notes and lines do not change.
  rename(names) {
    this.setup = { ...this.setup, names };
    this.cache = new Map([[0, newState(this.setup)]]);
    const kids = new Map(); for (const n of this.nodes) if (n.parent != null) kids.set(n.parent, [...(kids.get(n.parent) || []), n]);
    for (const todo = [0]; todo.length;) {
      const id = todo.pop();
      for (const n of kids.get(id) || []) { const r = apply(this.cache.get(id), n.action, this.db); this.cache.set(n.id, r.state); n.log = r.log; todo.push(n.id); }
    }
  }

  toJSON() { return { v: 1, setup: this.setup, nodes: this.nodes, cursor: this.cursor }; }
  static fromJSON(db, json) { const g = new Game(db, json.setup, json); g.dropped = g.repair(); return g; }

  // a game saved with an older version of the simulator: the rules may have changed since (a card that is automatic
  // now, a fixed rule), so some moves may not be possible any more. Those moves, and everything after them, are left out;
  // the rest of the game is kept as it was. Returns how many moves were left out.
  repair() {
    const bad = new Set();
    for (const n of this.nodes) {
      if (n.parent == null) continue;
      if (bad.has(n.parent)) { bad.add(n.id); continue; }
      try { this.stateAt(n.id); } catch (e) { bad.add(n.id); }
    }
    if (!bad.size) return 0;
    const keep = this.nodes.filter(n => !bad.has(n.id)), id = new Map(keep.map((n, i) => [n.id, i]));
    let c = this.cursor; while (bad.has(c)) c = this.nodes[c].parent;
    const cache = new Map([...this.cache].filter(([k]) => id.has(k)).map(([k, v]) => [id.get(k), v]));
    this.nodes = keep.map(n => ({ ...n, id: id.get(n.id), parent: n.parent == null ? null : id.get(n.parent), next: id.has(n.next) ? id.get(n.next) : null }));
    this.nodes.forEach(n => { if (n.next == null) { const k = this.children(n.id); if (k.length) n.next = k[k.length - 1]; } });
    this.cursor = id.get(c); this.cache = cache;
    return bad.size;
  }
}
