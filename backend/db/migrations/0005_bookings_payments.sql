-- Milestone 4: Booking, verification, payments & admin (bookings/payments half).
-- Payment is a manual workflow for the pilot (product owner decision, see the
-- roadmap's "Before kickoff" list): the traveller reports having paid, an
-- admin confirms it against their bank/wallet statement, and only then does
-- the booking lock in. No payment gateway credentials exist yet; the schema
-- keeps a `provider` column so a real gateway can slot in later without a
-- migration.

create or replace function public.is_admin()
returns boolean
language sql
security definer set search_path = public
stable
as $$
  select exists (
    select 1 from public.user_roles where user_id = auth.uid() and role = 'admin' and status = 'active'
  );
$$;

grant execute on function public.is_admin() to authenticated;

create type public.booking_status as enum (
  'pending_host_confirmation', 'pending_payment', 'confirmed', 'cancelled', 'completed'
);
create type public.payment_status as enum ('pending', 'reported', 'confirmed', 'rejected', 'refunded');
create type public.payout_status as enum ('pending', 'paid');

-- NOTE: public.current_platform_fee_percent() is defined in migration 0006
-- (after platform_config exists), but is called from accept_offer() below.
-- plpgsql function bodies aren't checked for referenced-object existence at
-- CREATE FUNCTION time, only at first EXECUTE, so the forward reference is
-- safe as long as 0006 has run before accept_offer is ever called.

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.traveller_requests (id),
  offer_id uuid not null references public.offers (id),
  traveller_id uuid not null references public.profiles (id),
  host_id uuid not null references public.profiles (id),
  property_id uuid not null references public.properties (id),
  check_in date not null,
  check_out date not null,
  guests int not null,
  nightly_price numeric not null,
  nights int not null,
  fees_amount numeric not null,
  subtotal_amount numeric not null,
  platform_fee_amount numeric not null,
  total_price numeric not null,
  host_payable_amount numeric not null,
  currency text not null,
  cancellation_policy text not null,
  status public.booking_status not null default 'pending_host_confirmation',
  confirmation_code text not null unique,
  cancelled_by uuid references public.profiles (id),
  cancelled_at timestamptz,
  cancellation_reason text,
  created_at timestamptz not null default now()
);

create index bookings_traveller_id_idx on public.bookings (traveller_id);
create index bookings_host_id_idx on public.bookings (host_id);
create index bookings_status_idx on public.bookings (status);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  provider text not null default 'manual',
  amount numeric not null,
  currency text not null,
  status public.payment_status not null default 'pending',
  provider_reference text,
  reported_at timestamptz,
  confirmed_by uuid references public.profiles (id),
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (booking_id)
);

create table public.payouts (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  host_id uuid not null references public.profiles (id),
  amount numeric not null,
  currency text not null,
  status public.payout_status not null default 'pending',
  payout_reference text,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  unique (booking_id)
);

create index payouts_host_id_idx on public.payouts (host_id);

create function public.generate_confirmation_code()
returns text
language sql
as $$
  select upper(substr(md5(gen_random_uuid()::text), 1, 8));
$$;

-- ---------------------------------------------------------------------------
-- Booking lifecycle functions
-- ---------------------------------------------------------------------------

create function public.accept_offer(p_offer_id uuid)
returns public.bookings
language plpgsql
security definer set search_path = public
as $$
declare
  v_offer public.offers;
  v_request public.traveller_requests;
  v_host_verification public.verification_status;
  v_property_verification public.verification_status;
  v_fee_pct numeric;
  v_platform_fee numeric;
  v_host_payable numeric;
  v_booking public.bookings;
