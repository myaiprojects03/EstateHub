-- Commission tests (run with: npx supabase test db).
-- Part 1 checks the calculation against the hand-calculated test sheet
-- (src/lib/commission-test-sheet.json). Part 2 checks who can see and do what, and the
-- approval steps. Each block runs as a real database role with a simulated login, so
-- Row Level Security is enforced exactly as it is for the app.

begin;
select plan(91);

-- ---------------------------------------------------------------------------
-- Fixtures (created as the superuser)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000003a1', 'c.agent.a@test.local', '{"full_name":"C Agent A"}'),
  ('00000000-0000-0000-0000-0000000003a2', 'c.agent.b@test.local', '{"full_name":"C Agent B"}'),
  ('00000000-0000-0000-0000-0000000003b1', 'c.manager@test.local', '{"full_name":"C Manager"}'),
  ('00000000-0000-0000-0000-0000000003c1', 'c.finance@test.local', '{"full_name":"C Finance"}'),
  ('00000000-0000-0000-0000-0000000003d1', 'c.tenant@test.local',  '{"full_name":"C Tenant"}'),
  ('00000000-0000-0000-0000-0000000003e1', 'c.admin@test.local',   '{"full_name":"C Admin"}');

update public.profiles set role = 'agent'   where id in ('00000000-0000-0000-0000-0000000003a1', '00000000-0000-0000-0000-0000000003a2');
update public.profiles set role = 'manager' where id = '00000000-0000-0000-0000-0000000003b1';
update public.profiles set role = 'finance' where id = '00000000-0000-0000-0000-0000000003c1';
update public.profiles set role = 'admin'   where id = '00000000-0000-0000-0000-0000000003e1';

-- Leads, all still at "offer":  L1 and L5 agent A, L2 and L4 agent B, L3 nobody.
insert into public.leads (id, full_name, email, interest, stage, assigned_agent_id) values
  ('61000000-0000-0000-0000-000000000001', 'Lena Lead',      'lena@x.test',  'buy', 'offer', '00000000-0000-0000-0000-0000000003a1'),
  ('61000000-0000-0000-0000-000000000002', 'Liam Lead',      'liam@x.test',  'buy', 'offer', '00000000-0000-0000-0000-0000000003a2'),
  ('61000000-0000-0000-0000-000000000003', 'Una Unassigned', 'una@x.test',   'buy', 'offer', null),
  ('61000000-0000-0000-0000-000000000004', 'Dee Deal',       'dee@x.test',   'buy', 'offer', '00000000-0000-0000-0000-0000000003a2'),
  ('61000000-0000-0000-0000-000000000005', 'Eve Erase',      'eve@x.test',   'buy', 'offer', '00000000-0000-0000-0000-0000000003a1');

