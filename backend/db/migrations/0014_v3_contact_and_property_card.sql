-- 0014 · StayHail V3 frontend support (additive only; no existing object changes).
--
-- 1. booking_contact(): the ONLY way a traveller or host can read the other
--    party's phone / email. profiles RLS stays owner-only, so contact details
--    never travel through property, request or offer reads. Contact unlocks
--    only when the booking status is exactly 'confirmed' (host confirmed AND
--    payment confirmed by StayHail). Accepting an offer is not confirmation:
--    pending_host_confirmation, pending_payment, cancelled and completed
--    bookings never unlock contact details.
--
-- 2. public_property_card(): a safe, read-only summary of a property for the
--    V3 property screen (reached from offers and from public Reels). It never
--    includes the address, phone or email, and only returns a property the
--    caller may legitimately browse.

create function public.booking_contact(p_booking_id uuid)
returns table (
  booking_id uuid,
  counterpart_role text,
  name text,
  phone text,
  email text,
  property_address text
)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_booking public.bookings;
  v_other uuid;
  v_role text;
begin
  if v_uid is null then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  -- Relationship check: only the booking's own traveller or host. Anyone else
  -- gets the same answer as for a booking that does not exist.
  select * into v_booking from public.bookings b
   where b.id = p_booking_id and (b.traveller_id = v_uid or b.host_id = v_uid);
  if not found then
    raise exception 'booking_not_found' using errcode = 'P0001';
  end if;

  -- Status check: the actual current status, read inside this call.
  if v_booking.status <> 'confirmed' then
    raise exception 'contact_locked' using errcode = 'P0001';
  end if;

  if v_booking.traveller_id = v_uid then
    v_other := v_booking.host_id;
    v_role := 'host';
  else
    v_other := v_booking.traveller_id;
    v_role := 'traveller';
  end if;

  return query
    select v_booking.id,
           v_role,
           p.name,
           p.phone,
           coalesce(p.email, u.email),
           pr.address
      from public.profiles p
      left join auth.users u on u.id = p.id
      left join public.properties pr on pr.id = v_booking.property_id
     where p.id = v_other;
end;
$$;

revoke all on function public.booking_contact(uuid) from public, anon;
grant execute on function public.booking_contact(uuid) to authenticated;

create function public.public_property_card(p_property_id uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_prop public.properties;
  v_allowed boolean;
begin
  if v_uid is null then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  select * into v_prop from public.properties where id = p_property_id;
  if not found then
    raise exception 'property_not_found' using errcode = 'P0001';
  end if;

  v_allowed :=
       v_prop.host_id = v_uid
    or public.is_admin()
    or public.property_offered_to_me(p_property_id)
    or (v_prop.status = 'active' and exists (
          select 1 from public.property_reels r
           where r.property_id = p_property_id and public.reel_is_public(r.id)));
  if not v_allowed then
    raise exception 'property_not_found' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'id', v_prop.id,
    'title', v_prop.title,
    'type', v_prop.type,
    'city', v_prop.city,
    'country_code', v_prop.country_code,
    'capacity', v_prop.capacity,
    'status', v_prop.status,
    'verification_status', v_prop.verification_status,
    'created_at', v_prop.created_at,
    'amenities', coalesce((select jsonb_agg(a.amenity order by a.amenity)
                             from public.property_amenities a where a.property_id = v_prop.id), '[]'::jsonb),
    'photos', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'path', m.media_url) order by m.sort_order)
                          from public.property_media m
                         where m.property_id = v_prop.id and m.moderation_status = 'approved'), '[]'::jsonb),
    -- Host display: first name only, plus verification. Never phone or email.
    'host', (select jsonb_build_object(
                      'id', v_prop.host_id,
                      'first_name', nullif(split_part(coalesce(p.name, ''), ' ', 1), ''),
                      'verification_status', coalesce(h.verification_status::text, 'unverified'),
                      'joined_at', p.created_at)
               from public.profiles p
               left join public.host_profiles h on h.user_id = p.id
              where p.id = v_prop.host_id)
  );
end;
$$;

revoke all on function public.public_property_card(uuid) from public, anon;
grant execute on function public.public_property_card(uuid) to authenticated;
