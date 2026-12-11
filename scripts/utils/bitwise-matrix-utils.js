/**
 * bitwise-matrix-utils.js
 * Handles bitwise-matrix logic for Mastermind-for-Words allowing repeated letters.
 */

/**
 * Initializes bitwise matrix for word length.
 * Initially, all letters (a-z) are possible at every position.
 * @param {number} wordLength - Length of the target word.
 * @returns {number[]} Array representing possible letters per position.
 */
export function initializeBitwiseMatrix(wordLength) {
    const ALL_LETTERS = (1 << 26) - 1; // 26 bits all set to 1 (letters a-z)
    return Array(wordLength).fill(ALL_LETTERS);
}

/**
 * Exclude letters from a given position.
 * @param {number[]} matrix - The current bitwise matrix.
 * @param {number} position - Index of the position to modify.
 * @param {string[]} lettersToExclude - Array of letters to exclude.
 */
export function excludeLetters(matrix, position, lettersToExclude) {
    lettersToExclude.forEach(letter => {
        const bit = 1 << (letter.charCodeAt(0) - 97);
        matrix[position] &= ~bit;
    });
}

/**
 * Include only specific letters for a given position (filter others out).
 * @param {number[]} matrix - The current bitwise matrix.
 * @param {number} position - Index of the position to modify.
 * @param {string[]} lettersToKeep - Array of letters to keep.
 */
export function keepOnlyLetters(matrix, position, lettersToKeep) {
    let bitsToKeep = 0;
    lettersToKeep.forEach(letter => {
        bitsToKeep |= 1 << (letter.charCodeAt(0) - 97);
    });
    matrix[position] &= bitsToKeep;
}

/**
 * Checks if a word is valid given the current bitwise matrix constraints.
 * @param {number[]} matrix - The current bitwise matrix.
 * @param {string} word - Candidate word to check.
 * @returns {boolean} True if valid, false otherwise.
 */
export function isWordValid(matrix, word) {
    for (let i = 0; i < word.length; i++) {
        const bit = 1 << (word[i].charCodeAt(0) - 97);
        if ((matrix[i] & bit) === 0) return false;
    }
    return true;
}

/**
 * Computes the score (a: correct letters total, b: correct letters in correct positions)
 * between a guessed word and a candidate.
 * Supports repeated letters.
 * 
 * @param {string} guess - The guessed word
 * @param {string} candidate - The candidate word to compare against
 * @returns {{ a: number, b: number }} - Score object
 */
export function computeABScore(guess, candidate) {
    const length = guess.length;
    let a = 0;
    let b = 0;

    const guessCounts = Array(26).fill(0);
    const candidateCounts = Array(26).fill(0);

    for (let i = 0; i < length; i++) {
        const g = guess[i].charCodeAt(0) - 97;
        const c = candidate[i].charCodeAt(0) - 97;
        if (g === c) {
            b++;
        }
        guessCounts[g]++;
        candidateCounts[c]++;
    }

    for (let i = 0; i < 26; i++) {
        a += Math.min(guessCounts[i], candidateCounts[i]);
    }

    return { a, b };
}


/**
 * Checks whether a candidate word is consistent with a previous guess and expected (a, b) score.
 * 
 * @param {string} guess - The guess that was made
 * @param {string} candidate - The word being considered as a valid solution
 * @param {number} expectedA - Expected total correct letters
 * @param {number} expectedB - Expected correct letters in correct positions
 * @returns {boolean} True if candidate matches the scoring behavior
 */
export function isWordConsistentWithScore(guess, candidate, expectedA, expectedB) {
    const { a, b } = computeABScore(guess, candidate);
    return a === expectedA && b === expectedB;
}

/**
 * Filters a list of candidate words by checking that they are consistent
 * with all previous guess-score pairs in history.
 *
 * @param {string[]} candidates - Array of word candidates
 * @param {{ guess: string, a: number, b: number }[]} history - Previous guesses and their scores
 * @returns {string[]} Filtered list of valid words
 */
export function filterWordsByHistory(candidates, history) {
    return candidates.filter(candidate => {
        return history.every(entry =>
            isWordConsistentWithScore(entry.guess, candidate, entry.a, entry.b)
        );
    });
}
