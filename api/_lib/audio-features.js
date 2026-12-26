import { getCamelot } from '../../src/utils/camelot.js';

export const RECCOBEATS_AUDIO_FEATURES_URL = 'https://api.reccobeats.com/v1/audio-features';
export const RECCOBEATS_MAX_BATCH_SIZE = 40;
const DEFAULT_BATCH_DELAY_MS = 250;
const MAX_RETRY_AFTER_MS = 5000;
const SPOTIFY_ID_PATTERN = /^[A-Za-z0-9]{10,40}$/;

function extractSpotifyTrackId(entry, requestedSet) {
  if (typeof entry?.href === 'string') {
    const match = entry.href.match(/track\/([A-Za-z0-9]+)/);
    if (match && (!requestedSet || requestedSet.has(match[1]))) {
      return match[1];
    }
  }
  if (typeof entry?.spotifyId === 'string' && (!requestedSet || requestedSet.has(entry.spotifyId))) {
    return entry.spotifyId;
  }
  if (typeof entry?.id === 'string' && (!requestedSet || requestedSet.has(entry.id))) {
    return entry.id;
  }
  return null;
}

export function normalizeAudioFeature(entry) {
  if (!entry || typeof entry !== 'object') return null;

  const rawKey = entry.key;
  const key =
    typeof rawKey === 'number' && Number.isInteger(rawKey) && rawKey >= 0 && rawKey <= 11
      ? rawKey
      : null;

  const rawMode = entry.mode;
  const mode = rawMode === 0 || rawMode === 1 ? rawMode : null;

  const rawTempo = entry.tempo;
  const bpm =
    typeof rawTempo === 'number' && Number.isFinite(rawTempo) && rawTempo > 0
      ? Math.round(rawTempo * 100) / 100
      : null;

  const rawEnergy = entry.energy;
  const energy =
    typeof rawEnergy === 'number' && Number.isFinite(rawEnergy) && rawEnergy >= 0 && rawEnergy <= 1
      ? Math.round(rawEnergy * 10000) / 10000
      : null;

  const camelot = key !== null && mode !== null ? getCamelot(key, mode) : null;

  if (key === null && mode === null && bpm === null && energy === null) {
    return null;
  }

  return { key, mode, bpm, energy, camelot };
}

function parseRetryAfterMs(headerValue) {
  if (!headerValue) return 1000;
  const seconds = Number(headerValue);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(Math.round(seconds * 1000), MAX_RETRY_AFTER_MS);
  }
  return 1000;
}

function defaultSleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function sanitizeTrackIds(trackIds) {
  if (!Array.isArray(trackIds)) return [];
  const unique = [];
  const seen = new Set();
  for (const rawId of trackIds) {
    if (typeof rawId !== 'string') continue;
    const id = rawId.trim();
    if (!id || !SPOTIFY_ID_PATTERN.test(id) || seen.has(id)) continue;
    seen.add(id);
    unique.push(id);
  }
  return unique;
}

/**
 * Fetches audio features (key, mode, bpm, energy, camelot) from ReccoBeats
 * in batches of 40 Spotify track IDs with 429 retry handling.
 */
