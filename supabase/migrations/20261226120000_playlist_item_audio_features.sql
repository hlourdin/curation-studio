-- Persist Studio-only audio features (BPM, musical key/mode, Camelot, energy)
-- on playlist_items and update sync + batch metadata RPCs.
-- Public releases (create_public_release) intentionally omit these fields.

alter table public.playlist_items
  add column if not exists bpm numeric(6,2),
  add column if not exists musical_key smallint
    check (musical_key is null or (musical_key >= 0 and musical_key <= 11)),
  add column if not exists musical_mode smallint
    check (musical_mode is null or musical_mode in (0, 1)),
  add column if not exists camelot text not null default '',
  add column if not exists energy numeric(5,4)
    check (energy is null or (energy >= 0 and energy <= 1));

create or replace function public.sync_spotify_playlist(
  playlist_payload jsonb
)
returns public.playlists
language plpgsql
security invoker
set search_path = public
as $$
declare
  saved_playlist public.playlists;
  track_payload jsonb;
  track_position integer;
  v_bpm numeric(6,2);
  v_key smallint;
  v_mode smallint;
  v_camelot text;
  v_energy numeric(5,4);
begin
  if not public.is_curator() then
    raise exception using errcode = '42501', message = 'CURATOR_REQUIRED';
  end if;

  if coalesce(playlist_payload->>'id', '') = ''
     or coalesce(playlist_payload->>'slug', '') = ''
     or jsonb_typeof(playlist_payload->'tracks') <> 'array' then
    raise exception using errcode = '22023', message = 'INVALID_SPOTIFY_PAYLOAD';
  end if;

  insert into public.playlists (
    owner_id,
    spotify_playlist_id,
    slug,
    imported_name,
    imported_description,
    spotify_url,
    cover_image_url,
    display_order,
    spotify_snapshot_id,
    last_synced_at,
    last_sync_status
  ) values (
    auth.uid(),
    playlist_payload->>'id',
    playlist_payload->>'slug',
    playlist_payload->>'name',
    coalesce(playlist_payload->>'description', ''),
    coalesce(playlist_payload->>'spotifyUrl', ''),
    coalesce(playlist_payload->>'coverImage', ''),
    coalesce((playlist_payload->>'order')::integer, (
      select coalesce(max(display_order), 0) + 1
      from public.playlists where owner_id = auth.uid()
    )),
    playlist_payload->>'snapshotId',
    now(),
    'succeeded'
  )
  on conflict (owner_id, spotify_playlist_id)
  do update set
    imported_name = excluded.imported_name,
    imported_description = excluded.imported_description,
    spotify_url = excluded.spotify_url,
    cover_image_url = excluded.cover_image_url,
    spotify_snapshot_id = excluded.spotify_snapshot_id,
    last_synced_at = excluded.last_synced_at,
    last_sync_status = 'succeeded',
    last_sync_error_code = null,
    revision = public.playlists.revision + 1
  returning * into saved_playlist;

  update public.playlist_items
  set removed_from_source = true
  where playlist_id = saved_playlist.id;

  for track_payload, track_position in
    select value, (ordinality - 1)::integer
    from jsonb_array_elements(playlist_payload->'tracks') with ordinality
  loop
    v_bpm := case
      when nullif(track_payload->>'bpm', '') is not null
           and (track_payload->>'bpm')::numeric > 0
      then round((track_payload->>'bpm')::numeric, 2)::numeric(6,2)
      else null
    end;
    v_key := case
      when nullif(track_payload->>'key', '') is not null
           and (track_payload->>'key')::smallint between 0 and 11
      then (track_payload->>'key')::smallint
      else null
    end;
    v_mode := case
      when nullif(track_payload->>'mode', '') is not null
           and (track_payload->>'mode')::smallint in (0, 1)
      then (track_payload->>'mode')::smallint
      else null
    end;
    v_camelot := coalesce(nullif(trim(track_payload->>'camelot'), ''), '');
    v_energy := case
      when nullif(track_payload->>'energy', '') is not null
           and (track_payload->>'energy')::numeric between 0 and 1
      then round((track_payload->>'energy')::numeric, 4)::numeric(5,4)
      else null
    end;

    insert into public.playlist_items (
      playlist_id,
      owner_id,
      spotify_track_id,
      occurrence_key,
      position,
      title,
      artist,
      artists,
      album,
      release_year,
      record_label,
      bpm,
      musical_key,
      musical_mode,
      camelot,
      energy,
      image_url,
      spotify_url,
      preview_url,
      removed_from_source
    ) values (
      saved_playlist.id,
      auth.uid(),
      nullif(track_payload->>'id', ''),
      track_payload->>'occurrenceKey',
      track_position,
      track_payload->>'title',
      coalesce(track_payload->>'artist', ''),
      coalesce(track_payload->'artists', '[]'::jsonb),
      coalesce(track_payload->>'album', ''),
      coalesce(track_payload->>'year', ''),
      coalesce(track_payload->>'label', ''),
      v_bpm,
      v_key,
      v_mode,
      v_camelot,
      v_energy,
      coalesce(track_payload->>'image', ''),
      coalesce(track_payload->>'url', ''),
      coalesce(track_payload->>'previewUrl', ''),
      false
    )
    on conflict (playlist_id, occurrence_key)
    do update set
      spotify_track_id = excluded.spotify_track_id,
      position = excluded.position,
      title = excluded.title,
      artist = excluded.artist,
      artists = excluded.artists,
      album = excluded.album,
      release_year = coalesce(nullif(excluded.release_year, ''), public.playlist_items.release_year),
      record_label = coalesce(nullif(excluded.record_label, ''), public.playlist_items.record_label),
      bpm = coalesce(excluded.bpm, public.playlist_items.bpm),
      musical_key = coalesce(excluded.musical_key, public.playlist_items.musical_key),
      musical_mode = coalesce(excluded.musical_mode, public.playlist_items.musical_mode),
      camelot = coalesce(nullif(excluded.camelot, ''), public.playlist_items.camelot),
      energy = coalesce(excluded.energy, public.playlist_items.energy),
      image_url = excluded.image_url,
      spotify_url = excluded.spotify_url,
      preview_url = excluded.preview_url,
      removed_from_source = false,
      revision = public.playlist_items.revision + 1;
  end loop;

  return saved_playlist;
