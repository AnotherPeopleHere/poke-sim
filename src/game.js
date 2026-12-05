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

  toJSON() { return { v: 1, setup: this.setup, nodes: this.nodes, cursor: this.cursor }; }
  static fromJSON(db, json) { return new Game(db, json.setup, json); }
}
