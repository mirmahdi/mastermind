/**
 * Project: Mastermind for Words
 * File: scripts/game-logic/exact-computer-player.js
 * Description: Exact Mode B solver. It never skips a word that matches every score so far.
 *
 * Guess order:
 *   1. Seed words (baseline) until the letter set is known (or seeds run out).
 *   2. Dictionary words (common tier, then extended tier) that match ALL scores.
 *   3. Once no dictionary word matches: any matching letter arrangement (exact enumeration).
 *
 * How it stays exact:
 *   - Score A depends only on the SET of letters: A = popcount(guessBits & secretBits).
 *     All C(26,N) letter sets are kept as 26-bit masks and filtered after every score.
 *   - Per-position letter masks are updated only with rules that can never remove a possible word.
 *   - Orderings of each surviving letter set are enumerated by backtracking, pruned by those masks
 *     and by the B-score of every earlier guess.
 *   - Every returned word is checked once more against all earlier scores.
 *   - All state is a pure function of the score history (see rebuildFromHistory).
 */

const ALL = (1 << 26) - 1;

function popcount(x) {
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

function binom(n, k) {
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
}

function factorial(n) {
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

function toCodes(word) {
  const c = new Uint8Array(word.length);
  for (let i = 0; i < word.length; i++) c[i] = word.charCodeAt(i) - 97;
  return c;
}

function toMask(codes) {
  let m = 0;
  for (let i = 0; i < codes.length; i++) m |= 1 << codes[i];
  return m;
}

export class ExactComputerPlayer {
  /**
   * @param {number} wordLength
   * @param {string[]} seeds - baseline words, guessed in the given order
   * @param {{common: string[], extended: string[]}|null} wordLists - meaningful words for this length
   */
  constructor(wordLength, seeds = [], wordLists = null) {
    this.wordLength = wordLength;
    this.allSeeds = [...seeds];
    this.onProgressUpdate = null;

    // Dictionary tiers: [{ word, codes, mask }]
    this._tiers = [wordLists?.common ?? [], wordLists?.extended ?? []].map(list =>
      list
        .filter(w => w.length === wordLength)
        .map(w => { const codes = toCodes(w); return { word: w, codes, mask: toMask(codes) }; })
    );

    this._reset();
  }

  // ───────────── public API (same shape as the previous player) ─────────────

  processNewScore(guess, a, b) {
    this._pending = null;
    this._addScore(guess, a, b);
  }

  getNextGuess() {
    if (this.solved) return this.guessHistory[this.guessHistory.length - 1].guess;
    if (this._pending) return this._pending; // same guess until a new score arrives

    // 1. Seed baseline
    if (this.seeds.length > 0 && (!this._sets || this.setCount > 1)) {
      this._pending = this.seeds.shift();
      return this._pending;
    }

    this._checked = 0;
    if (this._sets && this.setCount === 0) return this._noMatch();

    // 2. Meaningful words that match every score
    let word = this._nextDictionary();
    // 3. Any matching arrangement
    if (!word) word = this._nextExact();
    if (!word) return this._noMatch();

    this._pending = word;
    if (typeof this.onProgressUpdate === 'function') {
      this.onProgressUpdate({ currentWord: word, checkedCount: this._checked, isSearching: false });
    }
    return word;
  }

  /** Replace all state by replaying a (possibly edited) history. entries: [{guess, a, b}] */
  rebuildFromHistory(entries) {
    this._reset();
    const guessed = new Set(entries.map(e => e.guess));
    this.seeds = this.allSeeds.filter(w => !guessed.has(w));
    for (const e of entries) this._addScore(e.guess, e.a, e.b);
  }

  // ───────────── state ─────────────

  _reset() {
    this.guessHistory = [];
    this.solved = false;
    this.seeds = [...this.allSeeds];
    this._pending = null;
    this._sets = null;        // Uint32Array of letter-set masks still possible (ascending)
    this.setCount = binom(26, this.wordLength);
    this.masks = new Uint32Array(this.wordLength).fill(ALL);
    this.U = ALL;             // letters in at least one surviving set
    this.R = 0;               // letters in every surviving set
    this._pointer = null;     // last exact candidate returned: { S, perm }
    this._dictIdx = [0, 0];
    this._checked = 0;
    this._gcodes = []; this._gmasks = []; this._avals = []; this._bvals = [];
    this.gateRejects = 0;     // should stay 0; counts words the final check had to reject
  }

  _addScore(guess, a, b) {
    const N = this.wordLength;
    const codes = toCodes(guess);
    const gm = toMask(codes);
    this.guessHistory.push({ guess, a, b });
    this._gcodes.push(codes); this._gmasks.push(gm); this._avals.push(a); this._bvals.push(b);

    if (a === N && b === N) { this.solved = true; return; }

    this._ensureSets();
    const sets = this._sets;
    let k = 0;
    for (let i = 0; i < this.setCount; i++) {
      if (popcount(sets[i] & gm) === a) sets[k++] = sets[i];
    }
    this.setCount = k;
    this._deriveMasks();
  }

  _ensureSets() {
    if (this._sets) return;
    const N = this.wordLength;
    const total = binom(26, N);
    const sets = new Uint32Array(total);
    let c = (1 << N) - 1;
    for (let i = 0; i < total; i++) {
      sets[i] = c;
      const t = c & -c;
      const r = c + t;
      c = (((r ^ c) >>> 2) / t) | r;
    }
    this._sets = sets;
    this.setCount = total;
  }

  /** Rebuild position masks from the surviving letter sets and the history. Sound rules only. */
  _deriveMasks() {
    const N = this.wordLength;
    const m = this.masks;
    m.fill(ALL);
    this._dead = false;

    const sets = this._sets;
    const n = this.setCount;
    if (n === 0) { m.fill(0); this._dead = true; this.U = 0; this.R = 0; return; }

    let U = 0, R = ALL;
    for (let i = 0; i < n; i++) { U |= sets[i]; R &= sets[i]; }
    this.U = U; this.R = R;
    for (let i = 0; i < N; i++) m[i] &= U;

    // B = 0: a guessed letter is not at its own position
    for (let k = 0; k < this._gcodes.length; k++) {
      if (this._bvals[k] !== 0) continue;
      const g = this._gcodes[k];
      for (let i = 0; i < N; i++) m[i] &= ~(1 << g[i]);
    }

    let changed = true;
    while (changed && !this._dead) {
      changed = false;

      // a position with one letter left removes that letter from the other positions
      for (let i = 0; i < N; i++) {
        if (m[i] === 0) { this._dead = true; break; }
        if ((m[i] & (m[i] - 1)) === 0) {
          for (let j = 0; j < N; j++) {
            if (j !== i && (m[j] & m[i])) { m[j] &= ~m[i]; changed = true; }
          }
        }
      }
      if (this._dead) break;

      // a letter present in every surviving set must be placeable; if only one position allows it, lock it
      for (let l = 0; l < 26 && !this._dead; l++) {
        const bit = 1 << l;
        if (!(R & bit)) continue;
        let cnt = 0, pos = -1;
        for (let i = 0; i < N; i++) if (m[i] & bit) { cnt++; pos = i; }
        if (cnt === 0) this._dead = true;
        else if (cnt === 1 && m[pos] !== bit) { m[pos] = bit; changed = true; }
      }
      if (this._dead) break;

      // B-score bounds per guess: exactly b positions match
      for (let k = 0; k < this._gcodes.length && !this._dead; k++) {
        const g = this._gcodes[k], b = this._bvals[k];
        let possible = 0, forced = 0;
        for (let i = 0; i < N; i++) {
          const bit = 1 << g[i];
          if (m[i] & bit) { possible++; if (m[i] === bit) forced++; }
        }
        if (possible < b || forced > b) { this._dead = true; break; }
        if (possible === b) {
          for (let i = 0; i < N; i++) {
            const bit = 1 << g[i];
            if ((m[i] & bit) && m[i] !== bit) { m[i] = bit; changed = true; }
          }
        } else if (forced === b) {
          for (let i = 0; i < N; i++) {
            const bit = 1 << g[i];
            if ((m[i] & bit) && m[i] !== bit) { m[i] &= ~bit; changed = true; }
          }
        }
      }
    }
    if (this._dead) m.fill(0);
  }

  // ───────────── consistency ─────────────

  _isConsistent(codes, mask) {
    const N = this.wordLength;
    for (let k = 0; k < this._gcodes.length; k++) {
      if (popcount(mask & this._gmasks[k]) !== this._avals[k]) return false;
      const g = this._gcodes[k];
      let b = 0;
      for (let i = 0; i < N; i++) if (g[i] === codes[i]) b++;
      if (b !== this._bvals[k]) return false;
    }
    return true;
  }

  // ───────────── guess sources ─────────────

  _noMatch() {
    if (typeof this.onProgressUpdate === 'function') {
      this.onProgressUpdate({ currentWord: 'NO MATCH FOUND', checkedCount: this._checked, isSearching: false });
    }
    return null;
  }

  _nextDictionary() {
    for (let t = 0; t < 2; t++) {
      const list = this._tiers[t];
      while (this._dictIdx[t] < list.length) {
        const e = list[this._dictIdx[t]++];
        this._checked++;
        if (this._isConsistent(e.codes, e.mask)) return e.word;
      }
    }
    return null;
  }

  /** Next matching arrangement after the last one returned (order: letter set ascending, then alphabetical). */
  _nextExact() {
    const sets = this._sets ?? (this._ensureSets(), this._sets);
    const n = this.setCount;
    let idx = 0, prev = null;
    if (this._pointer) {
      let lo = 0, hi = n;
      while (lo < hi) { const mid = (lo + hi) >>> 1; if (sets[mid] < this._pointer.S) lo = mid + 1; else hi = mid; }
      idx = lo;
      if (idx < n && sets[idx] === this._pointer.S) prev = this._pointer.perm;
    }

    let found = null;
    for (; idx < n && !found; idx++) {
      const S = sets[idx];
      this._enumSet(S, prev, perm => {
        this._checked++;
        const codes = Uint8Array.from(perm);
        if (!this._isConsistent(codes, S)) { this.gateRejects++; return false; }
        this._pointer = { S, perm: codes };
        found = String.fromCharCode(...codes.map(c => 97 + c));
        return true;
      });
      prev = null;
    }
    if (!found) this._pointer = { S: 0x7fffffff, perm: null }; // exhausted
    return found;
  }

  /**
   * Enumerate orderings of letter set S in alphabetical order, pruned by position masks and B-scores.
   * If prev is given, only orderings strictly after prev. onLeaf(perm) returns true to stop.
   */
  _enumSet(S, prev, onLeaf) {
    const N = this.wordLength, K = this._gcodes.length;
    const allow = new Array(N), suf = new Array(N + 1).fill(0);
    for (let i = 0; i < N; i++) allow[i] = this.masks[i] & S;
    for (let i = N - 1; i >= 0; i--) suf[i] = suf[i + 1] | allow[i];
    if ((S & ~suf[0]) !== 0) return false;

    const gc = this._gcodes, bs = this._bvals;
    const matches = new Int8Array(K), perm = new Array(N);

    const rec = (i, used, tight) => {
      if (i === N) return tight ? false : onLeaf(perm);
      let avail = allow[i] & ~used;
      if (tight && prev[i] > 0) avail &= ~((1 << prev[i]) - 1);
      while (avail) {
        const bit = avail & -avail;
        avail ^= bit;
        const c = 31 - Math.clz32(bit);

        let ok = true;
        for (let k = 0; k < K; k++) {
          if (gc[k][i] === c) matches[k]++;
          if (matches[k] > bs[k] || matches[k] + (N - 1 - i) < bs[k]) ok = false;
        }
        if (ok) {
          const nu = used | bit;
          if ((S & ~nu & ~suf[i + 1]) === 0) {
            perm[i] = c;
            if (rec(i + 1, nu, tight && c === prev[i])) return true;
          }
        }
        for (let k = 0; k < K; k++) if (gc[k][i] === c) matches[k]--;
      }
      return false;
    };
    return rec(0, 0, prev !== null);
  }

  // ───────────── information-theory data (read-only; safe to call any time) ─────────────

  /** Cheap numbers, computed from data already held. */
  getInfoSnapshot() {
    const N = this.wordLength;
    const perms = factorial(N);
    const space = binom(26, N) * perms;
    let setCount = this.setCount, masks = this.masks, U = this.U, R = this.R;
    let bound = space;
    if (this.solved) {
      // the last guess is the word: one letter set, one letter per position
      const won = this._gcodes[this._gcodes.length - 1];
      setCount = 1;
      masks = Uint32Array.from(won, c => 1 << c);
      U = R = toMask(won);
      bound = 1;
    } else if (this._sets) {
      let prod = 1;
      for (let i = 0; i < N; i++) prod *= popcount(masks[i]);
      bound = Math.min(setCount * perms, prod);
    }

    const letters = [];
    for (let l = 0; l < 26; l++) {
      const bit = 1 << l;
      letters.push(!this._sets ? 'maybe' : !(U & bit) ? 'out' : (R & bit) ? 'sure' : 'maybe');
    }

    let ladder = 0;
    if (this._pointer) {
      if (this._pointer.S === 0x7fffffff) ladder = 1;
      else { // colex rank of the pointer's letter set
        let rank = 0, j = 0;
        for (let l = 0; l < 26; l++) if (this._pointer.S & (1 << l)) { j++; rank += binom(l, j); }
        ladder = rank / binom(26, N);
      }
    }

    const dict = this._tiers.map(list => {
      let cnt = 0;
      for (const e of list) if (this._isConsistent(e.codes, e.mask)) cnt++;
      return cnt;
    });

    return {
      round: this.guessHistory.length,
      wordLength: N,
      h0: Math.log2(space),
      setCount,
      candidateBound: bound,
      positionOptions: Array.from(masks, popcount),
      letters,
      ladder,
      dictCommon: dict[0],
      dictExtended: dict[1],
      solved: this.solved
    };
  }

  /** Exact number of matching words, or null if more than maxLeaves would have to be visited. */
  countCandidates(maxLeaves = 200000) {
    if (this.solved) return 1;
    if (this._sets && this.setCount === 0) return 0;
    this._ensureSets();
    let count = 0, over = false;
    for (let i = 0; i < this.setCount && !over; i++) {
      this._enumSet(this._sets[i], null, () => { count++; if (count > maxLeaves) { over = true; return true; } return false; });
    }
    return over ? null : count;
  }

  /** All matching words as code arrays, or null if there are more than limit. */
  enumerateCandidates(limit = 20000) {
    this._ensureSets();
    const out = [];
    let over = false;
    for (let i = 0; i < this.setCount && !over; i++) {
      this._enumSet(this._sets[i], null, perm => { out.push(Uint8Array.from(perm)); if (out.length > limit) { over = true; return true; } return false; });
    }
    return over ? null : out;
  }

  /** Entropy (bits) of the (A,B) score distribution a guess would get over the given candidates. */
  static outcomeEntropy(guess, candidates) {
    if (!candidates || candidates.length === 0) return 0;
    const g = toCodes(guess), gm = toMask(g), N = g.length;
    const counts = new Map();
    for (const c of candidates) {
      let b = 0;
      for (let i = 0; i < N; i++) if (g[i] === c[i]) b++;
      const key = popcount(gm & toMask(c)) * 16 + b;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    let h = 0;
    for (const v of counts.values()) { const p = v / candidates.length; h -= p * Math.log2(p); }
    return h;
  }
}
