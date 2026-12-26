/**
 * Visualization utilities for Smart Sort
 * Renders BPM and Energy curves as SVG with Lookbook design tokens
 */

import { getValidBpm, getValidEnergy } from './sorters.js';
import { parseCamelot } from './camelot.js';

/**
 * CAMELOT_COLORS - Color mapping for Camelot wheel visualization
 * Uses Lookbook signal color palette with variations
 */
const CAMELOT_COLORS = {
  '1A': '#5b21b6', '1B': '#8b5cf6',
  '2A': '#6366f1', '2B': '#818cf8',
  '3A': '#4f46e5', '3B': '#93c5fd',
  '4A': '#3b82f6', '4B': '#bfdbfe',
  '5A': '#2563eb', '5B': '#dbeafe',
  '6A': '#1d4ed8', '6B': '#e0e7ff',
  '7A': '#1e40af', '7B': '#c7d2fe',
  '8A': '#1e3a8a', '8B': '#cce0ff',
  '9A': '#7c2d12', '9B': '#fca5a5',
  '10A': '#991b1b', '10B': '#fee2e2',
  '11A': '#7f1d1d', '11B': '#fecaca',
  '12A': '#5b21b6', '12B': '#e0e7ff'
};

/**
 * Default color for tracks without Camelot data
 */
const DEFAULT_COLOR = '#9ca3af';

/**
 * Create SVG visualization of BPM and Energy curves
 * Improved design with smoother curves, better colors, and cleaner layout
 * @param {Array} tracks - Array of track objects
 * @param {number} width - SVG width
 * @param {number} height - SVG height
 * @returns {string} - SVG HTML string
 */
