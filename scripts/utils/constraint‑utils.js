/**
 * constraint-utils.js
 * Utility functions for constraint-based pruning in Mastermind-for-Words.
 */

/**
 * Convert a lowercase letter (a-z) to its corresponding bit (0-25).
 * @param {string} letter - Single lowercase letter.
 * @returns {number} Bit mask for the letter.
 */
export function letterToBit(letter) {
  const code = letter.charCodeAt(0);
  if (code < 97 || code > 122) {
    throw new Error(`Invalid letter: ${letter}`);
  }
  return 1 << (code - 97);
}

// 26‑bit “all ones” mask for a–z
export const ALL_LETTERS_MASK = (1 << 26) - 1;

/**
 * Step 1: Positional Exclusion (B = 0)
 * Remove each guessed letter from its exact position mask.
 *
 * @param {number[]} positionMasks  Array of length N, each 26‑bit mask.
 * @param {string}  guess          The guessed word.
 */
export function excludePositionLetters(positionMasks, guess) {
  for (let i = 0; i < guess.length; i++) {
    const bit = letterToBit(guess[i]);
    positionMasks[i] &= ~bit;
  }
}

/**
 * Step 2: Global Exclusion (A = 0)
 * Remove each guessed letter from every position mask.
 *
 * @param {number[]} positionMasks
 * @param {string}   guess
 */
export function excludeGlobalLetters(positionMasks, guess) {
  for (const ch of guess) {
    const bit = letterToBit(ch);
    for (let i = 0; i < positionMasks.length; i++) {
      positionMasks[i] &= ~bit;
    }
  }
}

/**
 * Step 3: Exact‑Locking (B > 0)
 * For each index in bPositions, lock that slot to the single correct letter
 * and clear that letter’s bit from all other slots.
 *
 * @param {number[]}   positionMasks
 * @param {string}     guess
 * @param {number[]}   bPositions   Array of indices where guess[i] was exact.
 */
export function lockPositions(positionMasks, guess, bPositions) {
  for (const i of bPositions) {
    const bit = letterToBit(guess[i]);
    // lock this slot
    positionMasks[i] = bit;
    // remove from all others
    for (let j = 0; j < positionMasks.length; j++) {
      if (j !== i) positionMasks[j] &= ~bit;
    }
  }
}

/**
 * Step 4: Initialize letter‑count bounds for a–z.
 * Each letter has a [min, max] count it can appear in the secret word.
 *
 * @returns {{ [letter: string]: { min: number, max: number } }}
 */
export function initLetterBounds() {
  const bounds = {};
  for (let i = 0; i < 26; i++) {
    const ch = String.fromCharCode(97 + i);
    bounds[ch] = { min: 0, max: Infinity };
  }
  return bounds;
}

/**
 * Step 4: Update letter‑count bounds based on an A‑score.
 *
 * @param {{ [letter: string]: { min: number, max: number } }} bounds
 * @param {string}   guess
 * @param {number}   a     The total correct‑letter count from this guess.
 */
export function updateLetterBounds(bounds, guess, a) {
  // build frequency of guess
  const freq = {};
  for (const ch of guess) freq[ch] = (freq[ch] || 0) + 1;
  // update each letter’s min/max
  for (const ch in freq) {
    const count = freq[ch];
    // if A=0, that letter cannot appear at all
    if (a === 0) {
      bounds[ch].max = 0;
    } else {
      // at least one occurrence if A>0
      bounds[ch].min = Math.max(bounds[ch].min, 1);
      // at most `a` occurrences if guess had more repeats than A
      bounds[ch].max = Math.min(bounds[ch].max, Math.min(count, a));
    }
  }
}

/**
 * Step 5: Combined Mask+Bounds Check
 * Fast‑fail check: candidate must satisfy every position mask AND every letter’s count bounds.
 *
 * @param {number[]}    positionMasks
 * @param {{ [letter: string]: { min: number, max: number } }} bounds
 * @param {string}      candidate      N‑letter candidate word
 * @returns {boolean}
 */
export function passesAllConstraints(positionMasks, bounds, candidate) {
  // per‑position bitmask check
  for (let i = 0; i < candidate.length; i++) {
    const bit = letterToBit(candidate[i]);
    if ((positionMasks[i] & bit) === 0) return false;
  }
  // letter‑count histogram
  const freq = {};
  for (const ch of candidate) freq[ch] = (freq[ch] || 0) + 1;
  // check bounds
  for (const ch in freq) {
    const { min, max } = bounds[ch] || { min:0, max:Infinity };
    if (freq[ch] < min || freq[ch] > max) return false;
  }
  return true;
}

/**
 * Step 6 (Optional): Enforce arc‑consistency on the position masks.
 * Remove any letter bit from mask[i] if that letter cannot appear in any other slot.
 *
 * @param {number[]} positionMasks
 */
export function enforceArcConsistency(positionMasks) {
  const n = positionMasks.length;
  for (let i = 0; i < n; i++) {
    let mask = positionMasks[i];
    // iterate bits in mask
    for (let bit = 1, idx = 0; idx < 26; idx++, bit <<= 1) {
      if ((mask & bit) !== 0) {
        // check if bit appears in any other slot
        let foundElsewhere = false;
        for (let j = 0; j < n; j++) {
          if (j !== i && (positionMasks[j] & bit) !== 0) {
            foundElsewhere = true;
            break;
          }
        }
        if (!foundElsewhere) {
          // prune it here
          positionMasks[i] &= ~bit;
        }
      }
    }
  }
}
