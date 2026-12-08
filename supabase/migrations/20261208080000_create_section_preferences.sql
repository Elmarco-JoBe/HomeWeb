create table if not exists public.section_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  section text not null check (section in ('rooms', 'heating', 'weather', 'outputs')),
  expanded boolean not null,
  primary key (user_id, section)
);

alter table public.section_preferences enable row level security;

revoke all on public.section_preferences from anon, authenticated;
grant select, insert, update on public.section_preferences to authenticated;

drop policy if exists "users can read their section preferences" on public.section_preferences;
create policy "users can read their section preferences"
  on public.section_preferences for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "users can insert their section preferences" on public.section_preferences;
create policy "users can insert their section preferences"
  on public.section_preferences for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "users can update their section preferences" on public.section_preferences;
create policy "users can update their section preferences"
  on public.section_preferences for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
