/**
 * Smart sorting algorithms for Curation Studio
 * Combines Camelot wheel compatibility, BPM proximity, and energy flow.
 * Tracks without audio metadata are always placed at the end.
 */

import { parseCamelot, getCompatibleKeys } from './camelot.js';
import { getValidBpm, getValidEnergy } from './sorters.js';

function hasAnyAudioMetadata(track) {
  return (
    parseCamelot(track?.camelot) !== null ||
    getValidBpm(track) !== null ||
    getValidEnergy(track) !== null
  );
}

function compareCamelotAsc(trackA, trackB) {
  const a = parseCamelot(trackA?.camelot);
  const b = parseCamelot(trackB?.camelot);
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  if (a.number !== b.number) return a.number - b.number;
  return a.letter === b.letter ? 0 : a.letter < b.letter ? -1 : 1;
}

function compareBpmAsc(trackA, trackB) {
  const a = getValidBpm(trackA);
  const b = getValidBpm(trackB);
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a - b;
}

/**
 * Calculate harmonic compatibility score (0-1)
 * 1 = same Camelot code (perfect harmonic mix)
 * 0.7 = directly compatible (neighbors or relative on wheel)
 * 0.3 = same mode (A or B)
 * 0 = incompatible or missing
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
 * Calculate BPM proximity score (0-1). Missing BPM scores 0 so unanalyzed
 * tracks never outrank analyzed tracks.
 */
function getBpmScore(trackA, trackB, bpmTolerance = 10) {
  const bpmA = getValidBpm(trackA);
  const bpmB = getValidBpm(trackB);

  if (bpmA === null || bpmB === null) return 0;

  const diff = Math.abs(bpmA - bpmB);
  if (diff <= bpmTolerance) return 1;
  if (diff <= bpmTolerance * 2) return 0.7;
  if (diff <= bpmTolerance * 3) return 0.3;
  return 0;
}

/**
 * Calculate energy flow score (0-1). Missing energy scores 0 so unanalyzed
 * tracks never outrank analyzed tracks.
 */
function getEnergyScore(trackA, trackB, targetEnergyDiff = 0.1) {
  const energyA = getValidEnergy(trackA);
  const energyB = getValidEnergy(trackB);

  if (energyA === null || energyB === null) return 0;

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
  if (!Array.isArray(tracks) || tracks.length <= 1) return [...(tracks || [])];

  const withData = tracks.filter(hasAnyAudioMetadata);
  const withoutData = tracks.filter(t => !hasAnyAudioMetadata(t));
  if (withData.length <= 1) return [...withData, ...withoutData];

  // Prefer starting from the first track that has a Camelot key
  const anchorIdx = withData.findIndex(t => parseCamelot(t?.camelot) !== null);
  const startIdx = anchorIdx >= 0 ? anchorIdx : 0;

  const sorted = [withData[startIdx]];
  const remaining = withData.filter((_, idx) => idx !== startIdx);

  while (remaining.length > 0) {
    const lastTrack = sorted[sorted.length - 1];
    let bestIndex = 0;
    let bestScore = -1;

    for (let i = 0; i < remaining.length; i += 1) {
      const candidate = remaining[i];
      const score =
        getHarmonicScore(lastTrack, candidate) * 0.5 +
        getBpmScore(lastTrack, candidate) * 0.3 +
        getEnergyScore(lastTrack, candidate) * 0.2;

      if (score > bestScore) {
        bestScore = score;
        bestIndex = i;
      }
    }

    sorted.push(remaining.splice(bestIndex, 1)[0]);
  }

  return [...sorted, ...withoutData];
}

/**
 * Strategy 2: Energy Wave
 * Crée une montée ou descente progressive d'énergie avec BPM cohérent et Camelot numérique
 */
export function smartSortEnergyWave(tracks, direction = 'ascending') {
  if (!Array.isArray(tracks) || tracks.length <= 1) return [...(tracks || [])];

  const energyBands = new Map();
  const withoutEnergy = [];
  const bandSize = 0.1;

  for (const track of tracks) {
    const energy = getValidEnergy(track);
    if (energy !== null) {
      const band = Math.floor(energy / bandSize);
      if (!energyBands.has(band)) energyBands.set(band, []);
      energyBands.get(band).push(track);
    } else {
      withoutEnergy.push(track);
    }
  }

  const sortedBands = [...energyBands.entries()].sort(([bandA], [bandB]) =>
    direction === 'ascending' ? bandA - bandB : bandB - bandA
  );

  const result = [];
  for (const [, bandTracks] of sortedBands) {
    const sortedBand = [...bandTracks].sort((a, b) => {
      const bpmDiff = compareBpmAsc(a, b);
      if (bpmDiff !== 0) return bpmDiff;
      return compareCamelotAsc(a, b);
    });
    result.push(...sortedBand);
  }

  return [...result, ...withoutEnergy];
}

/**
 * Strategy 3: Hybrid Flow (Recommandé)
 * Équilibre les 3 critères avec une approche gloutonne optimisée
 */
