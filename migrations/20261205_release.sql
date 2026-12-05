create table public.site_season (id boolean primary key default true check(id), christmas boolean not null default true);
insert into public.site_season default values;
create table public.academy_intake (category text primary key check(category in ('atc24_pilot','event_pilot','atc')), availability text not null default 'open' check(availability in ('open','limited','closed')));
insert into public.academy_intake(category) values ('atc24_pilot'),('event_pilot'),('atc');
create table public.alliance_partners (
 id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name)) between 1 and 100),
 invite text not null check(invite ~ '^https://(discord\.gg/|discord\.com/invite/)[a-zA-Z0-9_-]+/?$'),
 logo text not null check(logo ~ '^https://[a-zA-Z0-9.-]+/[^[:space:]]+$'),
 en text not null check(length(trim(en)) between 1 and 1000), de text not null default '' check(length(de)<=1000), fr text not null default '' check(length(fr)<=1000),
 position integer not null default 0, visible boolean not null default true
);
create table public.flight_templates (
 id uuid primary key default gen_random_uuid(), name text not null unique check(length(trim(name)) between 1 and 100),
 departure text not null, arrival text not null, aircraft text not null, minutes integer not null check(minutes between 1 and 1440)
);
alter table public.site_season enable row level security;
alter table public.academy_intake enable row level security;
alter table public.alliance_partners enable row level security;
alter table public.flight_templates enable row level security;
revoke all on public.site_season,public.academy_intake,public.alliance_partners,public.flight_templates from public,anon,authenticated;
grant select on public.site_season,public.academy_intake,public.alliance_partners to anon,authenticated;
grant update on public.site_season,public.academy_intake to authenticated;
grant insert,update,delete on public.alliance_partners to authenticated;
grant select,insert,update,delete on public.flight_templates to authenticated;
create policy read_season on public.site_season for select using(true);
create policy update_season on public.site_season for update to authenticated using(public.is_admin()) with check(public.is_admin());
create policy read_intake on public.academy_intake for select using(true);
create policy update_intake on public.academy_intake for update to authenticated using(public.is_admin()) with check(public.is_admin());
create policy public_partners on public.alliance_partners for select using(visible);
create policy manage_partners on public.alliance_partners for all to authenticated using(public.is_admin()) with check(public.is_admin());
create policy manage_templates on public.flight_templates for all to authenticated using(public.is_admin()) with check(public.is_admin());

create function public.check_intake() returns trigger language plpgsql set search_path='' as $$
begin
 perform 1 from public.academy_intake where category=new.application_type and availability <> 'closed' for share;
 if not found then raise exception 'Applications closed'; end if;
 return new;
end $$;
create trigger check_intake before insert on public.academy_applications for each row execute function public.check_intake();

create or replace function public.ensure_my_profile() returns void language plpgsql security definer set search_path='' as $$
declare identity_row record;
begin
 select provider_id,identity_data into strict identity_row from auth.identities where user_id=auth.uid() and provider='discord';
 insert into public.profiles(id,discord_id,discord_username) values(auth.uid(),identity_row.provider_id,coalesce(identity_row.identity_data->>'global_name',identity_row.identity_data->>'full_name',identity_row.identity_data->>'name','Pilot'))
 on conflict(id) do update set discord_id=excluded.discord_id, discord_username=excluded.discord_username;
end $$;

alter table public.academy_applications add column decision_dm boolean not null default false, add column preferred_language text not null default 'en' check(preferred_language in ('en','de','fr'));
create function public.apply_academy_v13(p_category text,p_motivation text,p_experience text,p_dm boolean,p_language text) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 result:=public.submit_academy_application(p_category,p_motivation,p_experience);
 update public.academy_applications set decision_dm=p_dm,preferred_language=p_language where id=(result->>'application_id')::bigint and user_id=auth.uid();
 return result;
end $$;
revoke all on function public.apply_academy_v13 from public,anon;
grant execute on function public.apply_academy_v13 to authenticated;

create table public.academy_decision_messages (
 application_id bigint primary key references public.academy_applications(id) on delete cascade, discord_id text not null, category text not null, decision text not null, language text not null, state text not null default 'pending'
);
alter table public.academy_decision_messages enable row level security;
revoke all on public.academy_decision_messages from public,anon,authenticated;
grant select,update on public.academy_decision_messages to service_role;
create function public.queue_decision() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.decision_dm and new.status in ('approved','rejected') and new.status is distinct from old.status then
 insert into public.academy_decision_messages(application_id,discord_id,category,decision,language)
 select new.id,i.provider_id,new.application_type,new.status,new.preferred_language from auth.identities i where i.user_id=new.user_id and i.provider='discord' on conflict do nothing;
 end if;
 return new;
end $$;
create trigger academy_decision_notice after update of status on public.academy_applications for each row execute function public.queue_decision();

