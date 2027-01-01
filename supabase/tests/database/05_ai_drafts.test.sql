-- AI draft tests (run with: npx supabase test db).
-- Checks who can see and do what with AI drafts, that a draft cannot be approved while
-- the app's check still finds problems, that a reviewed draft is frozen, that approving a
-- description updates the listing in the same step, and the daily limit.
-- Each block runs as a real database role with a simulated login, so Row Level Security
-- is enforced exactly as it is for the app.

begin;
select plan(43);

-- Start from an empty drafts table (rolled back at the end), so drafts already in the local
-- database cannot change the counts below.
delete from public.ai_drafts;

-- ---------------------------------------------------------------------------
-- Fixtures (created as the superuser)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000005a1', 'd.agent.a@test.local', '{"full_name":"D Agent A"}'),
  ('00000000-0000-0000-0000-0000000005a2', 'd.agent.b@test.local', '{"full_name":"D Agent B"}'),
  ('00000000-0000-0000-0000-0000000005b1', 'd.manager@test.local', '{"full_name":"D Manager"}'),
  ('00000000-0000-0000-0000-0000000005c1', 'd.finance@test.local', '{"full_name":"D Finance"}'),
  ('00000000-0000-0000-0000-0000000005d1', 'd.tenant@test.local',  '{"full_name":"D Tenant"}'),
  ('00000000-0000-0000-0000-0000000005e1', 'd.admin@test.local',   '{"full_name":"D Admin"}');

update public.profiles set role = 'agent'   where id in ('00000000-0000-0000-0000-0000000005a1', '00000000-0000-0000-0000-0000000005a2');
update public.profiles set role = 'manager' where id = '00000000-0000-0000-0000-0000000005b1';
update public.profiles set role = 'finance' where id = '00000000-0000-0000-0000-0000000005c1';
update public.profiles set role = 'admin'   where id = '00000000-0000-0000-0000-0000000005e1';

insert into public.listings
  (id, title, description, listing_type, property_type, status, price_cents, suburb, city, agent_id, created_by)
values
  ('51000000-0000-0000-0000-000000000001', 'LA', 'old text', 'sale', 'house', 'available', 200000000, 'Sandton', 'Johannesburg', '00000000-0000-0000-0000-0000000005a1', '00000000-0000-0000-0000-0000000005a1'),
  ('51000000-0000-0000-0000-000000000002', 'LB', 'b text',   'sale', 'house', 'available', 150000000, 'Sandton', 'Johannesburg', '00000000-0000-0000-0000-0000000005a2', '00000000-0000-0000-0000-0000000005a2'),
  ('51000000-0000-0000-0000-000000000003', 'LC', 'c text',   'sale', 'house', 'available', 150000000, 'Sandton', 'Johannesburg', '00000000-0000-0000-0000-0000000005a1', '00000000-0000-0000-0000-0000000005a1');

insert into public.leads (id, full_name, email, interest, stage, assigned_agent_id) values
  ('52000000-0000-0000-0000-000000000001', 'Lena Lead', 'lena@x.test', 'buy', 'contacted', '00000000-0000-0000-0000-0000000005a1'),
  ('52000000-0000-0000-0000-000000000002', 'Liam Lead', 'liam@x.test', 'buy', 'contacted', '00000000-0000-0000-0000-0000000005a2');

-- A draft that already exists for agent B, to check what others can see.
insert into public.ai_drafts (id, kind, listing_id, content, original_content, facts, provider, created_by)
values ('53000000-0000-0000-0000-00000000000b', 'description', '51000000-0000-0000-0000-000000000002',
        'B draft', 'B draft', '{"suburb":"Sandton"}', 'mock', '00000000-0000-0000-0000-0000000005a2');

-- ---------------------------------------------------------------------------
-- Agent A
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000005a1","role":"authenticated"}', true);

