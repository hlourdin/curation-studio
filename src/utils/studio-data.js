import { supabase } from './supabase.js';

const WRITE_TIMEOUT_MS = 15_000;

function requireClient() {
  if (!supabase) throw new Error('SUPABASE_NOT_CONFIGURED');
  return supabase;
}

async function withWriteTimeout(operation, errorCode) {
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = window.setTimeout(() => reject(new Error(errorCode)), WRITE_TIMEOUT_MS);
  });

  try {
    return await Promise.race([Promise.resolve(operation), timeout]);
  } finally {
    window.clearTimeout(timeoutId);
  }
}

function playlistFromRow(row) {
  const tracks = (row.playlist_items || [])
    .filter(item => !item.removed_from_source)
    .sort((a, b) => a.position - b.position)
    .map((item, idx) => ({
      id: item.spotify_track_id || item.occurrence_key,
      position: typeof item.position === 'number' ? item.position : idx,
      title: item.title,
      artist: item.artist,
      artists: item.artists || [],
      album: item.album,
      year: item.release_year || '',
      label: item.record_label || '',
      bpm: item.bpm !== null && item.bpm !== undefined ? Number(item.bpm) : null,
      key: item.musical_key !== null && item.musical_key !== undefined ? Number(item.musical_key) : null,
      mode: item.musical_mode !== null && item.musical_mode !== undefined ? Number(item.musical_mode) : null,
      camelot: item.camelot || '',
      energy: item.energy !== null && item.energy !== undefined ? Number(item.energy) : null,
      image: item.image_url,
      url: item.spotify_url,
      previewUrl: item.preview_url,
      comment: item.comment,
      _dbId: item.id,
      _revision: item.revision,
      _occurrenceKey: item.occurrence_key
    }));

  return {
    id: row.spotify_playlist_id,
    name: row.editorial_name || row.imported_name,
    description: row.editorial_description ?? row.imported_description,
    spotifyUrl: row.spotify_url,
    coverImage: row.cover_image_url,
    order: row.display_order,
    tracks,
    _dbId: row.id,
    _revision: row.revision,
    _spotifySnapshotId: row.spotify_snapshot_id,
    _lastSyncedAt: row.last_synced_at,
    _autoSync: row.auto_sync,
    _lastSyncStatus: row.last_sync_status
  };
}

export async function loadStudioPlaylists() {
  const client = requireClient();
  const { data, error } = await client
    .from('playlists')
    .select(`
      *,
      playlist_items (*)
    `)
    .eq('archived', false)
    .order('display_order', { ascending: true });

  if (error) throw error;

  return Object.fromEntries(
    (data || []).map(row => [row.slug, playlistFromRow(row)])
  );
}

export async function saveTrackComment(track, comment) {
  const client = requireClient();
  if (!track._dbId || !track._revision) throw new Error('TRACK_NOT_PERSISTED');

  const { data, error } = await withWriteTimeout(
    client.rpc('save_playlist_item_comment', {
      item_id: track._dbId,
      expected_revision: track._revision,
      new_comment: comment
    }),
    'COMMENT_SAVE_TIMEOUT'
  );

  if (error) {
    const conflict = error.code === '40001' || error.message?.includes('EDIT_CONFLICT');
    const wrapped = new Error(conflict ? 'EDIT_CONFLICT' : 'COMMENT_SAVE_FAILED');
    wrapped.cause = error;
    throw wrapped;
  }

  return Array.isArray(data) ? data[0] : data;
}

export async function savePlaylistDescription(playlist, description) {
  const client = requireClient();
  if (!playlist._dbId || !playlist._revision) throw new Error('PLAYLIST_NOT_PERSISTED');

  const { data, error } = await client.rpc('save_playlist_description', {
    target_playlist_id: playlist._dbId,
    expected_revision: playlist._revision,
    new_description: description
  });

  if (error) {
    const conflict = error.code === '40001' || error.message?.includes('EDIT_CONFLICT');
    const wrapped = new Error(conflict ? 'EDIT_CONFLICT' : 'DESCRIPTION_SAVE_FAILED');
    wrapped.cause = error;
    throw wrapped;
  }

  return Array.isArray(data) ? data[0] : data;
}

export async function savePlaylistOrder(sortedPlaylists) {
  const client = requireClient();
  const ids = sortedPlaylists.map(playlist => playlist._dbId);
  if (ids.some(id => !id)) throw new Error('PLAYLIST_NOT_PERSISTED');
  const { data, error } = await client.rpc('reorder_playlists', {
    ordered_playlist_ids: ids
  });
  if (error) throw error;
  return data;
}

