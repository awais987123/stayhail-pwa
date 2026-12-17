-- Milestone 2: request lifecycle helpers.
-- expires_at is set by the client at publish time; this flips status to 'expired'
-- for anything still 'matching' past its deadline. Call periodically (e.g. a
-- Supabase pg_cron job every few minutes once that extension is enabled on the
-- project — see README) or on-demand from the app before showing a request list.

create function public.expire_overdue_requests()
returns void
language sql
security definer set search_path = public
as $$
  update public.traveller_requests
  set status = 'expired'
  where status = 'matching'
    and expires_at < now();
$$;

-- A traveller can cancel their own request while it's still open.
create function public.cancel_traveller_request(p_request_id uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  update public.traveller_requests
  set status = 'cancelled'
  where id = p_request_id
    and traveller_id = auth.uid()
    and status in ('matching', 'offers_received');

  if not found then
    raise exception 'request_not_cancellable'
      using errcode = 'P0001';
  end if;
end;
$$;

grant execute on function public.cancel_traveller_request(uuid) to authenticated;
grant execute on function public.expire_overdue_requests() to authenticated;
