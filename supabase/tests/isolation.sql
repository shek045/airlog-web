-- Run as the migration owner against a disposable test database. No real accounts needed.
begin;
select set_config('airlog.test_a', gen_random_uuid()::text, true);
select set_config('airlog.test_b', gen_random_uuid()::text, true);
insert into auth.users (id) values
  (current_setting('airlog.test_a')::uuid), (current_setting('airlog.test_b')::uuid);

set local role anon;
do $$
begin
  begin
    perform 1 from public.airlog_passports;
    raise exception 'Anonymous read was allowed';
  exception when insufficient_privilege then null; end;
  if has_function_privilege(current_user, 'public.airlog_delete_account(uuid)', 'execute') then
    raise exception 'Anonymous deletion was allowed';
  end if;
end;
$$;

set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('airlog.test_a'), true);
do $$
declare
  a uuid := current_setting('airlog.test_a')::uuid;
  b uuid := current_setting('airlog.test_b')::uuid;
  leg jsonb := '{"id":"leg-1","date":"2024-02-29","from":"SEA","to":"SFO","number":"","airline":"Example","status":"review","reason":"Missing number"}';
  invalid jsonb;
begin
  insert into public.airlog_passports(user_id, flights) values (a, '[]');
  update public.airlog_passports set flights = jsonb_build_array(leg), revision = gen_random_uuid()
    where user_id = a;
  if not found then raise exception 'Owner update failed'; end if;
  begin
    insert into public.airlog_passports(user_id, flights) values (b, '[]');
    raise exception 'Cross-account insert succeeded';
  exception when insufficient_privilege then null; end;
  begin
    update public.airlog_passports set user_id = b where user_id = a;
    raise exception 'Owner change succeeded';
  exception when insufficient_privilege then null; end;
  foreach invalid in array array[
    '{}'::jsonb, '[null]'::jsonb, jsonb_build_array(leg,leg),
    jsonb_build_array(leg - 'to'), jsonb_build_array(leg || '{"to":"00"}'),
    jsonb_build_array(leg || '{"date":"2023-02-29"}'),
    jsonb_build_array(leg || '{"reason":{"subject":"not a string"}}'),
    jsonb_build_array(leg || '{"bookingKey":"not-a-hash"}'),
    jsonb_build_array(leg || '{"body":"not permitted"}')
  ] loop
    begin
      update public.airlog_passports set flights = invalid where user_id = a;
      raise exception 'Malformed passport was stored';
    exception when check_violation then null; end;
  end loop;
end;
$$;

select set_config('request.jwt.claim.sub', current_setting('airlog.test_b'), true);
do $$
declare
  a uuid := current_setting('airlog.test_a')::uuid;
  b uuid := current_setting('airlog.test_b')::uuid;
begin
  if exists (select from public.airlog_passports where user_id = a) then
    raise exception 'Cross-account read succeeded';
  end if;
  update public.airlog_passports set flights = '[]' where user_id = a;
  if found then raise exception 'Cross-account update succeeded'; end if;
  begin
    delete from public.airlog_passports where user_id = a;
    raise exception 'Direct delete permitted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.airlog_delete_account(a);
    raise exception 'Cross-account deletion succeeded';
  exception when insufficient_privilege then null; end;
  insert into public.airlog_passports(user_id, flights) values (b, '[]');
  perform public.airlog_delete_account(b);
  begin
    insert into public.airlog_passports(user_id, flights) values (b, '[]');
    raise exception 'Deleted user recreated a passport';
  exception when foreign_key_violation then null; end;
end;
$$;

reset role;
do $$
declare
  a uuid := current_setting('airlog.test_a')::uuid;
  b uuid := current_setting('airlog.test_b')::uuid;
begin
  if not exists (select 1 from public.airlog_passports where user_id = a and flights->0->>'id' = 'leg-1')
     or exists (select 1 from public.airlog_passports where user_id = b)
     or exists (select 1 from auth.users where id = b) then
    raise exception 'Incorrect deletion cascade or changed other passport';
  end if;
end;
$$;
rollback;
