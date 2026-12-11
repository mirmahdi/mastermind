import { wordToBits, bitsToWord } from './bitwise-word-utils.js';
import { generateWordBitsDictionary } from './bitwise-word-utils.js';

function testGenerateWordBitsDictionary() {
    const words = ['abc', 'def', 'xyz', 'word', 'jump'];
    const dictionary = generateWordBitsDictionary(words);

    dictionary.forEach(entry => {
        console.log(`Word: ${entry.word} → Bits: ${entry.bits.toString(2).padStart(26, '0')}`);
    });
}

testGenerateWordBitsDictionary();

function testWordToBits() {
    const testCases = ['abc', 'master', 'word', 'guess', 'zebra'];
    testCases.forEach(word => {
        try {
            const bits = wordToBits(word);
            const wordRecovered = bitsToWord(bits);
            console.log(`Word: ${word} → Bits: ${bits.toString(2).padStart(26, '0')} → Recovered Word: ${wordRecovered}`);
        } catch (error) {
            console.error(`Test failed for '${word}':`, error.message);
        }
    });
}

testWordToBits();
