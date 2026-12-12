-- Admin-authored questions and private, immutable practice scores.
-- The application server is the only reader and writer.
create table if not exists public.practice_exams (
  id serial primary key,
  exam text not null,
  title text not null,
  questions jsonb not null check (jsonb_typeof(questions)='array' and jsonb_array_length(questions) between 1 and 150),
  published boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.practice_exam_results (
  id serial primary key,
  exam_id integer not null references public.practice_exams(id),
  profile_id integer not null references public.student_profiles(id) on delete cascade,
  attempt uuid not null,
  correct integer not null,
  total integer not null check(total > 0 and correct between 0 and total),
  missed jsonb not null,
  completed_at timestamptz not null default now(),
  unique(profile_id, attempt)
);
create index if not exists practice_results_latest on public.practice_exam_results(profile_id, id desc);
create index if not exists practice_results_exam on public.practice_exam_results(exam_id);
alter table public.practice_exams enable row level security;
alter table public.practice_exam_results enable row level security;
revoke all on public.practice_exams, public.practice_exam_results from public, anon, authenticated;
revoke all on sequence public.practice_exams_id_seq, public.practice_exam_results_id_seq from public, anon, authenticated;
