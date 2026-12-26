/**
 * Smart sorting algorithms for Curation Studio
 * Combines Camelot wheel compatibility, BPM proximity, and energy flow
 */

import { parseCamelot, getCompatibleKeys } from './camelot.js';
import { getValidBpm, getValidEnergy } from './sorters.js';

/**
 * Calculate harmonic compatibility score (0-1)
 * 1 = same Camelot code (perfect harmonic mix)
 * 0.7 = directly compatible (neighbors on wheel)
 * 0.3 = same mode (A or B)
 * 0 = incompatible
 */
function getHarmonicScore(trackA, trackB) {
  const camelotA = parseCamelot(trackA?.camelot);
  const camelotB = parseCamelot(trackB?.camelot);

  if (!camelotA || !camelotB) return 0;

  if (camelotA.code === camelotB.code) return 1;
  if (getCompatibleKeys(camelotA.code).includes(camelotB.code)) return 0.7;
  if (camelotA.letter === camelotB.letter) return 0.3;
  return 0;
}

/**
 * Calculate BPM proximity score (0-1)
 * Closer BPM = higher score
 */
function getBpmScore(trackA, trackB, bpmTolerance = 10) {
  const bpmA = getValidBpm(trackA);
  const bpmB = getValidBpm(trackB);

  if (bpmA === null || bpmB === null) return 0.5;

  const diff = Math.abs(bpmA - bpmB);
  if (diff <= bpmTolerance) return 1;
  if (diff <= bpmTolerance * 2) return 0.7;
  if (diff <= bpmTolerance * 3) return 0.3;
  return 0;
}

/**
 * Calculate energy flow score (0-1)
 * Ideal: gradual energy changes
 */
function getEnergyScore(trackA, trackB, targetEnergyDiff = 0.1) {
  const energyA = getValidEnergy(trackA);
  const energyB = getValidEnergy(trackB);

  if (energyA === null || energyB === null) return 0.5;

  const diff = Math.abs(energyA - energyB);
  if (diff <= targetEnergyDiff) return 1;
  if (diff <= targetEnergyDiff * 2) return 0.7;
  if (diff <= targetEnergyDiff * 3) return 0.3;
  return 0;
}

/**
 * Strategy 1: Harmonic Mix (DJ-style)
 * Priorité : Compatibilité Camelot > Proximité BPM > Énergie similaire
 */
export function smartSortHarmonicMix(tracks) {
  if (!tracks || tracks.length <= 1) return [...tracks];

  const sorted = [tracks[0]];
  const remaining = [...tracks.slice(1)];

  while (remaining.length > 0) {
    const lastTrack = sorted[sorted.length - 1];
    let bestIndex = 0;
    let bestScore = -1;

    for (let i = 0; i < remaining.length; i++) {
      const candidate = remaining[i];
      const score = (
        getHarmonicScore(lastTrack, candidate) * 0.5 +
        getBpmScore(lastTrack, candidate) * 0.3 +
        getEnergyScore(lastTrack, candidate) * 0.2
      );

      if (score > bestScore) {
        bestScore = score;
        bestIndex = i;
      }
    }

    sorted.push(remaining.splice(bestIndex, 1)[0]);
  }

  return sorted;
}

/**
 * Strategy 2: Energy Wave
 * Crée une montée progressive d'énergie avec BPM cohérent
 */
export function smartSortEnergyWave(tracks, direction = 'ascending') {
  if (!tracks || tracks.length <= 1) return [...tracks];

  const energyBands = {};
  const bandSize = 0.1;

  tracks.forEach(track => {
    const energy = getValidEnergy(track);
    if (energy !== null) {
      const band = Math.floor(energy / bandSize);
      if (!energyBands[band]) energyBands[band] = [];
      energyBands[band].push(track);
    }
  });

  const sortedBands = Object.entries(energyBands)
    .sort(([bandA], [bandB]) => direction === 'ascending' ? Number(bandA) - Number(bandB) : Number(bandB) - Number(bandA));

  const result = [];
  for (const [, bandTracks] of sortedBands) {
    const sortedBand = [...bandTracks].sort((a, b) => {
      const bpmDiff = (getValidBpm(a) || 0) - (getValidBpm(b) || 0);
      if (bpmDiff !== 0) return bpmDiff;
      return (a.camelot || '').localeCompare(b.camelot || '');
    });
    result.push(...sortedBand);
  }

  tracks.forEach(track => {
    if (getValidEnergy(track) === null && !result.includes(track)) {
      result.push(track);
    }
  });

  return result;
}

/**
 * Strategy 3: Hybrid Flow (Recommandé)
 * Équilibre les 3 critères avec une approche gloutonne optimisée
 */