-- ---------------------------------------------------------------------------
-- Part 1: the calculation against the hand-calculated test sheet
-- ---------------------------------------------------------------------------
-- BEGIN GENERATED SHEET (do not edit by hand; run: node scripts/commission-sheet-sql.mjs)
select results_eq(
  $$ select * from public.calculate_commission(250000000, 500, 6000, 1500, 'exclusive') $$,
  $$ values (12500000::bigint, 1875000::bigint, 14375000::bigint, 7500000::bigint, 5000000::bigint) $$,
  'test sheet: Standard sale, VAT added on top'
);
select results_eq(
  $$ select * from public.calculate_commission(180000000, 600, 5000, 1500, 'inclusive') $$,
  $$ values (9391304::bigint, 1408696::bigint, 10800000::bigint, 4695652::bigint, 4695652::bigint) $$,
  'test sheet: Commission quoted including VAT'
);
select results_eq(
  $$ select * from public.calculate_commission(33333333, 350, 5500, 1500, 'exclusive') $$,
  $$ values (1166667::bigint, 175000::bigint, 1341667::bigint, 641667::bigint, 525000::bigint) $$,
  'test sheet: Fractions of a cent round to the nearest cent'
);
select results_eq(
  $$ select * from public.calculate_commission(10010, 500, 6000, 1500, 'exclusive') $$,
  $$ values (501::bigint, 75::bigint, 576::bigint, 301::bigint, 200::bigint) $$,
  'test sheet: A fraction of exactly half a cent rounds up'
);
select results_eq(
  $$ select * from public.calculate_commission(100000000, 750, 7000, 0, 'exclusive') $$,
  $$ values (7500000::bigint, 0::bigint, 7500000::bigint, 5250000::bigint, 2250000::bigint) $$,
  'test sheet: Agency not registered for VAT'
);
select results_eq(
  $$ select * from public.calculate_commission(320000000, 450, 10000, 1500, 'exclusive') $$,
  $$ values (14400000::bigint, 2160000::bigint, 16560000::bigint, 14400000::bigint, 0::bigint) $$,
  'test sheet: Agent takes the whole commission'
);
select results_eq(
  $$ select * from public.calculate_commission(320000000, 450, 0, 1500, 'exclusive') $$,
  $$ values (14400000::bigint, 2160000::bigint, 16560000::bigint, 0::bigint, 14400000::bigint) $$,
  'test sheet: Agency keeps the whole commission'
);
select results_eq(
  $$ select * from public.calculate_commission(16800000, 800, 6500, 1500, 'exclusive') $$,
  $$ values (1344000::bigint, 201600::bigint, 1545600::bigint, 873600::bigint, 470400::bigint) $$,
  'test sheet: Rental: commission on the first year''s rent'
);
select results_eq(
  $$ select * from public.calculate_commission(4500000000, 250, 4000, 1500, 'exclusive') $$,
  $$ values (112500000::bigint, 16875000::bigint, 129375000::bigint, 45000000::bigint, 67500000::bigint) $$,
  'test sheet: Large commercial deal'
);
select results_eq(
  $$ select * from public.calculate_commission(50000000, 300, 6000, 0, 'inclusive') $$,
  $$ values (1500000::bigint, 0::bigint, 1500000::bigint, 900000::bigint, 600000::bigint) $$,
  'test sheet: VAT mode inclusive but 0% VAT'
);
select results_eq(
  $$ select * from public.calculate_commission(100000000, 0, 6000, 1500, 'exclusive') $$,
  $$ values (0::bigint, 0::bigint, 0::bigint, 0::bigint, 0::bigint) $$,
  'test sheet: A 0% rate gives no commission'
);
-- END GENERATED SHEET

select results_eq(
  $$ select name, rate_bps, agent_share_bps, vat_rate_bps, vat_mode::text from public.commission_plans where is_default $$,
  $$ values ('Standard'::text, 500, 6000, 1500, 'exclusive'::text) $$,
  'the standard plan starts at 5%, agent 60%, 15% VAT on top, and is the only default'
);

-- ---------------------------------------------------------------------------
-- Part 2: agent A closes a lead
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000003a1","role":"authenticated"}', true);

select lives_ok(
  $$ update public.leads set stage = 'closed_won', deal_value_cents = 250000000
     where id = '61000000-0000-0000-0000-000000000001' $$,
  'an agent can close their own lead as won'
);
select results_eq(
  $$ select status::text, commission_cents, vat_cents, total_cents, agent_cents, agency_cents, plan_name, lead_name
     from public.commissions where lead_id = '61000000-0000-0000-0000-000000000001' $$,
  $$ values ('pending'::text, 12500000::bigint, 1875000::bigint, 14375000::bigint, 7500000::bigint, 5000000::bigint, 'Standard'::text, 'Lena Lead'::text) $$,
  'closing a lead creates a pending commission worked out from the standard plan'
);
select is((select count(*) from public.commissions), 1::bigint, 'the agent sees their own commission');
select is((select count(*) from public.commission_events), 1::bigint, 'the history starts with one "created" entry');
select throws_ok(
  $$ update public.commissions set status = 'approved' $$,
  '42501', null,
  'an agent cannot change a commission directly'
);
select throws_ok(
  $$ select public.decide_commission((select id from public.commissions limit 1), 'approve') $$,
  '42501', null,
  'an agent cannot approve a commission'
);
select is_empty($$ select 1 from public.commission_plans $$, 'an agent cannot read commission plans');

