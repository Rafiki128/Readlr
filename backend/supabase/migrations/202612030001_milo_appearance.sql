alter table public.learner_settings
  add column if not exists milo_fur text not null default 'purple'
    check (milo_fur in ('purple', 'blue', 'green', 'pink')),
  add column if not exists milo_scarf text not null default 'mint'
    check (milo_scarf in ('mint', 'coral', 'gold', 'sky'));
