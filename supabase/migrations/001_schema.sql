-- Initial schema. Client access remains denied until authorized RPCs and policies are implemented.
create table public.sessions (
 id uuid primary key default gen_random_uuid(),
 invite_code uuid not null unique default gen_random_uuid(),
 organizer_id uuid not null references auth.users(id),
 created_at timestamptz not null default now()
);
create table public.players (
 id uuid primary key default gen_random_uuid(),
 session_id uuid not null references public.sessions(id) on delete cascade,
 user_id uuid not null references auth.users(id),
 alias text not null check (char_length(trim(alias)) between 1 and 40),
 unique(session_id,user_id),
 unique(session_id,id)
);
create table public.rounds (
 id uuid primary key default gen_random_uuid(),
 session_id uuid not null references public.sessions(id) on delete cascade,
 winery text not null check (char_length(trim(winery)) > 0),
 wine text not null check (char_length(trim(wine)) > 0),
 questionnaire jsonb not null check (jsonb_typeof(questionnaire) = 'object'),
 status text not null default 'collecting' check (status in ('collecting','revealed','cancelled')),
 created_at timestamptz not null default now(),
 unique(session_id,id)
);
create unique index one_open_round on public.rounds(session_id) where status='collecting';
create table public.responses (
 id uuid primary key default gen_random_uuid(),
 session_id uuid not null,
 round_id uuid not null,
 player_id uuid,
 values_by_attribute jsonb not null check (jsonb_typeof(values_by_attribute)='object'),
 price_category integer not null check (price_category between 1 and 5),
 confirmed_at timestamptz not null default now(),
 foreign key (session_id,round_id) references public.rounds(session_id,id) on delete cascade,
 foreign key (session_id,player_id) references public.players(session_id,id) on delete cascade,
 unique(round_id,player_id)
);
-- Null player_id identifies the winery reference.
create unique index one_winery_response on public.responses(round_id) where player_id is null;
alter table public.sessions enable row level security;
alter table public.players enable row level security;
alter table public.rounds enable row level security;
alter table public.responses enable row level security;
revoke all on public.sessions,public.players,public.rounds,public.responses from anon,authenticated;
-- Next migration: transactional RPCs for joining (max 5), round creation,
-- confirmation, cancellation, reveal (exactly 6 responses), and filtered state.
-- Never publish raw responses via Realtime before reveal.
