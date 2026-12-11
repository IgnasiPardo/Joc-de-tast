-- Version 2 uses separate tables/RPCs; v1 data and functions remain untouched.
-- A fresh session is required. Rollback is a frontend-only operation for v1.
begin;
-- Initial schema. Client access remains denied until authorized RPCs and policies are implemented.
create table public.v2_sessions (
 id uuid primary key default gen_random_uuid(),
 invite_code uuid not null unique default gen_random_uuid(),
 organizer_id uuid not null references auth.users(id),
 created_at timestamptz not null default now()
);
create table public.v2_players (
 id uuid primary key default gen_random_uuid(),
 session_id uuid not null references public.v2_sessions(id) on delete cascade,
 user_id uuid not null references auth.users(id),
 alias text not null check (char_length(trim(alias)) between 1 and 40),
 unique(session_id,user_id),
 unique(session_id,id)
);
create table public.v2_rounds (
 id uuid primary key default gen_random_uuid(),
 session_id uuid not null references public.v2_sessions(id) on delete cascade,
 winery text not null check (char_length(trim(winery)) > 0),
 wine text not null check (char_length(trim(wine)) > 0),
 questionnaire jsonb not null check (jsonb_typeof(questionnaire) = 'object'),
 status text not null default 'collecting' check (status in ('collecting','revealed','cancelled')),
 created_at timestamptz not null default now(),
 unique(session_id,id)
);
create unique index v2_one_open_round on public.v2_rounds(session_id) where status='collecting';
create table public.v2_responses (
 id uuid primary key default gen_random_uuid(),
 session_id uuid not null,
 round_id uuid not null,
 player_id uuid,
 values_by_attribute jsonb not null check (jsonb_typeof(values_by_attribute)='object'),
 price_category integer not null check (price_category between 1 and 5),
 confirmed_at timestamptz not null default now(),
 foreign key (session_id,round_id) references public.v2_rounds(session_id,id) on delete cascade,
 foreign key (session_id,player_id) references public.v2_players(session_id,id) on delete cascade,
 unique(round_id,player_id)
);
-- Null player_id identifies the winery reference.
create unique index v2_one_winery_response on public.v2_responses(round_id) where player_id is null;
alter table public.v2_sessions enable row level security;
alter table public.v2_players enable row level security;
alter table public.v2_rounds enable row level security;
alter table public.v2_responses enable row level security;
revoke all on public.v2_sessions,public.v2_players,public.v2_rounds,public.v2_responses from public,anon,authenticated;
-- Participants are frozen at the start of each round.
create table public.v2_round_players (
 session_id uuid not null,
 round_id uuid not null,
 player_id uuid not null,
 primary key(round_id,player_id),
 foreign key(session_id,round_id) references public.v2_rounds(session_id,id) on delete cascade,
 foreign key(session_id,player_id) references public.v2_players(session_id,id) on delete cascade
);
alter table public.v2_round_players enable row level security;
revoke all on public.v2_round_players from public,anon,authenticated;

-- All writes serialized on the session row; no direct client table access.
create function public.v2_create_game(p_alias text) returns uuid language plpgsql security definer set search_path = '' as $$
declare s uuid; u uuid := auth.uid();
begin
 if u is null then raise exception 'Authentication required'; end if;
 insert into public.v2_sessions(organizer_id) values(u) returning id into s;
 insert into public.v2_players(session_id,user_id,alias) values(s,u,trim(p_alias));
 return s;
end $$;
create function public.v2_join_game(p_code uuid,p_alias text) returns uuid language plpgsql security definer set search_path = '' as $$
declare s uuid; u uuid := auth.uid();
begin
 if u is null then raise exception 'Authentication required'; end if;
 select id into s from public.v2_sessions where invite_code=p_code for update;
 if s is null then raise exception 'Invalid invitation'; end if;
 if exists(select 1 from public.v2_players where session_id=s and user_id=u) then return s; end if;
 insert into public.v2_players(session_id,user_id,alias) values(s,u,trim(p_alias));
 return s;
end $$;
create function public.v2_start_round(p_session uuid,p_winery text,p_wine text,p_questionnaire jsonb,p_players uuid[]) returns uuid language plpgsql security definer set search_path = '' as $$
declare r uuid;
begin
 perform 1 from public.v2_sessions where id=p_session and organizer_id=auth.uid() for update;
 if not found then raise exception 'Organizer required'; end if;
 if p_players is null or cardinality(p_players)<1 then raise exception 'Select at least one player'; end if;
 if (select count(*) from public.v2_players where session_id=p_session and id=any(p_players))<>cardinality(p_players) then raise exception 'Invalid participants'; end if;
 if jsonb_typeof(p_questionnaire->'attributes') is distinct from 'array' or jsonb_array_length(p_questionnaire->'attributes')=0 then raise exception 'Invalid questionnaire'; end if;
 if exists(select 1 from jsonb_array_elements(p_questionnaire->'attributes') a where coalesce(a->>'id','')='') or (select count(distinct a->>'id') from jsonb_array_elements(p_questionnaire->'attributes') a)<>jsonb_array_length(p_questionnaire->'attributes') then raise exception 'Invalid attributes'; end if;
 insert into public.v2_rounds(session_id,winery,wine,questionnaire) values(p_session,trim(p_winery),trim(p_wine),p_questionnaire) returning id into r;
 insert into public.v2_round_players(session_id,round_id,player_id)
 select p_session,r,id from public.v2_players where session_id=p_session and id=any(p_players);
 return r;
