import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyAudioFeaturesToTracks,
  fetchReccoBeatsAudioFeatures,
  normalizeAudioFeature,
  RECCOBEATS_MAX_BATCH_SIZE,
  sanitizeTrackIds,
  trackNeedsAudioFeatures
} from '../api/_lib/audio-features.js';
import audioFeaturesHandler from '../api/audio-features.js';

function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers }
  });
}

test('normalizes ReccoBeats audio features including energy=0 and unknown key=-1', () => {
  const valid = normalizeAudioFeature({
    key: 0,
    mode: 1,
    tempo: 124.567,
    energy: 0
  });
  assert.deepEqual(valid, {
    key: 0,
    mode: 1,
    bpm: 124.57,
    energy: 0,
    camelot: '8B'
  });

  const unknownKey = normalizeAudioFeature({
    key: -1,
    mode: 0,
    tempo: 118.2,
    energy: 0.72
  });
  assert.deepEqual(unknownKey, {
    key: null,
    mode: 0,
    bpm: 118.2,
    energy: 0.72,
    camelot: null
  });

  assert.equal(normalizeAudioFeature({ key: -1, mode: null, tempo: 0, energy: null }), null);
});

test('fetches ReccoBeats audio features in batches of 40 and maps Spotify IDs from href', async () => {
  const ids = Array.from({ length: 45 }, (_, i) => `4whkhyXTrTgHKZzkUvd${String(i).padStart(3, '0')}`);
  const calls = [];

  const result = await fetchReccoBeatsAudioFeatures(ids, {
    batchDelayMs: 0,
    fetchImpl: async url => {
      calls.push(url);
      const parsed = new URL(url);
      const batchIds = parsed.searchParams.get('ids').split(',');
      assert.ok(batchIds.length <= RECCOBEATS_MAX_BATCH_SIZE);
      return jsonResponse({
        content: [
          {
            id: 'recco-uuid-1',
            href: `https://open.spotify.com/track/${batchIds[0]}`,
            key: 9,
            mode: 0,
            tempo: 128.0,
            energy: 0.85
          }
        ]
      });
    }
  });

  assert.equal(calls.length, 2);
  assert.equal(result.requested, 45);
  assert.equal(result.matched, 2);
  assert.equal(result.failedBatches, 0);
  assert.deepEqual(result.features[ids[0]], {
    key: 9,
    mode: 0,
    bpm: 128,
    energy: 0.85,
    camelot: '8A'
  });
});

test('retries once on 429 Retry-After and records upstream failures instead of hiding them', async () => {
  const slept = [];
  let attempt = 0;
  const trackId = '4whkhyXTrTgHKZzkUvdwoq';

  const retried = await fetchReccoBeatsAudioFeatures([trackId], {
    batchDelayMs: 0,
    sleepImpl: async ms => slept.push(ms),
    fetchImpl: async () => {
      attempt += 1;
      if (attempt === 1) {
        return jsonResponse({ error: 'rate limited' }, 429, { 'retry-after': '2' });
      }
      return jsonResponse({
        content: [
          {
            href: `https://open.spotify.com/track/${trackId}`,
            key: 2,
            mode: 0,
            tempo: 120.5,
            energy: 0.64
          }
        ]
      });
    }
  });

  assert.equal(attempt, 2);
  assert.deepEqual(slept, [2000]);
  assert.equal(retried.matched, 1);
  assert.equal(retried.failedBatches, 0);

  const failed = await fetchReccoBeatsAudioFeatures([trackId], {
    batchDelayMs: 0,
    fetchImpl: async () => jsonResponse({ error: 'down' }, 503)
  });
  assert.equal(failed.matched, 0);
  assert.equal(failed.failedBatches, 1);
  assert.deepEqual(failed.errors, ['RECCOBEATS_HTTP_503']);
});

test('applyAudioFeaturesToTracks preserves existing fields and derives camelot from existing key/mode', () => {
  const tracks = [
    { id: 'trackExisting12345', bpm: 126, key: 0, mode: 1, camelot: '', energy: 0.7 },
    { id: 'trackMissing123456', bpm: null, key: null, mode: null, camelot: '', energy: null },
    { id: 'trackComplete12345', bpm: 110, key: 5, mode: 0, camelot: '4A', energy: 0.5 }
  ];

  assert.equal(trackNeedsAudioFeatures(tracks[0]), true);
  assert.equal(trackNeedsAudioFeatures(tracks[1]), true);
  assert.equal(trackNeedsAudioFeatures(tracks[2]), false);

  const updated = applyAudioFeaturesToTracks(tracks, {
    trackMissing123456: { key: 7, mode: 0, bpm: 122.4, energy: 0.81, camelot: '6A' }
  });

  assert.equal(updated, 2);
  assert.equal(tracks[0].camelot, '8B');
  assert.equal(tracks[1].bpm, 122.4);
  assert.equal(tracks[1].camelot, '6A');
  assert.equal(tracks[1].energy, 0.81);
  assert.equal(tracks[2].camelot, '4A');
});

test('sanitizeTrackIds deduplicates and filters invalid IDs', () => {
  assert.deepEqual(
    sanitizeTrackIds(['4whkhyXTrTgHKZzkUvdwoq', 'bad!', '4whkhyXTrTgHKZzkUvdwoq', '', null]),
    ['4whkhyXTrTgHKZzkUvdwoq']
  );
});

test('api/audio-features rejects non-POST requests with 405', async () => {
  const headers = {};
  let statusCode = 0;
  let body = null;
  const res = {
    setHeader(name, value) {
      headers[name] = value;
    },
    status(code) {
      statusCode = code;
      return this;
    },
    json(payload) {
      body = payload;
      return this;
    }
  };

  await audioFeaturesHandler({ method: 'GET', headers: {} }, res);
  assert.equal(statusCode, 405);
  assert.equal(headers.Allow, 'POST');
  assert.equal(body.error, 'METHOD_NOT_ALLOWED');
});
