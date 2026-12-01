-- Curriculum saves advance the write revision; teacher resets also advance the reset revision.
alter table public.learner_curriculum_state
  add column if not exists write_revision integer not null default 0,
  add column if not exists reset_revision integer not null default 0;

create or replace function public.advance_curriculum_revision()
returns trigger language plpgsql security invoker set search_path=public as $$
begin
  -- The existing book, challenge, and full progress resets update guided_stops
  -- without a write revision, including when there were no online stops to clear.
  new.reset_revision := old.reset_revision;
  if new.write_revision = old.write_revision then
    new.reset_revision := old.reset_revision + 1;
  end if;
  new.write_revision := old.write_revision + 1;
  return new;
end $$;

drop trigger if exists curriculum_revision on public.learner_curriculum_state;
create trigger curriculum_revision before update of guided_stops on public.learner_curriculum_state
for each row execute function public.advance_curriculum_revision();

revoke all on function public.advance_curriculum_revision() from public, anon, authenticated;
grant execute on function public.advance_curriculum_revision() to service_role;
