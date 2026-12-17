-- Milestone 2: Traveller request & matching
-- A published request is matched deterministically against active host supply
-- (section 5 of the product spec: "Matching should initially be deterministic
-- and easy to audit. Do not build a black-box AI matching engine for the MVP.")

create type public.request_status as enum ('matching', 'offers_received', 'offer_selected', 'expired', 'cancelled');
create type public.match_status as enum ('notified', 'viewed', 'responded', 'expired');

create table public.traveller_requests (
  id uuid primary key default gen_random_uuid(),
  traveller_id uuid not null references public.profiles (id) on delete cascade,
  destination_city text not null,
  destination_country_code text not null,
  neighbourhood text,
  check_in date not null,
  check_out date not null,
  guests int not null check (guests >= 1),
  property_type public.property_type, -- null = any type
  preferences jsonb not null default '{}'::jsonb, -- e.g. {"amenities": ["wifi","parking"]}
  budget_amount numeric not null check (budget_amount > 0),
  budget_currency text not null,
  status public.request_status not null default 'matching',
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint check_out_after_check_in check (check_out > check_in)
);

create index traveller_requests_traveller_id_idx on public.traveller_requests (traveller_id);
create index traveller_requests_status_idx on public.traveller_requests (status);
create index traveller_requests_city_country_idx on public.traveller_requests (destination_city, destination_country_code);

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.traveller_requests (id) on delete cascade,
  host_id uuid not null references public.profiles (id) on delete cascade,
  property_id uuid not null references public.properties (id) on delete cascade,
  match_reason text not null,
  notified_at timestamptz not null default now(),
  status public.match_status not null default 'notified',
  unique (request_id, property_id)
);

create index matches_request_id_idx on public.matches (request_id);
create index matches_host_id_idx on public.matches (host_id);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null,
  title text not null,
  body text not null,
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index notifications_user_id_created_idx on public.notifications (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Anti-spam: cap how many requests a traveller can publish in a rolling 24h
-- window (section 5, "Anti-spam and fairness rules" / section 11 business rules).
-- Configurable later via the admin "Configuration" screen (Milestone 4); for the
-- MVP it is a constant baked into the function.
-- ---------------------------------------------------------------------------

create function public.enforce_request_rate_limit()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  recent_count int;
  max_per_day constant int := 10;
begin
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

create trigger trg_enforce_request_rate_limit
  before insert on public.traveller_requests
  for each row execute function public.enforce_request_rate_limit();

-- ---------------------------------------------------------------------------
-- Deterministic matching engine. Runs once, right after a request is published,
-- against the minimum matching criteria from section 5:
--  - destination city + country must match
--  - property category must match the requested type (or request has no preference)
--  - property/host capacity must meet the guest count
--  - host account must be active (user_roles.status = 'active')
--  - property must be active (host has marked it as current supply)
-- Dates/availability and currency compatibility are deliberately left to the
-- host to confirm when they submit an offer (Milestone 3) rather than filtered
-- here, since MVP availability is host-declared and often incomplete.
-- ---------------------------------------------------------------------------

create function public.match_traveller_request()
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

  insert into public.notifications (user_id, type, title, body, data)
  select
    m.host_id,
    'request_matched',
    'New traveller request',
    format('%s · %s to %s · %s guests', new.destination_city, new.check_in, new.check_out, new.guests),
    jsonb_build_object(
      'request_id', new.id,
      'destination_city', new.destination_city,
      'check_in', new.check_in,
      'check_out', new.check_out,
      'guests', new.guests,
      'budget_amount', new.budget_amount,
      'budget_currency', new.budget_currency
    )
  from public.matches m
  where m.request_id = new.id;

  return new;
end;
$$;

create trigger trg_match_traveller_request
  after insert on public.traveller_requests
  for each row execute function public.match_traveller_request();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.traveller_requests enable row level security;
alter table public.matches enable row level security;
alter table public.notifications enable row level security;

create policy "traveller_requests: traveller full access to own" on public.traveller_requests
  for all using (auth.uid() = traveller_id) with check (auth.uid() = traveller_id);

create policy "matches: traveller can read matches on own requests" on public.matches
  for select using (exists (
    select 1 from public.traveller_requests r where r.id = matches.request_id and r.traveller_id = auth.uid()
  ));
create policy "matches: host can read own matches" on public.matches
  for select using (auth.uid() = host_id);

create policy "notifications: owner can read" on public.notifications
  for select using (auth.uid() = user_id);
create policy "notifications: owner can mark read" on public.notifications
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
