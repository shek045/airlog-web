begin;

create function public.airlog_valid_passport(payload jsonb)
returns boolean
language plpgsql immutable strict
set search_path = ''
as $$
declare
  leg jsonb;
begin
  if jsonb_typeof(payload) <> 'array' then return false; end if;
  if jsonb_array_length(payload) > 10000 or octet_length(payload::text) > 5242880 then
    return false;
  end if;

  for leg in select value from jsonb_array_elements(payload) loop
    if jsonb_typeof(leg) <> 'object' then return false; end if;
    if not (leg ?& array['id','date','from','to','number','airline','status'])
       or leg - array['id','date','from','to','number','airline','status','reason','bookingKey'] <> '{}'
       or exists (select from jsonb_each(leg) where jsonb_typeof(value) <> 'string')
       or leg->>'id' !~ '^[a-zA-Z0-9_-]{1,64}$'
       or leg->>'date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or leg->>'from' !~ '^[A-Z]{3}$'
       or leg->>'to' !~ '^[A-Z]{3}$'
       or leg->>'number' !~ '^[A-Z0-9 -]{0,16}$'
       or char_length(btrim(leg->>'airline')) = 0
       or char_length(leg->>'airline') > 100
       or leg->>'airline' ~ '[[:cntrl:]]'
       or leg->>'status' not in ('confirmed','review','cancelled')
       or char_length(leg->>'reason') > 240
       or leg->>'reason' ~ '[[:cntrl:]]'
       or leg->>'bookingKey' !~ '^[0-9a-f]{64}$'
    then return false; end if;
    perform (leg->>'date')::date;
  end loop;
  return jsonb_array_length(payload) =
    (select count(distinct value->>'id') from jsonb_array_elements(payload));
exception when invalid_datetime_format or datetime_field_overflow then
  return false;
end;
$$;

revoke all on function public.airlog_valid_passport(jsonb) from public, anon, authenticated;
grant execute on function public.airlog_valid_passport(jsonb) to authenticated;

-- One snapshot per account makes a multi-flight import or edit atomic.
create table public.airlog_passports (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision uuid not null default gen_random_uuid(),
  flights jsonb not null check (public.airlog_valid_passport(flights))
);

alter table public.airlog_passports enable row level security;
revoke all on public.airlog_passports from public, anon, authenticated;
grant select, insert, update(flights, revision) on public.airlog_passports to authenticated;

create policy airlog_read_own on public.airlog_passports
  for select to authenticated using ((select auth.uid()) = user_id);
create policy airlog_insert_own on public.airlog_passports
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy airlog_update_own on public.airlog_passports
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Never accept a target user from the client. The argument only detects stale UI state.
create function public.airlog_delete_account(expected_user uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
begin
  if caller is null or caller is distinct from expected_user then
    raise insufficient_privilege;
  end if;
  delete from auth.users where id = caller;
end;
$$;

revoke all on function public.airlog_delete_account(uuid) from public, anon, authenticated;
grant execute on function public.airlog_delete_account(uuid) to authenticated;

commit;
