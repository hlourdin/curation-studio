import assert from 'node:assert/strict';
import test from 'node:test';
import {
  areCompatible,
  getCamelot,
  getCompatibleKeys,
  getRelativeKey,
  parseCamelot
} from '../src/utils/camelot.js';
import {
  sortByBPM,
  sortByBPMThenCamelot,
  sortByCamelot,
  sortByEnergy,
  sortByEnergyThenCamelot,
  sortByPosition
} from '../src/utils/sorters.js';

test('parseCamelot and getRelativeKey handle both 1-9 and 10-12 codes', () => {
  assert.deepEqual(parseCamelot('7A'), { number: 7, letter: 'A', code: '7A' });
  assert.deepEqual(parseCamelot('10B'), { number: 10, letter: 'B', code: '10B' });
  assert.deepEqual(parseCamelot(' 12a '), { number: 12, letter: 'A', code: '12A' });
  assert.equal(parseCamelot('0A'), null);
  assert.equal(parseCamelot('13A'), null);
  assert.equal(parseCamelot(''), null);
  assert.equal(parseCamelot(null), null);

  assert.equal(getRelativeKey('1A'), '1B');
  assert.equal(getRelativeKey('9B'), '9A');
  assert.equal(getRelativeKey('10A'), '10B');
  assert.equal(getRelativeKey('11B'), '11A');
  assert.equal(getRelativeKey('12A'), '12B');
  assert.equal(getRelativeKey('13A'), null);
});

test('getCamelot maps pitch class 0-11 and mode 0-1, rejecting -1 and nulls', () => {
  assert.equal(getCamelot(0, 1), '8B');
  assert.equal(getCamelot(0, 0), '5A');
  assert.equal(getCamelot(11, 1), '1B');
  assert.equal(getCamelot(11, 0), '10A');
  assert.equal(getCamelot(-1, 1), null);
  assert.equal(getCamelot(null, 1), null);
  assert.equal(getCamelot(5, undefined), null);

  assert.equal(areCompatible('7A', '7A'), true);
  assert.equal(areCompatible('12A', '1A'), true);
  assert.equal(areCompatible('10A', '10B'), true);
  assert.equal(areCompatible('1A', '6B'), false);
  assert.deepEqual(getCompatibleKeys('12B'), ['11B', '1B', '12A']);
});

test('sortByCamelot sorts numerically (2A before 10A) and always places missing tracks last', () => {
  const tracks = [
    { id: 't10a', camelot: '10A' },
    { id: 'tnone', camelot: '' },
    { id: 't2a', camelot: '2A' },
    { id: 't1b', camelot: '1B' },
    { id: 't12b', camelot: '12B' },
    { id: 'tnull', camelot: null },
    { id: 't1a', camelot: '1A' }
  ];

  assert.deepEqual(
    sortByCamelot(tracks, true).map(t => t.id),
    ['t1a', 't1b', 't2a', 't10a', 't12b', 'tnone', 'tnull']
  );

  assert.deepEqual(
    sortByCamelot(tracks, false).map(t => t.id),
    ['t12b', 't10a', 't2a', 't1b', 't1a', 'tnone', 'tnull']
  );
});

test('sortByBPM and sortByEnergy keep missing tracks last in both directions and preserve energy=0', () => {
  const tracks = [
    { id: 'missing', bpm: null, energy: null },
    { id: 'zero', bpm: 0, energy: 0 },
    { id: 'slow', bpm: 95, energy: 0.25 },
    { id: 'fast', bpm: 132, energy: 0.9 }
  ];

  assert.deepEqual(
    sortByBPM(tracks, true).map(t => t.id),
    ['slow', 'fast', 'missing', 'zero']
  );
  assert.deepEqual(
    sortByBPM(tracks, false).map(t => t.id),
    ['fast', 'slow', 'missing', 'zero']
  );

  assert.deepEqual(
    sortByEnergy(tracks, true).map(t => t.id),
    ['zero', 'slow', 'fast', 'missing']
  );
  assert.deepEqual(
    sortByEnergy(tracks, false).map(t => t.id),
    ['fast', 'slow', 'zero', 'missing']
  );
});

test('sortByPosition restores original saved order without mutation', () => {
  const original = [
    { id: 'a', position: 0, bpm: 140 },
    { id: 'b', position: 1, bpm: 90 },
    { id: 'c', position: 2, bpm: 120 }
  ];

  const byBpm = sortByBPM(original, true);
  assert.deepEqual(byBpm.map(t => t.id), ['b', 'c', 'a']);

  const restored = sortByPosition(byBpm, true);
  assert.deepEqual(restored.map(t => t.id), ['a', 'b', 'c']);
});

test('grouped sorters (BPM/Energy then Camelot) use deterministic transitive buckets', () => {
  // Previously non-transitive trio: 118, 124, 130 with bpmRange=10
  const tracks = [
    { id: 'c', bpm: 130, camelot: '1A', energy: 0.31 },
    { id: 'b', bpm: 124, camelot: '10A', energy: 0.24 },
    { id: 'a', bpm: 118, camelot: '2A', energy: 0.18 },
    { id: 'b2', bpm: 121, camelot: '2A', energy: 0.28 },
    { id: 'missing', bpm: null, camelot: '1A', energy: null }
  ];

  const forward = sortByBPMThenCamelot(tracks, 10, true).map(t => t.id);
  const reversedInput = sortByBPMThenCamelot([...tracks].reverse(), 10, true).map(t => t.id);
  // Bucket 110s: a (118); Bucket 120s: b2 (2A) then b (10A); Bucket 130s: c; missing last.
  assert.deepEqual(forward, ['a', 'b2', 'b', 'c', 'missing']);
  assert.deepEqual(reversedInput, forward);

  const byEnergy = sortByEnergyThenCamelot(tracks, 0.1, true).map(t => t.id);
  const byEnergyReversed = sortByEnergyThenCamelot([...tracks].reverse(), 0.1, true).map(t => t.id);
  // Bucket 0.1: a; Bucket 0.2: b2 (2A) then b (10A); Bucket 0.3: c; missing last.
  assert.deepEqual(byEnergy, ['a', 'b2', 'b', 'c', 'missing']);
  assert.deepEqual(byEnergyReversed, byEnergy);
});