select lives_ok(
  $$ insert into public.ai_drafts (id, kind, listing_id, content, original_content, facts, provider, check_passed)
     values ('53000000-0000-0000-0000-0000000000a1', 'description', '51000000-0000-0000-0000-000000000001',
             'New text', 'New text', '{"suburb":"Sandton"}', 'mock', false) $$,
  'an agent can draft a description for their own listing'
);
select throws_ok(
  $$ insert into public.ai_drafts (kind, listing_id, content, original_content, facts, provider)
     values ('description', '51000000-0000-0000-0000-000000000002', 'x', 'x', '{}', 'mock') $$,
  '42501', null,
  'an agent cannot draft for another agent''s listing'
);
select throws_ok(
  $$ insert into public.ai_drafts (kind, listing_id, content, original_content, facts, provider, created_by)
     values ('description', '51000000-0000-0000-0000-000000000001', 'x', 'x', '{}', 'mock', '00000000-0000-0000-0000-0000000005a2') $$,
  '42501', null,
  'a draft cannot be created in someone else''s name'
);
select throws_ok(
  $$ insert into public.ai_drafts (kind, listing_id, content, original_content, facts, provider, status, check_passed)
     values ('description', '51000000-0000-0000-0000-000000000001', 'x', 'x', '{}', 'mock', 'approved', true) $$,
  '42501', null,
  'a draft cannot be created already approved'
);
select lives_ok(
  $$ insert into public.ai_drafts (id, kind, channel, listing_id, content, original_content, facts, provider)
     values ('53000000-0000-0000-0000-0000000000a2', 'social_post', 'facebook', '51000000-0000-0000-0000-000000000001', 'Post', 'Post', '{}', 'mock') $$,
  'an agent can draft a social post for their own listing'
);
select lives_ok(
  $$ insert into public.ai_drafts (id, kind, channel, lead_id, content, original_content, facts, provider, check_passed)
     values ('53000000-0000-0000-0000-0000000000a3', 'follow_up', 'whatsapp', '52000000-0000-0000-0000-000000000001', 'Hi Lena', 'Hi Lena', '{}', 'mock', true) $$,
  'an agent can draft a follow-up for their own lead'
);
select throws_ok(
  $$ insert into public.ai_drafts (kind, channel, lead_id, content, original_content, facts, provider)
     values ('follow_up', 'whatsapp', '52000000-0000-0000-0000-000000000002', 'Hi Liam', 'Hi Liam', '{}', 'mock') $$,
  '42501', null,
  'an agent cannot draft a follow-up for another agent''s lead'
);
select is((select count(*) from public.ai_drafts), 3::bigint, 'an agent sees only their own drafts');
select is(
  (select count(*) from public.ai_drafts where id = '53000000-0000-0000-0000-00000000000b'), 0::bigint,
  'an agent cannot see another agent''s draft'
);

-- Shape rules
select throws_ok(
  $$ insert into public.ai_drafts (kind, channel, listing_id, content, original_content, facts, provider)
     values ('description', 'facebook', '51000000-0000-0000-0000-000000000001', 'x', 'x', '{}', 'mock') $$,
  '23514', null,
  'a description has no channel'
);
select throws_ok(
  $$ insert into public.ai_drafts (kind, channel, listing_id, content, original_content, facts, provider)
     values ('social_post', 'whatsapp', '51000000-0000-0000-0000-000000000001', 'x', 'x', '{}', 'mock') $$,
  '23514', null,
  'a social post needs a social channel'
);
select throws_ok(
  $$ insert into public.ai_drafts (kind, channel, listing_id, lead_id, content, original_content, facts, provider)
     values ('follow_up', 'email', '51000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000001', 'x', 'x', '{}', 'mock') $$,
  '23514', null,
  'a follow-up is for a lead, not a listing'
);
select throws_ok(
  $$ insert into public.ai_drafts (kind, listing_id, content, original_content, facts, provider)
     values ('description', '51000000-0000-0000-0000-000000000001', '   ', 'x', '{}', 'mock') $$,
  '23514', null,
  'a draft cannot be empty'
);