export function smartSortHybrid(tracks) {
  if (!Array.isArray(tracks) || tracks.length <= 1) return [...(tracks || [])];

  const withData = tracks.filter(hasAnyAudioMetadata);
  const withoutData = tracks.filter(t => !hasAnyAudioMetadata(t));
  if (withData.length <= 1) return [...withData, ...withoutData];

  // Anchor on highest energy track (fallback to first analyzed track)
  let anchorIndex = 0;
  let maxEnergy = -1;
  withData.forEach((track, idx) => {
    const energy = getValidEnergy(track);
    if (energy !== null && energy > maxEnergy) {
      maxEnergy = energy;
      anchorIndex = idx;
    }
  });

  const sorted = [withData[anchorIndex]];
  const remaining = withData.filter((_, idx) => idx !== anchorIndex);

  while (remaining.length > 0) {
    const lastTrack = sorted[sorted.length - 1];
    let bestIndex = 0;
    let bestScore = -Infinity;

    const firstHalf = sorted.length < withData.length / 2;
    const harmonicWeight = firstHalf ? 0.4 : 0.3;
    const bpmWeight = 0.35;
    const energyWeight = firstHalf ? 0.25 : 0.35;

    for (let i = 0; i < remaining.length; i += 1) {
      const candidate = remaining[i];
      const score =
        getHarmonicScore(lastTrack, candidate) * harmonicWeight +
        getBpmScore(lastTrack, candidate, 15) * bpmWeight +
        getEnergyScore(lastTrack, candidate, 0.15) * energyWeight;

      if (score > bestScore) {
        bestScore = score;
        bestIndex = i;
      }
    }

    sorted.push(remaining.splice(bestIndex, 1)[0]);
  }

  return [...sorted, ...withoutData];
}

/**
 * Strategy 4: BPM Pyramid
 * Monte jusqu'au pic BPM au centre puis redescend symétriquement, avec compatibilité Camelot
 */
export function smartSortBpmPyramid(tracks) {
  if (!Array.isArray(tracks) || tracks.length <= 1) return [...(tracks || [])];

  const bpmBands = new Map();
  const withoutBpm = [];
  const bandSize = 10;

  for (const track of tracks) {
    const bpm = getValidBpm(track);
    if (bpm !== null) {
      const band = Math.floor(bpm / bandSize) * bandSize;
      if (!bpmBands.has(band)) bpmBands.set(band, []);
      bpmBands.get(band).push(track);
    } else {
      withoutBpm.push(track);
    }
  }

  const sortedBandKeys = [...bpmBands.keys()].sort((a, b) => a - b);

  // Build true symmetric pyramid with the highest BPM band at the center peak:
  // e.g. [90, 100, 110, 120, 130] -> ascending [90, 110, 130], descending [120, 100]
  const ascending = [];
  const descending = [];
  sortedBandKeys.forEach((band, idx) => {
    if (idx % 2 === 0 || idx === sortedBandKeys.length - 1) {
      ascending.push(band);
    } else {
      descending.unshift(band);
    }
  });
  const pyramidOrder = [...ascending, ...descending];

  const result = [];
  for (const band of pyramidOrder) {
    const bandTracks = bpmBands.get(band);
    if (bandTracks) {
      result.push(...smartSortHarmonicMix(bandTracks));
    }
  }

  return [...result, ...withoutBpm];
}

/**
 * Generate data for visualization
 * Returns { bpmData, energyData, camelotData } for chart rendering
 */
export function generateVisualizationData(tracks, width = 400, height = 200) {
  if (!Array.isArray(tracks) || tracks.length === 0) {
    return { bpmData: [], energyData: [], camelotData: [] };
  }

  const bpmData = [];
  const energyData = [];
  const camelotData = [];

  tracks.forEach((track, index) => {
    const x = tracks.length === 1 ? width / 2 : (index / (tracks.length - 1)) * width;

    const bpm = getValidBpm(track);
    if (bpm !== null) {
      bpmData.push({
        x,
        y: height - (Math.min(bpm, 200) / 200) * height,
        value: bpm,
        index,
        trackId: track.id,
        trackTitle: track.title
      });
    }

    const energy = getValidEnergy(track);
    if (energy !== null) {
      energyData.push({
        x,
        y: height - energy * height,
        value: energy,
        index,
        trackId: track.id,
        trackTitle: track.title
      });
    }

    const camelot = parseCamelot(track?.camelot);
    camelotData.push({
      x,
      index,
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
 * Generate all smart sort options for UI selection
 */
export function getSmartSortOptions() {
  return [
    { id: 'hybrid', code: '01', name: 'Hybride', description: 'Équilibre Camelot, BPM et énergie', icon: '01' },
    { id: 'harmonic', code: '02', name: 'Harmonique', description: 'Priorité aux clés Camelot compatibles', icon: '02' },
    { id: 'energy-asc', code: '03', name: 'Montée', description: 'Énergie croissante, tempo cohérent', icon: '03' },
    { id: 'energy-desc', code: '04', name: 'Descente', description: 'Retombée progressive d’énergie', icon: '04' },
    { id: 'bpm-pyramid', code: '05', name: 'Pyramide BPM', description: 'Montée au pic puis redescente', icon: '05' }
  ];
}
