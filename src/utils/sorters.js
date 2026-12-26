/**
 * Track sorting utilities for Curation Studio.
 * All metadata sorters use strict weak ordering and always place tracks
 * without metadata at the end regardless of sort direction.
 */

import { parseCamelot } from './camelot.js';

export function getValidBpm(track) {
  const v = track?.bpm;
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
}

export function getValidEnergy(track) {
  const v = track?.energy;
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1 ? v : null;
}

function compareCamelotCodes(codeA, codeB, ascending = true) {
  const a = parseCamelot(codeA);
  const b = parseCamelot(codeB);
  if (!a && !b) return 0;
  if (!a) return 1;  // Missing Camelot always sorts last
  if (!b) return -1;

  let diff = a.number - b.number;
  if (diff === 0) {
    diff = a.letter === b.letter ? 0 : a.letter < b.letter ? -1 : 1;
  }
  return ascending ? diff : -diff;
}

function compareNullableNumber(a, b, ascending = true) {
  if (a === null && b === null) return 0;
  if (a === null) return 1;  // Missing numeric values always sort last
  if (b === null) return -1;
  const diff = a - b;
  return ascending ? diff : -diff;
}

/**
 * Sort tracks numerically by Camelot code (1A, 1B, 2A, ..., 12B).
 * Tracks without valid Camelot codes always appear at the end.
 */
export function sortByCamelot(tracks, ascending = true) {
  return [...(tracks || [])].sort((a, b) =>
    compareCamelotCodes(a?.camelot, b?.camelot, ascending)
  );
}

/**
 * Sort tracks by BPM (tempo).
 * Tracks without valid BPM (> 0) always appear at the end.
 */
export function sortByBPM(tracks, ascending = true) {
  return [...(tracks || [])].sort((a, b) =>
    compareNullableNumber(getValidBpm(a), getValidBpm(b), ascending)
  );
}

/**
 * Sort tracks by energy level (0..1, where 0 is valid).
 * Tracks without valid energy always appear at the end.
 */
export function sortByEnergy(tracks, ascending = false) {
  return [...(tracks || [])].sort((a, b) =>
    compareNullableNumber(getValidEnergy(a), getValidEnergy(b), ascending)
  );
}

/**
 * Sort tracks by saved position (original order).
 */
export function sortByPosition(tracks, ascending = true) {
  const indexed = (tracks || []).map((track, idx) => ({
    track,
    pos: typeof track?.position === 'number' && Number.isFinite(track.position) ? track.position : idx
  }));
  indexed.sort((a, b) => (a.pos - b.pos) * (ascending ? 1 : -1));
  return indexed.map(entry => entry.track);
}

/**
 * Sort tracks alphabetically by title.
 */
export function sortByTitle(tracks, ascending = true) {
  return [...(tracks || [])].sort((a, b) => {
    const titleA = (a?.title || '').toLowerCase();
    const titleB = (b?.title || '').toLowerCase();
    return titleA.localeCompare(titleB) * (ascending ? 1 : -1);
  });
}

/**
 * Sort tracks alphabetically by artist name.
 */
export function sortByArtist(tracks, ascending = true) {
  return [...(tracks || [])].sort((a, b) => {
    const artistA = (a?.artist || '').toLowerCase();
    const artistB = (b?.artist || '').toLowerCase();
    return artistA.localeCompare(artistB) * (ascending ? 1 : -1);
  });
}

/**
 * Harmonic mix sort (numeric Camelot ordering).
 */
export function sortByHarmonicMix(tracks, ascending = true) {
  return sortByCamelot(tracks, ascending);
}

/**
 * Sort tracks by deterministic energy bands, then numerically by Camelot within each band.
 */
export function sortByEnergyThenCamelot(tracks, energyBandSize = 0.1, ascending = true) {
  const band = energyBandSize > 0 ? energyBandSize : 0.1;
  return [...(tracks || [])].sort((a, b) => {
    const energyA = getValidEnergy(a);
    const energyB = getValidEnergy(b);
    if (energyA === null && energyB === null) {
      return compareCamelotCodes(a?.camelot, b?.camelot, true);
    }
    if (energyA === null) return 1;
    if (energyB === null) return -1;

    const bucketA = Math.floor(energyA / band);
    const bucketB = Math.floor(energyB / band);
    if (bucketA !== bucketB) {
      return ascending ? bucketA - bucketB : bucketB - bucketA;
    }
    return compareCamelotCodes(a?.camelot, b?.camelot, true);
  });
}

/**
 * Sort tracks by deterministic BPM ranges, then numerically by Camelot within each range.
 */
export function sortByBPMThenCamelot(tracks, bpmRange = 10, ascending = true) {
  const range = bpmRange > 0 ? bpmRange : 10;
  return [...(tracks || [])].sort((a, b) => {
    const bpmA = getValidBpm(a);
    const bpmB = getValidBpm(b);
    if (bpmA === null && bpmB === null) {
      return compareCamelotCodes(a?.camelot, b?.camelot, true);
    }
    if (bpmA === null) return 1;
    if (bpmB === null) return -1;

    const bucketA = Math.floor(bpmA / range);
    const bucketB = Math.floor(bpmB / range);
    if (bucketA !== bucketB) {
      return ascending ? bucketA - bucketB : bucketB - bucketA;
    }
    return compareCamelotCodes(a?.camelot, b?.camelot, true);
  });
}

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
