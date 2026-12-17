-- Milestone 4: admin dashboard support — verification, disputes/reports,
-- configuration and the audit log. The admin web app (admin/) is the only
-- client that should ever call the functions below; every one of them
-- re-checks public.is_admin() itself so RLS/function grants can't be
-- bypassed by calling them from the mobile app with a non-admin session.

create type public.verification_subject as enum ('host', 'property');
create type public.support_case_type as enum ('dispute', 'safety_report', 'payment_issue', 'other');
create type public.support_case_status as enum ('open', 'in_progress', 'resolved', 'closed');

create table public.platform_config (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id)
);

insert into public.platform_config (key, value) values
  ('platform_fee', '{"percent": 10}'),
  ('request_expiry_hours', '{"hours": 24}'),
  ('supported_cities', '{"cities": ["Murree", "Hunza", "Skardu", "Islamabad", "Lahore", "Karachi"]}'),
  ('supported_currencies', '{"currencies": ["PKR"]}'),
  ('default_cancellation_policy', '{"text": "Full refund if cancelled more than 48 hours before check-in."}');

create function public.current_platform_fee_percent()
returns numeric
language sql
stable
security definer set search_path = public
as $$
  select coalesce((select (value->>'percent')::numeric from public.platform_config where key = 'platform_fee'), 10);
$$;

grant execute on function public.current_platform_fee_percent() to authenticated;

create function public.update_platform_config(p_key text, p_value jsonb)
returns public.platform_config
language plpgsql
security definer set search_path = public
as $$
declare
  v_row public.platform_config;
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  update public.platform_config set value = p_value, updated_at = now(), updated_by = auth.uid()
  where key = p_key
  returning * into v_row;

  if not found then
    raise exception 'unknown_config_key' using errcode = 'P0001';
  end if;

  insert into public.audit_logs (actor_id, action, target_table, target_id, detail)
  values (auth.uid(), 'update_platform_config', 'platform_config', p_key, p_value);

  return v_row;
end;
$$;

grant execute on function public.update_platform_config(text, jsonb) to authenticated;

create table public.verification_cases (
  id uuid primary key default gen_random_uuid(),
  subject_type public.verification_subject not null,
  user_id uuid references public.profiles (id) on delete cascade,
  property_id uuid references public.properties (id) on delete cascade,
  document_type text not null,
  document_path text,
  status public.verification_status not null default 'pending',
  reviewer_id uuid references public.profiles (id),
  decision_reason text,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  constraint verification_subject_match check (
    (subject_type = 'host' and user_id is not null and property_id is null) or
    (subject_type = 'property' and property_id is not null)
  )
);

create index verification_cases_status_idx on public.verification_cases (status);

