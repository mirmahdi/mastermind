/**
 * bitwise-word-utils.js
 * Utility functions to handle word-to-binary transformations for optimized bitwise operations.
 */

/**
 * Converts a word into a 26-bit binary representation.
 * Each bit corresponds to a letter (a-z). Only words with unique letters are supported.
 * 
 * Example: 
 *  'abc' → 0b00000000000000000000000111
 *
 * @param {string} word - Lowercase word (letters a-z only, unique letters).
 * @returns {number} A 26-bit integer representing the word.
 */
export function wordToBits(word) {
    let bits = 0;

    for (const char of word) {
        const charCode = char.charCodeAt(0);
        
        // Ensure valid character a-z
        if (charCode < 97 || charCode > 122) {
            throw new Error(`Invalid character '${char}' in word '${word}'. Must be lowercase a-z.`);
        }

        const bitPosition = charCode - 97;
        const letterBit = 1 << bitPosition;

        // Ensure unique letters (no repeating letters allowed)
        if ((bits & letterBit) !== 0) {
            throw new Error(`Duplicate character '${char}' detected in word '${word}'.`);
        }

        bits |= letterBit;
    }

    return bits;
}

/**
 * Converts the 26-bit integer representation back to a word (sorted alphabetically).
 *
 * @param {number} bits - 26-bit integer representation of a word.
 * @returns {string} Word represented by the bits.
 */
export function bitsToWord(bits) {
    if (typeof bits !== 'number' || bits < 0 || bits >= (1 << 26)) {
        throw new Error(`Invalid bits input: ${bits}`);
    }

    let word = '';
    for (let i = 0; i < 26; i++) {
        if ((bits & (1 << i)) !== 0) {
            word += String.fromCharCode(97 + i);
        }
    }
    return word;
}

/**
 * Converts an array of words into an array of objects containing the original word and its binary bits.
 *
 * @param {string[]} words - Array of lowercase words (letters a-z, unique letters).
 * @returns {{word: string, bits: number}[]} Array of objects with word and its bitwise representation.
 */
export function generateWordBitsDictionary(words) {
    return words.map(word => ({
        word,
        bits: wordToBits(word)
    }));
}

/**
 * Converts a word into an array representing letter frequencies.
 * Flexible representation allowing repeated letters.
 *
 * Example:
 *  'guess' → { g:1, u:1, e:1, s:2 }
 *
 * @param {string} word - Lowercase word (letters a-z).
 * @returns {object} Letter-frequency mapping.
 */
export function wordToFrequency(word) {
    const frequency = {};
    for (const char of word) {
        if (char < 'a' || char > 'z') {
            throw new Error(`Invalid character '${char}' detected in word '${word}'.`);
        }
        frequency[char] = (frequency[char] || 0) + 1;
    }
    return frequency;
}
