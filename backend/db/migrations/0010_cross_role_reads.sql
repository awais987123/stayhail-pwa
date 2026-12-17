-- Fixes a real gap found while building the traveller-side offer screens:
-- the mobile app reads `properties`, `property_media`, `property_amenities`
-- and `host_profiles` directly (not through a security-definer RPC) to show
-- offer details, and reads `traveller_requests` directly from the host side
-- inbox — but the original RLS policies on those tables only let the OWNER
-- read their own rows. A traveller viewing an offer, or a host viewing a
-- matched request, got silently empty results instead of an error (RLS just
-- filters rows out), which would have looked like a data-loading bug rather
-- than what it actually was: a missing read policy.

create policy "traveller_requests: host can read matched requests" on public.traveller_requests
  for select using (exists (
    select 1 from public.matches m where m.request_id = traveller_requests.id and m.host_id = auth.uid()
  ));

create policy "properties: traveller can read properties offered to them" on public.properties
  for select using (exists (
    select 1 from public.offers o
    join public.traveller_requests r on r.id = o.request_id
    where o.property_id = properties.id and r.traveller_id = auth.uid()
  ));

create policy "property_media: traveller can read media for an offered property" on public.property_media
  for select using (exists (
    select 1 from public.offers o
    join public.traveller_requests r on r.id = o.request_id
    where o.property_id = property_media.property_id and r.traveller_id = auth.uid()
  ));

create policy "property_amenities: traveller can read amenities for an offered property" on public.property_amenities
  for select using (exists (
    select 1 from public.offers o
    join public.traveller_requests r on r.id = o.request_id
    where o.property_id = property_amenities.property_id and r.traveller_id = auth.uid()
  ));

create policy "host_profiles: traveller can read a host who offered on their request" on public.host_profiles
  for select using (exists (
    select 1 from public.offers o
    join public.traveller_requests r on r.id = o.request_id
    where o.host_id = host_profiles.user_id and r.traveller_id = auth.uid()
  ));