end $$;
create function public.v2_confirm_response(p_round uuid,p_values jsonb,p_price integer,p_winery boolean default false) returns void language plpgsql security definer set search_path = '' as $$
declare s uuid; p uuid; q jsonb; st text; org uuid;
begin
 select session_id into s from public.v2_rounds where id=p_round;
 select organizer_id into org from public.v2_sessions where id=s for update;
 select questionnaire,status into q,st from public.v2_rounds where id=p_round;
 if st is distinct from 'collecting' then raise exception 'Round not open'; end if;
 select id into p from public.v2_players where session_id=s and user_id=auth.uid();
 if p is null then raise exception 'Membership required'; end if;
 if p_winery then
 if org is distinct from auth.uid() then raise exception 'Organizer required'; end if;
 p:=null;
 elsif not exists(select 1 from public.v2_round_players where round_id=p_round and player_id=p) then
 raise exception 'Not participating in this round';
 end if;
 if jsonb_typeof(p_values) is distinct from 'object' or p_price is null or p_price not between 1 and 5 then raise exception 'Invalid response'; end if;
 if (select count(*) from jsonb_object_keys(p_values))<>jsonb_array_length(q->'attributes') or exists(select 1 from jsonb_array_elements(q->'attributes') a where coalesce((p_values->(a->>'id'))::text,'') !~ '^[1-5]$') then raise exception 'Invalid attribute values'; end if;
 insert into public.v2_responses(session_id,round_id,player_id,values_by_attribute,price_category) values(s,p_round,p,p_values,p_price);
end $$;
create function public.v2_finish_round(p_round uuid,p_cancel boolean default false) returns void language plpgsql security definer set search_path = '' as $$
declare s uuid;
begin
 select session_id into s from public.v2_rounds where id=p_round;
 perform 1 from public.v2_sessions where id=s and organizer_id=auth.uid() for update;
 if not found then raise exception 'Organizer required'; end if;
 if not exists(select 1 from public.v2_rounds where id=p_round and status='collecting') then raise exception 'Round not open'; end if;
 if not p_cancel and (
 not exists(select 1 from public.v2_responses where round_id=p_round and player_id is null)
 or not exists(select 1 from public.v2_round_players where round_id=p_round)
 or exists(select 1 from public.v2_round_players rp where rp.round_id=p_round and not exists(
 select 1 from public.v2_responses a where a.round_id=p_round and a.player_id=rp.player_id))
 ) then raise exception 'Pending responses'; end if;
 update public.v2_rounds set status=case when p_cancel then 'cancelled' else 'revealed' end where id=p_round;
end $$;
create function public.v2_game_state(p_session uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid; org boolean;
begin
 select id into me from public.v2_players where session_id=p_session and user_id=auth.uid();
 if me is null then raise exception 'Membership required'; end if;
 select organizer_id=auth.uid() into org from public.v2_sessions where id=p_session;
 return jsonb_build_object('me',me,'organizer',org,'invite_code',(select invite_code from public.v2_sessions where id=p_session),
 'players',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'alias',alias) order by id),'[]'::jsonb) from public.v2_players where session_id=p_session),
 'rounds',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'winery',r.winery,'wine',r.wine,'status',r.status,'questionnaire',r.questionnaire,
 'participants',(select coalesce(jsonb_agg(rp.player_id order by rp.player_id),'[]'::jsonb) from public.v2_round_players rp where rp.round_id=r.id),
 'responses',(select coalesce(jsonb_agg(jsonb_build_object('player_id',a.player_id,'confirmed',true) || case when r.status='revealed' then jsonb_build_object('values',a.values_by_attribute,'price',a.price_category) else '{}'::jsonb end),'[]'::jsonb) from public.v2_responses a where a.round_id=r.id)) order by r.created_at),'[]'::jsonb) from public.v2_rounds r where r.session_id=p_session));
end $$;
revoke all on function public.v2_create_game(text),public.v2_join_game(uuid,text),public.v2_start_round(uuid,text,text,jsonb,uuid[]),public.v2_confirm_response(uuid,jsonb,integer,boolean),public.v2_finish_round(uuid,boolean),public.v2_game_state(uuid) from public,anon;
grant execute on function public.v2_create_game(text),public.v2_join_game(uuid,text),public.v2_start_round(uuid,text,text,jsonb,uuid[]),public.v2_confirm_response(uuid,jsonb,integer,boolean),public.v2_finish_round(uuid,boolean),public.v2_game_state(uuid) to authenticated;
create function public.v2_exclude_player(p_round uuid,p_player uuid) returns void language plpgsql security definer set search_path = '' as $$
declare s uuid;
begin
 select session_id into s from public.v2_rounds where id=p_round;
 perform 1 from public.v2_sessions where id=s and organizer_id=auth.uid() for update;
 if not found then raise exception 'Organizer required'; end if;
 if not exists(select 1 from public.v2_rounds where id=p_round and status='collecting') then raise exception 'Round not open'; end if;
 if not exists(select 1 from public.v2_round_players where round_id=p_round and player_id=p_player) then raise exception 'Not participating in this round'; end if;
 if exists(select 1 from public.v2_responses where round_id=p_round and player_id=p_player) then raise exception 'Response already confirmed'; end if;
 if (select count(*) from public.v2_round_players where round_id=p_round)<=1 then raise exception 'At least one player required'; end if;
 delete from public.v2_round_players where round_id=p_round and player_id=p_player;
end $$;
revoke all on function public.v2_exclude_player(uuid,uuid) from public,anon;
grant execute on function public.v2_exclude_player(uuid,uuid) to authenticated;

commit;
