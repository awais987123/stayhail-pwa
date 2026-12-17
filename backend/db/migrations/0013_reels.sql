-- StayHail Reels: short property videos uploaded by hosts, processed with
-- FFmpeg on our own server, moderated by admins, and shown in a public feed.
--
-- Conventions followed (same as 0001-0012):
--   * every table has Row Level Security; reads are filtered by auth.uid();
--   * every state change goes through a SECURITY DEFINER function that does
--     its own checks (ownership, role, status) and raises a stable error code;
--   * admin actions re-check public.is_admin() and write public.audit_logs.
-- Reels are free: nothing here touches bookings, offers, payments or payouts.
--
-- Lifecycle
--   upload   -> processing_status 'queued'  (job row created), moderation 'pending_review'
--   worker   -> 'processing' -> 'ready' | 'failed'  (retries with backoff)
--   admin    -> approve (only when ready) -> is_published, published_at
--            -> reject (reason required)  -> never public
--   archive  -> archived_at set, unpublished (host or admin); files are kept
-- A reel is public only when ALL of: ready + approved + published + not
-- archived + property active + host role active.

create type public.reel_processing_status as enum ('uploaded', 'queued', 'processing', 'ready', 'failed');
create type public.reel_moderation_status as enum ('pending_review', 'approved', 'rejected');
create type public.reel_job_status as enum ('queued', 'running', 'done', 'failed');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.property_reels (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  host_user_id uuid not null references public.profiles (id) on delete cascade,
  caption text not null default '' check (char_length(caption) <= 300),
  -- Storage keys are relative to REELS_STORAGE_DIR and always server-generated.
  original_storage_key text not null check (original_storage_key ~ '^originals/[0-9a-f-]{36}\.mp4$'),
  video_storage_key text check (video_storage_key ~ '^processed/[0-9a-f-]{36}\.mp4$'),
  thumbnail_storage_key text check (thumbnail_storage_key ~ '^thumbnails/[0-9a-f-]{36}\.jpg$'),
  original_filename text check (char_length(original_filename) <= 255),
  mime_type text not null default 'video/mp4' check (mime_type = 'video/mp4'),
  file_size_bytes bigint not null check (file_size_bytes > 0),
  processed_size_bytes bigint check (processed_size_bytes > 0),
  thumbnail_size_bytes bigint check (thumbnail_size_bytes > 0),
  -- Source metadata from ffprobe at upload; replaced by output metadata after processing.
  duration_seconds numeric(6, 2) check (duration_seconds > 0),
  width int check (width > 0),
  height int check (height > 0),
  processing_status public.reel_processing_status not null default 'queued',
  processing_error text,
  processed_at timestamptz,
  moderation_status public.reel_moderation_status not null default 'pending_review',
  rejection_reason text check (char_length(rejection_reason) <= 1000),
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  is_published boolean not null default false,
  published_at timestamptz,
  archived_at timestamptz,
  archived_by uuid references public.profiles (id),
  -- Denormalised engagement counters, maintained by triggers / functions below.
  like_count int not null default 0 check (like_count >= 0),
  save_count int not null default 0 check (save_count >= 0),
  view_count int not null default 0 check (view_count >= 0),
  share_count int not null default 0 check (share_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Integrity: publication is impossible without processing + approval.
  constraint reel_published_requires_approval check (
    not is_published or (processing_status = 'ready' and moderation_status = 'approved'
                         and archived_at is null and published_at is not null
                         and video_storage_key is not null and thumbnail_storage_key is not null)
  ),
  constraint reel_ready_has_outputs check (
    processing_status <> 'ready' or (video_storage_key is not null and thumbnail_storage_key is not null)
  ),
  constraint reel_rejection_has_reason check (
    moderation_status <> 'rejected' or coalesce(btrim(rejection_reason), '') <> ''
  )
);

create index property_reels_property_id_idx on public.property_reels (property_id);
create index property_reels_host_created_idx on public.property_reels (host_user_id, created_at desc);
create index property_reels_moderation_idx on public.property_reels (moderation_status, created_at desc);
create index property_reels_processing_idx on public.property_reels (processing_status);
-- Feed: keyset pagination on (published_at, id) over public reels only.
create index property_reels_feed_idx on public.property_reels (published_at desc, id desc)
  where is_published and archived_at is null;

create table public.reel_likes (
  reel_id uuid not null references public.property_reels (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (reel_id, user_id)
);
create index reel_likes_user_idx on public.reel_likes (user_id, created_at desc);

create table public.reel_saves (
  reel_id uuid not null references public.property_reels (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (reel_id, user_id)
);
create index reel_saves_user_idx on public.reel_saves (user_id, created_at desc);

-- At most one row per viewer per reel per UTC day. viewer_key is
-- 'u:<user id>' for signed-in users, or 'a:<hmac>' for anonymous viewers:
-- an HMAC of the IP with a daily salt, computed by the API. No raw IP, user
-- agent or device data is stored.
create table public.reel_views (
  reel_id uuid not null references public.property_reels (id) on delete cascade,
  viewer_key text not null check (viewer_key ~ '^(u:[0-9a-f-]{36}|a:[0-9a-f]{32})$'),
  view_date date not null default (now() at time zone 'utc')::date,
  user_id uuid references public.profiles (id) on delete set null,
  watched_ms int not null check (watched_ms >= 0),
  created_at timestamptz not null default now(),
  primary key (reel_id, viewer_key, view_date)
);
create index reel_views_user_idx on public.reel_views (user_id) where user_id is not null;

-- PostgreSQL-backed processing queue (no Redis). Claimed with
-- FOR UPDATE SKIP LOCKED; a job stuck in 'running' past the timeout (crash,
-- restart) is reclaimed automatically.
create table public.reel_processing_jobs (
  id uuid primary key default gen_random_uuid(),
  reel_id uuid not null references public.property_reels (id) on delete cascade,
  queue text not null default 'default' check (queue ~ '^[a-z0-9_-]{1,40}$'),
  status public.reel_job_status not null default 'queued',
  attempts int not null default 0,
  max_attempts int not null default 3 check (max_attempts between 1 and 20),
  run_after timestamptz not null default now(),
  locked_at timestamptz,
  locked_by text,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index reel_jobs_claim_idx on public.reel_processing_jobs (queue, run_after) where status = 'queued';
create index reel_jobs_running_idx on public.reel_processing_jobs (locked_at) where status = 'running';
create unique index reel_jobs_one_active_per_reel on public.reel_processing_jobs (reel_id)
  where status in ('queued', 'running');

-- Per-host business limits, editable from the existing admin Config page.
insert into public.platform_config (key, value) values
  ('reels', '{"max_uploads_per_day": 20, "max_active_reels_per_property": 10}')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.property_reels enable row level security;
alter table public.reel_likes enable row level security;
alter table public.reel_saves enable row level security;
alter table public.reel_views enable row level security;
alter table public.reel_processing_jobs enable row level security;

-- Reels: hosts read their own, admins read all. Writes only via functions.
-- Travellers / anonymous users never read this table directly; the public
-- feed uses the public.published_reels view (safe columns only).
create policy "property_reels: host can read own" on public.property_reels
  for select using (host_user_id = auth.uid());
create policy "property_reels: admin can read all" on public.property_reels
  for select using (public.is_admin());
revoke insert, update, delete, truncate on public.property_reels from authenticated, anon;

-- Likes / saves: each user manages only their own rows, and only on public reels.
create function public.reel_is_public(p_reel_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from public.property_reels r
      join public.properties p on p.id = r.property_id
     where r.id = p_reel_id
       and r.is_published and r.archived_at is null
       and r.processing_status = 'ready' and r.moderation_status = 'approved'
       and p.status = 'active'
       and exists (select 1 from public.user_roles ur
                    where ur.user_id = r.host_user_id and ur.role = 'host' and ur.status = 'active')
  );
$$;
grant execute on function public.reel_is_public(uuid) to anon, authenticated;

create policy "reel_likes: user reads own" on public.reel_likes
  for select using (user_id = auth.uid());
create policy "reel_likes: user likes public reels" on public.reel_likes
  for insert with check (user_id = auth.uid() and public.reel_is_public(reel_id));
create policy "reel_likes: user removes own" on public.reel_likes
  for delete using (user_id = auth.uid());
revoke update, truncate on public.reel_likes from authenticated, anon;

create policy "reel_saves: user reads own" on public.reel_saves
  for select using (user_id = auth.uid());
create policy "reel_saves: user saves public reels" on public.reel_saves
  for insert with check (user_id = auth.uid() and public.reel_is_public(reel_id));
create policy "reel_saves: user removes own" on public.reel_saves
  for delete using (user_id = auth.uid());
revoke update, truncate on public.reel_saves from authenticated, anon;

-- Views: written only by record_reel_view(); nobody reads raw rows except admins.
create policy "reel_views: admin can read" on public.reel_views
  for select using (public.is_admin());
revoke insert, update, delete, truncate on public.reel_views from authenticated, anon;

-- Jobs: no policies -> invisible to anon/authenticated. Only the worker
-- functions below (granted to the API login) touch this table.
revoke all on public.reel_processing_jobs from authenticated, anon;

-- ---------------------------------------------------------------------------
-- Public read model. Runs with the view owner's rights (like a definer
-- function), exposes only non-sensitive columns, and contains only reels
-- that are public. No host contact details, addresses, storage keys,
-- original filenames, rejection notes or admin fields.
-- ---------------------------------------------------------------------------

create view public.published_reels as
select r.id as reel_id,
       r.caption,
       r.duration_seconds,
       r.width,
       r.height,
       r.published_at,
       r.published_at::text as cursor_ts,    -- full microsecond precision for keyset cursors
       r.like_count,
       r.save_count,
       r.view_count,
       r.share_count,
       p.id as property_id,
       p.title as property_title,
       p.type as property_type,
       p.city,
       p.country_code,
       p.capacity,
       (p.verification_status = 'verified') as property_verified
  from public.property_reels r
  join public.properties p on p.id = r.property_id
 where r.is_published and r.archived_at is null
   and r.processing_status = 'ready' and r.moderation_status = 'approved'
   and p.status = 'active'
   and exists (select 1 from public.user_roles ur
                where ur.user_id = r.host_user_id and ur.role = 'host' and ur.status = 'active');

revoke all on public.published_reels from public, anon, authenticated;
grant select on public.published_reels to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Engagement counters
-- ---------------------------------------------------------------------------

create function public.reel_engagement_counter()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_delta int := case when tg_op = 'INSERT' then 1 else -1 end;
  v_reel uuid := case when tg_op = 'INSERT' then new.reel_id else old.reel_id end;
begin
  if tg_table_name = 'reel_likes' then
    update public.property_reels set like_count = greatest(like_count + v_delta, 0) where id = v_reel;
  elsif tg_table_name = 'reel_saves' then
    update public.property_reels set save_count = greatest(save_count + v_delta, 0) where id = v_reel;
  elsif tg_table_name = 'reel_views' then
    update public.property_reels set view_count = view_count + 1 where id = v_reel;
  end if;
  return null;
end;
$$;

create trigger reel_likes_count after insert or delete on public.reel_likes
  for each row execute function public.reel_engagement_counter();
create trigger reel_saves_count after insert or delete on public.reel_saves
  for each row execute function public.reel_engagement_counter();
create trigger reel_views_count after insert on public.reel_views
  for each row execute function public.reel_engagement_counter();

-- Records at most one view per viewer per reel per day. Signed-in callers
-- are always keyed by auth.uid() (the API-supplied anonymous key is ignored).
create function public.record_reel_view(p_reel_id uuid, p_anon_key text, p_watched_ms int)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_key text;
  v_rows int;
begin
  if not public.reel_is_public(p_reel_id) then
    raise exception 'reel_not_found' using errcode = 'P0001';
  end if;
  v_key := case when auth.uid() is not null then 'u:' || auth.uid()::text else 'a:' || p_anon_key end;
  insert into public.reel_views (reel_id, viewer_key, user_id, watched_ms)
  values (p_reel_id, v_key, auth.uid(), greatest(coalesce(p_watched_ms, 0), 0))
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  return v_rows = 1;
end;
$$;
grant execute on function public.record_reel_view(uuid, text, int) to anon, authenticated;

create function public.record_reel_share(p_reel_id uuid)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_count int;
begin
  if not public.reel_is_public(p_reel_id) then
    raise exception 'reel_not_found' using errcode = 'P0001';
  end if;
  update public.property_reels set share_count = share_count + 1 where id = p_reel_id returning share_count into v_count;
  return v_count;
end;
$$;
grant execute on function public.record_reel_share(uuid) to anon, authenticated;

-- Storage keys of a public reel, for the public playback route.
create function public.reel_public_media(p_reel_id uuid)
returns table (video_storage_key text, thumbnail_storage_key text)
language sql stable security definer set search_path = public as $$
  select r.video_storage_key, r.thumbnail_storage_key
    from public.property_reels r
   where r.id = p_reel_id and public.reel_is_public(r.id);
$$;
grant execute on function public.reel_public_media(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Host functions
-- ---------------------------------------------------------------------------

-- Raises unless the caller may upload a reel for this property right now.
-- Called before the upload is streamed to disk and again (inside
-- create_property_reel) before the row is written.
create function public.reel_upload_check(p_property_id uuid)
returns void language plpgsql stable security definer set search_path = public as $$
declare
  v_cfg jsonb := coalesce((select value from public.platform_config where key = 'reels'), '{}'::jsonb);
  v_status public.property_status;
  v_host uuid;
begin
  if auth.uid() is null
     or not exists (select 1 from public.user_roles
                     where user_id = auth.uid() and role = 'host' and status = 'active') then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  select status, host_id into v_status, v_host from public.properties where id = p_property_id;
  if not found or v_host <> auth.uid() then
    -- Same answer for "doesn't exist" and "someone else's": no probing of ids.
    raise exception 'property_not_owned' using errcode = 'P0001';
  end if;
  if v_status <> 'active' then
    raise exception 'property_not_eligible: the property must be active' using errcode = 'P0001';
  end if;
  if (select count(*) from public.property_reels
       where host_user_id = auth.uid() and created_at > now() - interval '24 hours')
     >= coalesce((v_cfg->>'max_uploads_per_day')::int, 20) then
    raise exception 'rate_limit_exceeded: daily reel upload limit reached' using errcode = 'P0001';
  end if;
  if (select count(*) from public.property_reels
       where property_id = p_property_id and archived_at is null)
     >= coalesce((v_cfg->>'max_active_reels_per_property')::int, 10) then
    raise exception 'reel_limit_reached: archive an old reel of this property first' using errcode = 'P0001';
  end if;
end;
$$;
grant execute on function public.reel_upload_check(uuid) to authenticated;

create function public.create_property_reel(
  p_reel_id uuid,
  p_property_id uuid,
  p_caption text,
  p_original_filename text,
  p_file_size_bytes bigint,
  p_duration_seconds numeric,
  p_width int,
  p_height int,
  p_queue text,
  p_max_attempts int
) returns public.property_reels
language plpgsql security definer set search_path = public as $$
declare
  v_reel public.property_reels;
begin
  perform public.reel_upload_check(p_property_id);
  insert into public.property_reels (id, property_id, host_user_id, caption, original_storage_key, original_filename,
                                     file_size_bytes, duration_seconds, width, height, processing_status)
  values (p_reel_id, p_property_id, auth.uid(), coalesce(btrim(p_caption), ''), 'originals/' || p_reel_id::text || '.mp4',
          p_original_filename, p_file_size_bytes, p_duration_seconds, p_width, p_height, 'queued')
  returning * into v_reel;
  insert into public.reel_processing_jobs (reel_id, queue, max_attempts) values (p_reel_id, p_queue, p_max_attempts);
  return v_reel;
end;
$$;
grant execute on function public.create_property_reel(uuid, uuid, text, text, bigint, numeric, int, int, text, int) to authenticated;

-- Caption edits. Editing an approved reel sends it back to review (and
-- unpublishes it) so captions can't be changed after moderation.
create function public.update_reel_caption(p_reel_id uuid, p_caption text)
returns public.property_reels
language plpgsql security definer set search_path = public as $$
declare
  v_reel public.property_reels;
begin
  select * into v_reel from public.property_reels where id = p_reel_id and host_user_id = auth.uid() for update;
  if not found then raise exception 'reel_not_found' using errcode = 'P0001'; end if;
  if v_reel.archived_at is not null then raise exception 'reel_archived' using errcode = 'P0001'; end if;
  update public.property_reels
     set caption = coalesce(btrim(p_caption), ''),
         moderation_status = case when moderation_status = 'approved' then 'pending_review'::public.reel_moderation_status else moderation_status end,
         is_published = case when moderation_status = 'approved' then false else is_published end,
         published_at = case when moderation_status = 'approved' then null else published_at end,
         updated_at = now()
   where id = p_reel_id
  returning * into v_reel;
  return v_reel;
end;
$$;
grant execute on function public.update_reel_caption(uuid, text) to authenticated;

-- Re-submits a rejected reel (typically after editing the caption).
-- New uploads enter review automatically; this never touches approval.
create function public.submit_reel_for_review(p_reel_id uuid)
returns public.property_reels
language plpgsql security definer set search_path = public as $$
declare
  v_reel public.property_reels;
begin
  select * into v_reel from public.property_reels where id = p_reel_id and host_user_id = auth.uid() for update;
  if not found then raise exception 'reel_not_found' using errcode = 'P0001'; end if;
  if v_reel.archived_at is not null then raise exception 'reel_archived' using errcode = 'P0001'; end if;
  if v_reel.processing_status <> 'ready' then raise exception 'reel_not_ready' using errcode = 'P0001'; end if;
  if v_reel.moderation_status = 'approved' then raise exception 'reel_already_approved' using errcode = 'P0001'; end if;
  update public.property_reels
     set moderation_status = 'pending_review', rejection_reason = null, reviewed_by = null, reviewed_at = null, updated_at = now()
   where id = p_reel_id
  returning * into v_reel;
  return v_reel;
end;
$$;
grant execute on function public.submit_reel_for_review(uuid) to authenticated;

-- Archive (soft delete): unpublished immediately; files and engagement are kept.
create function public.archive_reel(p_reel_id uuid)
returns public.property_reels
language plpgsql security definer set search_path = public as $$
declare
  v_reel public.property_reels;
  v_admin boolean := public.is_admin();
begin
  select * into v_reel from public.property_reels where id = p_reel_id for update;
  if not found or (v_reel.host_user_id <> auth.uid() and not v_admin) then
    raise exception 'reel_not_found' using errcode = 'P0001';
  end if;
  if v_reel.archived_at is not null then return v_reel; end if;
  update public.property_reels
     set archived_at = now(), archived_by = auth.uid(), is_published = false, updated_at = now()
   where id = p_reel_id
  returning * into v_reel;
  -- Don't spend CPU on a reel nobody will see.
  update public.reel_processing_jobs set status = 'failed', last_error = 'archived', updated_at = now()
   where reel_id = p_reel_id and status = 'queued';
  if v_reel.host_user_id <> auth.uid() then
    insert into public.audit_logs (actor_id, action, target_table, target_id, detail)
    values (auth.uid(), 'archive_reel', 'property_reels', p_reel_id::text, jsonb_build_object('property_id', v_reel.property_id));
  end if;
  return v_reel;
end;
$$;
grant execute on function public.archive_reel(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Admin moderation (audit-logged)
-- ---------------------------------------------------------------------------

create function public.moderate_reel(p_reel_id uuid, p_approve boolean, p_reason text)
returns public.property_reels
language plpgsql security definer set search_path = public as $$
declare
  v_reel public.property_reels;
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  select * into v_reel from public.property_reels where id = p_reel_id for update;
  if not found then raise exception 'reel_not_found' using errcode = 'P0001'; end if;
  if v_reel.archived_at is not null then raise exception 'reel_archived' using errcode = 'P0001'; end if;

  if p_approve then
    if v_reel.processing_status <> 'ready' then
      raise exception 'reel_not_ready: only successfully processed reels can be approved' using errcode = 'P0001';
    end if;
    update public.property_reels
       set moderation_status = 'approved', rejection_reason = null, reviewed_by = auth.uid(), reviewed_at = now(),
           is_published = true, published_at = coalesce(published_at, now()), updated_at = now()
     where id = p_reel_id
    returning * into v_reel;
  else
    if coalesce(btrim(p_reason), '') = '' then
      raise exception 'reason_required' using errcode = 'P0001';
    end if;
    update public.property_reels
       set moderation_status = 'rejected', rejection_reason = btrim(p_reason), reviewed_by = auth.uid(), reviewed_at = now(),
           is_published = false, published_at = null, updated_at = now()
     where id = p_reel_id
    returning * into v_reel;
  end if;

  insert into public.audit_logs (actor_id, action, target_table, target_id, detail)
  values (auth.uid(), case when p_approve then 'approve_reel' else 'reject_reel' end, 'property_reels', p_reel_id::text,
          jsonb_build_object('property_id', v_reel.property_id, 'reason', p_reason));
  return v_reel;
end;
$$;
grant execute on function public.moderate_reel(uuid, boolean, text) to authenticated;

-- Recovery: re-queue processing of a failed (or stuck) reel.
create function public.reprocess_reel(p_reel_id uuid, p_queue text, p_max_attempts int)
returns public.property_reels
language plpgsql security definer set search_path = public as $$
declare
  v_reel public.property_reels;
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  select * into v_reel from public.property_reels where id = p_reel_id for update;
  if not found then raise exception 'reel_not_found' using errcode = 'P0001'; end if;
  if v_reel.archived_at is not null then raise exception 'reel_archived' using errcode = 'P0001'; end if;
  if v_reel.processing_status not in ('failed', 'uploaded') then
    raise exception 'reel_not_failed' using errcode = 'P0001';
  end if;
  update public.property_reels set processing_status = 'queued', processing_error = null, updated_at = now()
   where id = p_reel_id returning * into v_reel;
  insert into public.reel_processing_jobs (reel_id, queue, max_attempts) values (p_reel_id, p_queue, p_max_attempts);
  insert into public.audit_logs (actor_id, action, target_table, target_id, detail)
  values (auth.uid(), 'reprocess_reel', 'property_reels', p_reel_id::text, '{}'::jsonb);
  return v_reel;
end;
$$;
grant execute on function public.reprocess_reel(uuid, text, int) to authenticated;

-- ---------------------------------------------------------------------------
-- Worker functions. Called by the API process itself (the stayhail_app
-- login, outside any user identity). Not executable by anon/authenticated,
-- so no user can claim jobs or mark a reel processed.
-- ---------------------------------------------------------------------------

create function public.reel_claim_job(p_queue text, p_worker text, p_stale_seconds int)
returns table (job_id uuid, reel_id uuid, attempts int, max_attempts int, original_storage_key text)
language plpgsql security definer set search_path = public as $$
declare
  v_job public.reel_processing_jobs;
begin
  select * into v_job from public.reel_processing_jobs j
   where j.queue = p_queue
     and ((j.status = 'queued' and j.run_after <= now())
          or (j.status = 'running' and j.locked_at < now() - make_interval(secs => p_stale_seconds)))
   order by j.run_after
   limit 1
   for update skip locked;
  if not found then return; end if;

  update public.reel_processing_jobs
     set status = 'running', attempts = v_job.attempts + 1, locked_at = now(), locked_by = p_worker, updated_at = now()
   where id = v_job.id;
  update public.property_reels set processing_status = 'processing', updated_at = now() where id = v_job.reel_id;

  return query
    select v_job.id, v_job.reel_id, v_job.attempts + 1, v_job.max_attempts, r.original_storage_key
      from public.property_reels r where r.id = v_job.reel_id;
end;
$$;

create function public.reel_job_succeeded(
  p_job_id uuid, p_video_key text, p_thumbnail_key text, p_processed_bytes bigint, p_thumbnail_bytes bigint,
  p_duration numeric, p_width int, p_height int
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_reel_id uuid;
begin
  update public.reel_processing_jobs set status = 'done', locked_at = null, last_error = null, updated_at = now()
   where id = p_job_id and status = 'running' returning reel_id into v_reel_id;
  if v_reel_id is null then raise exception 'job_not_running' using errcode = 'P0001'; end if;
  update public.property_reels
     set processing_status = 'ready', processing_error = null, processed_at = now(),
         video_storage_key = p_video_key, thumbnail_storage_key = p_thumbnail_key,
         processed_size_bytes = p_processed_bytes, thumbnail_size_bytes = p_thumbnail_bytes,
         duration_seconds = p_duration, width = p_width, height = p_height, updated_at = now()
   where id = v_reel_id;
end;
$$;

-- p_retry: schedule another attempt after p_delay_seconds (if attempts remain).
-- p_refund_attempt: the failure was environmental (e.g. FFmpeg missing), so
-- it doesn't count towards max_attempts.
create function public.reel_job_failed(p_job_id uuid, p_error text, p_retry boolean, p_delay_seconds int, p_refund_attempt boolean)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_job public.reel_processing_jobs;
  v_attempts int;
  v_final boolean;
begin
  select * into v_job from public.reel_processing_jobs where id = p_job_id for update;
  if not found then raise exception 'job_not_found' using errcode = 'P0001'; end if;
  v_attempts := case when p_refund_attempt then greatest(v_job.attempts - 1, 0) else v_job.attempts end;
  v_final := not p_retry or v_attempts >= v_job.max_attempts;
  update public.reel_processing_jobs
     set status = case when v_final then 'failed'::public.reel_job_status else 'queued'::public.reel_job_status end,
         attempts = v_attempts, locked_at = null, locked_by = null, last_error = left(p_error, 1000),
         run_after = now() + make_interval(secs => greatest(p_delay_seconds, 0)), updated_at = now()
   where id = p_job_id;
  update public.property_reels
     set processing_status = case when v_final then 'failed'::public.reel_processing_status else 'queued'::public.reel_processing_status end,
         processing_error = left(p_error, 1000), updated_at = now()
   where id = v_job.reel_id and processing_status <> 'ready';
  return case when v_final then 'failed' else 'queued' end;
end;
$$;

-- After a restart: hand back jobs this host was running when it stopped.
create function public.reel_release_jobs(p_worker_prefix text)
returns int
language plpgsql security definer set search_path = public as $$
declare
  v_count int;
begin
  with released as (
    update public.reel_processing_jobs
       set status = 'queued', locked_at = null, locked_by = null, run_after = now(), updated_at = now()
     where status = 'running' and locked_by like p_worker_prefix || '%'
    returning reel_id
  )
  update public.property_reels set processing_status = 'queued', updated_at = now()
   where id in (select reel_id from released) and processing_status = 'processing';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Admin storage report source (also used by the integrity-check CLI).
create function public.reel_storage_summary()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'reels', count(*),
    'published', count(*) filter (where is_published),
    'archived', count(*) filter (where archived_at is not null),
    'failed', count(*) filter (where processing_status = 'failed'),
    'queued_or_processing', count(*) filter (where processing_status in ('uploaded', 'queued', 'processing')),
    'original_bytes', coalesce(sum(file_size_bytes), 0),
    'processed_bytes', coalesce(sum(processed_size_bytes), 0),
    'thumbnail_bytes', coalesce(sum(thumbnail_size_bytes), 0)
  ) from public.property_reels;
$$;

revoke execute on function
  public.reel_claim_job(text, text, int),
  public.reel_job_succeeded(uuid, text, text, bigint, bigint, numeric, int, int),
  public.reel_job_failed(uuid, text, boolean, int, boolean),
  public.reel_release_jobs(text),
  public.reel_storage_summary()
from public, anon, authenticated;

grant usage on schema public to stayhail_app;
grant execute on function
  public.reel_claim_job(text, text, int),
  public.reel_job_succeeded(uuid, text, text, bigint, bigint, numeric, int, int),
  public.reel_job_failed(uuid, text, boolean, int, boolean),
  public.reel_release_jobs(text),
  public.reel_storage_summary()
to stayhail_app;
