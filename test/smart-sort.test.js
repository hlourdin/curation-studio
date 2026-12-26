import assert from 'node:assert/strict';
import test from 'node:test';
import {
  smartSortHarmonicMix,
  smartSortEnergyWave,
  smartSortHybrid,
  smartSortBpmPyramid,
  applySmartSort,
  getSmartSortOptions,
  generateVisualizationData
} from '../src/utils/smart-sort.js';
import {
  CAMELOT_WHEEL_COLORS,
  computeFlowMetrics,
  createComparisonVisualization,
  createCurveVisualization
} from '../src/utils/visualization.js';

// Test data with various combinations of metadata
const testTracks = [
  { id: 't1', camelot: '7A', bpm: 125, energy: 0.8, title: 'Track 1' },
  { id: 't2', camelot: '7B', bpm: 128, energy: 0.7, title: 'Track 2' },
  { id: 't3', camelot: '8A', bpm: 126, energy: 0.85, title: 'Track 3' },
  { id: 't4', camelot: '6A', bpm: 124, energy: 0.75, title: 'Track 4' },
  { id: 't5', camelot: '8B', bpm: 130, energy: 0.9, title: 'Track 5' },
  { id: 't6', camelot: '12A', bpm: 110, energy: 0.6, title: 'Track 6' },
  { id: 't7', camelot: null, bpm: null, energy: null, title: 'Track No Data' },
  { id: 't8', camelot: '1A', bpm: 115, energy: 0.55, title: 'Track 8' }
];

test('smartSortHarmonicMix returns valid ordering', () => {
  const sorted = smartSortHarmonicMix([...testTracks]);
  
  // Should return all tracks
  assert.equal(sorted.length, testTracks.length);
  
  // Tracks without data should be at the end
  const noDataIndex = sorted.findIndex(t => t.id === 't7');
  assert.ok(noDataIndex >= sorted.length - 1, 'Track without data should be at the end');
  
  // Verify all original tracks are present
  assert.ok(sorted.every(t => testTracks.some(tt => tt.id === t.id)));
  
  // Verify no duplicates
  const ids = sorted.map(t => t.id);
  assert.equal(new Set(ids).size, ids.length, 'Should not have duplicate tracks');
});

test('smartSortEnergyWave sorts by energy bands', () => {
  const sortedAsc = smartSortEnergyWave([...testTracks], 'ascending');
  const sortedDesc = smartSortEnergyWave([...testTracks], 'descending');

  // Both should return all tracks
  assert.equal(sortedAsc.length, testTracks.length);
  assert.equal(sortedDesc.length, testTracks.length);

  // Tracks without data should be at the end
  const noDataIndexAsc = sortedAsc.findIndex(t => t.id === 't7');
  const noDataIndexDesc = sortedDesc.findIndex(t => t.id === 't7');
  assert.ok(noDataIndexAsc >= sortedAsc.length - 1);
  assert.ok(noDataIndexDesc >= sortedDesc.length - 1);

  // Verify energy is generally increasing in ascending mode
  for (let i = 1; i < sortedAsc.length - 1; i++) {
    const prevEnergy = sortedAsc[i - 1].energy;
    const currEnergy = sortedAsc[i].energy;
    if (prevEnergy !== null && currEnergy !== null) {
      // Allow small variations within bands
      assert.ok(currEnergy >= prevEnergy - 0.05,
        `Energy should be generally increasing: ${sortedAsc[i-1].id} (${prevEnergy}) -> ${sortedAsc[i].id} (${currEnergy})`);
    }
  }

  // Verify energy is generally decreasing in descending mode
  for (let i = 1; i < sortedDesc.length - 1; i++) {
    const prevEnergy = sortedDesc[i - 1].energy;
    const currEnergy = sortedDesc[i].energy;
    if (prevEnergy !== null && currEnergy !== null) {
      assert.ok(currEnergy <= prevEnergy + 0.05,
        `Energy should be generally decreasing: ${sortedDesc[i-1].id} (${prevEnergy}) -> ${sortedDesc[i].id} (${currEnergy})`);
    }
  }
});

test('smartSortHybrid balances all criteria', () => {
  const sorted = smartSortHybrid([...testTracks]);
  
  assert.equal(sorted.length, testTracks.length);
  
  // Tracks with data should generally come before tracks without
  const noDataIndex = sorted.findIndex(t => t.id === 't7');
  assert.ok(noDataIndex >= sorted.length - 1, 'Tracks without data should be at the end');
  
  // First track should have relatively high energy (anchor)
  const firstTrack = sorted[0];
  if (firstTrack.energy !== null) {
    assert.ok(firstTrack.energy >= 0.7, 'First track should have high energy');
  }
});