create table public.support_cases (
  id uuid primary key default gen_random_uuid(),
  type public.support_case_type not null,
  status public.support_case_status not null default 'open',
  opened_by uuid not null references public.profiles (id),
  subject_user_id uuid references public.profiles (id),
  booking_id uuid references public.bookings (id),
  description text not null,
  assigned_admin_id uuid references public.profiles (id),
  resolution_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index support_cases_status_idx on public.support_cases (status);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles (id),
  action text not null,
  target_table text not null,
  target_id text,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index audit_logs_created_at_idx on public.audit_logs (created_at desc);

-- ---------------------------------------------------------------------------
-- Verification: a host or property is only shown as verified/bookable once
-- admin approves it (section 4 & 5 of the spec).
-- ---------------------------------------------------------------------------

create function public.submit_verification_request(
  p_subject_type public.verification_subject,
  p_property_id uuid,
  p_document_type text,
  p_document_path text
) returns public.verification_cases
language plpgsql
security definer set search_path = public
as $$
declare
  v_case public.verification_cases;
begin
  if p_subject_type = 'host' then
    if not exists (select 1 from public.host_profiles where user_id = auth.uid()) then
      raise exception 'host_profile_not_found' using errcode = 'P0001';
    end if;
    insert into public.verification_cases (subject_type, user_id, document_type, document_path)
    values ('host', auth.uid(), p_document_type, p_document_path)
    returning * into v_case;
    update public.host_profiles set verification_status = 'pending' where user_id = auth.uid();
  else
    if not exists (select 1 from public.properties where id = p_property_id and host_id = auth.uid()) then
      raise exception 'property_not_owned' using errcode = 'P0001';
    end if;
    insert into public.verification_cases (subject_type, property_id, document_type, document_path)
    values ('property', p_property_id, p_document_type, p_document_path)
    returning * into v_case;
    update public.properties set verification_status = 'pending' where id = p_property_id;
  end if;
  return v_case;
end;
$$;

grant execute on function public.submit_verification_request(public.verification_subject, uuid, text, text) to authenticated;

create function public.decide_verification(p_case_id uuid, p_approve boolean, p_reason text)
returns public.verification_cases
language plpgsql
security definer set search_path = public
as $$
declare
  v_case public.verification_cases;
  v_status public.verification_status;
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  select * into v_case from public.verification_cases where id = p_case_id;
  if not found then
    raise exception 'case_not_found' using errcode = 'P0001';
  end if;

  v_status := case when p_approve then 'verified' else 'rejected' end;

  update public.verification_cases
  set status = v_status, reviewer_id = auth.uid(), decision_reason = p_reason, decided_at = now()
  where id = p_case_id
  returning * into v_case;

  if v_case.subject_type = 'host' then
    update public.host_profiles set verification_status = v_status where user_id = v_case.user_id;
  else
    update public.properties set verification_status = v_status where id = v_case.property_id;
  end if;

  insert into public.audit_logs (actor_id, action, target_table, target_id, detail)
  values (auth.uid(), case when p_approve then 'approve_verification' else 'reject_verification' end,
          'verification_cases', p_case_id::text, jsonb_build_object('reason', p_reason));

  return v_case;
end;
$$;

grant execute on function public.decide_verification(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- User moderation
-- ---------------------------------------------------------------------------

create function public.set_user_role_status(p_user_id uuid, p_status public.role_status)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  update public.user_roles set status = p_status where user_id = p_user_id;

  insert into public.audit_logs (actor_id, action, target_table, target_id, detail)
  values (auth.uid(), case when p_status = 'suspended' then 'suspend_user' else 'restore_user' end,
          'profiles', p_user_id::text, '{}'::jsonb);
end;
$$;

grant execute on function public.set_user_role_status(uuid, public.role_status) to authenticated;

-- Suspended accounts can't publish new requests or offers, even though their
-- own-row RLS policy would otherwise allow it.
create or replace function public.enforce_request_rate_limit()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  recent_count int;
  max_per_day constant int := 10;
begin
  if exists (select 1 from public.user_roles where user_id = new.traveller_id and role = 'traveller' and status = 'suspended') then
    raise exception 'account_suspended' using errcode = 'P0001';
  end if;

  select count(*) into recent_count
  from public.traveller_requests
  where traveller_id = new.traveller_id
    and created_at > now() - interval '24 hours';

  if recent_count >= max_per_day then
    raise exception 'rate_limit_exceeded: at most % requests per 24 hours', max_per_day
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

create or replace function public.host_submit_offer(
  p_request_id uuid,
  p_property_id uuid,
  p_nightly_price numeric,
  p_availability_confirmed boolean,
  p_cancellation_policy text,
  p_message text
) returns public.offers
language plpgsql
security definer set search_path = public
as $$
declare
  v_request public.traveller_requests;
  v_property public.properties;
  v_nights int;
  v_fees numeric;
  v_total numeric;
  v_offer public.offers;
begin
  if exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'host' and status = 'suspended') then
    raise exception 'account_suspended' using errcode = 'P0001';
  end if;

  select * into v_request from public.traveller_requests where id = p_request_id;
  if v_request.status not in ('matching', 'offers_received') then
    raise exception 'request_not_open' using errcode = 'P0001';
  end if;

  select * into v_property from public.properties where id = p_property_id and host_id = auth.uid();
  if not found then
    raise exception 'property_not_owned' using errcode = 'P0001';
  end if;

  if not exists (select 1 from public.matches where request_id = p_request_id and property_id = p_property_id) then
    raise exception 'not_matched' using errcode = 'P0001';
  end if;

  v_nights := v_request.check_out - v_request.check_in;
  v_fees := round(p_nightly_price * v_nights * 0.05, 2);
  v_total := (p_nightly_price * v_nights) + v_fees;

  insert into public.offers (
    request_id, host_id, property_id, nightly_price, currency, nights, fees_amount, total_price,
    availability_confirmed, cancellation_policy, message, expires_at
  ) values (
    p_request_id, auth.uid(), p_property_id, p_nightly_price, v_request.budget_currency, v_nights, v_fees, v_total,
    p_availability_confirmed, p_cancellation_policy, p_message, now() + interval '48 hours'
  )
  returning * into v_offer;

  insert into public.offer_versions (offer_id, version, nightly_price, total_price, cancellation_policy, message, proposed_by)
  values (v_offer.id, 1, v_offer.nightly_price, v_offer.total_price, v_offer.cancellation_policy, v_offer.message, 'host');

  update public.matches set status = 'responded' where request_id = p_request_id and property_id = p_property_id;
  update public.traveller_requests set status = 'offers_received' where id = p_request_id and status = 'matching';

  return v_offer;
end;
$$;

-- Add the audit trail to the payment/payout admin actions now that audit_logs exists.
create or replace function public.confirm_payment(p_booking_id uuid)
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

  insert into public.audit_logs (actor_id, action, target_table, target_id, detail)
  values (auth.uid(), 'confirm_payment', 'bookings', p_booking_id::text, '{}'::jsonb);

  return v_booking;
end;
$$;

create or replace function public.mark_payout_paid(p_booking_id uuid, p_reference text)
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

  insert into public.audit_logs (actor_id, action, target_table, target_id, detail)
  values (auth.uid(), 'mark_payout_paid', 'payouts', p_booking_id::text, jsonb_build_object('reference', p_reference));

  return v_payout;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.platform_config enable row level security;
alter table public.verification_cases enable row level security;
alter table public.support_cases enable row level security;
alter table public.audit_logs enable row level security;

create policy "platform_config: anyone authenticated can read" on public.platform_config
  for select using (auth.role() = 'authenticated');
create policy "platform_config: admin can write" on public.platform_config
  for update using (public.is_admin()) with check (public.is_admin());

create policy "verification_cases: owner can read own" on public.verification_cases
  for select using (auth.uid() = user_id or exists (
    select 1 from public.properties p where p.id = verification_cases.property_id and p.host_id = auth.uid()
  ));
create policy "verification_cases: admin can read and manage all" on public.verification_cases
  for all using (public.is_admin()) with check (public.is_admin());

create policy "support_cases: opener can read own" on public.support_cases
  for select using (auth.uid() = opened_by);
create policy "support_cases: opener can create" on public.support_cases
  for insert with check (auth.uid() = opened_by);
create policy "support_cases: admin can read and manage all" on public.support_cases
  for all using (public.is_admin()) with check (public.is_admin());

create policy "audit_logs: admin only" on public.audit_logs
  for select using (public.is_admin());
