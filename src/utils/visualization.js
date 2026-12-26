/**
 * Visualization utilities for Smart Sort
 * Renders BPM and Energy curves as SVG
 */

import { getValidBpm, getValidEnergy } from './sorters.js';
import { parseCamelot } from './camelot.js';

/**
 * CAMELOT_COLORS - Color mapping for Camelot wheel visualization
 * A mode = minor (darker), B mode = major (brighter)
 */
const CAMELOT_COLORS = {
  '1A': '#1e40af', '1B': '#3b82f6',
  '2A': '#1e3a8a', '2B': '#60a5fa',
  '3A': '#1e40af', '3B': '#3b82f6',
  '4A': '#3730a3', '4B': '#818cf8',
  '5A': '#4f46e5', '5B': '#93c5fd',
  '6A': '#6366f1', '6B': '#bfdbfe',
  '7A': '#8b5cf6', '7B': '#c4b5fd',
  '8A': '#a855f7', '8B': '#ddd6fe',
  '9A': '#be185d', '9B': '#ec4899',
  '10A': '#9f1239', '10B': '#f472b6',
  '11A': '#7f1d1d', '11B': '#f87171',
  '12A': '#5b21b6', '12B': '#a78bfa'
};

/**
 * Default color for tracks without Camelot data
 */
const DEFAULT_COLOR = '#9ca3af';

/**
 * Create SVG visualization of BPM and Energy curves
 * @param {Array} tracks - Array of track objects
 * @param {number} width - SVG width
 * @param {number} height - SVG height
 * @param {string} theme - 'light' or 'dark'
 * @returns {string} - SVG HTML string
 */
