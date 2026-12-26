-- Prevent background metadata enrichment (year/label/audio features) from
-- bumping playlist_items.revision, which is reserved for editorial comment
-- optimistic concurrency control (avoids false EDIT_CONFLICT in the Studio).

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
      energy = coalesce(v_energy, energy)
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
