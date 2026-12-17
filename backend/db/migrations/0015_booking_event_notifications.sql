-- ---------------------------------------------------------------------------
-- Notifications for offer and booking events.
--
-- Notifications are written by triggers on the business tables, so every path
-- that changes an offer, booking or payment (API, admin console, SQL functions)
-- produces them, and only when the state really changes. Each row carries a
-- dedupe_key that is unique per recipient, so a retried or repeated action can
-- never notify twice.
--
-- Privacy: titles, bodies and data hold only the property title and city,
-- dates, guest count, amounts, the booking reference and record ids. Never a
-- phone number, email, exact address, payment reference or free text written
-- by the other party (messages, cancellation reasons).
--
-- Additive only: no existing rows are changed or removed.
-- ---------------------------------------------------------------------------

alter table public.notifications add column dedupe_key text;

create unique index notifications_user_dedupe_key_idx
  on public.notifications (user_id, dedupe_key)
  where dedupe_key is not null;

create index notifications_user_unread_idx
  on public.notifications (user_id)
  where read_at is null;

-- Users may only mark their own notifications read; they can never rewrite
-- the title, body or data (the existing RLS policy limits rows to their own).
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

-- ---------------------------------------------------------------- helpers

create function public.notify_user(
  p_user_id uuid, p_type text, p_title text, p_body text, p_data jsonb, p_dedupe_key text
) returns void
language sql
security definer set search_path = public
as $$
  insert into public.notifications (user_id, type, title, body, data, dedupe_key)
  values (p_user_id, p_type, p_title, p_body, coalesce(p_data, '{}'::jsonb), p_dedupe_key)
  on conflict (user_id, dedupe_key) where dedupe_key is not null do nothing;
$$;

create function public.notify_money(p_amount numeric, p_currency text)
returns text
language sql immutable
set search_path = public
as $$
  select case when upper(coalesce(p_currency, 'PKR')) = 'PKR'
    then 'Rs ' || to_char(round(p_amount), 'FM999,999,999,990')
    else upper(p_currency) || ' ' || to_char(p_amount, 'FM999,999,999,990.00') end;
$$;

create function public.notify_dates(p_in date, p_out date)
returns text
language sql immutable
set search_path = public
as $$
  select case when to_char(p_in, 'YYYYMM') = to_char(p_out, 'YYYYMM')
    then to_char(p_in, 'FMDD') || '–' || to_char(p_out, 'FMDD Mon')
    else to_char(p_in, 'FMDD Mon') || ' – ' || to_char(p_out, 'FMDD Mon') end;
$$;

-- ----------------------------------------------------------------- offers

create function public.notify_offer_event()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_request public.traveller_requests;
  v_title text;
  v_data jsonb;
begin
  select * into v_request from public.traveller_requests where id = new.request_id;
  select p.title into v_title from public.properties p where p.id = new.property_id;
  v_data := jsonb_build_object('offer_id', new.id, 'request_id', new.request_id, 'property_id', new.property_id);

  if tg_op = 'INSERT' then
    perform public.notify_user(
      v_request.traveller_id, 'offer_received', 'New offer for your stay',
      format('%s · %s a night · %s in total for %s',
        v_title, public.notify_money(new.nightly_price, new.currency),
        public.notify_money(new.total_price, new.currency),
        public.notify_dates(v_request.check_in, v_request.check_out)),
      v_data || jsonb_build_object('audience', 'traveller'),
      'offer_received:' || new.id);
  elsif new.version > old.version and new.status = 'countered_by_host' then
    perform public.notify_user(
      v_request.traveller_id, 'offer_countered', 'The host sent a new price',
      format('%s · now %s a night · %s in total',
        v_title, public.notify_money(new.nightly_price, new.currency), public.notify_money(new.total_price, new.currency)),
      v_data || jsonb_build_object('audience', 'traveller', 'version', new.version),
      'offer_countered:' || new.id || ':' || new.version);
  elsif new.version > old.version and new.status = 'countered_by_traveller' then
    perform public.notify_user(
      new.host_id, 'offer_countered_by_traveller', 'The traveller suggested a price',
      format('%s · %s a night suggested for %s',
        v_title, public.notify_money(new.nightly_price, new.currency),
        public.notify_dates(v_request.check_in, v_request.check_out)),
      v_data || jsonb_build_object('audience', 'host', 'version', new.version),
      'offer_countered_by_traveller:' || new.id || ':' || new.version);
  end if;
  return null;
end;
$$;

create trigger trg_notify_offer_insert
  after insert on public.offers
  for each row execute function public.notify_offer_event();

create trigger trg_notify_offer_counter
  after update of version on public.offers
  for each row when (new.version > old.version)
  execute function public.notify_offer_event();

-- --------------------------------------------------------------- bookings

create function public.notify_booking_event()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_title text;
  v_city text;
  v_when text;
  v_by text;
  v_data jsonb;