select lives_ok(
  $$ update public.leads set deal_value_cents = 300000000 where id = '61000000-0000-0000-0000-000000000001' $$,
  'the deal value can change while the commission is pending'
);
select results_eq(
  $$ select status::text, deal_value_cents, commission_cents, agent_cents from public.commissions
     where lead_id = '61000000-0000-0000-0000-000000000001' $$,
  $$ values ('pending'::text, 300000000::bigint, 15000000::bigint, 9000000::bigint) $$,
  'the commission is recalculated for the new deal value'
);
select is(
  (select count(*) from public.commission_events where event = 'recalculated'),
  1::bigint,
  'the recalculation is in the history'
);

-- ---------------------------------------------------------------------------
-- Manager: a lead with no agent cannot be won; closes agent B's lead
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000003b1","role":"authenticated"}', true);

select throws_ok(
  $$ update public.leads set stage = 'closed_won', deal_value_cents = 100000000
     where id = '61000000-0000-0000-0000-000000000003' $$,
  '23514', null,
  'a lead with no agent cannot be closed as won'
);
select lives_ok(
  $$ update public.leads set stage = 'closed_won', deal_value_cents = 100000000
     where id = '61000000-0000-0000-0000-000000000002' $$,
  'a manager can close an agent''s lead as won'
);
select is(
  (select count(*) from public.commissions where lead_id::text like '61000000%'),
  2::bigint,
  'a manager sees every commission'
);
select throws_ok(
  $$ select public.decide_commission((select id from public.commissions limit 1), 'approve') $$,
  '42501', null,
  'a manager cannot approve a commission'
);

-- ---------------------------------------------------------------------------
-- Agent B sees only their own
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000003a2","role":"authenticated"}', true);

select is((select count(*) from public.commissions), 1::bigint, 'an agent sees only their own commissions');
select is_empty(
  $$ select 1 from public.commissions where lead_id = '61000000-0000-0000-0000-000000000001' $$,
  'an agent cannot see another agent''s commission'
);
select is_empty(
  $$ select 1 from public.commission_events e join public.commissions c on c.id = e.commission_id
     where c.lead_id = '61000000-0000-0000-0000-000000000001' $$,
  'an agent cannot see another agent''s history'
);

-- ---------------------------------------------------------------------------
-- Finance: approval steps
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000003c1","role":"authenticated"}', true);

select is(
  (select count(*) from public.commissions where lead_id::text like '61000000%'),
  2::bigint,
  'finance sees every commission'
);
select throws_ok(
  $$ select public.decide_commission((select id from public.commissions where lead_id = '61000000-0000-0000-0000-000000000002'), 'reject') $$,
  '23514', null,
  'a rejection needs a reason'
);
select lives_ok(
  $$ select public.decide_commission((select id from public.commissions where lead_id = '61000000-0000-0000-0000-000000000002'), 'reject', 'Income not verified') $$,
  'finance can reject a commission with a reason'
);
select is(
  (select status::text from public.commissions where lead_id = '61000000-0000-0000-0000-000000000002'),
  'rejected',
  'the commission is rejected'
);
select isnt_empty(
  $$ select 1 from public.commission_events e join public.commissions c on c.id = e.commission_id
     where c.lead_id = '61000000-0000-0000-0000-000000000002' and e.event = 'rejected' and e.note = 'Income not verified' $$,
  'the rejection and its reason are in the history'
);
select throws_ok(
  $$ select public.decide_commission((select id from public.commissions where lead_id = '61000000-0000-0000-0000-000000000002'), 'pay') $$,
  '23514', null,
  'a rejected commission cannot be paid'
);
select lives_ok(
  $$ select public.decide_commission((select id from public.commissions where lead_id = '61000000-0000-0000-0000-000000000002'), 'reopen') $$,
  'finance can reopen a rejected commission'
);
select throws_ok(
  $$ select public.decide_commission((select id from public.commissions where lead_id = '61000000-0000-0000-0000-000000000002'), 'pay') $$,
  '23514', null,
  'a commission cannot be paid before it is approved'
);
select lives_ok(
  $$ select public.decide_commission((select id from public.commissions where lead_id = '61000000-0000-0000-0000-000000000002'), 'approve', 'Looks right') $$,
  'finance can approve a commission'
);
select throws_ok(
  $$ select public.decide_commission((select id from public.commissions where lead_id = '61000000-0000-0000-0000-000000000002'), 'withdraw') $$,
  '23514', null,
  'withdrawing an approval needs a reason'
);
select lives_ok(
  $$ select public.decide_commission((select id from public.commissions where lead_id = '61000000-0000-0000-0000-000000000002'), 'withdraw', 'Wrong deal value') $$,
  'finance can withdraw an approval with a reason'
);
select isnt_empty(
  $$ select 1 from public.commission_events e join public.commissions c on c.id = e.commission_id
     where c.lead_id = '61000000-0000-0000-0000-000000000002' and e.event = 'approval_withdrawn' $$,
  'the withdrawn approval is in the history'
);
select lives_ok(
  $$ select public.decide_commission((select id from public.commissions where lead_id = '61000000-0000-0000-0000-000000000001'), 'approve') $$,
  'finance approves the first commission'
);
select results_eq(
  $$ select status::text, decided_by from public.commissions where lead_id = '61000000-0000-0000-0000-000000000001' $$,
  $$ values ('approved'::text, '00000000-0000-0000-0000-0000000003c1'::uuid) $$,
  'the approval records who approved it'
);
select throws_ok(
  $$ insert into public.commission_plans (name, rate_bps, agent_share_bps) values ('Sneaky', 100, 100) $$,
  '42501', null,
  'finance cannot create commission plans'
);

