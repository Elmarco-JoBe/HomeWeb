create table public.heating_mode (
  id smallint primary key default 1 check (id = 1),
  desired_mode text not null check (desired_mode in ('AUTO', 'ALL ON')),
  command_id uuid not null
);

insert into public.heating_mode (id, desired_mode, command_id)
values (1, 'AUTO', gen_random_uuid());

alter table public.heating_mode enable row level security;
revoke all on public.heating_mode from anon, authenticated;
grant select on public.heating_mode to authenticated;
grant select, update on public.heating_mode to service_role;

create policy "authenticated users can read heating mode"
  on public.heating_mode for select to authenticated using (true);

alter table public.heating_state
  add column applied_mode text check (applied_mode in ('AUTO', 'ALL ON')),
  add column applied_command_id uuid,
  add constraint heating_state_mode_command_pair
    check ((applied_mode is null) = (applied_command_id is null));
