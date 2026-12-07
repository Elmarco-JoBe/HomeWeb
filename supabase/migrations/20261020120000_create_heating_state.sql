create table if not exists public.heating_state (
  id smallint primary key default 1 check (id = 1),
  heat_pump_on boolean not null,
  pump_heat_pump_on boolean not null,
  pump_system_on boolean not null,
  aux_heater_on boolean not null,
  last_seen_at timestamptz not null
);

alter table public.heating_state enable row level security;

revoke all on public.heating_state from anon, authenticated;
grant select on public.heating_state to authenticated;
grant select, insert, update on public.heating_state to service_role;

drop policy if exists "authenticated users can read heating state"
  on public.heating_state;

create policy "authenticated users can read heating state"
  on public.heating_state
  for select
  to authenticated
  using (true);