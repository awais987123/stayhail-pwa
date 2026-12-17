-- Milestone 5: funnel metrics from section 12 of the product spec, computed
-- directly from existing tables rather than a separate events log — there's
-- no client-side "form started" event to measure against, so request_publish_rate
-- isn't computable yet and is left out (noted in the admin UI, not faked).
-- A couple of definitions are documented approximations where the spec's
-- wording doesn't map onto a single unambiguous column; see inline comments.

create function public.get_funnel_metrics(p_since timestamptz default now() - interval '30 days')
returns jsonb
language plpgsql
security definer set search_path = public
stable
as $$
declare
  v_published_requests int;
  v_matched_requests int;
  v_offered_requests int;
  v_multi_offer_requests int;
  v_avg_minutes_to_first_offer numeric;
  v_bookable_conversions int;
  v_hosts_responded int;
  v_hosts_matched int;
  v_repeat_hosts int;
  v_confirmed_or_later int;
  v_cancelled int;
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  select count(*) into v_published_requests
  from public.traveller_requests where created_at >= p_since;

  select count(distinct request_id) into v_matched_requests
  from public.matches m join public.traveller_requests r on r.id = m.request_id
  where r.created_at >= p_since;

  select count(distinct request_id) into v_offered_requests
  from public.offers o join public.traveller_requests r on r.id = o.request_id
  where r.created_at >= p_since;

  select count(*) into v_multi_offer_requests
  from (
    select o.request_id from public.offers o
    join public.traveller_requests r on r.id = o.request_id
    where r.created_at >= p_since
    group by o.request_id having count(*) >= 2
  ) multi;

  select avg(extract(epoch from (first_offer.created_at - r.created_at)) / 60) into v_avg_minutes_to_first_offer
  from public.traveller_requests r
  join lateral (
    select min(created_at) as created_at from public.offers o where o.request_id = r.id
  ) first_offer on first_offer.created_at is not null
  where r.created_at >= p_since;

  select count(*) into v_bookable_conversions
  from public.bookings b where b.created_at >= p_since and b.status in ('confirmed', 'completed');

  select count(distinct m.request_id) filter (where m.status = 'responded') into v_hosts_responded
  from public.matches m join public.traveller_requests r on r.id = m.request_id
  where r.created_at >= p_since;

  v_hosts_matched := v_matched_requests;

  -- Approximation: a host counts as "repeat" if they've submitted offers on
  -- more than one distinct request in the window. The spec's own wording
  -- ("submitting offers in more than one period") doesn't pin down a period
  -- length, so this reads as "more than once", not "in 2+ calendar periods".
  select count(*) into v_repeat_hosts
  from (
    select host_id from public.offers o join public.traveller_requests r on r.id = o.request_id
    where r.created_at >= p_since
    group by host_id having count(distinct o.request_id) > 1
  ) repeat_hosts;

  -- Approximation: "confirmed or later" (confirmed/completed/cancelled) stands
  -- in for "ever reached confirmed" since booking status history isn't logged
  -- separately — a booking cancelled while still pending host confirmation or
  -- payment is not counted here.
  select count(*) into v_confirmed_or_later
  from public.bookings where created_at >= p_since and status in ('confirmed', 'completed', 'cancelled');
  select count(*) into v_cancelled
  from public.bookings where created_at >= p_since and status = 'cancelled';

  return jsonb_build_object(
    'since', p_since,
    'published_requests', v_published_requests,
    'match_coverage', case when v_published_requests > 0 then round(v_matched_requests::numeric / v_published_requests, 3) end,
    'offer_coverage', case when v_published_requests > 0 then round(v_offered_requests::numeric / v_published_requests, 3) end,
    'multi_offer_rate', case when v_published_requests > 0 then round(v_multi_offer_requests::numeric / v_published_requests, 3) end,
    'avg_minutes_to_first_offer', round(v_avg_minutes_to_first_offer, 1),
    'offer_to_booking_conversion', case when v_offered_requests > 0 then round(v_bookable_conversions::numeric / v_offered_requests, 3) end,
    'host_response_rate', case when v_hosts_matched > 0 then round(v_hosts_responded::numeric / v_hosts_matched, 3) end,
    'repeat_host_count', v_repeat_hosts,
    'cancellation_rate', case when v_confirmed_or_later > 0 then round(v_cancelled::numeric / v_confirmed_or_later, 3) end,
    'confirmed_bookings', v_bookable_conversions,
    'cancelled_bookings', v_cancelled
  );
end;
$$;

grant execute on function public.get_funnel_metrics(timestamptz) to authenticated;
