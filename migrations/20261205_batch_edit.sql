create function public.shift_available_flights(p_flights jsonb,p_minutes int) returns int
language plpgsql security definer set search_path='' as $$
declare item record; changed int:=0;
begin
 if not public.is_admin() then raise exception 'Administrator required'; end if;
 if jsonb_typeof(p_flights) is distinct from 'array' or jsonb_array_length(p_flights) not between 1 and 366 or p_minutes is null or p_minutes=0 or abs(p_minutes::bigint)>10080 then raise exception 'Invalid schedule adjustment'; end if;
 for item in select * from jsonb_to_recordset(p_flights) as x(id uuid,previous_time timestamptz)
 order by case when p_minutes>0 then previous_time end desc, previous_time,id loop
  update public.flights set scheduled_departure=scheduled_departure+make_interval(mins=>p_minutes)
   where id=item.id and scheduled_departure=item.previous_time and not archived and status='available' and claimed_by is null;
  if not found then raise exception 'Schedule changed. Reload the selected flights.'; end if;
  changed:=changed+1;
 end loop;
 return changed;
end $$;
revoke all on function public.shift_available_flights from public,anon;
grant execute on function public.shift_available_flights to authenticated;