export async function fetchReccoBeatsAudioFeatures(
  trackIds,
  {
    fetchImpl = globalThis.fetch,
    sleepImpl = defaultSleep,
    batchDelayMs = DEFAULT_BATCH_DELAY_MS,
    maxRetries = 1
  } = {}
) {
  const uniqueIds = sanitizeTrackIds(trackIds);
  const features = {};
  const errors = [];

  if (uniqueIds.length === 0) {
    return {
      source: 'reccobeats',
      features,
      requested: 0,
      matched: 0,
      failedBatches: 0,
      errors
    };
  }

  const requestedSet = new Set(uniqueIds);
  let failedBatches = 0;

  for (let offset = 0; offset < uniqueIds.length; offset += RECCOBEATS_MAX_BATCH_SIZE) {
    if (offset > 0 && batchDelayMs > 0) {
      await sleepImpl(batchDelayMs);
    }

    const chunk = uniqueIds.slice(offset, offset + RECCOBEATS_MAX_BATCH_SIZE);
    const url = `${RECCOBEATS_AUDIO_FEATURES_URL}?ids=${encodeURIComponent(chunk.join(','))}`;

    let response = null;
    let attempt = 0;
    let networkError = null;

    while (attempt <= maxRetries) {
      try {
        networkError = null;
        response = await fetchImpl(url, {
          headers: { Accept: 'application/json' }
        });
      } catch (err) {
        networkError = err;
        response = null;
        break;
      }

      if (response.status === 429 && attempt < maxRetries) {
        const waitMs = parseRetryAfterMs(response.headers?.get?.('retry-after'));
        await sleepImpl(waitMs);
        attempt += 1;
        continue;
      }
      break;
    }

    if (networkError || !response) {
      failedBatches += 1;
      errors.push(`RECCOBEATS_NETWORK_ERROR:${networkError?.message || 'unknown'}`);
      continue;
    }

    if (!response.ok) {
      failedBatches += 1;
      errors.push(`RECCOBEATS_HTTP_${response.status}`);
      continue;
    }

    const payload = await response.json();
    const entries = Array.isArray(payload?.content)
      ? payload.content
      : Array.isArray(payload?.audio_features)
        ? payload.audio_features
        : Array.isArray(payload)
          ? payload
          : [];

    for (const entry of entries) {
      const spotifyId = extractSpotifyTrackId(entry, requestedSet);
      if (!spotifyId) continue;
      const normalized = normalizeAudioFeature(entry);
      if (normalized) {
        features[spotifyId] = normalized;
      }
    }
  }

  return {
    source: 'reccobeats',
    features,
    requested: uniqueIds.length,
    matched: Object.keys(features).length,
    failedBatches,
    errors
  };
}

export function trackNeedsAudioFeatures(track) {
  if (!track || !track.id) return false;
  const hasBpm = typeof track.bpm === 'number' && Number.isFinite(track.bpm) && track.bpm > 0;
  const hasEnergy =
    typeof track.energy === 'number' &&
    Number.isFinite(track.energy) &&
    track.energy >= 0 &&
    track.energy <= 1;
  const hasCamelot = typeof track.camelot === 'string' && track.camelot.trim() !== '';
  return !hasBpm || !hasEnergy || !hasCamelot;
}

export function applyAudioFeaturesToTracks(tracks, featuresById) {
  let updatedCount = 0;

  for (const track of tracks || []) {
    if (!track) continue;
    let trackChanged = false;

    const feature = track.id ? featuresById?.[track.id] : null;
    if (feature) {
      if ((track.key === undefined || track.key === null) && feature.key !== null) {
        track.key = feature.key;
        trackChanged = true;
      }
      if ((track.mode === undefined || track.mode === null) && feature.mode !== null) {
        track.mode = feature.mode;
        trackChanged = true;
      }
      if ((track.bpm === undefined || track.bpm === null) && feature.bpm !== null) {
        track.bpm = feature.bpm;
        trackChanged = true;
      }
      if ((track.energy === undefined || track.energy === null) && feature.energy !== null) {
        track.energy = feature.energy;
        trackChanged = true;
      }
      if (!String(track.camelot || '').trim() && feature.camelot) {
        track.camelot = feature.camelot;
        trackChanged = true;
      }
    }

    // Derive Camelot locally if key/mode are already present without a camelot code.
    if (
      !String(track.camelot || '').trim() &&
      typeof track.key === 'number' &&
      typeof track.mode === 'number'
    ) {
      const derived = getCamelot(track.key, track.mode);
      if (derived) {
        track.camelot = derived;
        trackChanged = true;
      }
    }

    if (trackChanged) updatedCount += 1;
  }

  return updatedCount;
}
