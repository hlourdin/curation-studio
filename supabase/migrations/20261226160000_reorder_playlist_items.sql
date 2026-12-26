-- Persist manual/sorted track order for a playlist in Supabase (V2-022).
-- Updates playlist_items.position and bumps playlists.revision so the next
-- create_public_release() picks up the new track order.

create or replace function public.reorder_playlist_items(
  target_playlist_id uuid,
  ordered_item_ids uuid[]
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  updated_playlist public.playlists;
  item_id uuid;
  idx integer := 0;
begin
  if not public.is_curator() then
    raise exception using errcode = '42501', message = 'CURATOR_REQUIRED';
  end if;

  if target_playlist_id is null
     or ordered_item_ids is null
     or array_length(ordered_item_ids, 1) is null then
    raise exception using errcode = '22023', message = 'INVALID_TRACK_ORDER';
  end if;

  perform 1
  from public.playlists
  where id = target_playlist_id
    and owner_id = auth.uid();

  if not found then
    raise exception using errcode = '42501', message = 'PLAYLIST_NOT_FOUND';
  end if;

  foreach item_id in array ordered_item_ids
  loop
    update public.playlist_items
    set position = idx,
        revision = revision + 1
    where id = item_id
      and playlist_id = target_playlist_id
      and owner_id = auth.uid()
      and not removed_from_source
      and position is distinct from idx;
    idx := idx + 1;
  end loop;

  update public.playlists
  set revision = revision + 1
  where id = target_playlist_id
    and owner_id = auth.uid()
  returning * into updated_playlist;

  return jsonb_build_object(
    'playlistRevision', updated_playlist.revision,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'revision', revision))
      from public.playlist_items
      where playlist_id = target_playlist_id
        and owner_id = auth.uid()
        and not removed_from_source
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.reorder_playlist_items(uuid, uuid[]) from public;
grant execute on function public.reorder_playlist_items(uuid, uuid[]) to authenticated;