-- ---------------------------------------------------------------------------
-- Agent A: an approved deal is locked
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000003a1","role":"authenticated"}', true);

select throws_ok(
  $$ update public.leads set deal_value_cents = 100000000 where id = '61000000-0000-0000-0000-000000000001' $$,
  '23514', null,
  'the deal value cannot change once the commission is approved'
);
select throws_ok(
  $$ update public.leads set stage = 'offer' where id = '61000000-0000-0000-0000-000000000001' $$,
  '23514', null,
  'a lead cannot be reopened once the commission is approved'
);
select results_eq(
  $$ select status::text, deal_value_cents from public.commissions where lead_id = '61000000-0000-0000-0000-000000000001' $$,
  $$ values ('approved'::text, 300000000::bigint) $$,
  'the approved commission is untouched'
);

-- ---------------------------------------------------------------------------
-- Finance pays it
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000003c1","role":"authenticated"}', true);

select lives_ok(
  $$ select public.decide_commission((select id from public.commissions where lead_id = '61000000-0000-0000-0000-000000000001'), 'pay', null, '2027-02-15') $$,
  'finance can mark an approved commission as paid'
);
select results_eq(
  $$ select status::text, paid_on from public.commissions where lead_id = '61000000-0000-0000-0000-000000000001' $$,
  $$ values ('paid'::text, '2027-02-15'::date) $$,
  'the payment date is recorded'
);
select throws_ok(
  $$ select public.decide_commission((select id from public.commissions where lead_id = '61000000-0000-0000-0000-000000000001'), 'withdraw', 'Oops') $$,
  '23514', null,
  'a paid commission cannot be withdrawn'
);
select is(
  (select count(*) from public.commission_events e join public.commissions c on c.id = e.commission_id
    where c.lead_id = '61000000-0000-0000-0000-000000000001'),
  4::bigint,
  'the first commission has four history entries: created, recalculated, approved, paid'
);

-- ---------------------------------------------------------------------------
-- Manager: plans
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000003b1","role":"authenticated"}', true);