end;
$$;

create or replace function public.sync_spotify_playlist_as_owner(
  target_owner uuid,
  playlist_payload jsonb
)
returns public.playlists
language plpgsql
security definer
set search_path = public
as $$
declare
  saved_playlist public.playlists;
  track_payload jsonb;
  track_position integer;
  v_bpm numeric(6,2);
  v_key smallint;
  v_mode smallint;
  v_camelot text;
  v_energy numeric(5,4);
begin
  if auth.role() <> 'service_role' then
    raise exception using errcode = '42501', message = 'SERVICE_ROLE_REQUIRED';
  end if;

  if not exists (
    select 1 from public.curators where user_id = target_owner and active
  ) then
    raise exception using errcode = '42501', message = 'CURATOR_REQUIRED';
  end if;

  insert into public.playlists (
    owner_id, spotify_playlist_id, slug, imported_name, imported_description,
    spotify_url, cover_image_url, display_order, spotify_snapshot_id,
    last_synced_at, last_sync_status
  ) values (
    target_owner,
    playlist_payload->>'id',
    playlist_payload->>'slug',
    playlist_payload->>'name',
    coalesce(playlist_payload->>'description', ''),
    coalesce(playlist_payload->>'spotifyUrl', ''),
    coalesce(playlist_payload->>'coverImage', ''),
    coalesce((playlist_payload->>'order')::integer, (
      select coalesce(max(display_order), 0) + 1
      from public.playlists where owner_id = target_owner
    )),
    playlist_payload->>'snapshotId',
    now(),
    'succeeded'
  )
  on conflict (owner_id, spotify_playlist_id)
  do update set
    imported_name = excluded.imported_name,
    imported_description = excluded.imported_description,
    spotify_url = excluded.spotify_url,
    cover_image_url = excluded.cover_image_url,
    spotify_snapshot_id = excluded.spotify_snapshot_id,
    last_synced_at = excluded.last_synced_at,
    last_sync_status = 'succeeded',
    last_sync_error_code = null,
    revision = public.playlists.revision + 1
  returning * into saved_playlist;

  update public.playlist_items
  set removed_from_source = true
  where playlist_id = saved_playlist.id;

  for track_payload, track_position in
    select value, (ordinality - 1)::integer
    from jsonb_array_elements(playlist_payload->'tracks') with ordinality
  loop
    v_bpm := case
      when nullif(track_payload->>'bpm', '') is not null
           and (track_payload->>'bpm')::numeric > 0
      then round((track_payload->>'bpm')::numeric, 2)::numeric(6,2)
      else null
    end;
    v_key := case
      when nullif(track_payload->>'key', '') is not null
           and (track_payload->>'key')::smallint between 0 and 11
      then (track_payload->>'key')::smallint
      else null
    end;
    v_mode := case
      when nullif(track_payload->>'mode', '') is not null
           and (track_payload->>'mode')::smallint in (0, 1)
      then (track_payload->>'mode')::smallint
      else null
    end;
    v_camelot := coalesce(nullif(trim(track_payload->>'camelot'), ''), '');
    v_energy := case
      when nullif(track_payload->>'energy', '') is not null
           and (track_payload->>'energy')::numeric between 0 and 1
      then round((track_payload->>'energy')::numeric, 4)::numeric(5,4)
      else null
    end;

    insert into public.playlist_items (
      playlist_id, owner_id, spotify_track_id, occurrence_key, position,
      title, artist, artists, album, release_year, record_label,
      bpm, musical_key, musical_mode, camelot, energy,
      image_url, spotify_url, preview_url, removed_from_source
    ) values (
      saved_playlist.id,
      target_owner,
      nullif(track_payload->>'id', ''),
      track_payload->>'occurrenceKey',
      track_position,
      track_payload->>'title',
      coalesce(track_payload->>'artist', ''),
      coalesce(track_payload->'artists', '[]'::jsonb),
      coalesce(track_payload->>'album', ''),
      coalesce(track_payload->>'year', ''),
      coalesce(track_payload->>'label', ''),
      v_bpm,
      v_key,
      v_mode,
      v_camelot,
      v_energy,
      coalesce(track_payload->>'image', ''),
      coalesce(track_payload->>'url', ''),
      coalesce(track_payload->>'previewUrl', ''),
      false
    )
    on conflict (playlist_id, occurrence_key)
    do update set
      spotify_track_id = excluded.spotify_track_id,
      position = excluded.position,
      title = excluded.title,
      artist = excluded.artist,
      artists = excluded.artists,
      album = excluded.album,
      release_year = coalesce(nullif(excluded.release_year, ''), public.playlist_items.release_year),
      record_label = coalesce(nullif(excluded.record_label, ''), public.playlist_items.record_label),
      bpm = coalesce(excluded.bpm, public.playlist_items.bpm),
      musical_key = coalesce(excluded.musical_key, public.playlist_items.musical_key),
      musical_mode = coalesce(excluded.musical_mode, public.playlist_items.musical_mode),
      camelot = coalesce(nullif(excluded.camelot, ''), public.playlist_items.camelot),
      energy = coalesce(excluded.energy, public.playlist_items.energy),
      image_url = excluded.image_url,
      spotify_url = excluded.spotify_url,
      preview_url = excluded.preview_url,
      removed_from_source = false,
      revision = public.playlist_items.revision + 1;
  end loop;

  return saved_playlist;