begin
  select * into v_offer from public.offers where id = p_offer_id for update;
  if not found then
    raise exception 'offer_not_found' using errcode = 'P0001';
  end if;

  select * into v_request from public.traveller_requests where id = v_offer.request_id for update;
  if v_request.traveller_id <> auth.uid() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if v_offer.status not in ('sent', 'countered_by_traveller', 'countered_by_host') then
    raise exception 'offer_not_open' using errcode = 'P0001';
  end if;
  if v_offer.expires_at < now() then
    raise exception 'offer_expired' using errcode = 'P0001';
  end if;

  -- "Trust before transaction" (product spec, section 1): only a verified
  -- host AND verified property can become a confirmed bookable reservation.
  select verification_status into v_host_verification from public.host_profiles where user_id = v_offer.host_id;
  select verification_status into v_property_verification from public.properties where id = v_offer.property_id;
  if coalesce(v_host_verification, 'unverified') <> 'verified' or coalesce(v_property_verification, 'unverified') <> 'verified' then
    raise exception 'host_or_property_not_verified' using errcode = 'P0001';
  end if;

  update public.offers set status = 'accepted' where id = p_offer_id;
  update public.offers set status = 'declined'
    where request_id = v_offer.request_id and id <> p_offer_id
      and status in ('sent', 'countered_by_traveller', 'countered_by_host');
  update public.traveller_requests set status = 'offer_selected' where id = v_request.id;

  v_fee_pct := public.current_platform_fee_percent();
  v_platform_fee := round(v_offer.nightly_price * v_offer.nights * v_fee_pct / 100, 2);
  v_host_payable := (v_offer.nightly_price * v_offer.nights) - v_platform_fee;

  insert into public.bookings (
    request_id, offer_id, traveller_id, host_id, property_id, check_in, check_out, guests,
    nightly_price, nights, fees_amount, subtotal_amount, platform_fee_amount, total_price,
    host_payable_amount, currency, cancellation_policy, confirmation_code
  ) values (
    v_request.id, v_offer.id, v_request.traveller_id, v_offer.host_id, v_offer.property_id,
    v_request.check_in, v_request.check_out, v_request.guests,
    v_offer.nightly_price, v_offer.nights, v_offer.fees_amount, v_offer.nightly_price * v_offer.nights,
    v_platform_fee, v_offer.total_price, v_host_payable, v_offer.currency, v_offer.cancellation_policy,
    public.generate_confirmation_code()
  )
  returning * into v_booking;

  return v_booking;
end;
$$;

grant execute on function public.accept_offer(uuid) to authenticated;

create function public.host_confirm_booking(p_booking_id uuid)
returns public.bookings
language plpgsql
security definer set search_path = public
as $$
declare
  v_booking public.bookings;
  v_property public.properties;
begin
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found or v_booking.host_id <> auth.uid() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if v_booking.status <> 'pending_host_confirmation' then
    raise exception 'booking_not_pending_host_confirmation' using errcode = 'P0001';
  end if;

  select * into v_property from public.properties where id = v_booking.property_id;
  if v_property.capacity < v_booking.guests then
    raise exception 'capacity_no_longer_sufficient' using errcode = 'P0001';
  end if;

  update public.bookings set status = 'pending_payment' where id = p_booking_id returning * into v_booking;

  insert into public.payments (booking_id, amount, currency)
  values (p_booking_id, v_booking.total_price, v_booking.currency);

  return v_booking;
end;
$$;

grant execute on function public.host_confirm_booking(uuid) to authenticated;

create function public.report_payment(p_booking_id uuid, p_reference text)
returns public.payments
language plpgsql
security definer set search_path = public
as $$
declare
  v_booking public.bookings;
  v_payment public.payments;
begin
  select * into v_booking from public.bookings where id = p_booking_id;
  if not found or v_booking.traveller_id <> auth.uid() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if v_booking.status <> 'pending_payment' then
    raise exception 'booking_not_awaiting_payment' using errcode = 'P0001';
  end if;

  update public.payments
  set status = 'reported', provider_reference = p_reference, reported_at = now()
  where booking_id = p_booking_id
  returning * into v_payment;

  return v_payment;
end;
$$;

grant execute on function public.report_payment(uuid, text) to authenticated;