-- What the draft was written from is frozen
select throws_ok(
  $$ update public.ai_drafts set facts = '{"suburb":"Elsewhere"}' where id = '53000000-0000-0000-0000-0000000000a1' $$,
  '23514', null,
  'the facts a draft was written from cannot be changed'
);
select throws_ok(
  $$ update public.ai_drafts set original_content = 'rewritten history' where id = '53000000-0000-0000-0000-0000000000a1' $$,
  '23514', null,
  'the original AI text cannot be changed'
);

-- Approval needs a clean check
select throws_ok(
  $$ select public.approve_ai_draft('53000000-0000-0000-0000-0000000000a1') $$,
  '23514', 'This draft still has problems. Fix them first.',
  'a draft that failed the check cannot be approved'
);
select lives_ok(
  $$ update public.ai_drafts set content = 'Fixed text', check_passed = true, check_issues = '[]'
     where id = '53000000-0000-0000-0000-0000000000a1' $$,
  'the agent can edit a draft and record a clean check'
);
select is((select description from public.listings where id = '51000000-0000-0000-0000-000000000001'), 'old text',
  'editing a draft does not touch the listing');

select lives_ok(
  $$ select public.approve_ai_draft('53000000-0000-0000-0000-0000000000a1') $$,
  'a clean draft can be approved'
);
select results_eq(
  $$ select status::text, reviewed_by::text, (reviewed_at is not null) from public.ai_drafts where id = '53000000-0000-0000-0000-0000000000a1' $$,
  $$ values ('approved'::text, '00000000-0000-0000-0000-0000000005a1'::text, true) $$,
  'approval records who approved it and when'
);
select is((select description from public.listings where id = '51000000-0000-0000-0000-000000000001'), 'Fixed text',
  'approving a description updates the listing');
select throws_ok(
  $$ update public.ai_drafts set content = 'sneaky edit' where id = '53000000-0000-0000-0000-0000000000a1' $$,
  '23514', null,
  'an approved draft cannot be edited'
);
select throws_ok(
  $$ select public.approve_ai_draft('53000000-0000-0000-0000-0000000000a1') $$,
  '23514', 'This draft has already been reviewed.',
  'a draft cannot be approved twice'
);
select throws_ok(
  $$ select public.approve_ai_draft('53000000-0000-0000-0000-00000000000b') $$,
  'P0002', null,
  'an agent cannot approve a draft they cannot see'
);

-- Approving a social post or follow-up leaves the listing alone
select lives_ok(
  $$ update public.ai_drafts set check_passed = true where id = '53000000-0000-0000-0000-0000000000a2' $$,
  'the agent records a clean check on the post'
);
select lives_ok($$ select public.approve_ai_draft('53000000-0000-0000-0000-0000000000a2') $$, 'a social post can be approved');
select is((select description from public.listings where id = '51000000-0000-0000-0000-000000000001'), 'Fixed text',
  'approving a social post does not change the listing description');

-- Discarding: the reviewer is recorded whatever the caller sends
select lives_ok(
  $$ update public.ai_drafts set status = 'discarded', reviewed_by = '00000000-0000-0000-0000-0000000005b1'
     where id = '53000000-0000-0000-0000-0000000000a3' $$,
  'a draft can be discarded'
);
select is(
  (select reviewed_by::text from public.ai_drafts where id = '53000000-0000-0000-0000-0000000000a3'),
  '00000000-0000-0000-0000-0000000005a1',
  'the reviewer on record is the real user, not whoever the caller names'
);
select throws_ok(
  $$ delete from public.ai_drafts where id = '53000000-0000-0000-0000-0000000000a3' $$,
  '42501', null,
  'drafts cannot be deleted by agents'
);

-- A listing handed to someone else: the approval fails as a whole
reset role;
insert into public.ai_drafts (id, kind, listing_id, content, original_content, facts, provider, check_passed, created_by)
values ('53000000-0000-0000-0000-0000000000a4', 'description', '51000000-0000-0000-0000-000000000003',
        'Handover text', 'Handover text', '{}', 'mock', true, '00000000-0000-0000-0000-0000000005a1');