select lives_ok(
  $$ insert into public.commission_plans (name, rate_bps, agent_share_bps) values ('Senior', 500, 7000) $$,
  'a manager can create a commission plan'
);
select throws_ok(
  $$ insert into public.commission_plans (name, rate_bps, agent_share_bps, is_default) values ('Sneaky default', 500, 7000, true) $$,
  '42501', null,
  'a plan cannot be made the default by a plain insert'
);
select throws_ok(
  $$ insert into public.commission_plans (name, rate_bps, agent_share_bps) values ('Too much', 10001, 5000) $$,
  '23514', null,
  'a rate above 100% is refused'
);
select lives_ok(
  $$ delete from public.commission_plans where is_default $$,
  'trying to delete the default plan is allowed to run...'
);
select is(
  (select count(*) from public.commission_plans where name = 'Standard' and is_default),
  1::bigint,
  '...but the default plan is still there'
);
select lives_ok(
  $$ select public.make_default_commission_plan((select id from public.commission_plans where name = 'Senior')) $$,
  'a manager can change the default plan'
);
select results_eq(
  $$ select name from public.commission_plans where is_default $$,
  $$ values ('Senior'::text) $$,
  'there is still exactly one default, and it is the new one'
);
select lives_ok(
  $$ select public.make_default_commission_plan((select id from public.commission_plans where name = 'Standard')) $$,
  'and the default can be changed back'
);
select lives_ok(
  $$ insert into public.agent_commission_plans (agent_id, plan_id)
     values ('00000000-0000-0000-0000-0000000003a2', (select id from public.commission_plans where name = 'Senior')) $$,
  'a manager can put an agent on a plan'
);
select throws_ok(
  $$ insert into public.agent_commission_plans (agent_id, plan_id)
     values ('00000000-0000-0000-0000-0000000003c1', (select id from public.commission_plans where name = 'Senior')) $$,
  '23514', null,
  'only an agent can be put on a plan'
);
select lives_ok(
  $$ update public.commission_plans set rate_bps = 600 where name = 'Standard' $$,
  'a manager can change a plan'
);
select results_eq(
  $$ select commission_cents, plan_name from public.commissions where lead_id = '61000000-0000-0000-0000-000000000001' $$,
  $$ values (15000000::bigint, 'Standard'::text) $$,
  'changing a plan does not change commissions that were already worked out'
);

-- Agent B is now on the Senior plan, so a new deal for them uses it.
select lives_ok(
  $$ update public.leads set stage = 'closed_won', deal_value_cents = 100000000
     where id = '61000000-0000-0000-0000-000000000004' $$,
  'another deal is closed for agent B'
);
select results_eq(
  $$ select plan_name, commission_cents, agent_cents, agency_cents from public.commissions
     where lead_id = '61000000-0000-0000-0000-000000000004' $$,
  $$ values ('Senior'::text, 5000000::bigint, 3500000::bigint, 1500000::bigint) $$,
  'an agent on their own plan gets that plan''s split'
);
select lives_ok(
  $$ update public.leads set stage = 'closed_won', deal_value_cents = 50000000
     where id = '61000000-0000-0000-0000-000000000005' $$,
  'a deal is closed for agent A, who is on the default plan'
);
select results_eq(
  $$ select plan_name, commission_cents from public.commissions where lead_id = '61000000-0000-0000-0000-000000000005' $$,
  $$ values ('Standard'::text, 3000000::bigint) $$,
  'an agent with no plan of their own uses the default (now 6%)'
);

-- ---------------------------------------------------------------------------
-- Agent B: reopening and re-closing a lead
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000003a2","role":"authenticated"}', true);

select throws_ok(
  $$ insert into public.agent_commission_plans (agent_id, plan_id)
     values ('00000000-0000-0000-0000-0000000003a2', (select id from public.commission_plans limit 1)) $$,
  '42501', null,
  'an agent cannot choose their own plan'
);
select lives_ok(
  $$ update public.leads set stage = 'offer' where id = '61000000-0000-0000-0000-000000000002' $$,
  'a lead can be reopened while its commission is not approved'
);
select is(
  (select status::text from public.commissions where lead_id = '61000000-0000-0000-0000-000000000002'),
  'void',
  'reopening the lead voids its commission'
);
select lives_ok(
  $$ update public.leads set stage = 'closed_won', deal_value_cents = 100000000
     where id = '61000000-0000-0000-0000-000000000002' $$,
  'the lead is closed as won again'
);
select results_eq(
  $$ select status::text, plan_name, commission_cents from public.commissions
     where lead_id = '61000000-0000-0000-0000-000000000002' $$,
  $$ values ('pending'::text, 'Senior'::text, 5000000::bigint) $$,
  'the same commission comes back to pending, worked out again'
);
select isnt_empty(
  $$ select 1 from public.commission_events e join public.commissions c on c.id = e.commission_id
     where c.lead_id = '61000000-0000-0000-0000-000000000002' and e.event = 'voided' $$,
  'the voiding is in the history'
);

