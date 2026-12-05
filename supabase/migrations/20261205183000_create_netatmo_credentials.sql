create table public.netatmo_credentials (
  id smallint primary key default 1 check (id = 1),
  access_token text not null,
  refresh_token text not null,
  expires_at timestamptz not null,
  refresh_lock uuid,
  refresh_locked_until timestamptz
);

alter table public.netatmo_credentials enable row level security;
revoke all on public.netatmo_credentials from public, anon, authenticated;
grant select, insert, update on public.netatmo_credentials to service_role;

create function public.netatmo_store_authorization(
  p_access_token text, p_refresh_token text, p_expires_at timestamptz
) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.netatmo_credentials (id, access_token, refresh_token, expires_at)
  values (1, p_access_token, p_refresh_token, p_expires_at)
  on conflict (id) do update set
    access_token = excluded.access_token,
    refresh_token = excluded.refresh_token,
    expires_at = excluded.expires_at,
    refresh_lock = null,
    refresh_locked_until = null
  where public.netatmo_credentials.refresh_locked_until is null
     or public.netatmo_credentials.refresh_locked_until < now();
  return found;
end;
$$;

revoke all on function public.netatmo_store_authorization(text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.netatmo_store_authorization(text, text, timestamptz)
  to service_role;
