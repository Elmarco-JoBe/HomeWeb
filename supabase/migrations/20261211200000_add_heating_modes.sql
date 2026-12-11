alter table public.heating_mode
  drop constraint heating_mode_desired_mode_check,
  add constraint heating_mode_desired_mode_check
    check (desired_mode in ('AUTO', 'ALL ON', 'ALL OFF', 'KAMNA'));

alter table public.heating_state
  drop constraint heating_state_applied_mode_check,
  add constraint heating_state_applied_mode_check
    check (applied_mode in ('AUTO', 'ALL ON', 'ALL OFF', 'KAMNA'));
