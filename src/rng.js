// Seeded random numbers: the same seed always gives the same shuffles and coin flips, so a game can be rebuilt
// exactly from its list of actions (the log), and going back and forward in it is just replaying.
// The generator state is a plain number kept inside the game state (state.rng), never in a global.

// mulberry32: small, fast and good enough for shuffling cards
export function next(seed) {
  let t = (seed + 0x6D2B79F5) >>> 0;
  let r = Math.imul(t ^ (t >>> 15), t | 1);
  r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
  return { seed: t, value: ((r ^ (r >>> 14)) >>> 0) / 4294967296 };
}

// a random integer in [0, n), advancing state.rng
export function int(state, n) {
  const { seed, value } = next(state.rng);
  state.rng = seed;
  return Math.floor(value * n);
}

// true = heads
export function coin(state) { return int(state, 2) === 0; }

// Fisher–Yates, in place
export function shuffle(state, arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = int(state, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function seedFrom(text) {
  let h = 2166136261 >>> 0;
  for (const ch of String(text)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h;
}