export function createCurveVisualization(tracks, width = 400, height = 200, theme = 'auto') {
  if (!tracks || tracks.length === 0) {
    return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <text x="${width / 2}" y="${height / 2}" text-anchor="middle" fill="#666">Aucun morceau avec données</text>
    </svg>`;
  }

  // Determine theme colors
  const isDark = theme === 'dark' || (theme === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const bgColor = isDark ? '#1a1a1a' : '#ffffff';
  const textColor = isDark ? '#ffffff' : '#000000';
  const gridColor = isDark ? '#333333' : '#e5e5e5';
  const bpmColor = '#10b981';
  const energyColor = '#ef4444';

  // Calculate data points
  const bpmPoints = [];
  const energyPoints = [];
  const validTracks = [];

  tracks.forEach((track, index) => {
    const x = (index / (tracks.length - 1)) * width;
    const bpm = getValidBpm(track);
    const energy = getValidEnergy(track);
    const camelot = parseCamelot(track.camelot);

    if (bpm !== null || energy !== null) {
      validTracks.push({ ...track, x, bpm, energy, camelot });
      
      if (bpm !== null) {
        bpmPoints.push({ x, y: height - (bpm / 200 * height), value: bpm });
      }
      
      if (energy !== null) {
        energyPoints.push({ x, y: height - (energy * height), value: energy });
      }
    }
  });

  if (validTracks.length === 0) {
    return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <text x="${width / 2}" y="${height / 2}" text-anchor="middle" fill="${textColor}">Aucun morceau avec données BPM/Énergie</text>
    </svg>`;
  }

  // Build SVG
  const padding = { top: 20, right: 40, bottom: 30, left: 50 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;

  // Recalculate points with padding
  const chartBpmPoints = bpmPoints.map(p => ({
    x: padding.left + (p.x / width) * chartWidth,
    y: padding.top + (p.y / height) * chartHeight
  }));

  const chartEnergyPoints = energyPoints.map(p => ({
    x: padding.left + (p.x / width) * chartWidth,
    y: padding.top + (p.y / height) * chartHeight
  }));

  // Find min/max for axes
  const bpmValues = tracks.map(t => getValidBpm(t)).filter(v => v !== null);
  const energyValues = tracks.map(t => getValidEnergy(t)).filter(v => v !== null);
  
  const bpmMin = bpmValues.length > 0 ? Math.min(...bpmValues) : 0;
  const bpmMax = bpmValues.length > 0 ? Math.max(...bpmValues) : 200;
  const energyMin = energyValues.length > 0 ? Math.min(...energyValues) : 0;
  const energyMax = energyValues.length > 0 ? Math.max(...energyValues) : 1;

  // Generate grid lines
  let gridLines = '';
  
  // BPM grid (left axis)
  for (let bpm = Math.ceil(bpmMin / 10) * 10; bpm <= bpmMax; bpm += 10) {
    const y = padding.top + chartHeight - ((bpm - bpmMin) / (bpmMax - bpmMin)) * chartHeight;
    if (y >= padding.top && y <= padding.top + chartHeight) {
      gridLines += `<line x1="${padding.left}" y1="${y}" x2="${padding.left + chartWidth}" y2="${y}" stroke="${gridColor}" stroke-width="1" />`;
      gridLines += `<text x="${padding.left - 8}" y="${y + 4}" text-anchor="end" fill="${textColor}" font-size="11">${bpm}</text>`;
    }
  }

  // Energy grid (right axis)
  for (let energy = 0; energy <= 1; energy += 0.2) {
    const y = padding.top + chartHeight - (energy * chartHeight);
    if (y >= padding.top && y <= padding.top + chartHeight) {
      gridLines += `<line x1="${padding.left}" y1="${y}" x2="${padding.left + chartWidth}" y2="${y}" stroke="${gridColor}" stroke-width="1" stroke-dasharray="3,3" opacity="0.5" />`;
      gridLines += `<text x="${padding.left + chartWidth + 8}" y="${y + 4}" text-anchor="start" fill="${energyColor}" font-size="11">${Math.round(energy * 100)}%</text>`;
    }
  }

  // Generate BPM curve
  let bpmPath = '';
  if (chartBpmPoints.length > 1) {
    bpmPath = `<path d="M ${chartBpmPoints[0].x} ${chartBpmPoints[0].y}`;
    for (let i = 1; i < chartBpmPoints.length; i++) {
      bpmPath += ` L ${chartBpmPoints[i].x} ${chartBpmPoints[i].y}`;
    }
    bpmPath += `" fill="none" stroke="${bpmColor}" stroke-width="2" />`;
    
    // Add circles for BPM points
    chartBpmPoints.forEach((p, i) => {
      const camelot = validTracks[i]?.camelot;
      const color = camelot ? CAMELOT_COLORS[camelot.code] || DEFAULT_COLOR : DEFAULT_COLOR;
      bpmPath += `<circle cx="${p.x}" cy="${p.y}" r="4" fill="${color}" stroke="${bpmColor}" stroke-width="2" />`;
    });
  }

  // Generate Energy curve
  let energyPath = '';
  if (chartEnergyPoints.length > 1) {
    energyPath = `<path d="M ${chartEnergyPoints[0].x} ${chartEnergyPoints[0].y}`;
    for (let i = 1; i < chartEnergyPoints.length; i++) {
      energyPath += ` L ${chartEnergyPoints[i].x} ${chartEnergyPoints[i].y}`;
    }
    energyPath += `" fill="none" stroke="${energyColor}" stroke-width="2" stroke-dasharray="5,3" />`;
    
    // Add squares for Energy points
    chartEnergyPoints.forEach((p, i) => {
      energyPath += `<rect x="${p.x - 3}" y="${p.y - 3}" width="6" height="6" fill="${energyColor}" opacity="0.7" />`;
    });
  }

  // Legend
  const legendY = padding.top + chartHeight + 15;
  const legend = `
    <line x1="${padding.left}" y1="${legendY}" x2="${padding.left + 20}" y2="${legendY}" stroke="${bpmColor}" stroke-width="2" />
    <text x="${padding.left + 25}" y="${legendY + 4}" fill="${textColor}" font-size="12">BPM</text>
    <line x1="${padding.left + 80}" y1="${legendY}" x2="${padding.left + 100}" y2="${legendY}" stroke="${energyColor}" stroke-width="2" stroke-dasharray="5,3" />
    <text x="${padding.left + 105}" y="${legendY + 4}" fill="${textColor}" font-size="12">Énergie</text>
  `;

  // Build final SVG
  const svg = `
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${width}" height="${height}" fill="${bgColor}" />
      ${gridLines}
      ${bpmPath}
      ${energyPath}
      ${legend}
      <text x="${width / 2}" y="${height - 5}" text-anchor="middle" fill="${textColor}" font-size="10">Position dans la playlist</text>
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
 * @param {number} width - Width
 * @param {number} height - Height
 * @returns {string} - SVG HTML string
 */
export function createComparisonVisualization(originalTracks, sortedTracks, width = 400, height = 200) {
  if (!originalTracks || !sortedTracks || originalTracks.length === 0) {
    return '';
  }

  const isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const bgColor = isDark ? '#1a1a1a' : '#ffffff';
  const textColor = isDark ? '#ffffff' : '#000000';

  // Calculate curves for both orders
  const originalSvg = createCurveVisualization(originalTracks, width / 2 - 10, height - 40);
  const sortedSvg = createCurveVisualization(sortedTracks, width / 2 - 10, height - 40);

  return `
    <div style="display: flex; gap: 20px; align-items: flex-end; height: ${height}px; padding: 10px 0;">
      <div style="text-align: center; flex: 1;">
        <div style="font-size: 12px; color: ${textColor}; margin-bottom: 5px;">Original</div>
        ${originalSvg}
      </div>
      <div style="text-align: center; flex: 1;">
        <div style="font-size: 12px; color: ${textColor}; margin-bottom: 5px;">Smart Sort</div>
        ${sortedSvg}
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
