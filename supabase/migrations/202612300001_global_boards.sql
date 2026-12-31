-- 理想的西部世界 v1.10.0. Run once in Supabase SQL Editor.
begin;
create schema if not exists western_private;
revoke all on schema western_private from public, anon, authenticated;
create table if not exists western_private.profiles (
 id uuid primary key default gen_random_uuid(), owner uuid not null references auth.users(id) on delete cascade,
 local_id text not null, name text not null, avatar text not null, hidden boolean not null default false,
 created_at timestamptz not null default clock_timestamp(), updated_at timestamptz not null default clock_timestamp(), unique(owner,local_id)
);
create table if not exists western_private.sessions (
 id uuid primary key default gen_random_uuid(), owner uuid not null references auth.users(id) on delete cascade,
 request_id uuid not null, mode text not null, ruleset text not null, profile_ids uuid[] not null,
 started_at timestamptz not null default clock_timestamp(), finished_at timestamptz, result jsonb, response jsonb, unique(owner,request_id)
);
create index if not exists western_session_owner_time on western_private.sessions(owner,started_at);
create table if not exists western_private.standings (
 profile_id uuid not null references western_private.profiles(id) on delete cascade, mode text not null, ruleset text not null,
 score integer not null default 0, seconds numeric not null default 0, accuracy integer not null default 0, best_combo integer not null default 0,
 wins integer not null default 0, losses integer not null default 0, plays integer not null default 0,
 achieved_at timestamptz not null default clock_timestamp(), primary key(profile_id,mode,ruleset)
);
create index if not exists western_standings_mode on western_private.standings(mode,ruleset,score desc);
alter table western_private.profiles enable row level security;
alter table western_private.sessions enable row level security;
alter table western_private.standings enable row level security;
revoke all on all tables in schema western_private from public, anon, authenticated;

create or replace function western_private.check_rule(m text,r text) returns void language plpgsql set search_path='' as $$
begin
 if m is null or r is null or not ((m='dodge' and r='dodge-barrage-v3') or (m='marksman' and r='marksman-v1') or (m='duel' and r='duo-casual-v1')) then
  raise exception 'Unsupported game rules' using errcode='22023';
 end if;
end $$;
create or replace function western_private.counter(v jsonb,k text,ceiling numeric default 1000000) returns numeric language plpgsql set search_path='' as $$
declare n numeric;
begin
 if jsonb_typeof(v->k) is distinct from 'number' then raise exception 'Invalid counter %',k using errcode='22023'; end if;
 n:=(v->>k)::numeric;
 if n<0 or n>ceiling or n<>trunc(n) then raise exception 'Invalid counter %',k using errcode='22023'; end if;
 return n;
end $$;

create or replace function public.western_profiles(p_players jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); p jsonb; answer jsonb;
begin
 if u is null then raise exception 'Sign in required' using errcode='28000'; end if;
 perform pg_advisory_xact_lock(hashtext(u::text),17010);
 if jsonb_typeof(p_players) is distinct from 'array' or jsonb_array_length(p_players) not between 1 and 20 then raise exception 'Invalid profiles' using errcode='22023'; end if;
 for p in select value from jsonb_array_elements(p_players) loop
  if jsonb_typeof(p->'local_id') is distinct from 'string' or (p->>'local_id') !~ '^p-[a-zA-Z0-9-]{1,96}$'
   or jsonb_typeof(p->'name') is distinct from 'string' or char_length(btrim(p->>'name')) not between 1 and 12
   or (p->>'name') ~ '[[:cntrl:]<>]' or jsonb_typeof(p->'avatar') is distinct from 'string'
   or (p->>'avatar') not in ('hero','rival','scarlet','violet','sheep','panda','tiger','fox','cactus') then
   raise exception 'Invalid profile' using errcode='22023';
  end if;
  if not exists(select 1 from western_private.profiles where owner=u and local_id=p->>'local_id')
   and (select count(*) from western_private.profiles where owner=u)>=20 then raise exception 'Profile limit reached' using errcode='22023'; end if;
  insert into western_private.profiles(owner,local_id,name,avatar) values(u,p->>'local_id',btrim(p->>'name'),p->>'avatar')
  on conflict(owner,local_id) do update set name=excluded.name,avatar=excluded.avatar,updated_at=clock_timestamp();
 end loop;
 select coalesce(jsonb_agg(jsonb_build_object('local_id',local_id,'id',id)),'[]'::jsonb) into answer from western_private.profiles where owner=u;
 return answer;
end $$;