test('smartSortBpmPyramid creates BPM pyramid', () => {
  const sorted = smartSortBpmPyramid([...testTracks]);
  
  assert.equal(sorted.length, testTracks.length);
  
  // Tracks without data should be at the end
  const noDataIndex = sorted.findIndex(t => t.id === 't7');
  assert.ok(noDataIndex >= sorted.length - 1, 'Tracks without data should be at the end');
  
  // Extract BPM values from sorted tracks (excluding nulls)
  const bpmValues = sorted
    .map(t => t.bpm)
    .filter(b => b !== null);
  
  // Should have BPM values
  assert.ok(bpmValues.length >= 2, 'Should have tracks with BPM');
  
  // Verify that all BPM values are present
  const originalBpms = testTracks
    .map(t => t.bpm)
    .filter(b => b !== null)
    .sort((a, b) => a - b);
  const sortedBpms = [...bpmValues].sort((a, b) => a - b);
  assert.deepEqual(sortedBpms, originalBpms, 'All BPM values should be preserved');
});

test('applySmartSort works with all strategies', () => {
  const strategies = ['harmonic', 'energy-asc', 'energy-desc', 'bpm-pyramid', 'hybrid'];
  
  strategies.forEach(strategy => {
    const sorted = applySmartSort([...testTracks], strategy);
    assert.equal(sorted.length, testTracks.length);
    assert.deepEqual(new Set(sorted.map(t => t.id)), new Set(testTracks.map(t => t.id)));
  });
});

test('applySmartSort defaults to hybrid', () => {
  const sorted = applySmartSort([...testTracks]);
  const hybridSorted = smartSortHybrid([...testTracks]);
  
  // Should produce same result as hybrid
  assert.deepEqual(sorted.map(t => t.id), hybridSorted.map(t => t.id));
});

test('getSmartSortOptions returns valid options', () => {
  const options = getSmartSortOptions();
  
  assert.ok(Array.isArray(options));
  assert.equal(options.length, 5);
  
  options.forEach(opt => {
    assert.ok(opt.id);
    assert.ok(opt.name);
    assert.ok(opt.description);
    assert.ok(opt.icon);
  });
  
  // Verify all strategy IDs are valid
  const validIds = ['hybrid', 'harmonic', 'energy-asc', 'energy-desc', 'bpm-pyramid'];
  options.forEach(opt => {
    assert.ok(validIds.includes(opt.id), `Invalid strategy ID: ${opt.id}`);
  });
});

test('generateVisualizationData returns correct structure', () => {
  const data = generateVisualizationData(testTracks, 400, 200);
  
  assert.ok(data.bpmData);
  assert.ok(data.energyData);
  assert.ok(data.camelotData);
  
  assert.ok(Array.isArray(data.bpmData));
  assert.ok(Array.isArray(data.energyData));
  assert.ok(Array.isArray(data.camelotData));
  
  // Should have data points for tracks with valid data
  const tracksWithBpm = testTracks.filter(t => t.bpm !== null);
  const tracksWithEnergy = testTracks.filter(t => t.energy !== null);
  
  // All tracks with BPM should have a data point
  assert.equal(data.bpmData.length, tracksWithBpm.length);
  assert.equal(data.energyData.length, tracksWithEnergy.length);
  assert.equal(data.camelotData.length, testTracks.length);
  
  // Each data point should have required properties
  data.bpmData.forEach(point => {
    assert.ok(point.x !== undefined);
    assert.ok(point.y !== null || point.value === null);
    assert.ok(point.trackId);
    assert.ok(point.trackTitle);
  });
  
  data.energyData.forEach(point => {
    assert.ok(point.x !== undefined);
    assert.ok(point.y !== null || point.value === null);
    assert.ok(point.trackId);
    assert.ok(point.trackTitle);
  });
});

test('generateVisualizationData handles empty array', () => {
  const data = generateVisualizationData([], 400, 200);
  
  assert.deepEqual(data.bpmData, []);
  assert.deepEqual(data.energyData, []);
  assert.deepEqual(data.camelotData, []);
});

test('smartSortHarmonicMix with single track', () => {
  const singleTrack = [{ id: 't1', camelot: '7A', bpm: 125, energy: 0.8 }];
  const sorted = smartSortHarmonicMix(singleTrack);
  
  assert.equal(sorted.length, 1);
  assert.equal(sorted[0].id, 't1');
});

