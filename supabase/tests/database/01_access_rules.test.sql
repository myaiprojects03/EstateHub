-- Access-rule tests (run with: npx supabase test db).
-- Each test runs as a real database role with a simulated login, so Row Level
-- Security is enforced exactly as it is for the app.

begin;
select plan(37);

-- ---------------------------------------------------------------------------
-- Fixtures (created as the superuser, which has no auth.uid())
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'agent.a@test.local',   '{"full_name":"Agent A"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'agent.b@test.local',   '{"full_name":"Agent B"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'manager@test.local',   '{"full_name":"Manager"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'finance@test.local',   '{"full_name":"Finance"}'),
  ('00000000-0000-0000-0000-0000000000d1', 'tenant@test.local',    '{"full_name":"Tenant"}'),
  ('00000000-0000-0000-0000-0000000000e1', 'admin@test.local',     '{"full_name":"Admin"}'),
  ('00000000-0000-0000-0000-0000000000f1', 'inactive@test.local',  '{"full_name":"Inactive Agent"}'),
  -- A sign-up that tries to pick its own role through metadata.
  ('00000000-0000-0000-0000-0000000000f2', 'sneaky@test.local',    '{"full_name":"Sneaky","role":"admin"}');

select is(
  (select role::text from public.profiles where id = '00000000-0000-0000-0000-0000000000d1'),
  'tenant',
  'new sign-ups start as tenant'
);
select is(
  (select role::text from public.profiles where id = '00000000-0000-0000-0000-0000000000f2'),
  'tenant',
  'sign-up metadata cannot choose a role'
);

update public.profiles set role = 'agent'   where id in ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000f1');
update public.profiles set role = 'manager' where id = '00000000-0000-0000-0000-0000000000b1';
update public.profiles set role = 'finance' where id = '00000000-0000-0000-0000-0000000000c1';
update public.profiles set role = 'admin'   where id = '00000000-0000-0000-0000-0000000000e1';
update public.profiles set is_active = false where id = '00000000-0000-0000-0000-0000000000f1';

insert into public.leads (id, full_name, email, assigned_agent_id, created_by) values
  ('10000000-0000-0000-0000-00000000000a', 'Lead of A', 'la@x.test', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1'),
  ('10000000-0000-0000-0000-00000000000b', 'Lead of B', 'lb@x.test', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a2');

insert into public.lead_activities (lead_id, author_id, type, body) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'note', 'note on A'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000a2', 'note', 'note on B');

insert into public.prospects (id, full_name, email, added_by) values
  ('20000000-0000-0000-0000-00000000000a', 'Prospect of A', 'pa@x.test', '00000000-0000-0000-0000-0000000000a1'),
  ('20000000-0000-0000-0000-00000000000b', 'Prospect of B', 'pb@x.test', '00000000-0000-0000-0000-0000000000a2');

-- ---------------------------------------------------------------------------
-- Agent A
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

select is((select count(*) from public.leads), 1::bigint, 'agent sees only their own lead');
select is_empty(
  $$ select 1 from public.leads where id = '10000000-0000-0000-0000-00000000000b' $$,
  'agent cannot read another agent''s lead'
);
select is_empty(
  $$ update public.leads set notes = 'hacked' where id = '10000000-0000-0000-0000-00000000000b' returning 1 $$,
  'agent cannot edit another agent''s lead'
);
select is_empty(
  $$ delete from public.leads where id = '10000000-0000-0000-0000-00000000000a' returning 1 $$,
  'agent cannot delete leads'
);
select lives_ok(
  $$ insert into public.leads (full_name, phone, assigned_agent_id, created_by)
     values ('New by A', '0820000000', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1') $$,
  'agent can create a lead assigned to themselves'
);
select throws_ok(
  $$ insert into public.leads (full_name, phone, assigned_agent_id, created_by)
     values ('Dump on B', '0820000001', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a1') $$,
  '42501', null,
  'agent cannot create a lead assigned to someone else'
);
select throws_ok(
  $$ update public.leads set assigned_agent_id = '00000000-0000-0000-0000-0000000000a2'
     where id = '10000000-0000-0000-0000-00000000000a' $$,
  '42501', null,
  'agent cannot hand their lead to another agent'
);
select throws_ok(
  $$ update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000000a1' $$,
  '42501', null,
  'agent cannot promote themselves'
);
select lives_ok(
  $$ update public.profiles set full_name = 'Agent A Renamed' where id = '00000000-0000-0000-0000-0000000000a1' $$,
  'agent can edit their own name'
);
select is((select count(*) from public.profiles), 1::bigint, 'agent sees only their own profile');
select is(
  (select count(*) from public.lead_activities where lead_id = '10000000-0000-0000-0000-00000000000b'),
  0::bigint,
  'agent cannot see activity on another agent''s lead'
);
select lives_ok(
  $$ insert into public.lead_activities (lead_id, author_id, type, body)
     values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'call', 'rang them') $$,
  'agent can log activity on their own lead'
);
select throws_ok(
  $$ insert into public.lead_activities (lead_id, author_id, type, body)
     values ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000a1', 'note', 'snooping') $$,
  '42501', null,
  'agent cannot log activity on another agent''s lead'
);
select isnt(
  (select first_contacted_at from public.leads where id = '10000000-0000-0000-0000-00000000000a'),
  null,
  'first call sets first_contacted_at'
);
select is(
  (select count(*) from public.prospects), 1::bigint,
  'agent sees only prospects they added'
);
select is_empty($$ select * from public.audit_log $$, 'agent cannot read the audit log');
select is(
  (select count(*) from public.agent_scorecard), 1::bigint,
  'agent sees only their own scorecard row'
);
select throws_ok(
  $$ update public.leads set stage = 'closed_won' where id = '10000000-0000-0000-0000-00000000000a' $$,
  '23514', null,
  'a won lead must have a deal value'
);
select lives_ok(
  $$ update public.leads set stage = 'closed_won', deal_value_cents = 250000000
     where id = '10000000-0000-0000-0000-00000000000a' $$,
  'agent can close their lead as won with a value'
);
select isnt(
  (select closed_at from public.leads where id = '10000000-0000-0000-0000-00000000000a'),
  null,
  'closing a lead stamps closed_at'
);
select is(
  (select count(*) from public.lead_activities
    where lead_id = '10000000-0000-0000-0000-00000000000a' and type = 'stage_change'),
  1::bigint,
  'stage change is recorded in the lead history'
);
select throws_ok(
  $$ insert into public.leads (full_name, phone, consent_given, assigned_agent_id, created_by)
     values ('No date', '0820000002', true, '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1') $$,
  '23514', null,
  'consent must carry a date'
);
reset role;

-- ---------------------------------------------------------------------------
-- Manager
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);

select cmp_ok((select count(*) from public.leads), '>=', 3::bigint, 'manager sees all leads');
select lives_ok(
  $$ update public.leads set assigned_agent_id = '00000000-0000-0000-0000-0000000000a1'
     where id = '10000000-0000-0000-0000-00000000000b' $$,
  'manager can reassign a lead'
);
select is(
  (select count(*) from public.prospects where id in ('20000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-00000000000b')),
  2::bigint,
  'manager sees every agent''s prospects'
);
select cmp_ok((select count(*) from public.agent_scorecard), '>=', 2::bigint, 'manager sees every agent''s scorecard');
select is_empty(
  $$ delete from public.leads where id = '10000000-0000-0000-0000-00000000000a' returning 1 $$,
  'manager cannot delete leads (admin only)'
);
reset role;

-- ---------------------------------------------------------------------------
-- Finance, tenant, inactive agent: no CRM access
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
select is((select count(*) from public.leads), 0::bigint, 'finance cannot see leads');
select cmp_ok((select count(*) from public.profiles), '>=', 7::bigint, 'finance can see agent names');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
select is((select count(*) from public.leads), 0::bigint, 'tenant cannot see leads');
select is((select count(*) from public.prospects), 0::bigint, 'tenant cannot see prospects');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f1","role":"authenticated"}', true);
select is((select count(*) from public.leads), 0::bigint, 'deactivated agent sees nothing');
reset role;

-- ---------------------------------------------------------------------------
-- Admin
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated"}', true);
select lives_ok(
  $$ update public.profiles set role = 'manager' where id = '00000000-0000-0000-0000-0000000000a2' $$,
  'admin can change a role'
);
select isnt_empty($$ select * from public.audit_log $$, 'admin can read the audit log');
reset role;

-- ---------------------------------------------------------------------------
-- Not signed in
-- ---------------------------------------------------------------------------
set local role anon;
select throws_ok($$ select * from public.leads $$, '42501', null, 'anonymous users cannot read leads');

select * from finish();
rollback;