-- ---------------------------------------------------------------------------
-- Dashboard views follow the same access rules
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000003a1","role":"authenticated"}', true);

select is(
  (select lead_count from public.pipeline_summary where stage = 'closed_won'),
  2,
  'an agent''s pipeline counts only their own won leads'
);
select is_empty(
  $$ select 1 from public.commission_summary where agent_id <> '00000000-0000-0000-0000-0000000003a1' $$,
  'an agent''s commission summary has only their own rows'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000003b1","role":"authenticated"}', true);

select is(
  (select lead_count from public.pipeline_summary where stage = 'closed_won'),
  (select count(*)::integer from public.leads where stage = 'closed_won'),
  'a manager''s pipeline counts every won lead'
);
select is(
  (select sum(commission_cents) from public.commission_summary),
  (select sum(commission_cents) from public.commissions),
  'the commission summary adds up to the commissions'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000003c1","role":"authenticated"}', true);

select is_empty($$ select 1 from public.pipeline_summary $$, 'finance does not see the lead pipeline');
select is(
  (select sum(total_cents)::bigint from public.commission_summary where status = 'paid'),
  (select sum(total_cents)::bigint from public.commissions where status = 'paid'),
  'finance sees paid commissions in the summary, including VAT'
);
select is(
  (select total_cents from public.commissions where lead_id = '61000000-0000-0000-0000-000000000001'),
  17250000::bigint,
  'a paid R3 000 000 deal at 5% shows R150 000 plus 15% VAT, R172 500'
);

-- ---------------------------------------------------------------------------
-- Tenant and anonymous users
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000003d1","role":"authenticated"}', true);

select is_empty($$ select 1 from public.commissions $$, 'a tenant cannot see commissions');
select is_empty($$ select 1 from public.commission_plans $$, 'a tenant cannot see commission plans');
select is_empty($$ select 1 from public.commission_summary $$, 'a tenant gets nothing from the commission summary');

-- ---------------------------------------------------------------------------
-- Admin: audit trail and erasing a lead
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000003e1","role":"authenticated"}', true);

select isnt_empty(
  $$ select 1 from public.audit_log where table_name = 'commissions' and action = 'UPDATE' $$,
  'commission changes are in the audit log'
);
select isnt_empty(
  $$ select 1 from public.audit_log where table_name = 'commission_plans' and action = 'UPDATE' $$,
  'plan changes are in the audit log'
);
select lives_ok(
  $$ delete from public.leads where id = '61000000-0000-0000-0000-000000000005' $$,
  'an admin can erase a lead on request'
);
select results_eq(
  $$ select lead_id is null, lead_name, commission_cents from public.commissions where reference is not null and lead_name = 'Eve Erase' $$,
  $$ values (true, 'Eve Erase'::text, 3000000::bigint) $$,
  'the commission is kept as a financial record when its lead is erased'
);
select lives_ok(
  $$ select public.decide_commission((select id from public.commissions where lead_name = 'Eve Erase'), 'approve') $$,
  'an admin can also decide on commissions'
);

-- ---------------------------------------------------------------------------
-- Anonymous
-- ---------------------------------------------------------------------------
reset role;
set local role anon;
select throws_ok($$ select * from public.commissions $$, '42501', null, 'anonymous users cannot read commissions');
select throws_ok($$ select * from public.commission_plans $$, '42501', null, 'anonymous users cannot read plans');
select throws_ok($$ select * from public.pipeline_summary $$, '42501', null, 'anonymous users cannot read the pipeline');

select * from finish();
rollback;
