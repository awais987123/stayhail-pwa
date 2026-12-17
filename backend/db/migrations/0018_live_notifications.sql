-- Live in-app delivery of notifications, plus the offer outcomes that 0015 did not cover.
--
-- 1. Live signal. Every new notification row, and every change of read state, is announced
--    on the PostgreSQL channel `stayhail_live` with pg_notify. PostgreSQL delivers these
--    only when the transaction COMMITS, so a rolled-back business action never produces a
--    live event, and the row in public.notifications stays the source of truth: the API
--    relays the signal to the user's open connections (Server-Sent Events); a client that
--    is offline simply reads the rows the next time it connects. No external service.
--    The payload carries the recipient's id so the API can route it; the API never sends
--    `user_id` or `dedupe_key` to clients.
--
-- 2. Offer outcomes (set_offer_status and accept_offer; business logic unchanged):
--      host withdraws an offer            -> traveller  'offer_withdrawn'
--      host declines the traveller's price -> traveller  'offer_declined_by_host'
--      traveller declines an offer        -> host       'offer_declined'
--      traveller books another offer      -> host       'offer_not_chosen'
--    One per offer (dedupe key), like every other notification.

-- ------------------------------------------------------------- offer outcomes

create function public.notify_offer_status_event()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_request public.traveller_requests;
  v_title text;
  v_when text;
  v_data jsonb;
begin
  select * into v_request from public.traveller_requests where id = new.request_id;
  select p.title into v_title from public.properties p where p.id = new.property_id;
  v_when := public.notify_dates(v_request.check_in, v_request.check_out);
  v_data := jsonb_build_object('offer_id', new.id, 'request_id', new.request_id, 'property_id', new.property_id);

  if new.status = 'withdrawn' then
    perform public.notify_user(
      v_request.traveller_id, 'offer_withdrawn', 'The host withdrew an offer',
      format('%s · %s is no longer offered.', v_title, v_when),
      v_data || jsonb_build_object('audience', 'traveller'),
      'offer_closed:' || new.id);
  elsif new.status = 'declined' and auth.uid() = new.host_id then
    perform public.notify_user(
      v_request.traveller_id, 'offer_declined_by_host', 'The host declined your price',
      format('%s · %s. The host did not accept your suggested price.', v_title, v_when),
      v_data || jsonb_build_object('audience', 'traveller'),
      'offer_closed:' || new.id);
  elsif new.status = 'declined' and exists (
    select 1 from public.offers o where o.request_id = new.request_id and o.id <> new.id and o.status = 'accepted'
  ) then
    -- accept_offer closes the other open offers on the request after accepting the chosen one.
    perform public.notify_user(
      new.host_id, 'offer_not_chosen', 'The traveller booked another stay',
      format('%s · %s. Your offer for %s is closed.', v_request.destination_city, v_when, v_title),
      v_data || jsonb_build_object('audience', 'host'),
      'offer_closed:' || new.id);
  elsif new.status = 'declined' then
    perform public.notify_user(
      new.host_id, 'offer_declined', 'The traveller declined your offer',
      format('%s · %s.', v_title, v_when),
      v_data || jsonb_build_object('audience', 'host'),
      'offer_closed:' || new.id);
  end if;
  return null;
end;
$$;

create trigger trg_notify_offer_status
  after update of status on public.offers
  for each row when (old.status is distinct from new.status and new.status in ('declined', 'withdrawn'))
  execute function public.notify_offer_status_event();

revoke execute on function public.notify_offer_status_event() from public, anon, authenticated;

-- ------------------------------------------------------------- live signal

create function public.notify_live_insert()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_payload text;
begin
  v_payload := json_build_object(
    'k', 'n', 'u', new.user_id,
    'n', json_build_object('id', new.id, 'type', new.type, 'title', new.title, 'body', new.body,
                           'data', new.data, 'read_at', new.read_at, 'created_at', new.created_at)
  )::text;
  -- pg_notify payloads are limited to 8000 bytes; a client receiving only the id refetches.
  if octet_length(v_payload) > 7500 then
    v_payload := json_build_object('k', 'n', 'u', new.user_id, 'n', json_build_object('id', new.id))::text;
  end if;
  perform pg_notify('stayhail_live', v_payload);
  return null;
end;
$$;

create trigger trg_notify_live_insert
  after insert on public.notifications
  for each row execute function public.notify_live_insert();

-- Read state changed (one item, or "mark all read"): one signal per user per statement,
-- so the user's other devices update their unread badge.
create function public.notify_live_read()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_user uuid;
begin
  for v_user in
    select distinct n.user_id
    from new_rows n join old_rows o on o.id = n.id
    where n.read_at is distinct from o.read_at
  loop
    perform pg_notify('stayhail_live', json_build_object('k', 'r', 'u', v_user)::text);
  end loop;
  return null;
end;
$$;

create trigger trg_notify_live_read
  after update on public.notifications
  referencing old table as old_rows new table as new_rows
  for each statement execute function public.notify_live_read();

revoke execute on function public.notify_live_insert() from public, anon, authenticated;
revoke execute on function public.notify_live_read() from public, anon, authenticated;