export function smartSortHybrid(tracks) {
  if (!tracks || tracks.length <= 1) return [...tracks];

  // Start with highest energy track as anchor
  const sorted = [...tracks]
    .filter(t => getValidEnergy(t) !== null)
    .sort((a, b) => (getValidEnergy(b) || 0) - (getValidEnergy(a) || 0))
    .slice(0, 1);

  const remaining = tracks.filter(t => !sorted.includes(t));

  while (remaining.length > 0) {
    const lastTrack = sorted[sorted.length - 1];
    let bestTrack = null;
    let bestScore = -Infinity;

    for (const candidate of remaining) {
      const harmonic = getHarmonicScore(lastTrack, candidate);
      const bpm = getBpmScore(lastTrack, candidate, 15);
      const energy = getEnergyScore(lastTrack, candidate, 0.15);

      const harmonicWeight = sorted.length < tracks.length / 2 ? 0.4 : 0.3;
      const bpmWeight = 0.35;
      const energyWeight = sorted.length < tracks.length / 2 ? 0.25 : 0.35;

      let score = (
        harmonic * harmonicWeight +
        bpm * bpmWeight +
        energy * energyWeight
      );

      if (sorted.length === 0 && getValidEnergy(candidate) !== null) {
        score += 0.5;
      }

      if (score > bestScore) {
        bestScore = score;
        bestTrack = candidate;
      }
    }

    if (bestTrack) {
      sorted.push(bestTrack);
      remaining.splice(remaining.indexOf(bestTrack), 1);
    }
  }

  return sorted;
}

/**
 * Strategy 4: BPM Pyramid
 * Monte et descend en BPM avec compatibilité Camelot
 */
export function smartSortBpmPyramid(tracks) {
  if (!tracks || tracks.length <= 1) return [...tracks];

  const bpmBands = {};
  const bandSize = 10;

  tracks.forEach(track => {
    const bpm = getValidBpm(track);
    if (bpm !== null) {
      const band = Math.floor(bpm / bandSize) * bandSize;
      if (!bpmBands[band]) bpmBands[band] = [];
      bpmBands[band].push(track);
    }
  });

  const sortedBandKeys = Object.keys(bpmBands)
    .map(Number)
    .sort((a, b) => a - b);

  const pyramidOrder = [];
  const middleIndex = Math.floor(sortedBandKeys.length / 2);

  for (let i = 0; i <= middleIndex; i++) {
    pyramidOrder.push(sortedBandKeys[i]);
  }
  for (let i = sortedBandKeys.length - 1; i > middleIndex; i--) {
    pyramidOrder.push(sortedBandKeys[i]);
  }

  const result = [];
  for (const band of pyramidOrder) {
    if (bpmBands[band]) {
      const sortedBand = smartSortHarmonicMix(bpmBands[band]);
      result.push(...sortedBand);
    }
  }

  tracks.forEach(track => {
    if (getValidBpm(track) === null && !result.includes(track)) {
      result.push(track);
    }
  });

  return result;
}

/**
 * Generate data for visualization
 * Returns { bpmData, energyData, camelotData } for chart rendering
 */
export function generateVisualizationData(tracks, width = 400, height = 200) {
  if (!tracks || tracks.length === 0) {
    return { bpmData: [], energyData: [], camelotData: [] };
  }

  const bpmData = [];
  const energyData = [];
  const camelotData = [];

  tracks.forEach((track, index) => {
    const x = (index / (tracks.length - 1)) * width;
    
    // BPM data - only push if valid
    const bpm = getValidBpm(track);
    if (bpm !== null) {
      bpmData.push({
        x,
        y: height - (bpm / 200 * height),
        value: bpm,
        trackId: track.id,
        trackTitle: track.title
      });
    }

    // Energy data - only push if valid
    const energy = getValidEnergy(track);
    if (energy !== null) {
      energyData.push({
        x,
        y: height - (energy * height),
        value: energy,
        trackId: track.id,
        trackTitle: track.title
      });
    }

    // Camelot data - always push for coloring
    const camelot = parseCamelot(track.camelot);
    camelotData.push({
      x,
      camelot: camelot?.code || null,
      trackId: track.id
    });
  });

  return { bpmData, energyData, camelotData };
}

/**
 * Apply smart sort with selected strategy
 */
export function applySmartSort(tracks, strategy = 'hybrid') {
  switch (strategy) {
    case 'harmonic':
      return smartSortHarmonicMix(tracks);
    case 'energy-asc':
      return smartSortEnergyWave(tracks, 'ascending');
    case 'energy-desc':
      return smartSortEnergyWave(tracks, 'descending');
    case 'bpm-pyramid':
      return smartSortBpmPyramid(tracks);
    case 'hybrid':
    default:
      return smartSortHybrid(tracks);
  }
}

/**
 * Generate all smart sort options for UI dropdown
 */
export function getSmartSortOptions() {
  return [
    { id: 'hybrid', name: 'Smart Sort (Hybride)', description: 'Équilibre Camelot + BPM + Énergie', icon: '🎯' },
    { id: 'harmonic', name: 'Mix Harmonique', description: 'Compatibilité Camelot prioritaire', icon: '🎵' },
    { id: 'energy-asc', name: 'Montée d\'Énergie', description: 'Énergie croissante, BPM stable', icon: '⚡' },
    { id: 'energy-desc', name: 'Descente d\'Énergie', description: 'Énergie décroissante, BPM stable', icon: '⚡' },
    { id: 'bpm-pyramid', name: 'Pyramide BPM', description: 'Montée puis descente en BPM', icon: '🔺' }
  ];
}
