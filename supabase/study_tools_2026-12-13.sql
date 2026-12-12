-- Service-only metadata. Student accounts use the authenticated application API.
create table if not exists public.study_challenges(
 token uuid primary key default gen_random_uuid(),
 host_result integer not null references public.practice_exam_results(id) on delete cascade,
 guest_result integer references public.practice_exam_results(id) on delete cascade,
 expires timestamptz not null default (now()+interval '7 days'),
 check (host_result is distinct from guest_result)
);
create index if not exists study_challenges_expiry on public.study_challenges(expires);
create index if not exists study_challenges_host on public.study_challenges(host_result);
create index if not exists study_challenges_guest on public.study_challenges(guest_result);
create table if not exists public.study_watch(
 key text primary key, digest text, state text not null, checked timestamptz not null default now()
);
alter table public.study_watch enable row level security;
alter table public.study_challenges enable row level security;
revoke all on public.study_watch, public.study_challenges from public,anon,authenticated;
