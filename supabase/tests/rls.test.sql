begin;

select plan(6);

select ok(
  (select relrowsecurity from pg_class where oid = 'public.submissions'::regclass),
  'submissions has row level security enabled'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.edge_cache'::regclass),
  'edge cache has row level security enabled'
);

set local role anon;
select throws_ok(
  $$ insert into public.submissions (
    id, title, date, start_time, end_time, timezone, venue_name, address,
    city, region, country_code, latitude, longitude, artists, style, description
  ) values (
    '11111111-1111-4111-8111-111111111111', 'Blocked', '2027-01-10',
    '22:00', '04:00', 'Europe/Paris', 'Venue', 'Address', 'Paris', '',
    'FR', 48.8, 2.3, '[]'::jsonb, 'Techno', 'Details'
  ) $$,
  '42501',
  'anonymous role cannot write submissions directly'
);
select is(
  (select count(*) from public.submissions),
  0::bigint,
  'anonymous role sees no submissions'
);

reset role;
set local role service_role;
select lives_ok(
  $$ insert into public.submissions (
    id, title, date, start_time, end_time, timezone, venue_name, address,
    city, region, country_code, latitude, longitude, artists, style, description
  ) values (
    '22222222-2222-4222-8222-222222222222', 'Allowed', '2027-01-10',
    '22:00', '04:00', 'Europe/Paris', 'Venue', 'Address', 'Paris', '',
    'FR', 48.8, 2.3, '[]'::jsonb, 'Techno', 'Details'
  ) $$,
  'service role can write through the trusted function boundary'
);
select is(
  (select count(*) from public.submissions where id = '22222222-2222-4222-8222-222222222222'),
  1::bigint,
  'service role can read submissions'
);

rollback;