end;
$$;

-- Batch-save enriched track metadata (year/label and/or audio features)
-- without overwriting already populated columns when omitted from an item.
create or replace function public.save_playlist_items_metadata(items jsonb)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  item jsonb;
  updated_count integer := 0;
  touched integer;
  v_year text;
  v_label text;
  v_bpm numeric(6,2);
  v_key smallint;
  v_mode smallint;
  v_camelot text;
  v_energy numeric(5,4);
begin
  if not public.is_curator() then
    raise exception using errcode = '42501', message = 'CURATOR_REQUIRED';
  end if;

  if jsonb_typeof(items) <> 'array' then
    raise exception using errcode = '22023', message = 'INVALID_METADATA_PAYLOAD';
  end if;

  for item in select value from jsonb_array_elements(items)
  loop
    if coalesce(item->>'id', '') = '' then
      continue;
    end if;

    v_year := nullif(trim(coalesce(item->>'year', '')), '');
    v_label := nullif(trim(coalesce(item->>'label', '')), '');
    v_bpm := case
      when nullif(item->>'bpm', '') is not null
           and (item->>'bpm')::numeric > 0
      then round((item->>'bpm')::numeric, 2)::numeric(6,2)
      else null
    end;
    v_key := case
      when nullif(item->>'key', '') is not null
           and (item->>'key')::smallint between 0 and 11
      then (item->>'key')::smallint
      else null
    end;
    v_mode := case
      when nullif(item->>'mode', '') is not null
           and (item->>'mode')::smallint in (0, 1)
      then (item->>'mode')::smallint
      else null
    end;
    v_camelot := nullif(trim(coalesce(item->>'camelot', '')), '');
    v_energy := case
      when nullif(item->>'energy', '') is not null
           and (item->>'energy')::numeric between 0 and 1
      then round((item->>'energy')::numeric, 4)::numeric(5,4)
      else null
    end;

    update public.playlist_items
    set
      release_year = coalesce(v_year, release_year),
      record_label = coalesce(v_label, record_label),
      bpm = coalesce(v_bpm, bpm),
      musical_key = coalesce(v_key, musical_key),
      musical_mode = coalesce(v_mode, musical_mode),
      camelot = coalesce(v_camelot, camelot),
      energy = coalesce(v_energy, energy),
      revision = revision + 1
    where id = (item->>'id')::uuid
      and owner_id = auth.uid()
      and (
        (v_year is not null and release_year is distinct from v_year)
        or (v_label is not null and record_label is distinct from v_label)
        or (v_bpm is not null and bpm is distinct from v_bpm)
        or (v_key is not null and musical_key is distinct from v_key)
        or (v_mode is not null and musical_mode is distinct from v_mode)
        or (v_camelot is not null and camelot is distinct from v_camelot)
        or (v_energy is not null and energy is distinct from v_energy)
      );

    get diagnostics touched = row_count;
    updated_count := updated_count + touched;
  end loop;

  return updated_count;
end;
$$;

revoke all on function public.save_playlist_items_metadata(jsonb) from public;
grant execute on function public.save_playlist_items_metadata(jsonb) to authenticated;