create or replace function public.western_start(p_mode text,p_local_ids text[],p_request_id uuid,p_ruleset text) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); ids uuid[]; ticket uuid; old western_private.sessions;
begin
 if u is null then raise exception 'Sign in required' using errcode='28000'; end if;
 perform western_private.check_rule(p_mode,p_ruleset);
 perform pg_advisory_xact_lock(hashtext(u::text),17010);
 select * into old from western_private.sessions where owner=u and request_id=p_request_id;
 if found then
  if old.mode<>p_mode or old.ruleset<>p_ruleset or (select array_agg(p.local_id order by x.n) from unnest(old.profile_ids) with ordinality x(id,n) join western_private.profiles p on p.id=x.id) is distinct from p_local_ids then
   raise exception 'Conflicting start' using errcode='22023';
  end if;
  return jsonb_build_object('id',old.id);
 end if;
 if p_request_id is null or cardinality(p_local_ids) is distinct from (case when p_mode='duel' then 2 else 1 end)
  or (select count(distinct x) from unnest(p_local_ids) x)<>cardinality(p_local_ids) then raise exception 'Invalid players' using errcode='22023'; end if;
 select array_agg(p.id order by x.n) into ids from unnest(p_local_ids) with ordinality x(local_id,n) join western_private.profiles p on p.owner=u and p.local_id=x.local_id and not p.hidden;
 if cardinality(ids) is distinct from cardinality(p_local_ids) then raise exception 'Player not owned' using errcode='42501'; end if;
 if (select count(*) from western_private.sessions where owner=u and started_at>clock_timestamp()-interval '1 minute')>=12 then raise exception 'Try later' using errcode='P0429'; end if;
 insert into western_private.sessions(owner,request_id,mode,ruleset,profile_ids) values(u,p_request_id,p_mode,p_ruleset,ids) returning id into ticket;
 return jsonb_build_object('id',ticket);
end $$;

create or replace function public.western_finish(p_session uuid,p_result jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); s western_private.sessions; prior western_private.standings;
 points integer; secs numeric; acc integer:=0; combo integer:=0; n integer; near_n integer; waves integer; shots integer; winner integer; i integer;
 better boolean:=false; answer jsonb;
begin
 if u is null then raise exception 'Sign in required' using errcode='28000'; end if;
 perform pg_advisory_xact_lock(hashtext(u::text),17010);
 select * into s from western_private.sessions where id=p_session and owner=u for update;
 if not found then raise exception 'Session not owned' using errcode='42501'; end if;
 if s.finished_at is not null then
  if s.result is distinct from p_result then raise exception 'Conflicting result' using errcode='22023'; end if;
  return s.response;
 end if;
 if s.started_at<clock_timestamp()-interval '24 hours' then raise exception 'Session expired' using errcode='22023'; end if;
 perform western_private.check_rule(s.mode,s.ruleset);
 if jsonb_typeof(p_result) is distinct from 'object' or octet_length(p_result::text)>2048 then raise exception 'Invalid result' using errcode='22023'; end if;
 if s.mode='duel' then
  winner:=western_private.counter(p_result,'winner',1);
  if jsonb_typeof(p_result->'score') is distinct from 'array' or jsonb_array_length(p_result->'score')<>2
   or jsonb_typeof(p_result->'score'->0) is distinct from 'number' or jsonb_typeof(p_result->'score'->1) is distinct from 'number'
   or (p_result->'score'->>winner) is distinct from '2' or coalesce(p_result->'score'->>(1-winner),'') not in ('0','1') then raise exception 'Invalid match score' using errcode='22023'; end if;
  if (select count(*) from western_private.sessions x where x.mode='duel' and x.owner=u and x.finished_at>clock_timestamp()-interval '1 day' and x.profile_ids @> s.profile_ids)>=20 then raise exception 'Daily pair limit reached' using errcode='22023'; end if;
  if clock_timestamp()-s.started_at<interval '1 second' then raise exception 'Match too short' using errcode='22023'; end if;
  for i in 1..2 loop
   insert into western_private.standings(profile_id,mode,ruleset,wins,losses,plays) values(s.profile_ids[i],s.mode,s.ruleset,(i=winner+1)::int,(i<>winner+1)::int,1)
   on conflict(profile_id,mode,ruleset) do update set wins=western_private.standings.wins+excluded.wins,losses=western_private.standings.losses+excluded.losses,plays=western_private.standings.plays+1,achieved_at=clock_timestamp();
  end loop;
 else
  if p_result->>'mode' is distinct from s.mode or (s.mode='dodge' and p_result->>'ruleset' is distinct from s.ruleset)
   or p_result->>'reason' is null or p_result->>'reason' not in ('hit','animal','missed','quit') then raise exception 'Invalid game result' using errcode='22023'; end if;
  if (s.mode='dodge' and p_result->>'reason' not in ('hit','quit')) or (s.mode='marksman' and p_result->>'reason' not in ('animal','missed','quit')) then raise exception 'Invalid end reason' using errcode='22023'; end if;
  points:=western_private.counter(p_result,'score',10000000); combo:=western_private.counter(p_result,'bestCombo'); acc:=western_private.counter(p_result,'accuracy',100);
  if jsonb_typeof(p_result->'seconds') is distinct from 'number' then raise exception 'Invalid duration' using errcode='22023'; end if;
  secs:=(p_result->>'seconds')::numeric;
  if secs<0 or secs>21600 or secs>extract(epoch from clock_timestamp()-s.started_at)+3 then raise exception 'Impossible duration' using errcode='22023'; end if;
  if s.mode='dodge' then
   n:=western_private.counter(p_result,'dodged'); near_n:=western_private.counter(p_result,'nearMisses'); waves:=western_private.counter(p_result,'waves');
   if near_n>n or combo>n or n>9*waves or waves>ceil(secs/.46)+2 or n>(secs+2)*25 or points<10*n+15*near_n or points>25*n+15*near_n then raise exception 'Impossible dodge score' using errcode='22023'; end if;
  else
   n:=western_private.counter(p_result,'broken'); shots:=western_private.counter(p_result,'shots');
   if combo>n or shots<n or shots>ceil(secs*6.25)+2 or n>ceil(secs/.64)+2 or points%10<>0 or points<10*n or points>50*n
    or acc<>(case when shots=0 then 0 else round(100.0*n/shots)::int end) then raise exception 'Impossible marksman score' using errcode='22023'; end if;
  end if;
  select * into prior from western_private.standings where profile_id=s.profile_ids[1] and mode=s.mode and ruleset=s.ruleset for update;
  better:=not found or (points,case when s.mode='marksman' then acc else 0 end,secs)>(prior.score,case when s.mode='marksman' then prior.accuracy else 0 end,prior.seconds);
  insert into western_private.standings(profile_id,mode,ruleset,score,seconds,accuracy,best_combo,plays)
  values(s.profile_ids[1],s.mode,s.ruleset,points,secs,acc,combo,1)
  on conflict(profile_id,mode,ruleset) do update set score=case when better then excluded.score else western_private.standings.score end,
   seconds=case when better then excluded.seconds else western_private.standings.seconds end,accuracy=case when better then excluded.accuracy else western_private.standings.accuracy end,
   best_combo=case when better then excluded.best_combo else western_private.standings.best_combo end,plays=western_private.standings.plays+1,
   achieved_at=case when better then clock_timestamp() else western_private.standings.achieved_at end;
 end if;
 answer:=jsonb_build_object('accepted',true,'improved',better and coalesce(points,0)>0,'ranked',s.mode='duel' or coalesce(points,0)>0);
 update western_private.sessions set finished_at=clock_timestamp(),result=p_result,response=answer where id=s.id;
 return answer;
