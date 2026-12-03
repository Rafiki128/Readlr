alter table public.learner_settings
  drop constraint if exists learner_settings_milo_fur_check,
  drop constraint if exists learner_settings_milo_scarf_check;

alter table public.learner_settings
  add constraint learner_settings_milo_fur_check
    check (milo_fur in ('purple', 'blue', 'green', 'pink', 'orange', 'red', 'teal', 'brown')),
  add constraint learner_settings_milo_scarf_check
    check (milo_scarf in ('mint', 'coral', 'gold', 'sky', 'red', 'lilac', 'green', 'navy'));
