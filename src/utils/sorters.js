/**
 * Track sorting utilities for Curation Studio
 * Provides various sorting strategies for playlist tracks
 */

import { getCamelot, getCompatibleKeys, areCompatible } from './camelot.js';

/**
 * Sort tracks by Camelot code for harmonic mixing
 * @param {Array} tracks - Array of track objects
 * @param {boolean} ascending - Sort order (default: true)
 * @returns {Array} Sorted tracks
 */
export function sortByCamelot(tracks, ascending = true) {
  return [...tracks].sort((a, b) => {
    const camelotA = a.camelot || '13A'; // 13A sorts last (no data)
    const camelotB = b.camelot || '13A';
    const comparison = camelotA.localeCompare(camelotB);
    return ascending ? comparison : -comparison;
  });
}

/**
 * Sort tracks by BPM (tempo)
 * @param {Array} tracks - Array of track objects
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
 * Sort tracks by energy level
 * @param {Array} tracks - Array of track objects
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
 * Sort tracks by position (original order)
 * @param {Array} tracks - Array of track objects
 * @param {boolean} ascending - Sort order (default: true)
 * @returns {Array} Sorted tracks
 */
export function sortByPosition(tracks, ascending = true) {
  return [...tracks].sort((a, b) => {
    const posA = a.position !== undefined ? a.position : 0;
    const posB = b.position !== undefined ? b.position : 0;
    return (posA - posB) * (ascending ? 1 : -1);
  });
}

/**
 * Sort tracks alphabetically by title
 * @param {Array} tracks - Array of track objects
 * @param {boolean} ascending - Sort order (default: true)
 * @returns {Array} Sorted tracks
 */
export function sortByTitle(tracks, ascending = true) {
  return [...tracks].sort((a, b) => {
    const titleA = (a.title || '').toLowerCase();
    const titleB = (b.title || '').toLowerCase();
    return titleA.localeCompare(titleB) * (ascending ? 1 : -1);
  });
}

/**
 * Sort tracks by artist name
 * @param {Array} tracks - Array of track objects
 * @param {boolean} ascending - Sort order (default: true)
 * @returns {Array} Sorted tracks
 */
export function sortByArtist(tracks, ascending = true) {
  return [...tracks].sort((a, b) => {
    const artistA = (a.artist || '').toLowerCase();
    const artistB = (b.artist || '').toLowerCase();
    return artistA.localeCompare(artistB) * (ascending ? 1 : -1);
  });
}

/**
 * Smart harmonic sort: tries to find optimal order for DJ mixing
 * Uses Camelot wheel compatibility and energy progression
 * @param {Array} tracks - Array of track objects
 * @returns {Array} Sorted tracks
 */
export function sortByHarmonicMix(tracks) {
  const sorted = sortByCamelot(tracks);
  
  // For now, just sort by Camelot
  // Could be enhanced with graph algorithm for optimal path
  return sorted;
}

/**
 * Sort tracks by energy then by Camelot within same energy bands
 * Useful for creating energy progression mixes
 * @param {Array} tracks - Array of track objects
 * @param {number} energyBandSize - Size of energy bands (default: 0.1)
 * @returns {Array} Sorted tracks
 */
export function sortByEnergyThenCamelot(tracks, energyBandSize = 0.1) {
  return [...tracks].sort((a, b) => {
    const energyA = a.energy || 0;
    const energyB = b.energy || 0;
    
    // First sort by energy
    if (Math.abs(energyA - energyB) > energyBandSize) {
      return energyA - energyB;
    }
    
    // Within same energy band, sort by Camelot
    const camelotA = a.camelot || '13A';
    const camelotB = b.camelot || '13A';
    return camelotA.localeCompare(camelotB);
  });
}

/**
 * Sort tracks by BPM then by Camelot within same BPM ranges
 * @param {Array} tracks - Array of track objects
 * @param {number} bpmRange - BPM range for grouping (default: 10)
 * @returns {Array} Sorted tracks
 */
export function sortByBPMThenCamelot(tracks, bpmRange = 10) {
  return [...tracks].sort((a, b) => {
    const bpmA = a.bpm || 0;
    const bpmB = b.bpm || 0;
    
    // First sort by BPM
    if (Math.abs(bpmA - bpmB) > bpmRange) {
      return bpmA - bpmB;
    }
    
    // Within same BPM range, sort by Camelot
    const camelotA = a.camelot || '13A';
    const camelotB = b.camelot || '13A';
    return camelotA.localeCompare(camelotB);
  });
}

// Export all sorting functions
export {
  sortByCamelot as camelot,
  sortByBPM as bpm,
  sortByEnergy as energy,
  sortByPosition as position,
  sortByTitle as title,
  sortByArtist as artist,
  sortByHarmonicMix as harmonicMix,
  sortByEnergyThenCamelot as energyThenCamelot,
  sortByBPMThenCamelot as bpmThenCamelot
};
