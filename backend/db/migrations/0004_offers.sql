-- Milestone 3: Offers & negotiation
-- A host answers a matched request with a priced offer. Every price/term change
-- (by either side) is appended to offer_versions so the full history is
-- auditable (section 5: "retain an immutable record of all offer versions").
-- Negotiation is capped to stop endless back-and-forth (section 3: "Set a
-- maximum number/time window to prevent endless negotiation").

create type public.offer_status as enum (
  'sent', 'countered_by_traveller', 'countered_by_host', 'accepted', 'declined', 'withdrawn', 'expired'
);
create type public.offer_actor as enum ('host', 'traveller');

create table public.offers (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.traveller_requests (id) on delete cascade,
  host_id uuid not null references public.profiles (id) on delete cascade,
  property_id uuid not null references public.properties (id) on delete cascade,
  nightly_price numeric not null check (nightly_price > 0),
  currency text not null,
  nights int not null check (nights >= 1),
  fees_amount numeric not null default 0 check (fees_amount >= 0),
  total_price numeric not null check (total_price > 0),
  availability_confirmed boolean not null default false,
  cancellation_policy text not null default 'flexible',
  message text,
  status public.offer_status not null default 'sent',
  version int not null default 1,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (request_id, property_id)
);

create index offers_request_id_idx on public.offers (request_id);
create index offers_host_id_idx on public.offers (host_id);
create index offers_status_idx on public.offers (status);

create table public.offer_versions (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.offers (id) on delete cascade,
  version int not null,
  nightly_price numeric not null,
  total_price numeric not null,
  cancellation_policy text not null,
  message text,
  proposed_by public.offer_actor not null,
  created_at timestamptz not null default now(),
  unique (offer_id, version)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.traveller_requests (id) on delete cascade,
  offer_id uuid references public.offers (id) on delete set null,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

create index messages_request_id_created_idx on public.messages (request_id, created_at);

-- ---------------------------------------------------------------------------
-- Negotiation rules, enforced server-side so the client can't fake a round cap
-- or move an offer through an invalid state.
-- ---------------------------------------------------------------------------

create function public.host_submit_offer(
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
  v_fees := round(p_nightly_price * v_nights * 0.05, 2); -- flat 5% service fee shown to the traveller, see README for the config note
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

grant execute on function public.host_submit_offer(uuid, uuid, numeric, boolean, text, text) to authenticated;

-- Either side proposes a new price/terms. Capped at MAX_VERSIONS total
-- (including the host's original offer) to stop endless negotiation.
create function public.propose_offer_change(
  p_offer_id uuid,
  p_nightly_price numeric,
  p_message text
) returns public.offers
language plpgsql
security definer set search_path = public
as $$
declare
  v_offer public.offers;
  v_request public.traveller_requests;
  v_actor public.offer_actor;
  v_next_status public.offer_status;
  v_nights int;
  v_fees numeric;
  v_total numeric;
  v_next_version int;
  max_versions constant int := 6;
begin
  select * into v_offer from public.offers where id = p_offer_id;
  if not found then
    raise exception 'offer_not_found' using errcode = 'P0001';
  end if;
  select * into v_request from public.traveller_requests where id = v_offer.request_id;

  if auth.uid() = v_offer.host_id then
    v_actor := 'host';
    v_next_status := 'countered_by_host';
  elsif auth.uid() = v_request.traveller_id then
    v_actor := 'traveller';
    v_next_status := 'countered_by_traveller';
  else
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  if v_offer.status not in ('sent', 'countered_by_traveller', 'countered_by_host') then
    raise exception 'offer_not_negotiable' using errcode = 'P0001';
  end if;
  if v_offer.version >= max_versions then
    raise exception 'negotiation_limit_reached' using errcode = 'P0001';
  end if;

  v_nights := v_offer.nights;
  v_fees := round(p_nightly_price * v_nights * 0.05, 2);
  v_total := (p_nightly_price * v_nights) + v_fees;
  v_next_version := v_offer.version + 1;

  update public.offers
  set nightly_price = p_nightly_price,
      fees_amount = v_fees,
      total_price = v_total,
      message = p_message,
      status = v_next_status,
      version = v_next_version,
      expires_at = now() + interval '48 hours'
  where id = p_offer_id
  returning * into v_offer;

  insert into public.offer_versions (offer_id, version, nightly_price, total_price, cancellation_policy, message, proposed_by)
  values (p_offer_id, v_next_version, v_offer.nightly_price, v_offer.total_price, v_offer.cancellation_policy, p_message, v_actor);

  return v_offer;
end;
$$;

grant execute on function public.propose_offer_change(uuid, numeric, text) to authenticated;

create function public.set_offer_status(p_offer_id uuid, p_status public.offer_status)
returns public.offers
language plpgsql
security definer set search_path = public
as $$
declare
  v_offer public.offers;
  v_request public.traveller_requests;
  v_is_host boolean;
  v_is_traveller boolean;
begin
  select * into v_offer from public.offers where id = p_offer_id;
  if not found then
    raise exception 'offer_not_found' using errcode = 'P0001';
  end if;
  select * into v_request from public.traveller_requests where id = v_offer.request_id;

  v_is_host := auth.uid() = v_offer.host_id;
  v_is_traveller := auth.uid() = v_request.traveller_id;
  if not (v_is_host or v_is_traveller) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  if p_status = 'withdrawn' and not v_is_host then
    raise exception 'only_host_can_withdraw' using errcode = 'P0001';
  end if;
  if p_status = 'accepted' and not v_is_traveller then
    raise exception 'only_traveller_can_accept' using errcode = 'P0001';
  end if;
  if v_offer.status not in ('sent', 'countered_by_traveller', 'countered_by_host') then
    raise exception 'offer_not_open' using errcode = 'P0001';
  end if;

  update public.offers set status = p_status where id = p_offer_id returning * into v_offer;
  return v_offer;
end;
$$;

grant execute on function public.set_offer_status(uuid, public.offer_status) to authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.offers enable row level security;
alter table public.offer_versions enable row level security;
alter table public.messages enable row level security;

create policy "offers: traveller can read offers on own requests" on public.offers
  for select using (exists (
    select 1 from public.traveller_requests r where r.id = offers.request_id and r.traveller_id = auth.uid()
  ));
create policy "offers: host can read own offers" on public.offers
  for select using (auth.uid() = host_id);

create policy "offer_versions: visible to the offer's traveller or host" on public.offer_versions
  for select using (exists (
    select 1 from public.offers o
    join public.traveller_requests r on r.id = o.request_id
    where o.id = offer_versions.offer_id and (o.host_id = auth.uid() or r.traveller_id = auth.uid())
  ));

create policy "messages: visible to the request's traveller or an offering host" on public.messages
  for select using (exists (
    select 1 from public.traveller_requests r where r.id = messages.request_id and r.traveller_id = auth.uid()
  ) or exists (
    select 1 from public.offers o where o.request_id = messages.request_id and o.host_id = auth.uid()
  ));
create policy "messages: traveller or matched host can send" on public.messages
  for insert with check (
    auth.uid() = sender_id and (
      exists (select 1 from public.traveller_requests r where r.id = messages.request_id and r.traveller_id = auth.uid())
      or exists (select 1 from public.offers o where o.request_id = messages.request_id and o.host_id = auth.uid())
    )
  );