export function createCurveVisualization(tracks, width = 400, height = 200) {
  if (!tracks || tracks.length === 0) {
    return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <rect width="100%" height="100%" fill="var(--paper)" />
      <text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle" fill="var(--ink-soft)" font-family="var(--font-body)" font-size="14">Aucun morceau avec données</text>
    </svg>`;
  }

  // Use Lookbook tokens for colors
  const bpmColor = 'var(--signal)';
  const energyColor = '#ef4444';
  const textColor = 'var(--ink-soft)';
  const gridColor = 'var(--rule)';
  const axisColor = 'var(--ink-faint)';

  // Calculate data points
  const bpmValues = tracks.map(t => getValidBpm(t)).filter(v => v !== null);
  const energyValues = tracks.map(t => getValidEnergy(t)).filter(v => v !== null);
  
  const hasBpm = bpmValues.length > 0;
  const hasEnergy = energyValues.length > 0;

  if (!hasBpm && !hasEnergy) {
    return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <rect width="100%" height="100%" fill="var(--paper)" />
      <text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle" fill="var(--ink-soft)" font-family="var(--font-body)" font-size="14">Aucun morceau avec données BPM/Énergie</text>
    </svg>`;
  }

  // Padding and dimensions
  const padding = { top: 20, right: 15, bottom: 25, left: 15 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;

  // Calculate normalized data
  const bpmMin = hasBpm ? Math.min(...bpmValues) : 0;
  const bpmMax = hasBpm ? Math.max(...bpmValues) : 200;
  const bpmRange = bpmMax - bpmMin || 1;
  
  const energyMin = hasEnergy ? Math.min(...energyValues) : 0;
  const energyMax = hasEnergy ? Math.max(...energyValues) : 1;
  const energyRange = energyMax - energyMin || 1;

  // Build BPM path
  let bpmPath = '';
  let bpmCircles = '';
  if (hasBpm) {
    const bpmCoords = tracks
      .map((t, i) => {
        const bpm = getValidBpm(t);
        if (bpm === null) return null;
        const x = padding.left + ((i / (tracks.length - 1)) * chartWidth);
        const y = padding.top + ((1 - ((bpm - bpmMin) / bpmRange)) * chartHeight);
        return { x, y, bpm, track: t };
      })
      .filter(Boolean);

    if (bpmCoords.length > 1) {
      // Create smooth curve using quadratic Bezier
      bpmPath = `<path d="M ${bpmCoords[0].x} ${bpmCoords[0].y}`;
      for (let i = 1; i < bpmCoords.length - 1; i++) {
        const xc = (bpmCoords[i].x + bpmCoords[i + 1].x) / 2;
        const yc = (bpmCoords[i].y + bpmCoords[i + 1].y) / 2;
        bpmPath += ` Q ${xc} ${bpmCoords[i].y}, ${xc} ${yc}`;
      }
      if (bpmCoords.length > 1) {
        bpmPath += ` L ${bpmCoords[bpmCoords.length - 1].x} ${bpmCoords[bpmCoords.length - 1].y}`;
      }
      bpmPath += `" fill="none" stroke="${bpmColor}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />`;
    }

    // Add circles for each point
    bpmCoords.forEach(coord => {
      const camelot = parseCamelot(coord.track.camelot);
      const fillColor = camelot ? CAMELOT_COLORS[camelot.code] || DEFAULT_COLOR : DEFAULT_COLOR;
      bpmCircles += `<circle cx="${coord.x}" cy="${coord.y}" r="5" fill="${fillColor}" stroke="${bpmColor}" stroke-width="2" />`;
    });
  }

  // Build Energy path
  let energyPath = '';
  let energySquares = '';
  if (hasEnergy) {
    const energyCoords = tracks
      .map((t, i) => {
        const energy = getValidEnergy(t);
        if (energy === null) return null;
        const x = padding.left + ((i / (tracks.length - 1)) * chartWidth);
        const y = padding.top + ((1 - ((energy - energyMin) / energyRange)) * chartHeight);
        return { x, y, energy, track: t };
      })
      .filter(Boolean);

    if (energyCoords.length > 1) {
      energyPath = `<path d="M ${energyCoords[0].x} ${energyCoords[0].y}`;
      for (let i = 1; i < energyCoords.length - 1; i++) {
        const xc = (energyCoords[i].x + energyCoords[i + 1].x) / 2;
        const yc = (energyCoords[i].y + energyCoords[i + 1].y) / 2;
        energyPath += ` Q ${xc} ${energyCoords[i].y}, ${xc} ${yc}`;
      }
      if (energyCoords.length > 1) {
        energyPath += ` L ${energyCoords[energyCoords.length - 1].x} ${energyCoords[energyCoords.length - 1].y}`;
      }
      energyPath += `" fill="none" stroke="${energyColor}" stroke-width="2.5" stroke-dasharray="6,3" stroke-linecap="round" stroke-linejoin="round" />`;
    }

    // Add squares for each point
    energyCoords.forEach(coord => {
      energySquares += `<rect x="${coord.x - 4}" y="${coord.y - 4}" width="8" height="8" fill="${energyColor}" opacity="0.6" rx="1" />`;
    });
  }

  // Generate grid lines (simplified)
  let gridLines = '';
  
  // Horizontal grid lines
  if (hasBpm) {
    const gridCount = 5;
    for (let i = 0; i <= gridCount; i++) {
      const bpm = bpmMin + (i / gridCount) * bpmRange;
      const y = padding.top + ((1 - (i / gridCount)) * chartHeight);
      if (y >= padding.top && y <= padding.top + chartHeight) {
        gridLines += `<line x1="${padding.left}" y1="${y}" x2="${padding.left + chartWidth}" y2="${y}" stroke="${gridColor}" stroke-width="1" />`;
        if (i % 2 === 0) {
          gridLines += `<text x="${padding.left - 6}" y="${y + 3}" text-anchor="end" fill="${textColor}" font-family="var(--font-mono)" font-size="10">${Math.round(bpm)}</text>`;
        }
      }
    }
  }

  // Energy grid (right side)
  if (hasEnergy) {
    for (let i = 0; i <= 5; i++) {
      const energy = energyMin + (i / 5) * energyRange;
      const y = padding.top + ((1 - (i / 5)) * chartHeight);
      if (y >= padding.top && y <= padding.top + chartHeight) {
        gridLines += `<line x1="${padding.left}" y1="${y}" x2="${padding.left + chartWidth}" y2="${y}" stroke="${gridColor}" stroke-width="1" stroke-dasharray="3,2" opacity="0.5" />`;
        if (i % 2 === 0) {
          gridLines += `<text x="${padding.left + chartWidth + 6}" y="${y + 3}" text-anchor="start" fill="${energyColor}" font-family="var(--font-mono)" font-size="10">${Math.round(energy * 100)}%</text>`;
        }
      }
    }
  }

  // Legend
  const legendX = padding.left;
  const legendY = padding.top + chartHeight + 12;
  const legend = `
    <g transform="translate(${legendX}, ${legendY})">
      <line x1="0" y1="0" x2="20" y2="0" stroke="${bpmColor}" stroke-width="2.5" stroke-linecap="round" />
      <text x="25" y="4" fill="${textColor}" font-family="var(--font-mono)" font-size="11">BPM</text>
      <line x1="80" y1="0" x2="100" y2="0" stroke="${energyColor}" stroke-width="2.5" stroke-dasharray="6,3" stroke-linecap="round" />
      <text x="105" y="4" fill="${textColor}" font-family="var(--font-mono)" font-size="11">Énergie</text>
    </g>
  `;

  // X-axis label
  const xLabel = `<text x="${width / 2}" y="${height - 8}" text-anchor="middle" fill="${textColor}" font-family="var(--font-mono)" font-size="10">Position</text>`;

  // Build final SVG with Lookbook background
  const svg = `
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="var(--paper)" />
      ${gridLines}
      ${bpmPath}
      ${bpmCircles}
      ${energyPath}
      ${energySquares}
      ${legend}
      ${xLabel}
    </svg>
  `;

  return svg;
}

/**
 * Create mini visualization for track card
 * @param {Object} track - Track object
 * @param {number} width - Width
 * @param {number} height - Height
 * @returns {string} - SVG HTML string
 */
export function createTrackMiniVisualization(track, width = 100, height = 30) {
  const bpm = getValidBpm(track);
  const energy = getValidEnergy(track);
  const camelot = parseCamelot(track.camelot);

  const color = camelot ? CAMELOT_COLORS[camelot.code] || DEFAULT_COLOR : DEFAULT_COLOR;

  // BPM bar
  const bpmBar = bpm !== null ? `
    <rect x="0" y="5" width="${(bpm / 200) * (width - 2)}" height="8" fill="#10b981" opacity="0.8" rx="2" />
    <text x="${width - 25}" y="12" fill="#fff" font-size="8">${bpm}</text>
  ` : '<text x="50%" y="12" text-anchor="middle" fill="#666" font-size="8">BPM</text>';

  // Energy bar
  const energyBar = energy !== null ? `
    <rect x="0" y="18" width="${energy * (width - 2)}" height="6" fill="#ef4444" opacity="0.8" rx="2" />
    <text x="${width - 20}" y="22" fill="#fff" font-size="8">${Math.round(energy * 100)}%</text>
  ` : '<text x="50%" y="22" text-anchor="middle" fill="#666" font-size="8">E</text>';

  // Camelot badge
  const camelotBadge = camelot ? `
    <rect x="0" y="0" width="${width}" height="4" fill="${color}" />
    <text x="50%" y="3" text-anchor="middle" fill="#fff" font-size="7">${camelot.code}</text>
  ` : '';

  return `
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      ${camelotBadge}
      ${bpmBar}
      ${energyBar}
    </svg>
  `;
}

/**
 * Create comparison visualization (before/after smart sort)
 * @param {Array} originalTracks - Original track order
 * @param {Array} sortedTracks - Sorted track order
 * @param {number} width - Total width
 * @param {number} height - Height per chart
 * @returns {string} - HTML string with comparison
 */
export function createComparisonVisualization(originalTracks, sortedTracks, totalWidth = 400, chartHeight = 180) {
  if (!originalTracks || !sortedTracks || originalTracks.length === 0) {
    return '<p class="preview-title">Aucun morceau avec données BPM/Énergie</p>';
  }

  // Calculate chart width (half of total, minus gap)
  const gap = 15;
  const chartWidth = (totalWidth - gap) / 2;

  // Calculate curves for both orders
  const originalSvg = createCurveVisualization(originalTracks, chartWidth, chartHeight);
  const sortedSvg = createCurveVisualization(sortedTracks, chartWidth, chartHeight);

  return `
    <div class="comparison-container">
      <div class="preview-panel">
        <div class="panel-title">Original</div>
        <div style="background: var(--paper-raised); border: 1px solid var(--rule); border-radius: 0; padding: 0.5rem;">
          ${originalSvg}
        </div>
      </div>
      <div class="preview-panel">
        <div class="panel-title">Smart Sort</div>
        <div style="background: var(--paper-raised); border: 1px solid var(--rule); border-radius: 0; padding: 0.5rem;">
          ${sortedSvg}
        </div>
      </div>
    </div>
  `;
}

/**
 * Create tooltip content for a track in the visualization
 * @param {Object} track - Track object
 * @returns {string} - HTML tooltip content
 */
export function createTrackTooltip(track) {
  const bpm = getValidBpm(track);
  const energy = getValidEnergy(track);
  const camelot = parseCamelot(track.camelot);

  return `
    <div style="min-width: 200px; padding: 8px; background: var(--paper-raised); border: 1px solid var(--border); border-radius: 0;">
      <div style="font-weight: bold; margin-bottom: 4px;">${track.title || 'Sans titre'}</div>
      <div style="font-size: 12px; opacity: 0.8;">${track.artist || 'Artiste inconnu'}</div>
      ${bpm !== null ? `<div><strong>BPM:</strong> ${bpm}</div>` : ''}
      ${energy !== null ? `<div><strong>Énergie:</strong> ${Math.round(energy * 100)}%</div>` : ''}
      ${camelot ? `<div><strong>Camelot:</strong> ${camelot.code}</div>` : ''}
    </div>
  `;
}
