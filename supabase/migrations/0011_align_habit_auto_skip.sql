-- Align 0011: habits that keep themselves on the calendar.
--
-- align_habits.auto_place (added in 0007) now does something: Align fills the
-- calendar with that habit's sessions for the weeks ahead. auto_skip holds the
-- days it must leave empty because a session was deleted or moved off them.

alter table public.align_habits add column if not exists auto_skip date[] not null default '{}';