export async function saveTracksOrder(playlist, orderedTracks) {
  const client = requireClient();
  if (!playlist?._dbId) throw new Error('PLAYLIST_NOT_PERSISTED');
  const itemIds = (orderedTracks || []).map(track => track?._dbId);
  if (itemIds.length === 0 || itemIds.some(id => !id)) {
    throw new Error('TRACK_NOT_PERSISTED');
  }
  const { data, error } = await withWriteTimeout(
    client.rpc('reorder_playlist_items', {
      target_playlist_id: playlist._dbId,
      ordered_item_ids: itemIds
    }),
    'TRACK_REORDER_TIMEOUT'
  );
  if (error) throw error;
  const result = Array.isArray(data) ? data[0] : data;
  if (result?.playlistRevision) {
    playlist._revision = result.playlistRevision;
  }
  if (Array.isArray(result?.items)) {
    const revById = new Map(result.items.map(item => [item.id, item.revision]));
    for (const track of orderedTracks) {
      if (track?._dbId && revById.has(track._dbId)) {
        track._revision = revById.get(track._dbId);
      }
    }
  }
  return result;
}

export async function archivePlaylist(playlist) {
  const client = requireClient();
  const { data, error } = await client
    .from('playlists')
    .update({ archived: true, revision: playlist._revision + 1 })
    .eq('id', playlist._dbId)
    .eq('revision', playlist._revision)
    .select('id')
    .single();

  if (error) throw error;
  return data;
}

export async function setPlaylistAutoSync(playlist, enabled) {
  const client = requireClient();
  const { data, error } = await client
    .from('playlists')
    .update({ auto_sync: enabled, revision: playlist._revision + 1 })
    .eq('id', playlist._dbId)
    .eq('revision', playlist._revision)
    .select('id, revision, auto_sync')
    .single();
  if (error) throw error;
  return data;
}

function withOccurrenceKeys(tracks) {
  const occurrences = new Map();
  return tracks.map((track, index) => {
    const identity = track.id || `${track.title || ''}:${track.artist || ''}`;
    const occurrence = (occurrences.get(identity) || 0) + 1;
    occurrences.set(identity, occurrence);
    return {
      ...track,
      occurrenceKey: `${identity}:${occurrence}`,
      position: index
    };
  });
}

export async function syncSpotifyPlaylist(playlist, slug) {
  const client = requireClient();
  const payload = {
    ...playlist,
    slug,
    snapshotId: playlist.snapshotId || null,
    coverImage: playlist.coverImage || playlist.image || playlist.tracks?.[0]?.image || '',
    tracks: withOccurrenceKeys(playlist.tracks || [])
  };

  const { data, error } = await client.rpc('sync_spotify_playlist', {
    playlist_payload: payload
  });

  if (error) throw error;
  return Array.isArray(data) ? data[0] : data;
}

export async function createPublicRelease() {
  const client = requireClient();
  const { data, error } = await client.rpc('create_public_release');
  if (error) throw error;
  return Array.isArray(data) ? data[0] : data;
}

/** Persists enriched track metadata (year/label and audio features) onto playlist_items. */
export async function saveTracksMetadata(tracks) {
  const client = requireClient();
  const items = (tracks || [])
    .filter((track) => {
      if (!track?._dbId) return false;
      const hasYearOrLabel = Boolean(String(track.year || '').trim() || String(track.label || '').trim());
      const hasAudio =
        (typeof track.bpm === 'number' && Number.isFinite(track.bpm) && track.bpm > 0) ||
        (typeof track.key === 'number' && Number.isInteger(track.key) && track.key >= 0 && track.key <= 11) ||
        track.mode === 0 ||
        track.mode === 1 ||
        Boolean(String(track.camelot || '').trim()) ||
        (typeof track.energy === 'number' && Number.isFinite(track.energy) && track.energy >= 0 && track.energy <= 1);
      return hasYearOrLabel || hasAudio;
    })
    .map((track) => {
      const item = { id: track._dbId };
      const year = String(track.year || '').trim();
      const label = String(track.label || '').trim();
      const camelot = String(track.camelot || '').trim();
      if (year) item.year = year;
      if (label) item.label = label;
      if (typeof track.bpm === 'number' && Number.isFinite(track.bpm) && track.bpm > 0) {
        item.bpm = track.bpm;
      }
      if (typeof track.key === 'number' && Number.isInteger(track.key) && track.key >= 0 && track.key <= 11) {
        item.key = track.key;
      }
      if (track.mode === 0 || track.mode === 1) {
        item.mode = track.mode;
      }
      if (camelot) item.camelot = camelot;
      if (typeof track.energy === 'number' && Number.isFinite(track.energy) && track.energy >= 0 && track.energy <= 1) {
        item.energy = track.energy;
      }
      return item;
    });
  if (items.length === 0) return 0;

  const { data, error } = await client.rpc('save_playlist_items_metadata', { items });
  if (error) throw error;
  return typeof data === 'number' ? data : 0;
}

export async function recordActivity(event) {
  const client = requireClient();
  const {
    data: { user }
  } = await client.auth.getUser();
  if (!user) return;

  await client.from('activity_events').insert({
    owner_id: user.id,
    operation: event.operation,
    entity_type: event.entityType || null,
    entity_id: event.entityId || null,
    outcome: event.outcome,
    correlation_id: event.correlationId,
    error_code: event.errorCode || null,
    duration_ms: event.durationMs ?? null,
    metadata: event.metadata || {}
  });
}
