-- ---------------------------------------------------------------------------
-- "New traveller request" notifications in the same style as the booking-event
-- notifications (migration 0015): readable dates, the audience for the app's
-- deep link, and a dedupe key. The matching itself is copied unchanged from
-- migration 0002; only the notification insert differs.
-- ---------------------------------------------------------------------------

create or replace function public.match_traveller_request()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.matches (request_id, host_id, property_id, match_reason)
  select
    new.id,
    p.host_id,
    p.id,
    format('city=%s type=%s capacity>=%s', new.destination_city, coalesce(new.property_type::text, 'any'), new.guests)
  from public.properties p
  join public.user_roles ur
    on ur.user_id = p.host_id and ur.role = 'host' and ur.status = 'active'
  where p.status = 'active'
    and p.city = new.destination_city
    and p.country_code = new.destination_country_code
    and p.capacity >= new.guests
    and (new.property_type is null or p.type = new.property_type)
  on conflict do nothing;

  -- One notification per matched host (a host with two matching places is told once).
  insert into public.notifications (user_id, type, title, body, data, dedupe_key)
  select distinct on (m.host_id)
    m.host_id,
    'request_matched',
    'New traveller request',
    format('%s · %s · %s guests', new.destination_city, public.notify_dates(new.check_in, new.check_out), new.guests),
    jsonb_build_object(
      'audience', 'host',
      'request_id', new.id,
      'destination_city', new.destination_city,
      'check_in', new.check_in,
      'check_out', new.check_out,
      'guests', new.guests,
      'budget_amount', new.budget_amount,
      'budget_currency', new.budget_currency
    ),
    'request_matched:' || new.id
  from public.matches m
  where m.request_id = new.id
  on conflict (user_id, dedupe_key) where dedupe_key is not null do nothing;

  return new;
end;
$$;
