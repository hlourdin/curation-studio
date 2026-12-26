/**
 * Visualization utilities for Smart Sort
 * Renders BPM and Energy curves as SVG harmonized with Lookbook tokens
 * and the 12-color Camelot wheel palette.
 */

import { getValidBpm, getValidEnergy } from './sorters.js';
import { parseCamelot } from './camelot.js';

/**
 * 12-color Camelot wheel print-ink palette (aligned with src/style.css badges)
 */
export const CAMELOT_WHEEL_COLORS = {
  1: '#0F5C5C',
  2: '#0F614A',
  3: '#1D6429',
  4: '#4C5E0B',
  5: '#7D4D00',
  6: '#9A3B08',
  7: '#A82414',
  8: '#A31B45',
  9: '#862078',
  10: '#5C2D91',
  11: '#2C409A',
  12: '#0F548C'
};

const DEFAULT_COLOR = '#6b6b64';

function buildSmoothPath(coords) {
  if (coords.length < 2) return '';
  let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  if (coords.length === 2) {
    d += ` L ${coords[1].x.toFixed(1)} ${coords[1].y.toFixed(1)}`;
    return d;
  }
  for (let i = 1; i < coords.length - 1; i += 1) {
    const xc = (coords[i].x + coords[i + 1].x) / 2;
    const yc = (coords[i].y + coords[i + 1].y) / 2;
    d += ` Q ${coords[i].x.toFixed(1)} ${coords[i].y.toFixed(1)}, ${xc.toFixed(1)} ${yc.toFixed(1)}`;
  }
  const last = coords[coords.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

function getCamelotFill(track) {
  const parsed = parseCamelot(track?.camelot);
  return parsed ? CAMELOT_WHEEL_COLORS[parsed.number] || DEFAULT_COLOR : DEFAULT_COLOR;
}

/**
 * Create SVG visualization of BPM (solid ink) and Energy (dashed vermilion) curves
 * with Camelot-colored points and true playlist track numbers.
 */
export function createCurveVisualization(tracks, width = 440, height = 210) {
  if (!Array.isArray(tracks) || tracks.length === 0) {
    return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Graphique vide">
      <rect width="100%" height="100%" fill="var(--paper)" />
      <text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle" fill="var(--ink-soft)" font-family="var(--font-body)" font-size="13">Aucun morceau</text>
    </svg>`;
  }

  const bpmColor = 'var(--ink)';
  const energyColor = 'var(--signal)';
  const textColor = 'var(--ink-soft)';
  const gridColor = 'var(--rule)';

  const bpmValues = tracks.map(t => getValidBpm(t)).filter(v => v !== null);
  const energyValues = tracks.map(t => getValidEnergy(t)).filter(v => v !== null);
  const hasBpm = bpmValues.length > 0;
  const hasEnergy = energyValues.length > 0;

  if (!hasBpm && !hasEnergy) {
    return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Aucune donnée audio">
      <rect width="100%" height="100%" fill="var(--paper)" />
      <text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle" fill="var(--ink-soft)" font-family="var(--font-body)" font-size="13">Aucune donnée BPM / Énergie</text>
    </svg>`;
  }

  const padding = { top: 20, right: 44, bottom: 32, left: 40 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;
  const xForIndex = idx =>
    tracks.length === 1
      ? padding.left + chartWidth / 2
      : padding.left + (idx / (tracks.length - 1)) * chartWidth;

  const bpmMin = hasBpm ? Math.min(...bpmValues) : 0;
  const bpmMax = hasBpm ? Math.max(...bpmValues) : 200;
  const bpmRange = bpmMax - bpmMin || 1;

  const energyMin = hasEnergy ? Math.min(...energyValues) : 0;
  const energyMax = hasEnergy ? Math.max(...energyValues) : 1;
  const energyRange = energyMax - energyMin || 1;

  const labelStep = tracks.length > 32 ? 4 : tracks.length > 18 ? 2 : 1;

  // Grid lines (3 horizontal guides with BPM on left, Energy % on right)
  let gridLines = '';
  const ticks = [0, 0.5, 1];
  ticks.forEach(ratio => {
    const y = padding.top + (1 - ratio) * chartHeight;
    gridLines += `<line x1="${padding.left}" y1="${y.toFixed(1)}" x2="${(padding.left + chartWidth).toFixed(1)}" y2="${y.toFixed(1)}" stroke="${gridColor}" stroke-width="1" />`;
    if (hasBpm) {
      const bpmLabel = Math.round(bpmMin + ratio * (bpmMax - bpmMin));
      gridLines += `<text x="${padding.left - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="${textColor}" font-family="var(--font-mono)" font-size="10">${bpmLabel}</text>`;
    }
    if (hasEnergy) {
      const energyLabel = Math.round((energyMin + ratio * (energyMax - energyMin)) * 100);
      gridLines += `<text x="${padding.left + chartWidth + 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="start" fill="${energyColor}" font-family="var(--font-mono)" font-size="10">${energyLabel}%</text>`;
    }
  });

  // Energy curve (dashed vermilion, square points)
  let energyPath = '';
  let energyPoints = '';
  if (hasEnergy) {
    const energyCoords = tracks
      .map((track, trackIndex) => {
        const energy = getValidEnergy(track);
        if (energy === null) return null;
        const y =
          energyMax === energyMin
            ? padding.top + chartHeight / 2
            : padding.top + (1 - (energy - energyMin) / energyRange) * chartHeight;
        return { x: xForIndex(trackIndex), y, trackIndex };
      })
      .filter(Boolean);

    if (energyCoords.length >= 2) {
      energyPath = `<path d="${buildSmoothPath(energyCoords)}" fill="none" stroke="${energyColor}" stroke-width="2" stroke-dasharray="5,3" stroke-linecap="square" />`;
    }

    energyCoords.forEach(coord => {
      energyPoints += `<rect x="${(coord.x - 3.5).toFixed(1)}" y="${(coord.y - 3.5).toFixed(1)}" width="7" height="7" fill="${energyColor}" opacity="0.8" />`;
    });
  }

  // BPM curve (solid ink, Camelot-colored circle points)
  let bpmPath = '';
  let bpmPoints = '';
  if (hasBpm) {
    const bpmCoords = tracks
      .map((track, trackIndex) => {
        const bpm = getValidBpm(track);
        if (bpm === null) return null;
        const y =
          bpmMax === bpmMin
            ? padding.top + chartHeight / 2
            : padding.top + (1 - (bpm - bpmMin) / bpmRange) * chartHeight;
        return { x: xForIndex(trackIndex), y, trackIndex, track };
      })
      .filter(Boolean);

    if (bpmCoords.length >= 2) {
      bpmPath = `<path d="${buildSmoothPath(bpmCoords)}" fill="none" stroke="${bpmColor}" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" />`;
    }

    bpmCoords.forEach((coord, idx) => {
      const fill = getCamelotFill(coord.track);
      bpmPoints += `<circle cx="${coord.x.toFixed(1)}" cy="${coord.y.toFixed(1)}" r="5" fill="${fill}" stroke="var(--paper)" stroke-width="1.5" />`;
      const showLabel =
        idx === 0 || idx === bpmCoords.length - 1 || coord.trackIndex % labelStep === 0;
      if (showLabel) {
        bpmPoints += `<text x="${coord.x.toFixed(1)}" y="${(height - 10).toFixed(1)}" text-anchor="middle" fill="${textColor}" font-family="var(--font-mono)" font-size="9">${coord.trackIndex + 1}</text>`;
      }
    });
  }

  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Courbes BPM et Énergie">
    <rect width="100%" height="100%" fill="var(--paper)" />
    ${gridLines}
    ${energyPath}
    ${bpmPath}
    ${energyPoints}
    ${bpmPoints}
  </svg>`;
}

/**
 * Create side-by-side comparison visualization (before/after Smart Sort)
 * with a single responsive HTML legend underneath.
 */
export function createComparisonVisualization(
  originalTracks,
  sortedTracks,
  chartWidth = 420,
  chartHeight = 200
) {
  if (!Array.isArray(originalTracks) || !Array.isArray(sortedTracks) || originalTracks.length === 0) {
    return '<p class="preview-title">Aucun morceau avec données BPM / Énergie</p>';
  }

  const originalSvg = createCurveVisualization(originalTracks, chartWidth, chartHeight);
  const sortedSvg = createCurveVisualization(sortedTracks, chartWidth, chartHeight);

  return `
    <div class="comparison-container">
      <div class="preview-panel">
        <div class="panel-title">Ordre actuel</div>
        <div class="preview-chart-frame">${originalSvg}</div>
      </div>
      <div class="preview-panel">
        <div class="panel-title">Aperçu Smart Sort</div>
        <div class="preview-chart-frame">${sortedSvg}</div>
      </div>
    </div>
    <div class="preview-legend">
      <span class="legend-item"><span class="legend-swatch legend-bpm"></span>BPM (axe gauche)</span>
      <span class="legend-item"><span class="legend-swatch legend-energy"></span>Énergie % (axe droit)</span>
      <span class="legend-item"><span class="legend-swatch legend-camelot"></span>Points = clé Camelot</span>
    </div>
  `;
}
