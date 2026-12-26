/**
 * Visualization utilities for Smart Sort
 * Editorial Lookbook data visualization:
 * 1. Transition quality metrics (Before -> After)
 * 2. Camelot Harmonic Ribbon (12-color wheel strip, Before vs After)
 * 3. Full-width BPM curve (After solid ink + Before faint ghost)
 * 4. Full-width Energy spectrum bars (3 heat levels)
 */

import { getValidBpm, getValidEnergy } from './sorters.js';
import { areCompatible, parseCamelot } from './camelot.js';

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

function escapeHTML(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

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

function getCamelotColor(track) {
  const parsed = parseCamelot(track?.camelot);
  return parsed ? CAMELOT_WHEEL_COLORS[parsed.number] || DEFAULT_COLOR : null;
}

/**
 * Compute transition smoothness metrics for a track ordering.
 */
export function computeFlowMetrics(tracks) {
  const list = Array.isArray(tracks) ? tracks : [];
  let harmonicPairs = 0;
  let harmonicCompatible = 0;
  let bpmJumpSum = 0;
  let bpmPairs = 0;
  let energyJumpSum = 0;
  let energyPairs = 0;

  for (let i = 1; i < list.length; i += 1) {
    const prev = list[i - 1];
    const curr = list[i];

    const c1 = parseCamelot(prev?.camelot);
    const c2 = parseCamelot(curr?.camelot);
    if (c1 && c2) {
      harmonicPairs += 1;
      if (areCompatible(c1.code, c2.code)) harmonicCompatible += 1;
    }

    const b1 = getValidBpm(prev);
    const b2 = getValidBpm(curr);
    if (b1 !== null && b2 !== null) {
      bpmPairs += 1;
      bpmJumpSum += Math.abs(b2 - b1);
    }

    const e1 = getValidEnergy(prev);
    const e2 = getValidEnergy(curr);
    if (e1 !== null && e2 !== null) {
      energyPairs += 1;
      energyJumpSum += Math.abs(e2 - e1);
    }
  }

  return {
    harmonicRate: harmonicPairs > 0 ? Math.round((harmonicCompatible / harmonicPairs) * 100) : null,
    avgBpmJump: bpmPairs > 0 ? Math.round(bpmJumpSum / bpmPairs) : null,
    avgEnergyJump: energyPairs > 0 ? Math.round((energyJumpSum / energyPairs) * 100) : null
  };
}

function renderMetricsBar(originalTracks, sortedTracks) {
  const before = computeFlowMetrics(originalTracks);
  const after = computeFlowMetrics(sortedTracks);

  const metricCell = ({ label, beforeVal, afterVal, suffix, higherIsBetter }) => {
    if (beforeVal === null || afterVal === null) {
      return `
        <div class="smart-metric">
          <span class="smart-metric-label">${label}</span>
          <span class="smart-metric-value is-muted">—</span>
        </div>`;
    }
    const improved = higherIsBetter ? afterVal > beforeVal : afterVal < beforeVal;
    const unchanged = afterVal === beforeVal;
    const stateClass = improved ? 'is-improved' : unchanged ? 'is-neutral' : 'is-worsened';
    return `
      <div class="smart-metric">
        <span class="smart-metric-label">${label}</span>
        <span class="smart-metric-value">
          <span class="smart-metric-before">${beforeVal}${suffix}</span>
          <span class="smart-metric-arrow" aria-hidden="true">→</span>
          <span class="smart-metric-after ${stateClass}">${afterVal}${suffix}</span>
        </span>
      </div>`;
  };

  return `
    <div class="smart-metrics-bar">
      ${metricCell({
        label: 'Transitions Camelot',
        beforeVal: before.harmonicRate,
        afterVal: after.harmonicRate,
        suffix: '%',
        higherIsBetter: true
      })}
      ${metricCell({
        label: 'Saut BPM moyen',
        beforeVal: before.avgBpmJump,
        afterVal: after.avgBpmJump,
        suffix: ' bpm',
        higherIsBetter: false
      })}
      ${metricCell({
        label: 'Écart énergie moyen',
        beforeVal: before.avgEnergyJump,
        afterVal: after.avgEnergyJump,
        suffix: '%',
        higherIsBetter: false
      })}
    </div>
  `;
}

function renderCamelotRibbon(originalTracks, sortedTracks) {
  const showCodes = sortedTracks.length <= 24;

  const makeTiles = (list, compact) =>
    list
      .map((track, idx) => {
        const parsed = parseCamelot(track?.camelot);
        const title = escapeHTML(track?.title || 'Sans titre');
        const bpm = getValidBpm(track);
        const tooltip = parsed
          ? `#${idx + 1} · ${title} — ${parsed.code}${bpm ? ` · ${Math.round(bpm)} bpm` : ''}`
          : `#${idx + 1} · ${title} — sans clé Camelot`;

        if (!parsed) {
          return `<span class="ribbon-tile is-empty" title="${tooltip}"></span>`;
        }

        return `<span class="ribbon-tile${compact ? ' is-compact-tile' : ''}${parsed.letter === 'B' ? ' is-major' : ''}" data-camelot-num="${parsed.number}" title="${tooltip}">${!compact && showCodes ? parsed.code : ''}</span>`;
      })
      .join('');

  return `
    <div class="viz-block">
      <div class="viz-block-head">
        <span class="viz-block-title">Flux harmonique · Camelot</span>
        <span class="viz-block-hint">Couleurs voisines = transitions fluides</span>
      </div>
      <div class="ribbon-stack">
        <div class="ribbon-row">
          <span class="ribbon-row-label">Avant</span>
          <div class="camelot-ribbon is-compact">${makeTiles(originalTracks, true)}</div>
        </div>
        <div class="ribbon-row">
          <span class="ribbon-row-label is-strong">Après</span>
          <div class="camelot-ribbon">${makeTiles(sortedTracks, false)}</div>
        </div>
      </div>
    </div>
  `;
}

/**
 * Full-width BPM curve SVG (After in solid ink with Camelot points + Before faint ghost).
 */
export function createCurveVisualization(tracks, width = 760, height = 132, originalTracks = null) {
  if (!Array.isArray(tracks) || tracks.length === 0) {
    return `<svg class="viz-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Graphique vide">
      <text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle" fill="var(--ink-soft)" font-family="var(--font-body)" font-size="12">Aucun morceau</text>
    </svg>`;
  }

  const allBpm = [
    ...tracks.map(t => getValidBpm(t)),
    ...(Array.isArray(originalTracks) ? originalTracks.map(t => getValidBpm(t)) : [])
  ].filter(v => v !== null);

  if (allBpm.length === 0) {
    return `<svg class="viz-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Aucune donnée BPM">
      <text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle" fill="var(--ink-soft)" font-family="var(--font-mono)" font-size="11">Aucune donnée BPM disponible</text>
    </svg>`;
  }

  const padding = { top: 14, right: 16, bottom: 20, left: 42 };
  const chartW = width - padding.left - padding.right;
  const chartH = height - padding.top - padding.bottom;

  const rawMin = Math.min(...allBpm);
  const rawMax = Math.max(...allBpm);
  const bpmMin = Math.max(0, Math.floor((rawMin - 4) / 5) * 5);
  const bpmMax = Math.ceil((rawMax + 4) / 5) * 5;
  const bpmRange = bpmMax - bpmMin || 10;

  const toCoords = list =>
    list
      .map((track, idx) => {
        const bpm = getValidBpm(track);
        if (bpm === null) return null;
        const x =
          list.length === 1
            ? padding.left + chartW / 2
            : padding.left + (idx / (list.length - 1)) * chartW;
        const y = padding.top + (1 - (bpm - bpmMin) / bpmRange) * chartH;
        return { x, y, bpm, idx, track };
      })
      .filter(Boolean);

  const afterCoords = toCoords(tracks);
  const beforeCoords = Array.isArray(originalTracks) ? toCoords(originalTracks) : [];

  // Subtle horizontal grid (min / mid / max)
  const midBpm = Math.round((bpmMin + bpmMax) / 2);
  const grid = [bpmMin, midBpm, bpmMax]
    .map(val => {
      const y = padding.top + (1 - (val - bpmMin) / bpmRange) * chartH;
      return `
        <line x1="${padding.left}" y1="${y.toFixed(1)}" x2="${width - padding.right}" y2="${y.toFixed(1)}" stroke="var(--rule)" stroke-width="1" />
        <text x="${padding.left - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="var(--ink-faint)" font-family="var(--font-mono)" font-size="10">${val}</text>
      `;
    })
    .join('');

  // Ghost "Before" curve
  const beforePath =
    beforeCoords.length >= 2
      ? `<path d="${buildSmoothPath(beforeCoords)}" fill="none" stroke="var(--ink-faint)" stroke-width="1.5" stroke-dasharray="4,4" opacity="0.45" />`
      : '';

  // Subtle area fill under "After" curve
  let areaPath = '';
  let afterPath = '';
  if (afterCoords.length >= 2) {
    const lineD = buildSmoothPath(afterCoords);
    const baselineY = (padding.top + chartH).toFixed(1);
    const firstX = afterCoords[0].x.toFixed(1);
    const lastX = afterCoords[afterCoords.length - 1].x.toFixed(1);
    areaPath = `<path d="${lineD} L ${lastX} ${baselineY} L ${firstX} ${baselineY} Z" fill="var(--ink)" opacity="0.06" />`;
    afterPath = `<path d="${lineD}" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />`;
  }

  // Clean data points with native SVG tooltips
  const pointRadius = tracks.length > 35 ? 3.5 : 4.5;
  const points = afterCoords
    .map(coord => {
      const fill = getCamelotColor(coord.track) || 'var(--ink)';
      const parsed = parseCamelot(coord.track?.camelot);
      const title = escapeHTML(coord.track?.title || 'Sans titre');
      const tip = `#${coord.idx + 1} · ${title} — ${Math.round(coord.bpm)} bpm${parsed ? ` · ${parsed.code}` : ''}`;
      return `<circle cx="${coord.x.toFixed(1)}" cy="${coord.y.toFixed(1)}" r="${pointRadius}" fill="${fill}" stroke="var(--paper)" stroke-width="1.5"><title>${tip}</title></circle>`;
    })
    .join('');

  return `<svg class="viz-svg" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Courbe BPM avant et après">
    ${grid}
    ${areaPath}
    ${beforePath}
    ${afterPath}
    ${points}
  </svg>`;
}

/**
 * Full-width Energy bar spectrum (3 heat levels matching Studio badges) + Before ghost line.
 */
function createEnergyBarsSVG(tracks, originalTracks, width = 760, height = 104) {
  const allEnergy = tracks.map(t => getValidEnergy(t)).filter(v => v !== null);
  if (allEnergy.length === 0) {
    return `<svg class="viz-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Aucune donnée énergie">
      <text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle" fill="var(--ink-soft)" font-family="var(--font-mono)" font-size="11">Aucune donnée d’énergie disponible</text>
    </svg>`;
  }

  const padding = { top: 10, right: 16, bottom: 16, left: 42 };
  const chartW = width - padding.left - padding.right;
  const chartH = height - padding.top - padding.bottom;
  const count = tracks.length;
  const slotW = chartW / Math.max(count, 1);
  const barW = Math.max(2, Math.min(22, slotW * 0.72));

  const grid = [0, 0.5, 1]
    .map(val => {
      const y = padding.top + (1 - val) * chartH;
      return `
        <line x1="${padding.left}" y1="${y.toFixed(1)}" x2="${width - padding.right}" y2="${y.toFixed(1)}" stroke="var(--rule)" stroke-width="1" />
        <text x="${padding.left - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="var(--ink-faint)" font-family="var(--font-mono)" font-size="10">${Math.round(val * 100)}%</text>
      `;
    })
    .join('');

  const bars = tracks
    .map((track, idx) => {
      const energy = getValidEnergy(track);
      const centerX = padding.left + (idx + 0.5) * slotW;
      const x = centerX - barW / 2;
      const title = escapeHTML(track?.title || 'Sans titre');

      if (energy === null) {
        const y = padding.top + chartH - 3;
        return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="3" fill="var(--rule-strong)" opacity="0.6"><title>#${idx + 1} · ${title} — énergie inconnue</title></rect>`;
      }

      const barH = Math.max(3, energy * chartH);
      const y = padding.top + chartH - barH;
      const level = energy < 0.4 ? 'low' : energy < 0.7 ? 'mid' : 'high';
      const pct = Math.round(energy * 100);
      return `<rect class="energy-bar is-${level}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}"><title>#${idx + 1} · ${title} — Énergie ${pct}%</title></rect>`;
    })
    .join('');

  // Ghost "Before" energy curve for effortless visual comparison
  const beforeCoords = Array.isArray(originalTracks)
    ? originalTracks
        .map((track, idx) => {
          const energy = getValidEnergy(track);
          if (energy === null) return null;
          const x = padding.left + (idx + 0.5) * (chartW / Math.max(originalTracks.length, 1));
          const y = padding.top + (1 - energy) * chartH;
          return { x, y };
        })
        .filter(Boolean)
    : [];

  const beforePath =
    beforeCoords.length >= 2
      ? `<path d="${buildSmoothPath(beforeCoords)}" fill="none" stroke="var(--ink)" stroke-width="1.25" stroke-dasharray="3,3" opacity="0.35" />`
      : '';

  return `<svg class="viz-svg" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Spectre d'énergie avant et après">
    ${grid}
    ${bars}
    ${beforePath}
  </svg>`;
}

/**
 * Full editorial Smart Sort comparison sheet:
 * metrics delta + Camelot ribbon + full-width BPM curve + full-width Energy bars.
 */
export function createComparisonVisualization(originalTracks, sortedTracks) {
  if (!Array.isArray(originalTracks) || !Array.isArray(sortedTracks) || originalTracks.length === 0) {
    return '<p class="preview-title">Aucun morceau à prévisualiser</p>';
  }

  const analyzedCount = sortedTracks.filter(
    t => getValidBpm(t) !== null || getValidEnergy(t) !== null || parseCamelot(t?.camelot) !== null
  ).length;

  if (analyzedCount === 0) {
    return '<p class="preview-title">Aucune métadonnée audio sur cette playlist — cliquez d’abord sur « Actualiser BPM / Camelot ».</p>';
  }

  const bpmSvg = createCurveVisualization(sortedTracks, 760, 132, originalTracks);
  const energySvg = createEnergyBarsSVG(sortedTracks, originalTracks, 760, 104);

  return `
    ${renderMetricsBar(originalTracks, sortedTracks)}
    ${renderCamelotRibbon(originalTracks, sortedTracks)}
    <div class="viz-block">
      <div class="viz-block-head">
        <span class="viz-block-title">Tempo · BPM</span>
        <span class="viz-inline-legend">
          <span class="legend-item"><span class="legend-swatch legend-bpm"></span>Après</span>
          <span class="legend-item"><span class="legend-swatch legend-ghost"></span>Avant</span>
        </span>
      </div>
      <div class="preview-chart-frame">${bpmSvg}</div>
    </div>
    <div class="viz-block">
      <div class="viz-block-head">
        <span class="viz-block-title">Énergie · Intensité</span>
        <span class="viz-inline-legend">
          <span class="legend-item"><span class="legend-swatch legend-e-low"></span>Calme</span>
          <span class="legend-item"><span class="legend-swatch legend-e-mid"></span>Modérée</span>
          <span class="legend-item"><span class="legend-swatch legend-e-high"></span>Intense</span>
        </span>
      </div>
      <div class="preview-chart-frame">${energySvg}</div>
    </div>
  `;
}
