/**
 * Camelot Wheel utilities for harmonic mixing
 * Converts Spotify key/mode to Camelot notation (1A-12B)
 */

// Mapping from Spotify's key (0-11) and mode (0=minor, 1=major) to Camelot code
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

// Compatible keys for each Camelot code (for harmonic mixing)
// Keys that are adjacent or relative on the Camelot wheel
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
 * Convert Spotify key and mode to Camelot code
 * @param {number} key - Spotify key (0-11)
 * @param {number} mode - Spotify mode (0=minor, 1=major)
 * @returns {string|null} Camelot code (e.g., "7A") or null if invalid
 */
export function getCamelot(key, mode) {
  if (key === null || key === undefined || mode === null || mode === undefined) {
    return null;
  }
  const camelot = SPOTIFY_TO_CAMELOT[`${key}_${mode}`];
  return camelot || null;
}

/**
 * Get compatible Camelot keys for harmonic mixing
 * @param {string} camelotCode - Camelot code (e.g., "7A")
 * @returns {string[]} Array of compatible Camelot codes
 */
export function getCompatibleKeys(camelotCode) {
  return CAMELOT_COMPATIBLE[camelotCode] || [];
}

/**
 * Check if two Camelot codes are compatible for harmonic mixing
 * @param {string} code1 - First Camelot code
 * @param {string} code2 - Second Camelot code
 * @returns {boolean} True if compatible
 */
export function areCompatible(code1, code2) {
  if (!code1 || !code2) return false;
  const compatible = getCompatibleKeys(code1);
  return compatible.includes(code2);
}

/**
 * Get the relative major/minor Camelot code
 * @param {string} camelotCode - Camelot code (e.g., "7A")
 * @returns {string|null} Relative major/minor code or null
 */
export function getRelativeKey(camelotCode) {
  if (!camelotCode || camelotCode.length !== 2) return null;
  const number = camelotCode.slice(0, -1);
  const letter = camelotCode.slice(-1);
  return letter === 'A' ? `${number}B` : `${number}A`;
}

/**
 * Sort tracks by Camelot code for harmonic mixing
 * @param {Array} tracks - Array of track objects with camelot property
 * @returns {Array} Sorted tracks
 */
export function sortByCamelot(tracks) {
  return [...tracks].sort((a, b) => {
    const camelotA = a.camelot || '13A'; // 13A sorts last (no data)
    const camelotB = b.camelot || '13A';
    return camelotA.localeCompare(camelotB);
  });
}

/**
 * Sort tracks by BPM
 * @param {Array} tracks - Array of track objects with bpm property
 * @param {boolean} ascending - Sort order (default: true)
 * @returns {Array} Sorted tracks
 */
export function sortByBPM(tracks, ascending = true) {
  return [...tracks].sort((a, b) => {
    const bpmA = a.bpm || 0;
    const bpmB = b.bpm || 0;
    return (bpmA - bpmB) * (ascending ? 1 : -1);
  });
}

/**
 * Sort tracks by energy
 * @param {Array} tracks - Array of track objects with energy property
 * @param {boolean} ascending - Sort order (default: false - highest first)
 * @returns {Array} Sorted tracks
 */
export function sortByEnergy(tracks, ascending = false) {
  return [...tracks].sort((a, b) => {
    const energyA = a.energy || 0;
    const energyB = b.energy || 0;
    return (energyA - energyB) * (ascending ? 1 : -1);
  });
}

/**
 * Sort tracks for optimal harmonic mixing (Camelot + compatible keys)
 * This tries to find a path through compatible keys
 * @param {Array} tracks - Array of track objects with camelot property
 * @returns {Array} Sorted tracks
 */
export function sortByHarmonicMix(tracks) {
  // Simple version: sort by Camelot, but could be enhanced with graph algorithm
  return sortByCamelot(tracks);
}

// Export the mapping tables for reference
export { SPOTIFY_TO_CAMELOT, CAMELOT_COMPATIBLE };
