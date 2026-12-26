import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import {
  applyAudioFeaturesToTracks,
  fetchReccoBeatsAudioFeatures,
  trackNeedsAudioFeatures
} from '../api/_lib/audio-features.js';
import { getCamelot } from '../src/utils/camelot.js';

dotenv.config();

const apply = process.argv.includes('--apply');
const localMode = process.argv.includes('--local');
const localFilePath = path.resolve('src/data/playlists-data.json');

async function backfillLocalJson() {
  const playlists = JSON.parse(fs.readFileSync(localFilePath, 'utf8'));
  const allTracks = [];
  for (const playlist of Object.values(playlists)) {
    if (Array.isArray(playlist?.tracks)) {
      allTracks.push(...playlist.tracks);
    }
  }

  const missingTracks = allTracks.filter(trackNeedsAudioFeatures);
  const trackIds = missingTracks.map(track => track.id).filter(Boolean);
  const audioResult = await fetchReccoBeatsAudioFeatures(trackIds);
  const updatedCount = applyAudioFeaturesToTracks(allTracks, audioResult.features);

  const summary = {
    mode: apply ? 'apply' : 'dry-run',
    target: 'local-json',
    file: localFilePath,
    playlists: Object.keys(playlists).length,
    totalTracks: allTracks.length,
    requestedUniqueIds: audioResult.requested,
    matchedUniqueIds: audioResult.matched,
    updatedTracks: updatedCount,
    failedBatches: audioResult.failedBatches,
    errors: audioResult.errors
  };
  console.log(JSON.stringify(summary, null, 2));

  if (apply && updatedCount > 0) {
    fs.writeFileSync(localFilePath, `${JSON.stringify(playlists, null, 2)}\n`, 'utf8');
    console.log('src/data/playlists-data.json mis à jour.');
  }
}

async function backfillSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('BACKFILL_CONFIGURATION_MISSING: SUPABASE_URL and SUPABASE_SECRET_KEY/SUPABASE_SERVICE_ROLE_KEY required');
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  const { data: items, error } = await supabase
    .from('playlist_items')
    .select('id, playlist_id, spotify_track_id, bpm, musical_key, musical_mode, camelot, energy, revision')
    .eq('removed_from_source', false)
    .not('spotify_track_id', 'is', null);
  if (error) throw error;

  const normalizedItems = (items || []).map(row => ({
    _row: row,
    id: row.spotify_track_id,
    bpm: row.bpm !== null && row.bpm !== undefined ? Number(row.bpm) : null,
    key: row.musical_key !== null && row.musical_key !== undefined ? Number(row.musical_key) : null,
    mode: row.musical_mode !== null && row.musical_mode !== undefined ? Number(row.musical_mode) : null,
    camelot: row.camelot || '',
    energy: row.energy !== null && row.energy !== undefined ? Number(row.energy) : null
  }));

  const missing = normalizedItems.filter(trackNeedsAudioFeatures);
  const audioResult = await fetchReccoBeatsAudioFeatures(missing.map(item => item.id));

  const updates = [];
  for (const item of normalizedItems) {
    const feature = audioResult.features[item.id];
    const nextKey = item.key ?? feature?.key ?? null;
    const nextMode = item.mode ?? feature?.mode ?? null;
    const nextBpm = item.bpm ?? feature?.bpm ?? null;
    const nextEnergy = item.energy ?? feature?.energy ?? null;
    const nextCamelot =
      item.camelot ||
      feature?.camelot ||
      (nextKey !== null && nextMode !== null ? getCamelot(nextKey, nextMode) || '' : '');

    const changed =
      nextBpm !== item.bpm ||
      nextKey !== item.key ||
      nextMode !== item.mode ||
      nextCamelot !== item.camelot ||
      nextEnergy !== item.energy;

    if (changed) {
      updates.push({
        id: item._row.id,
        revision: (item._row.revision || 1) + 1,
        bpm: nextBpm,
        musical_key: nextKey,
        musical_mode: nextMode,
        camelot: nextCamelot,
        energy: nextEnergy
      });
    }
  }

  let persisted = 0;
  if (apply) {
    for (const update of updates) {
      const { error: updateError } = await supabase
        .from('playlist_items')
        .update({
          bpm: update.bpm,
          musical_key: update.musical_key,
          musical_mode: update.musical_mode,
          camelot: update.camelot,
          energy: update.energy,
          revision: update.revision
        })
        .eq('id', update.id);
      if (updateError) throw updateError;
      persisted += 1;
    }
  }

  console.log(
    JSON.stringify(
      {
        mode: apply ? 'apply' : 'dry-run',
        target: 'supabase',
        scannedItems: normalizedItems.length,
        missingItems: missing.length,
        requestedUniqueIds: audioResult.requested,
        matchedUniqueIds: audioResult.matched,
        pendingUpdates: updates.length,
        persistedUpdates: persisted,
        failedBatches: audioResult.failedBatches,
        errors: audioResult.errors
      },
      null,
      2
    )
  );
}

if (localMode) {
  await backfillLocalJson();
} else {
  await backfillSupabase();
}