test('smartSortEnergyWave with tracks having same energy', () => {
  const sameEnergyTracks = [
    { id: 't1', camelot: '7A', bpm: 120, energy: 0.8 },
    { id: 't2', camelot: '7B', bpm: 110, energy: 0.8 },
    { id: 't3', camelot: '8A', bpm: 130, energy: 0.8 }
  ];
  
  const sorted = smartSortEnergyWave(sameEnergyTracks, 'ascending');
  
  assert.equal(sorted.length, 3);
  // Within same energy band, should be sorted by BPM
  assert.ok(sorted[0].bpm <= sorted[1].bpm);
  assert.ok(sorted[1].bpm <= sorted[2].bpm);
});

test('smartSortHybrid handles all tracks without metadata', () => {
  const noMetadataTracks = [
    { id: 't1', camelot: null, bpm: null, energy: null },
    { id: 't2', camelot: null, bpm: null, energy: null }
  ];
  
  const sorted = smartSortHybrid(noMetadataTracks);
  
  assert.equal(sorted.length, 2);
});

test('smartSortHarmonicMix puts unanalyzed tracks last even when tracks[0] has no metadata', () => {
  const tracks = [
    { id: 'empty-first', camelot: null, bpm: null, energy: null },
    { id: 'a', camelot: '7A', bpm: 120, energy: 0.7 },
    { id: 'empty-mid', camelot: '', bpm: null, energy: null },
    { id: 'b', camelot: '8A', bpm: 155, energy: 0.2 }
  ];

  const sorted = smartSortHarmonicMix(tracks);
  assert.deepEqual(sorted.map(t => t.id), ['a', 'b', 'empty-first', 'empty-mid']);
});

test('smartSortEnergyWave sorts Camelot numerically (2A before 10A) and places missing BPM last in band', () => {
  const tracks = [
    { id: 'ten', camelot: '10A', bpm: 120, energy: 0.72 },
    { id: 'no-bpm', camelot: '1A', bpm: null, energy: 0.75 },
    { id: 'two', camelot: '2A', bpm: 120, energy: 0.74 }
  ];

  const sorted = smartSortEnergyWave(tracks, 'ascending');
  assert.deepEqual(sorted.map(t => t.id), ['two', 'ten', 'no-bpm']);
});

test('smartSortBpmPyramid places the highest BPM band at the center peak', () => {
  const tracks = [
    { id: 'b90', bpm: 92, camelot: '1A', energy: 0.5 },
    { id: 'b100', bpm: 102, camelot: '2A', energy: 0.5 },
    { id: 'b110', bpm: 112, camelot: '3A', energy: 0.5 },
    { id: 'b120', bpm: 122, camelot: '4A', energy: 0.5 },
    { id: 'b130', bpm: 132, camelot: '5A', energy: 0.5 },
    { id: 'none', bpm: null, camelot: null, energy: null }
  ];

  const sorted = smartSortBpmPyramid(tracks);
  // 90 -> 110 -> 130 (peak at center index 2) -> 120 -> 100 -> missing last
  assert.deepEqual(sorted.map(t => t.id), ['b90', 'b110', 'b130', 'b120', 'b100', 'none']);
});

test('generateVisualizationData and createCurveVisualization handle single track without NaN', () => {
  const single = [{ id: 'only', title: 'Solo', camelot: '8B', bpm: 124, energy: 0.65 }];
  const data = generateVisualizationData(single, 400, 200);
  assert.equal(Number.isNaN(data.bpmData[0].x), false);
  assert.equal(data.bpmData[0].x, 200);

  const svg = createCurveVisualization(single, 420, 200);
  assert.match(svg, /<svg/);
  assert.equal(svg.includes('NaN'), false);
  assert.match(svg, new RegExp(CAMELOT_WHEEL_COLORS[8]));
});

test('createComparisonVisualization renders metrics, Camelot ribbon, BPM curve, and Energy bars', () => {
  const sorted = smartSortHybrid(testTracks);
  const metrics = computeFlowMetrics(sorted);
  assert.equal(typeof metrics.harmonicRate, 'number');
  assert.equal(typeof metrics.avgBpmJump, 'number');
  assert.equal(typeof metrics.avgEnergyJump, 'number');

  const html = createComparisonVisualization(testTracks, sorted);
  assert.match(html, /class="smart-metrics-bar"/);
  assert.match(html, /class="camelot-ribbon"/);
  assert.match(html, /class="energy-bar is-/);
  assert.match(html, /stroke="var\(--ink\)"/);
  assert.equal(html.includes('NaN'), false);
  assert.equal(html.includes('Courbe BPM (vert)'), false);
});