create function public.confirm_payment(p_booking_id uuid)
returns public.bookings
language plpgsql
security definer set search_path = public
as $$
declare
  v_booking public.bookings;
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found or v_booking.status <> 'pending_payment' then
    raise exception 'booking_not_awaiting_payment' using errcode = 'P0001';
  end if;

  update public.payments
  set status = 'confirmed', confirmed_by = auth.uid(), confirmed_at = now()
  where booking_id = p_booking_id;

  update public.bookings set status = 'confirmed' where id = p_booking_id returning * into v_booking;

  insert into public.payouts (booking_id, host_id, amount, currency)
  values (p_booking_id, v_booking.host_id, v_booking.host_payable_amount, v_booking.currency);

  return v_booking;
end;
$$;

grant execute on function public.confirm_payment(uuid) to authenticated;

create function public.mark_payout_paid(p_booking_id uuid, p_reference text)
returns public.payouts
language plpgsql
security definer set search_path = public
as $$
declare
  v_payout public.payouts;
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  update public.payouts
  set status = 'paid', paid_at = now(), payout_reference = p_reference
  where booking_id = p_booking_id and status = 'pending'
  returning * into v_payout;

  if not found then
    raise exception 'payout_not_pending' using errcode = 'P0001';
  end if;

  return v_payout;
end;
$$;

grant execute on function public.mark_payout_paid(uuid, text) to authenticated;

create function public.cancel_booking(p_booking_id uuid, p_reason text)
returns public.bookings
language plpgsql
security definer set search_path = public
as $$
declare
  v_booking public.bookings;
begin
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'booking_not_found' using errcode = 'P0001';
  end if;
  if not (auth.uid() = v_booking.traveller_id or auth.uid() = v_booking.host_id or public.is_admin()) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if v_booking.status not in ('pending_host_confirmation', 'pending_payment', 'confirmed') then
    raise exception 'booking_not_cancellable' using errcode = 'P0001';
  end if;
  if v_booking.check_in <= current_date then
    raise exception 'too_late_to_cancel' using errcode = 'P0001';
  end if;

  update public.bookings
  set status = 'cancelled', cancelled_by = auth.uid(), cancelled_at = now(), cancellation_reason = p_reason
  where id = p_booking_id
  returning * into v_booking;

  return v_booking;
end;
$$;

grant execute on function public.cancel_booking(uuid, text) to authenticated;

-- Flips a confirmed booking to completed once the stay is over. Called
-- on-demand by the app (same pattern as expire_overdue_requests) rather than
-- a cron job, since no scheduler is wired up for this pass.
create function public.complete_past_bookings()
returns void
language sql
security definer set search_path = public
as $$
  update public.bookings set status = 'completed' where status = 'confirmed' and check_out < current_date;
$$;

grant execute on function public.complete_past_bookings() to authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.bookings enable row level security;
alter table public.payments enable row level security;
alter table public.payouts enable row level security;

create policy "bookings: traveller can read own" on public.bookings
  for select using (auth.uid() = traveller_id);
create policy "bookings: host can read own" on public.bookings
  for select using (auth.uid() = host_id);
create policy "bookings: admin can read all" on public.bookings
  for select using (public.is_admin());

create policy "payments: traveller can read own booking's payment" on public.payments
  for select using (exists (select 1 from public.bookings b where b.id = payments.booking_id and b.traveller_id = auth.uid()));
create policy "payments: host can read own booking's payment" on public.payments
  for select using (exists (select 1 from public.bookings b where b.id = payments.booking_id and b.host_id = auth.uid()));
create policy "payments: admin can read and manage all" on public.payments
  for all using (public.is_admin()) with check (public.is_admin());

create policy "payouts: host can read own" on public.payouts
  for select using (auth.uid() = host_id);
create policy "payouts: admin can read and manage all" on public.payouts
  for all using (public.is_admin()) with check (public.is_admin());
