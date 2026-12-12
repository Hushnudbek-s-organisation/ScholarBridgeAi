-- Existing results have no item-level evidence. Keep their scores intact.
alter table public.practice_exam_results add column if not exists review jsonb;