update public.listings set agent_id = '00000000-0000-0000-0000-0000000005a2'
  where id = '51000000-0000-0000-0000-000000000003';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000005a1","role":"authenticated"}', true);
select throws_ok(
  $$ select public.approve_ai_draft('53000000-0000-0000-0000-0000000000a4') $$,
  '42501', null,
  'a description cannot be approved onto a listing the agent no longer has'
);
reset role;
select is(
  (select status::text from public.ai_drafts where id = '53000000-0000-0000-0000-0000000000a4'), 'draft',
  'the failed approval left the draft as it was'
);

-- ---------------------------------------------------------------------------
-- Manager, finance, tenant, anonymous
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000005b1","role":"authenticated"}', true);
select is((select count(*) from public.ai_drafts), 5::bigint, 'a manager sees every draft');
select lives_ok(
  $$ select public.approve_ai_draft('53000000-0000-0000-0000-0000000000a4') $$,
  'a manager can approve a draft for a listing they can change'
);
select is(
  (select description from public.listings where id = '51000000-0000-0000-0000-000000000003'), 'Handover text',
  'the manager''s approval updated that listing'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000005c1","role":"authenticated"}', true);
select is((select count(*) from public.ai_drafts), 0::bigint, 'finance sees no AI drafts');
select throws_ok(
  $$ insert into public.ai_drafts (kind, listing_id, content, original_content, facts, provider)
     values ('description', '51000000-0000-0000-0000-000000000001', 'x', 'x', '{}', 'mock') $$,
  '42501', null,
  'finance cannot create AI drafts'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000005d1","role":"authenticated"}', true);
select is((select count(*) from public.ai_drafts), 0::bigint, 'a tenant sees no AI drafts');

reset role;
set local role anon;
select throws_ok($$ select * from public.ai_drafts $$, '42501', null, 'anonymous users cannot read AI drafts');

-- ---------------------------------------------------------------------------
-- The daily limit, the audit log and clean-up
-- ---------------------------------------------------------------------------
reset role;
insert into public.ai_drafts (kind, listing_id, content, original_content, facts, provider, created_by)
select 'description', '51000000-0000-0000-0000-000000000002', 'bulk ' || g, 'bulk ' || g, '{}', 'mock',
       '00000000-0000-0000-0000-0000000005a2'
from generate_series(1, 39) g;   -- plus the one agent B already has = 40
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000005a2","role":"authenticated"}', true);
select throws_ok(
  $$ insert into public.ai_drafts (kind, listing_id, content, original_content, facts, provider)
     values ('description', '51000000-0000-0000-0000-000000000002', 'one too many', 'one too many', '{}', 'mock') $$,
  '23514', null,
  'a person is held to 40 AI drafts in 24 hours'
);

reset role;
select cmp_ok(
  (select count(*) from public.audit_log where table_name = 'ai_drafts'), '>', 0::bigint,
  'AI draft changes are written to the audit log'
);
delete from public.listings where id = '51000000-0000-0000-0000-000000000001';
select is(
  (select count(*) from public.ai_drafts where listing_id = '51000000-0000-0000-0000-000000000001'), 0::bigint,
  'drafts disappear with their listing'
);
insert into public.ai_drafts (kind, channel, lead_id, content, original_content, facts, provider, created_by)
values ('follow_up', 'email', '52000000-0000-0000-0000-000000000002', 'Hi Liam', 'Hi Liam', '{}', 'mock', '00000000-0000-0000-0000-0000000005a1');
delete from public.leads where id = '52000000-0000-0000-0000-000000000002';
select is(
  (select count(*) from public.ai_drafts where lead_id = '52000000-0000-0000-0000-000000000002'), 0::bigint,
  'follow-up drafts disappear when a lead is deleted'
);

select * from finish();
rollback;
