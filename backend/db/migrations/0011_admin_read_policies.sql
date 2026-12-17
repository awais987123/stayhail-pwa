-- Fixes a pre-existing gap: the admin dashboard lists users, roles, requests
-- and offers, but 0001-0010 only gave admins read policies on bookings,
-- payments, payouts, verification/support cases, reviews and audit logs.
-- Under RLS the Users and Requests pages (and the overview counters for
-- requests, offers and hosts) therefore came back empty for admins.
-- Same pattern as the existing "admin can read all" policies: read-only,
-- gated on public.is_admin(). Admin *writes* still go through the
-- security-definer functions that audit-log each action.

create policy "profiles: admin can read all" on public.profiles
  for select using (public.is_admin());

create policy "user_roles: admin can read all" on public.user_roles
  for select using (public.is_admin());

create policy "host_profiles: admin can read all" on public.host_profiles
  for select using (public.is_admin());

create policy "properties: admin can read all" on public.properties
  for select using (public.is_admin());

create policy "traveller_requests: admin can read all" on public.traveller_requests
  for select using (public.is_admin());

create policy "offers: admin can read all" on public.offers
  for select using (public.is_admin());

create policy "matches: admin can read all" on public.matches
  for select using (public.is_admin());
