-- ---------------------------------------------------------------------------
-- Per-host hourly Reels upload quota.
--
-- The hourly cap used to be an IP-keyed HTTP rate limit, so hosts sharing a
-- network shared one quota, and one host could get round it by changing IP.
-- The quota is now counted per authenticated host account, in the database.
--
-- Policy (also documented in docs/REELS.md):
--   * An upload counts once it is ACCEPTED: the server stored it and created a
--     reel record. It keeps counting for one hour, whatever happens next
--     (processing failure, rejection, archiving), so upload-and-delete loops
--     cannot reset the quota.
--   * Uploads refused before acceptance (bad type, too short or long, too
--     large, interrupted, quota already reached) do not count here; the API
--     limits those attempts separately, per account.
--   * Admin reprocessing does not create a reel record and does not count.
--
-- Concurrency: the function takes a transaction-scoped advisory lock per host.
-- The API calls it in the same transaction that inserts the reel, so two
-- parallel uploads from one host are serialised and cannot both take the last
-- slot.
-- ---------------------------------------------------------------------------

create function public.reel_upload_quota(p_limit int)
returns table (used int, quota int, retry_after_seconds int)
language plpgsql
security definer set search_path = public
as $$
declare
  v_oldest timestamptz;
begin
  if auth.uid() is null then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if p_limit is null or p_limit < 1 then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('reel_upload_quota:' || auth.uid()::text, 0));

  select count(*)::int into used
    from public.property_reels
   where host_user_id = auth.uid() and created_at > now() - interval '1 hour';

  -- A slot frees up when the (used - limit + 1)-th oldest counted upload is an hour old.
  if used >= p_limit then
    select created_at into v_oldest
      from public.property_reels
     where host_user_id = auth.uid() and created_at > now() - interval '1 hour'
     order by created_at
     offset used - p_limit
     limit 1;
  end if;

  quota := p_limit;
  retry_after_seconds := case
    when used >= p_limit then greatest(1, ceil(extract(epoch from (v_oldest + interval '1 hour' - now())))::int)
    else 0 end;
  return next;
end;
$$;

revoke execute on function public.reel_upload_quota(int) from public, anon;
grant execute on function public.reel_upload_quota(int) to authenticated;

create index if not exists property_reels_host_created_idx
  on public.property_reels (host_user_id, created_at desc);