begin
  select p.title, p.city into v_title, v_city from public.properties p where p.id = new.property_id;
  v_when := public.notify_dates(new.check_in, new.check_out);
  v_data := jsonb_build_object('booking_id', new.id, 'request_id', new.request_id, 'offer_id', new.offer_id,
                               'confirmation_code', new.confirmation_code);

  if tg_op = 'INSERT' then
    perform public.notify_user(
      new.host_id, 'offer_accepted', 'Your offer was accepted',
      format('%s · %s · %s guests. Please confirm the booking.', v_title, v_when, new.guests),
      v_data || jsonb_build_object('audience', 'host'),
      'booking_created:' || new.id);
    return null;
  end if;

  if new.status is not distinct from old.status then
    return null;
  end if;

  if new.status = 'pending_payment' then
    perform public.notify_user(
      new.traveller_id, 'booking_host_confirmed', 'The host confirmed. Time to pay',
      format('%s · %s. Pay %s and enter your payment reference.', v_title, v_when, public.notify_money(new.total_price, new.currency)),
      v_data || jsonb_build_object('audience', 'traveller'),
      'booking_status:' || new.id || ':pending_payment');
  elsif new.status = 'confirmed' then
    perform public.notify_user(
      new.traveller_id, 'booking_confirmed', 'Your booking is confirmed',
      format('%s · %s. Payment confirmed. Your host''s contact details are now in the booking.', v_title, v_when),
      v_data || jsonb_build_object('audience', 'traveller'),
      'booking_status:' || new.id || ':confirmed');
    perform public.notify_user(
      new.host_id, 'payment_confirmed', 'Payment confirmed by StayHail',
      format('Booking %s · %s · %s. The traveller''s contact details are now in the booking. Your payout: %s.',
        new.confirmation_code, v_title, v_when, public.notify_money(new.host_payable_amount, new.currency)),
      v_data || jsonb_build_object('audience', 'host'),
      'booking_status:' || new.id || ':confirmed');
  elsif new.status = 'cancelled' then
    v_by := case
      when new.cancelled_by = new.traveller_id then 'the traveller'
      when new.cancelled_by = new.host_id then 'the host'
      else 'StayHail' end;
    if new.cancelled_by is distinct from new.traveller_id then
      perform public.notify_user(
        new.traveller_id, 'booking_cancelled', 'Booking cancelled',
        format('%s · %s was cancelled by %s.', v_title, v_when, v_by),
        v_data || jsonb_build_object('audience', 'traveller'),
        'booking_status:' || new.id || ':cancelled');
    end if;
    if new.cancelled_by is distinct from new.host_id then
      perform public.notify_user(
        new.host_id, 'booking_cancelled', 'Booking cancelled',
        format('Booking %s · %s · %s was cancelled by %s.', new.confirmation_code, v_title, v_when, v_by),
        v_data || jsonb_build_object('audience', 'host'),
        'booking_status:' || new.id || ':cancelled');
    end if;
  end if;
  return null;
end;
$$;

create trigger trg_notify_booking_insert
  after insert on public.bookings
  for each row execute function public.notify_booking_event();

create trigger trg_notify_booking_status
  after update of status on public.bookings
  for each row when (new.status is distinct from old.status)
  execute function public.notify_booking_event();

-- --------------------------------------------------------------- payments

create function public.notify_payment_event()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_booking public.bookings;
  v_title text;
  v_data jsonb;
  v_amount text;
begin
  if new.status is not distinct from old.status then
    return null;
  end if;
  select * into v_booking from public.bookings where id = new.booking_id;
  select p.title into v_title from public.properties p where p.id = v_booking.property_id;
  v_amount := public.notify_money(new.amount, new.currency);
  v_data := jsonb_build_object('booking_id', v_booking.id, 'request_id', v_booking.request_id,
                               'confirmation_code', v_booking.confirmation_code, 'payment_status', new.status);

  if new.status = 'reported' then
    perform public.notify_user(
      v_booking.traveller_id, 'payment_reported', 'Payment reported',
      format('StayHail is checking your payment of %s for booking %s (%s).', v_amount, v_booking.confirmation_code, v_title),
      v_data || jsonb_build_object('audience', 'traveller'),
      'payment_status:' || v_booking.id || ':reported');
    perform public.notify_user(
      v_booking.host_id, 'payment_reported', 'The traveller reported payment',
      format('Booking %s · %s · %s. StayHail is checking it; you will be told once it is confirmed.', v_booking.confirmation_code, v_title, v_amount),
      v_data || jsonb_build_object('audience', 'host'),
      'payment_status:' || v_booking.id || ':reported');
  elsif new.status in ('rejected', 'refunded') then
    -- No function sets these today; covered so a future admin action notifies the traveller.
    perform public.notify_user(
      v_booking.traveller_id, 'payment_' || new.status::text,
      case when new.status = 'rejected' then 'Payment could not be confirmed' else 'Payment refunded' end,
      case when new.status = 'rejected'
        then format('StayHail could not confirm your payment for booking %s. Please check the reference or contact support.', v_booking.confirmation_code)
        else format('Your payment of %s for booking %s was refunded.', v_amount, v_booking.confirmation_code) end,
      v_data || jsonb_build_object('audience', 'traveller'),
      'payment_status:' || v_booking.id || ':' || new.status::text);
  end if;
  -- 'confirmed' is announced once, by the booking trigger (booking becomes confirmed).
  return null;
end;
$$;

create trigger trg_notify_payment_status
  after update of status on public.payments
  for each row when (new.status is distinct from old.status)
  execute function public.notify_payment_event();

-- Internal only: nobody may call these directly to send notifications to others.
revoke execute on function public.notify_user(uuid, text, text, text, jsonb, text) from public, anon, authenticated;
revoke execute on function public.notify_offer_event() from public, anon, authenticated;
revoke execute on function public.notify_booking_event() from public, anon, authenticated;
revoke execute on function public.notify_payment_event() from public, anon, authenticated;
