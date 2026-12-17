-- Milestone 4/5: reviews, written after a completed stay (section 3:
-- "After completed stay, allow traveller to rate property/host and report a
-- safety, cleanliness, misleading listing or payment issue"). The issue-report
-- half reuses support_cases (migration 0006) rather than a separate table.

create type public.review_status as enum ('published', 'flagged', 'removed');

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  reviewer_id uuid not null references public.profiles (id),
  reviewee_id uuid not null references public.profiles (id),
  rating int not null check (rating between 1 and 5),
  body text,
  status public.review_status not null default 'published',
  created_at timestamptz not null default now(),
  unique (booking_id, reviewer_id)
);

create index reviews_reviewee_id_idx on public.reviews (reviewee_id);

create function public.submit_review(p_booking_id uuid, p_rating int, p_body text)
returns public.reviews
language plpgsql
security definer set search_path = public
as $$
declare
  v_booking public.bookings;
  v_reviewee uuid;
  v_review public.reviews;
begin
  select * into v_booking from public.bookings where id = p_booking_id;
  if not found then
    raise exception 'booking_not_found' using errcode = 'P0001';
  end if;
  if v_booking.status <> 'completed' then
    raise exception 'booking_not_completed' using errcode = 'P0001';
  end if;

  if auth.uid() = v_booking.traveller_id then
    v_reviewee := v_booking.host_id;
  elsif auth.uid() = v_booking.host_id then
    v_reviewee := v_booking.traveller_id;
  else
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  insert into public.reviews (booking_id, reviewer_id, reviewee_id, rating, body)
  values (p_booking_id, auth.uid(), v_reviewee, p_rating, p_body)
  returning * into v_review;

  return v_review;
end;
$$;

grant execute on function public.submit_review(uuid, int, text) to authenticated;

alter table public.reviews enable row level security;

create policy "reviews: reviewer or reviewee can read" on public.reviews
  for select using (auth.uid() = reviewer_id or auth.uid() = reviewee_id);
create policy "reviews: admin can read and moderate all" on public.reviews
  for all using (public.is_admin()) with check (public.is_admin());
