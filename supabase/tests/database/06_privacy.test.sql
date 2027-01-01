-- Privacy tests (run with: npx supabase test db).
-- Checks that the audit log keeps no personal details, and that only an admin can erase a
-- lead or a prospect, and that erasing leaves no trace of the person in the log.

begin;
select plan(16);

-- ---------------------------------------------------------------------------
-- Fixtures (created as the superuser)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000006a1', 'p.agent@test.local',   '{"full_name":"P Agent"}'),
  ('00000000-0000-0000-0000-0000000006b1', 'p.manager@test.local', '{"full_name":"P Manager"}'),
  ('00000000-0000-0000-0000-0000000006e1', 'p.admin@test.local',   '{"full_name":"P Admin"}');

update public.profiles set role = 'agent'   where id = '00000000-0000-0000-0000-0000000006a1';
update public.profiles set role = 'manager' where id = '00000000-0000-0000-0000-0000000006b1';
update public.profiles set role = 'admin'   where id = '00000000-0000-0000-0000-0000000006e1';

insert into public.leads (id, full_name, email, phone, interest, stage, assigned_agent_id, consent_note)
values ('61000000-0000-0000-0000-000000000001', 'Erase Me', 'erase.me@x.test', '0821110099', 'buy', 'offer',
        '00000000-0000-0000-0000-0000000006a1', 'Verbal at a viewing');

insert into public.prospects (id, full_name, email, phone)
values ('62000000-0000-0000-0000-000000000001', 'Erase Prospect', 'erase.prospect@x.test', '0821110098');

-- Close the lead so it has a commission, which must survive the erasure.
update public.leads set stage = 'closed_won', deal_value_cents = 100000000
where id = '61000000-0000-0000-0000-000000000001';

-- ---------------------------------------------------------------------------
-- The audit log holds no personal details
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from public.audit_log
   where table_name = 'leads' and record_id = '61000000-0000-0000-0000-000000000001'
     and (coalesce(old_data, '{}') ?| array['full_name', 'email', 'phone', 'consent_note']
          or coalesce(new_data, '{}') ?| array['full_name', 'email', 'phone', 'consent_note'])),
  0, 'lead entries in the audit log have no name, email, phone or consent note'
);
select ok(
  exists (select 1 from public.audit_log
          where table_name = 'leads' and record_id = '61000000-0000-0000-0000-000000000001'
            and new_data ->> 'stage' = 'closed_won'),
  'lead entries still record what changed (the stage)'
);
select is(
  (select count(*)::int from public.audit_log
   where table_name = 'prospects' and record_id = '62000000-0000-0000-0000-000000000001'
     and coalesce(new_data, '{}') ?| array['full_name', 'email', 'phone']),
  0, 'prospect entries in the audit log have no name, email or phone'
);
select is(
  (select count(*)::int from public.audit_log
   where table_name = 'profiles' and record_id = '00000000-0000-0000-0000-0000000006a1'
     and coalesce(new_data, '{}') ?| array['email', 'full_name']),
  0, 'profile entries in the audit log have no email or name'
);

-- ---------------------------------------------------------------------------
-- Only an admin can erase
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000006a1","role":"authenticated"}', true);
select throws_ok($$ select public.erase_lead('61000000-0000-0000-0000-000000000001') $$, '42501', null,
  'an agent cannot erase a lead');
select throws_ok($$ select public.erase_prospect('62000000-0000-0000-0000-000000000001') $$, '42501', null,
  'an agent cannot erase a prospect');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000006b1","role":"authenticated"}', true);
select throws_ok($$ select public.erase_lead('61000000-0000-0000-0000-000000000001') $$, '42501', null,
  'a manager cannot erase a lead');
select throws_ok($$ select public.erase_prospect('62000000-0000-0000-0000-000000000001') $$, '42501', null,
  'a manager cannot erase a prospect');

-- ---------------------------------------------------------------------------
-- An admin erases
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000006e1","role":"authenticated"}', true);
select lives_ok($$ select public.erase_lead('61000000-0000-0000-0000-000000000001') $$,
  'an admin can erase a lead');
select lives_ok($$ select public.erase_prospect('62000000-0000-0000-0000-000000000001') $$,
  'an admin can erase a prospect');
select throws_ok($$ select public.erase_lead('61000000-0000-0000-0000-000000000001') $$, 'P0002', null,
  'erasing a lead that is already gone is refused');

reset role;

select is((select count(*)::int from public.leads where id = '61000000-0000-0000-0000-000000000001'),
  0, 'the lead is gone');
select is((select count(*)::int from public.prospects where id = '62000000-0000-0000-0000-000000000001'),
  0, 'the prospect is gone');
select is(
  (select count(*)::int from public.commissions where lead_name = 'Erase Me' and lead_id is null),
  1, 'the commission stays as a financial record, no longer linked to the lead'
);
select is(
  (select count(*)::int from public.audit_log
   where action = 'ERASE' and ((table_name = 'leads' and record_id = '61000000-0000-0000-0000-000000000001')
                            or (table_name = 'prospects' and record_id = '62000000-0000-0000-0000-000000000001'))),
  2, 'both erasures are written to the audit log'
);
select is(
  (select count(*)::int from public.audit_log
   where (coalesce(old_data::text, '') || coalesce(new_data::text, '')) ~* '(Erase Me|Erase Prospect|erase\.me@|erase\.prospect@|0821110099|0821110098)'),
  0, 'nothing in the audit log mentions the erased people'
);

select * from finish();
rollback;
