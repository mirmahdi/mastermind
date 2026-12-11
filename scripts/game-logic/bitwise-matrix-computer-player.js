import { isWordConsistentWithScore } from '../utils/bitwise-matrix-utils.js';
import {
  letterToBit,
  ALL_LETTERS_MASK,
  excludePositionLetters,
  excludeGlobalLetters,
  initLetterBounds,
  updateLetterBounds,
  passesAllConstraints
} from '../utils/constraint‑utils.js';

export class BitwiseMatrixComputerPlayer {

	constructor(wordLength, dictionarySeeds = []) {
		this.wordLength = wordLength;
		this.dictionarySeeds = [...dictionarySeeds];
		this.guessHistory = [];
		this.currentPhase = 'seed';
		this.generatorState = null;
		this.solved = false;
    // ── New constraint state ──
    this.positionMasks = Array(this.wordLength).fill(ALL_LETTERS_MASK);
    this.letterBounds  = initLetterBounds();
	}

  /**
   * Process user feedback for the last guess.
   * @param {string} guess - The guess made by the computer.
   * @param {number} a - Total correct letters.
   * @param {number} b - Correct letters in correct positions.
   */
	 
	processNewScore(guess, a, b) {
		this.guessHistory.push({ guess, a, b });

		// — If the last score is a full match, mark solved and stop
		if (a === this.wordLength && b === this.wordLength) {
			this.solved = true;
			return;
		}

		// — If still seeding, but all letters are now covered, jump to search
		const totalA = this.guessHistory.reduce((sum, e) => sum + e.a, 0);
		if (this.currentPhase === 'seed' && totalA >= this.wordLength) {
			this.currentPhase = 'search';
			// ── All N letters have been seen: restrict every position to these letters only
			let knownMask = 0;
			for (const { guess } of this.guessHistory) {
				for (const ch of guess) {
					knownMask |= letterToBit(ch);
				}
			}
			for (let i = 0; i < this.wordLength; i++) {
				this.positionMasks[i] &= knownMask;
			}
		}
    // ── Pruning only in search phase ──
    if (this.currentPhase === 'search') {
      if (a === 0)            excludeGlobalLetters(this.positionMasks, guess);
      if (b === 0)            excludePositionLetters(this.positionMasks, guess);
      // (we cannot lock exact positions from aggregate B)
    }
    // always tighten overall letter‐count
    updateLetterBounds(this.letterBounds, guess, a);
	}

  /**
   * Returns the next word to guess.
   * For now: just pick the first valid option.
   * @returns {string|null}
   */

	getNextGuess() {

		// If we’ve already cracked it, return the winning guess instantly
		if (this.solved) {
			return this.guessHistory[this.guessHistory.length - 1].guess;
		}

		// --- Phase 1: Use all seed words (from coverage dictionary set) ---
		if (this.currentPhase === 'seed' && this.dictionarySeeds?.length > 0) {
			return this.dictionarySeeds.shift();
		}

		// Switch to search phase after seeds are exhausted
		this.currentPhase = 'search';

		// --- Phase 2: Step through the full solution space lazily (monotonic search) ---
		if (!this.generatorState) {
			// Initialize permutation generator
			const alphabet = 'abcdefghijklmnopqrstuvwxyz'.split('');
			this.generatorState = {
				iterator: this._permutationGenerator(alphabet, this.wordLength),
				checkedCount: 0
			};
		}

		let next;
		while (!(next = this.generatorState.iterator.next()).done) {
			const candidate = next.value;
			this.generatorState.checkedCount++;

      // ── fast mask + bounds check ──
      if (!passesAllConstraints(this.positionMasks, this.letterBounds, candidate)) {
        continue;
      }

			// Check if the candidate is consistent with all prior guesses and scores
			const isValid = this.guessHistory.every(entry =>
				isWordConsistentWithScore(entry.guess, candidate, entry.a, entry.b)
			);

			if (isValid) {
				// Report progress if needed
				if (typeof this.onProgressUpdate === 'function') {
					this.onProgressUpdate({
						currentWord: candidate,
						checkedCount: this.generatorState.checkedCount,
						isSearching: false
					});
				}

				return candidate;
			}
		}

		// No valid candidates left
		if (typeof this.onProgressUpdate === 'function') {
			this.onProgressUpdate({
				currentWord: 'NO MATCH FOUND',
				checkedCount: this.generatorState.checkedCount,
				isSearching: false
			});
		}

		return null;
	}


  /**
   * Get internal state (for debugging or replay).
   */
  getState() {
    return {
      guessHistory: this.guessHistory,
      remainingCandidates: [...this.remainingCandidates]
    };
  }

  /**
   * Restore state (for rollback).
   * @param {{ guessHistory: Array, remainingCandidates: Array }} state 
   */
  setState(state) {
    this.guessHistory = [...(state.guessHistory || [])];
    this.remainingCandidates = [...(state.remainingCandidates || this.allCandidates)];
  }


	*_permutationGenerator(chars, length) {
		const n = chars.length;
		const indices = Array.from({ length: n }, (_, i) => i);
		const cycles = Array.from({ length }, (_, i) => n - i);

		yield indices.slice(0, length).map(i => chars[i]).join('');

		while (n > 0) {
			let i = length - 1;
			while (i >= 0) {
				cycles[i]--;
				if (cycles[i] === 0) {
					const removed = indices.splice(i, 1);
					indices.push(...removed);
					cycles[i] = n - i;
				} else {
					const j = n - cycles[i];
					[indices[i], indices[j]] = [indices[j], indices[i]];
					yield indices.slice(0, length).map(k => chars[k]).join('');
					break;
				}
				i--;
			}
			if (i < 0) return;
		}
	}
}