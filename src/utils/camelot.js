/**
 * Camelot Wheel utilities for harmonic mixing
 * Converts Spotify/ReccoBeats pitch class (0-11) and mode (0=minor, 1=major)
 * to Camelot notation (1A-12B).
 */

const SPOTIFY_TO_CAMELOT = {
  '0_0': '5A',  // C minor -> 5A
  '0_1': '8B',  // C major -> 8B
  '1_0': '12A', // C# minor -> 12A
  '1_1': '3B',  // C# major -> 3B
  '2_0': '7A',  // D minor -> 7A
  '2_1': '10B', // D major -> 10B
  '3_0': '2A',  // D# minor -> 2A
  '3_1': '5B',  // D# major -> 5B
  '4_0': '9A',  // E minor -> 9A
  '4_1': '12B', // E major -> 12B
  '5_0': '4A',  // F minor -> 4A
  '5_1': '7B',  // F major -> 7B
  '6_0': '11A', // F# minor -> 11A
  '6_1': '2B',  // F# major -> 2B
  '7_0': '6A',  // G minor -> 6A
  '7_1': '9B',  // G major -> 9B
  '8_0': '1A',  // G# minor -> 1A
  '8_1': '4B',  // G# major -> 4B
  '9_0': '8A',  // A minor -> 8A
  '9_1': '11B', // A major -> 11B
  '10_0': '3A', // A# minor -> 3A
  '10_1': '6B', // A# major -> 6B
  '11_0': '10A',// B minor -> 10A
  '11_1': '1B'  // B major -> 1B
};

// Compatible keys for each Camelot code (adjacent or relative on the wheel)
const CAMELOT_COMPATIBLE = {
  '1A': ['12A', '2A', '1B'],
  '1B': ['12B', '2B', '1A'],
  '2A': ['1A', '3A', '2B'],
  '2B': ['1B', '3B', '2A'],
  '3A': ['2A', '4A', '3B'],
  '3B': ['2B', '4B', '3A'],
  '4A': ['3A', '5A', '4B'],
  '4B': ['3B', '5B', '4A'],
  '5A': ['4A', '6A', '5B'],
  '5B': ['4B', '6B', '5A'],
  '6A': ['5A', '7A', '6B'],
  '6B': ['5B', '7B', '6A'],
  '7A': ['6A', '8A', '7B'],
  '7B': ['6B', '8B', '7A'],
  '8A': ['7A', '9A', '8B'],
  '8B': ['7B', '9B', '8A'],
  '9A': ['8A', '10A', '9B'],
  '9B': ['8B', '10B', '9A'],
  '10A': ['9A', '11A', '10B'],
  '10B': ['9B', '11B', '10A'],
  '11A': ['10A', '12A', '11B'],
  '11B': ['10B', '12B', '11A'],
  '12A': ['11A', '1A', '12B'],
  '12B': ['11B', '1B', '12A']
};

/**
 * Parse and validate a Camelot code (1A..12B).
 * @param {string|null|undefined} camelotCode
 * @returns {{ number: number, letter: 'A'|'B', code: string }|null}
 */
export function parseCamelot(camelotCode) {
  if (typeof camelotCode !== 'string') return null;
  const match = camelotCode.trim().match(/^(\d{1,2})([AB])$/i);
  if (!match) return null;
  const number = Number(match[1]);
  if (!Number.isInteger(number) || number < 1 || number > 12) return null;
  const letter = match[2].toUpperCase();
  return { number, letter, code: `${number}${letter}` };
}

/**
 * Convert pitch class (0-11) and mode (0=minor, 1=major) to Camelot code.
 * @param {number} key
 * @param {number} mode
 * @returns {string|null}
 */
export function getCamelot(key, mode) {
  if (key === null || key === undefined || mode === null || mode === undefined) {
    return null;
  }
  return SPOTIFY_TO_CAMELOT[`${key}_${mode}`] || null;
}

/**
 * Get compatible Camelot keys for harmonic mixing.
 * @param {string} camelotCode
 * @returns {string[]}
 */
export function getCompatibleKeys(camelotCode) {
  const parsed = parseCamelot(camelotCode);
  if (!parsed) return [];
  return CAMELOT_COMPATIBLE[parsed.code] || [];
}

/**
 * Check if two Camelot codes are harmonically compatible (same, adjacent, or relative).
 * @param {string} code1
 * @param {string} code2
 * @returns {boolean}
 */
export function areCompatible(code1, code2) {
  const p1 = parseCamelot(code1);
  const p2 = parseCamelot(code2);
  if (!p1 || !p2) return false;
  if (p1.code === p2.code) return true;
  return getCompatibleKeys(p1.code).includes(p2.code);
}

/**
 * Get the relative major/minor Camelot code (handles both 1A-9B and 10A-12B).
 * @param {string} camelotCode
 * @returns {string|null}
 */
export function getRelativeKey(camelotCode) {
  const parsed = parseCamelot(camelotCode);
  if (!parsed) return null;
  return `${parsed.number}${parsed.letter === 'A' ? 'B' : 'A'}`;
}

export { SPOTIFY_TO_CAMELOT, CAMELOT_COMPATIBLE };
