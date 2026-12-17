-- Fixes a pre-existing bug: the cross-role read policies added in 0010 made
-- the RLS policies reference each other in a cycle, e.g.
--   traveller_requests ("host can read matched requests")  -> reads matches
--   matches ("traveller can read matches on own requests")   -> reads traveller_requests
-- (and properties/host_profiles/property_media -> offers -> traveller_requests -> matches -> ...).
-- PostgreSQL rejects every query touching these tables as a normal user with
-- "infinite recursion detected in policy for relation traveller_requests".
-- (It only "worked" when tested as a superuser, which bypasses RLS.)
--
-- Standard fix: each cross-table membership check becomes a SECURITY DEFINER
-- helper (runs as the owner, so it doesn't re-enter RLS), and the affected
-- policies are recreated with exactly the same meaning. No rule is widened:
-- every helper is keyed on auth.uid() and only answers "is the caller X".

create function public.owns_request(p_request_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.traveller_requests where id = p_request_id and traveller_id = auth.uid());
$$;

create function public.is_matched_host(p_request_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.matches where request_id = p_request_id and host_id = auth.uid());
$$;

create function public.is_offering_host(p_request_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.offers where request_id = p_request_id and host_id = auth.uid());
$$;

create function public.is_offer_party(p_offer_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.offers o join public.traveller_requests r on r.id = o.request_id
    where o.id = p_offer_id and (o.host_id = auth.uid() or r.traveller_id = auth.uid())
  );
$$;

create function public.property_offered_to_me(p_property_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.offers o join public.traveller_requests r on r.id = o.request_id
    where o.property_id = p_property_id and r.traveller_id = auth.uid()
  );
$$;

create function public.host_offered_to_me(p_host_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.offers o join public.traveller_requests r on r.id = o.request_id
    where o.host_id = p_host_id and r.traveller_id = auth.uid()
  );
$$;

create function public.owns_property(p_property_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.properties where id = p_property_id and host_id = auth.uid());
$$;

revoke execute on function
  public.owns_request(uuid), public.is_matched_host(uuid), public.is_offering_host(uuid), public.is_offer_party(uuid),
  public.property_offered_to_me(uuid), public.host_offered_to_me(uuid), public.owns_property(uuid)
from public, anon;
grant execute on function
  public.owns_request(uuid), public.is_matched_host(uuid), public.is_offering_host(uuid), public.is_offer_party(uuid),
  public.property_offered_to_me(uuid), public.host_offered_to_me(uuid), public.owns_property(uuid)
to authenticated;

-- 0002 ------------------------------------------------------------------------
drop policy "matches: traveller can read matches on own requests" on public.matches;
create policy "matches: traveller can read matches on own requests" on public.matches
  for select using (public.owns_request(request_id));

-- 0004 ------------------------------------------------------------------------
drop policy "offers: traveller can read offers on own requests" on public.offers;
create policy "offers: traveller can read offers on own requests" on public.offers
  for select using (public.owns_request(request_id));

drop policy "offer_versions: visible to the offer's traveller or host" on public.offer_versions;
create policy "offer_versions: visible to the offer's traveller or host" on public.offer_versions
  for select using (public.is_offer_party(offer_id));

drop policy "messages: visible to the request's traveller or an offering host" on public.messages;
create policy "messages: visible to the request's traveller or an offering host" on public.messages
  for select using (public.owns_request(request_id) or public.is_offering_host(request_id));

drop policy "messages: traveller or matched host can send" on public.messages;
create policy "messages: traveller or matched host can send" on public.messages
  for insert with check (
    auth.uid() = sender_id and (public.owns_request(request_id) or public.is_offering_host(request_id))
  );

-- 0001 (owner policies on child tables of properties) --------------------------
drop policy "property_media: owner full access" on public.property_media;
create policy "property_media: owner full access" on public.property_media
  for all using (public.owns_property(property_id)) with check (public.owns_property(property_id));

drop policy "property_amenities: owner full access" on public.property_amenities;
create policy "property_amenities: owner full access" on public.property_amenities
  for all using (public.owns_property(property_id)) with check (public.owns_property(property_id));

drop policy "availability: owner full access" on public.availability;
create policy "availability: owner full access" on public.availability
  for all using (public.owns_property(property_id)) with check (public.owns_property(property_id));

-- 0010 ------------------------------------------------------------------------
drop policy "traveller_requests: host can read matched requests" on public.traveller_requests;
create policy "traveller_requests: host can read matched requests" on public.traveller_requests
  for select using (public.is_matched_host(id));

drop policy "properties: traveller can read properties offered to them" on public.properties;
create policy "properties: traveller can read properties offered to them" on public.properties
  for select using (public.property_offered_to_me(id));

drop policy "property_media: traveller can read media for an offered property" on public.property_media;
create policy "property_media: traveller can read media for an offered property" on public.property_media
  for select using (public.property_offered_to_me(property_id));

drop policy "property_amenities: traveller can read amenities for an offered property" on public.property_amenities;
create policy "property_amenities: traveller can read amenities for an offered property" on public.property_amenities
  for select using (public.property_offered_to_me(property_id));

drop policy "host_profiles: traveller can read a host who offered on their request" on public.host_profiles;
create policy "host_profiles: traveller can read a host who offered on their request" on public.host_profiles
  for select using (public.host_offered_to_me(user_id));
