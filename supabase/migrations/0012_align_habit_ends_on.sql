-- Align 0012: repeats can stop. ends_on is the last day a habit repeats
-- ("this week only", "until December 20"); null keeps it going.

alter table public.align_habits add column if not exists ends_on date;
alter table public.align_habits drop constraint if exists align_habits_ends_on_check;
alter table public.align_habits add constraint align_habits_ends_on_check check (ends_on is null or ends_on >= started_on);