end $$;

create or replace function public.western_board(p_mode text,p_page integer,p_local_id text,p_ruleset text) returns jsonb language plpgsql security definer set search_path='' as $$
declare answer jsonb;
begin
 perform western_private.check_rule(p_mode,p_ruleset);
 if p_page is null or p_page not between 0 and 49 then raise exception 'Invalid page' using errcode='22023'; end if;
 with ranked as (
  select row_number() over(order by case when p_mode='duel' then s.wins else s.score end desc,
   case when p_mode='duel' then -s.losses when p_mode='marksman' then s.accuracy else 0 end desc,
   s.seconds desc,s.achieved_at,s.profile_id) as rank,p.owner,p.local_id,
   jsonb_build_object('profile_id',p.id,'name',p.name,'avatar',p.avatar,'score',s.score,'seconds',s.seconds,'accuracy',s.accuracy,'best_combo',s.best_combo,'wins',s.wins,'losses',s.losses,'plays',s.plays,'win_rate',case when s.plays=0 then 0 else round(s.wins*100.0/s.plays) end) as item
  from western_private.standings s join western_private.profiles p on p.id=s.profile_id
  where s.mode=p_mode and s.ruleset=p_ruleset and not p.hidden and (s.score>0 or s.mode='duel')
 ), totals as (select count(*) as total from ranked), paged as(select least(p_page,greatest(0,ceil(least(total,100)/2.0)::int-1)) as page,total from totals)
 select jsonb_build_object('rows',coalesce((select jsonb_agg(item||jsonb_build_object('rank',rank) order by rank) from ranked where rank>paged.page*2 and rank<=least(100,paged.page*2+2)),'[]'::jsonb),
  'total',total,'pages',greatest(1,ceil(least(total,100)/2.0)::int),'page',page,
  'self',(select item||jsonb_build_object('rank',rank) from ranked where owner=auth.uid() and local_id=p_local_id)) into answer from paged;
 return answer;
end $$;

revoke all on all functions in schema western_private from public,anon,authenticated;
revoke all on function public.western_profiles(jsonb),public.western_start(text,text[],uuid,text),public.western_finish(uuid,jsonb),public.western_board(text,integer,text,text) from public,anon,authenticated;
grant execute on function public.western_profiles(jsonb),public.western_start(text,text[],uuid,text),public.western_finish(uuid,jsonb),public.western_board(text,integer,text,text) to authenticated;
notify pgrst, 'reload schema';
commit;
