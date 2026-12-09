begin;
-- All writes serialized on the session row; no direct client table access.
create function public.create_game(p_alias text) returns uuid language plpgsql security definer set search_path = '' as $$
declare s uuid; u uuid := auth.uid();
begin
 if u is null then raise exception 'Authentication required'; end if;
 insert into public.sessions(organizer_id) values(u) returning id into s;
 insert into public.players(session_id,user_id,alias) values(s,u,trim(p_alias));
 return s;
end $$;
create function public.join_game(p_code uuid,p_alias text) returns uuid language plpgsql security definer set search_path = '' as $$
declare s uuid; u uuid := auth.uid();
begin
 if u is null then raise exception 'Authentication required'; end if;
 select id into s from public.sessions where invite_code=p_code for update;
 if s is null then raise exception 'Invalid invitation'; end if;
 if exists(select 1 from public.players where session_id=s and user_id=u) then return s; end if;
 if (select count(*) from public.players where session_id=s)>=5 then raise exception 'Session full'; end if;
 insert into public.players(session_id,user_id,alias) values(s,u,trim(p_alias));
 return s;
end $$;
create function public.start_round(p_session uuid,p_winery text,p_wine text,p_questionnaire jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare r uuid;
begin
 perform 1 from public.sessions where id=p_session and organizer_id=auth.uid() for update;
 if not found then raise exception 'Organizer required'; end if;
 if (select count(*) from public.players where session_id=p_session)<>5 then raise exception 'Five players required'; end if;
 if jsonb_typeof(p_questionnaire->'attributes') is distinct from 'array' or jsonb_array_length(p_questionnaire->'attributes')=0 then raise exception 'Invalid questionnaire'; end if;
 if exists(select 1 from jsonb_array_elements(p_questionnaire->'attributes') a where coalesce(a->>'id','')='') or (select count(distinct a->>'id') from jsonb_array_elements(p_questionnaire->'attributes') a)<>jsonb_array_length(p_questionnaire->'attributes') then raise exception 'Invalid attributes'; end if;
 insert into public.rounds(session_id,winery,wine,questionnaire) values(p_session,trim(p_winery),trim(p_wine),p_questionnaire) returning id into r;
 return r;
end $$;
create function public.confirm_response(p_round uuid,p_values jsonb,p_price integer,p_winery boolean default false) returns void language plpgsql security definer set search_path = '' as $$
declare s uuid; p uuid; q jsonb; st text; org uuid;
begin
 select session_id into s from public.rounds where id=p_round;
 select organizer_id into org from public.sessions where id=s for update;
 select questionnaire,status into q,st from public.rounds where id=p_round;
 if st is distinct from 'collecting' then raise exception 'Round not open'; end if;
 select id into p from public.players where session_id=s and user_id=auth.uid();
 if p is null then raise exception 'Membership required'; end if;
 if p_winery then
 if org is distinct from auth.uid() then raise exception 'Organizer required'; end if;
 p:=null;
 end if;
 if jsonb_typeof(p_values) is distinct from 'object' or p_price is null or p_price not between 1 and 5 then raise exception 'Invalid response'; end if;
 if (select count(*) from jsonb_object_keys(p_values))<>jsonb_array_length(q->'attributes') or exists(select 1 from jsonb_array_elements(q->'attributes') a where coalesce((p_values->(a->>'id'))::text,'') !~ '^[1-5]$') then raise exception 'Invalid attribute values'; end if;
 insert into public.responses(session_id,round_id,player_id,values_by_attribute,price_category) values(s,p_round,p,p_values,p_price);
end $$;
create function public.finish_round(p_round uuid,p_cancel boolean default false) returns void language plpgsql security definer set search_path = '' as $$
declare s uuid;
begin
 select session_id into s from public.rounds where id=p_round;
 perform 1 from public.sessions where id=s and organizer_id=auth.uid() for update;
 if not found then raise exception 'Organizer required'; end if;
 if not exists(select 1 from public.rounds where id=p_round and status='collecting') then raise exception 'Round not open'; end if;
 if not p_cancel and (select count(*) from public.responses where round_id=p_round)<>6 then raise exception 'Six responses required'; end if;
 update public.rounds set status=case when p_cancel then 'cancelled' else 'revealed' end where id=p_round;
end $$;
create function public.game_state(p_session uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid; org boolean;
begin
 select id into me from public.players where session_id=p_session and user_id=auth.uid();
 if me is null then raise exception 'Membership required'; end if;
 select organizer_id=auth.uid() into org from public.sessions where id=p_session;
 return jsonb_build_object('me',me,'organizer',org,'invite_code',(select invite_code from public.sessions where id=p_session),
 'players',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'alias',alias) order by id),'[]'::jsonb) from public.players where session_id=p_session),
 'rounds',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'winery',r.winery,'wine',r.wine,'status',r.status,'questionnaire',r.questionnaire,
 'responses',(select coalesce(jsonb_agg(jsonb_build_object('player_id',a.player_id,'confirmed',true) || case when r.status='revealed' then jsonb_build_object('values',a.values_by_attribute,'price',a.price_category) else '{}'::jsonb end),'[]'::jsonb) from public.responses a where a.round_id=r.id)) order by r.created_at),'[]'::jsonb) from public.rounds r where r.session_id=p_session));
end $$;
revoke all on function public.create_game(text),public.join_game(uuid,text),public.start_round(uuid,text,text,jsonb),public.confirm_response(uuid,jsonb,integer,boolean),public.finish_round(uuid,boolean),public.game_state(uuid) from public,anon;
grant execute on function public.create_game(text),public.join_game(uuid,text),public.start_round(uuid,text,text,jsonb),public.confirm_response(uuid,jsonb,integer,boolean),public.finish_round(uuid,boolean),public.game_state(uuid) to authenticated;
commit;