alter table public.flights add column duration_minutes integer check(duration_minutes between 1 and 1440), add column archived boolean not null default false;
create or replace function public.maintain_atc24_flights() returns void language plpgsql security definer set search_path='' as $$
declare f public.flights; next_time timestamptz; local_day date; local_time timestamp;
begin
 if not pg_try_advisory_xact_lock(770130) then return; end if;
 for f in select * from public.flights where not archived and scheduled_departure<=now()-interval '24 hours' for update loop
  if f.recurrence in ('daily','weekdays','weekends') then
   local_time:=f.scheduled_departure at time zone 'Europe/Vienna';
   local_day:=greatest(local_time::date+1,((now()-interval '24 hours') at time zone 'Europe/Vienna')::date);
   loop
    next_time:=(local_day+local_time::time) at time zone 'Europe/Vienna';
    exit when next_time>now()-interval '24 hours' and (f.recurrence='daily' or (f.recurrence='weekdays' and extract(isodow from local_day)<=5) or (f.recurrence='weekends' and extract(isodow from local_day)>=6));
    local_day:=local_day+1;
   end loop;
   insert into public.flights(flight_number,departure_airport,arrival_airport,scheduled_departure,aircraft_model,operator_airline,livery_airline,recurrence,additional_info,status,duration_minutes)
   select f.flight_number,f.departure_airport,f.arrival_airport,next_time,f.aircraft_model,f.operator_airline,f.livery_airline,f.recurrence,f.additional_info,'available',f.duration_minutes
   where not exists(select 1 from public.flights where upper(flight_number)=upper(f.flight_number) and scheduled_departure=next_time);
  end if;
  update public.flights set archived=true where id=f.id;
 end loop;
end $$;

create function public.check_flight_slot() returns trigger language plpgsql set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtext(upper(new.flight_number)));
 if exists(select 1 from public.flights where upper(flight_number)=upper(new.flight_number) and scheduled_departure=new.scheduled_departure and id<>new.id) then raise exception 'Flight number already scheduled at this time'; end if;
 return new;
end $$;
create trigger check_flight_slot before insert or update of flight_number,scheduled_departure on public.flights for each row execute function public.check_flight_slot();

create function public.edit_available_flight(p_id uuid,p_number text,p_from text,p_to text,p_time timestamptz,p_aircraft text,p_minutes int,p_info text,p_recurrence text,p_operator text,p_livery text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'Administrator required'; end if;
 if nullif(trim(p_number),'') is null or nullif(trim(p_from),'') is null or nullif(trim(p_to),'') is null or nullif(trim(p_aircraft),'') is null or p_time is null or p_recurrence not in ('daily','weekdays','weekends','once') then raise exception 'Invalid schedule'; end if;
 update public.flights set flight_number=p_number,departure_airport=p_from,arrival_airport=p_to,scheduled_departure=p_time,aircraft_model=p_aircraft,duration_minutes=p_minutes,additional_info=p_info,recurrence=p_recurrence,operator_airline=p_operator,livery_airline=p_livery where id=p_id and not archived and claimed_by is null and status='available';
 if not found then raise exception 'Flight is no longer available'; end if;
end $$;
create function public.edit_academy_training(p_id bigint,p_title text,p_time timestamptz,p_minutes int,p_capacity int,p_description text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'Administrator required'; end if;
 perform 1 from public.academy_trainings where id=p_id and status='scheduled' for update;
 if not found or length(trim(p_title))<1 or p_time is null or p_minutes<1 or p_capacity<1 then raise exception 'Invalid training'; end if;
 if p_capacity<(select count(*) from public.academy_training_participants where training_id=p_id and status<>'cancelled') then raise exception 'Capacity below current registrations'; end if;
 update public.academy_trainings set title=p_title,starts_at=p_time,duration_minutes=p_minutes,capacity=p_capacity,description=p_description,updated_at=now() where id=p_id;
end $$;
revoke all on function public.edit_available_flight,public.edit_academy_training from public,anon;
grant execute on function public.edit_available_flight,public.edit_academy_training to authenticated;

create table public.academy_managed_roles(profile_id uuid not null references public.profiles(id), role_id text not null, primary key(profile_id,role_id));
alter table public.academy_managed_roles enable row level security;
revoke all on public.academy_managed_roles from public,anon,authenticated;
grant select,insert,delete,update on public.academy_managed_roles to service_role;

create policy current_flight_visibility on public.flights as restrictive for select to anon,authenticated using(not archived);
create function public.reject_archived_claim() returns trigger language plpgsql set search_path='' as $$
begin
 if new.claimed_by is not null and old.claimed_by is null and (old.archived or old.scheduled_departure <= now()-interval '24 hours') then
  raise exception 'Flight has expired';
 end if;
 return new;
end $$;
create trigger reject_archived_claim before update of claimed_by on public.flights for each row execute function public.reject_archived_claim();
