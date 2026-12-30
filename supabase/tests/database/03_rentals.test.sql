-- Rentals, applications, documents, leases and erasure tests (run with: npx supabase test db).
-- Each block runs as a real database role with a simulated login, so Row Level
-- Security is enforced exactly as it is for the app.

begin;
select plan(89);

-- ---------------------------------------------------------------------------
-- Fixtures (created as the superuser)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000002a1', 'r.agent.a@test.local', '{"full_name":"R Agent A"}'),
  ('00000000-0000-0000-0000-0000000002a2', 'r.agent.b@test.local', '{"full_name":"R Agent B"}'),
  ('00000000-0000-0000-0000-0000000002b1', 'r.manager@test.local', '{"full_name":"R Manager"}'),
  ('00000000-0000-0000-0000-0000000002c1', 'r.finance@test.local', '{"full_name":"R Finance"}'),
  ('00000000-0000-0000-0000-0000000002d1', 'r.tenant1@test.local', '{"full_name":"Tia Tenant"}'),
  ('00000000-0000-0000-0000-0000000002d2', 'r.tenant2@test.local', '{"full_name":"Tom Tenant"}'),
  ('00000000-0000-0000-0000-0000000002e1', 'r.admin@test.local',   '{"full_name":"R Admin"}');

update public.profiles set role = 'agent'   where id in ('00000000-0000-0000-0000-0000000002a1', '00000000-0000-0000-0000-0000000002a2');
update public.profiles set role = 'manager' where id = '00000000-0000-0000-0000-0000000002b1';
update public.profiles set role = 'finance' where id = '00000000-0000-0000-0000-0000000002c1';
update public.profiles set role = 'admin'   where id = '00000000-0000-0000-0000-0000000002e1';

-- Listings:
--   R1 agent A rental available     R2 agent B rental available
--   RD agent A rental draft         RS agent A sale available
insert into public.listings
  (id, title, listing_type, property_type, status, price_cents, suburb, city, owner_name, agent_id, created_by)
values
  ('50000000-0000-0000-0000-000000000001', 'R1', 'rent', 'apartment', 'available', 1200000, 'Rentville', 'Cape Town', 'Secret Owner', '00000000-0000-0000-0000-0000000002a1', '00000000-0000-0000-0000-0000000002a1'),
  ('50000000-0000-0000-0000-000000000002', 'R2', 'rent', 'house',     'available', 1800000, 'Rentville', 'Cape Town', 'Secret Owner', '00000000-0000-0000-0000-0000000002a2', '00000000-0000-0000-0000-0000000002a2'),
  ('50000000-0000-0000-0000-0000000000d1', 'RD', 'rent', 'house',     'draft',     1000000, 'Rentville', 'Cape Town', 'Secret Owner', '00000000-0000-0000-0000-0000000002a1', '00000000-0000-0000-0000-0000000002a1'),
  ('50000000-0000-0000-0000-0000000000e1', 'RS', 'sale', 'house',     'available', 150000000, 'Rentville', 'Cape Town', 'Secret Owner', '00000000-0000-0000-0000-0000000002a1', '00000000-0000-0000-0000-0000000002a1');

insert into public.listing_photos (listing_id, storage_path) values
  ('50000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001/open.jpg'),
  ('50000000-0000-0000-0000-0000000000d1', '50000000-0000-0000-0000-0000000000d1/draft.jpg');
insert into storage.objects (bucket_id, name) values
  ('listing-photos', '50000000-0000-0000-0000-000000000001/open.jpg'),
  ('listing-photos', '50000000-0000-0000-0000-0000000000d1/draft.jpg');

-- Supabase refuses plain SQL deletes on storage tables unless this is set (the app
-- uses the Storage API). Row Level Security still applies to every delete below.
select set_config('storage.allow_delete_query', 'true', true);

-- ---------------------------------------------------------------------------
-- Tenant 1: browsing
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002d1","role":"authenticated"}', true);

select is(
  (select count(*) from public.available_rentals where id::text like '50000000-%'),
  2::bigint,
  'a tenant sees the two available rentals (not the draft, not the sale)'
);
select throws_ok(
  $$ select owner_name from public.available_rentals $$,
  '42703', null,
  'the tenant view has no owner details'
);
select is_empty(
  $$ select 1 from public.listings $$,
  'a tenant cannot read the listings table directly'
);
select is(
  (select count(*) from public.listing_photos where listing_id::text like '50000000-%'),
  1::bigint,
  'a tenant sees the photo of an available rental but not of a draft'
);
select isnt_empty(
  $$ select 1 from storage.objects where bucket_id = 'listing-photos' and name = '50000000-0000-0000-0000-000000000001/open.jpg' $$,
  'a tenant can read the photo file of an available rental'
);
select is_empty(
  $$ select 1 from storage.objects where bucket_id = 'listing-photos' and name = '50000000-0000-0000-0000-0000000000d1/draft.jpg' $$,
  'a tenant cannot read the photo file of a draft'
);

-- ---------------------------------------------------------------------------
-- Tenant 1: starting an application
-- ---------------------------------------------------------------------------
select lives_ok(
  $$ insert into public.rental_applications (id, applicant_id, listing_id, full_name, phone, status, decision_note)
     values ('60000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000002d1',
             '50000000-0000-0000-0000-000000000001', 'Tia Tenant', '082 000 0001', 'approved', 'sneaky')
     returning id $$,
  'a tenant can start an application for an available rental (and read it back in the same statement)'
);
select is(
  (select status::text || '/' || coalesce(decision_note, 'none') from public.rental_applications where id = '60000000-0000-0000-0000-000000000001'),
  'draft/none',
  'a new application is always a draft with no decision, whatever was sent'
);
select is(
  (select listing_title || '/' || monthly_rent_cents::text from public.rental_applications where id = '60000000-0000-0000-0000-000000000001'),
  'R1/1200000',
  'the listing title and rent are copied onto the application'
);
select throws_ok(
  $$ insert into public.rental_applications (applicant_id, listing_id, full_name)
     values ('00000000-0000-0000-0000-0000000002d1', '50000000-0000-0000-0000-0000000000e1', 'Tia Tenant') $$,
  '23514', null,
  'a tenant cannot apply for a property that is for sale'
);
select throws_ok(
  $$ insert into public.rental_applications (applicant_id, listing_id, full_name)
     values ('00000000-0000-0000-0000-0000000002d1', '50000000-0000-0000-0000-0000000000d1', 'Tia Tenant') $$,
  '23514', null,
  'a tenant cannot apply for a draft rental'
);
select throws_ok(
  $$ insert into public.rental_applications (applicant_id, listing_id, full_name)
     values ('00000000-0000-0000-0000-0000000002d2', '50000000-0000-0000-0000-000000000002', 'Someone else') $$,
  '42501', null,
  'a tenant cannot start an application in someone else''s name'
);
select throws_ok(
  $$ insert into public.rental_applications (applicant_id, listing_id, full_name)
     values ('00000000-0000-0000-0000-0000000002d1', '50000000-0000-0000-0000-000000000001', 'Tia Tenant') $$,
  '23505', null,
  'only one live application per person per rental'
);

-- Documents and files while it is a draft
select lives_ok(
  $$ insert into public.application_documents (id, application_id, doc_type, file_name, storage_path, content_type, size_bytes)
     values ('70000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', 'id_document',
             'tia-id.pdf', '60000000-0000-0000-0000-000000000001/id.pdf', 'application/pdf', 1000) $$,
  'the applicant can add a document to their draft'
);
select lives_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('application-documents', '60000000-0000-0000-0000-000000000001/id.pdf') $$,
  'the applicant can upload a file into their own draft''s folder'
);
select throws_ok(
  $$ update public.rental_applications set status = 'submitted', consent_at = now()
     where id = '60000000-0000-0000-0000-000000000001' $$,
  '23514', null,
  'an application cannot be submitted without proof of income'
);
select lives_ok(
  $$ insert into public.application_documents (id, application_id, doc_type, file_name, storage_path, content_type, size_bytes)
     values ('70000000-0000-0000-0000-000000000002', '60000000-0000-0000-0000-000000000001', 'proof_of_income',
             'payslip.pdf', '60000000-0000-0000-0000-000000000001/pay.pdf', 'application/pdf', 1000) $$,
  'the applicant can add proof of income'
);
select throws_ok(
  $$ update public.rental_applications set status = 'submitted'
     where id = '60000000-0000-0000-0000-000000000001' $$,
  '23514', null,
  'an application cannot be submitted without consent'
);
select throws_ok(
  $$ update public.rental_applications set status = 'approved'
     where id = '60000000-0000-0000-0000-000000000001' $$,
  '23514', null,
  'an applicant cannot approve their own application'
);
select lives_ok(
  $$ update public.rental_applications set employer = 'Acme', monthly_income_cents = 3000000
     where id = '60000000-0000-0000-0000-000000000001' $$,
  'the applicant can edit their details while it is a draft'
);

-- ---------------------------------------------------------------------------
-- Tenant 2 cannot reach tenant 1's draft
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002d2","role":"authenticated"}', true);

select is_empty(
  $$ select 1 from public.rental_applications $$,
  'another tenant cannot see someone else''s application'
);
select is_empty(
  $$ select 1 from public.application_documents $$,
  'another tenant cannot see someone else''s documents'
);
select throws_ok(
  $$ insert into public.application_documents (application_id, doc_type, file_name, storage_path, content_type, size_bytes)
     values ('60000000-0000-0000-0000-000000000001', 'other', 'x.pdf', '60000000-0000-0000-0000-000000000001/x.pdf', 'application/pdf', 10) $$,
  '42501', null,
  'another tenant cannot add a document to it'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('application-documents', '60000000-0000-0000-0000-000000000001/x.pdf') $$,
  '42501', null,
  'another tenant cannot upload a file into its folder'
);
select is_empty(
  $$ select 1 from storage.objects where bucket_id = 'application-documents' $$,
  'another tenant cannot read the file'
);
select is_empty(
  $$ update public.rental_applications set message = 'hacked' where id = '60000000-0000-0000-0000-000000000001' returning 1 $$,
  'another tenant cannot change it'
);

-- ---------------------------------------------------------------------------
-- Staff cannot see a draft
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002a1","role":"authenticated"}', true);
select is_empty(
  $$ select 1 from public.rental_applications $$,
  'an agent cannot see an application that is still a draft'
);
select throws_ok(
  $$ insert into public.rental_applications (applicant_id, listing_id, full_name)
     values ('00000000-0000-0000-0000-0000000002a1', '50000000-0000-0000-0000-000000000002', 'Agent') $$,
  '42501', null,
  'an agent cannot create an application'
);

-- ---------------------------------------------------------------------------
-- Tenant 1 submits
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002d1","role":"authenticated"}', true);
select lives_ok(
  $$ update public.rental_applications set status = 'submitted', consent_at = now()
     where id = '60000000-0000-0000-0000-000000000001' $$,
  'with consent, ID and proof of income, the application can be submitted'
);
select isnt(
  (select submitted_at from public.rental_applications where id = '60000000-0000-0000-0000-000000000001'),
  null,
  'the submission time is recorded'
);
select throws_ok(
  $$ update public.rental_applications set full_name = 'Changed' where id = '60000000-0000-0000-0000-000000000001' $$,
  '23514', null,
  'a submitted application can no longer be edited'
);
select throws_ok(
  $$ insert into public.application_documents (application_id, doc_type, file_name, storage_path, content_type, size_bytes)
     values ('60000000-0000-0000-0000-000000000001', 'other', 'late.pdf', '60000000-0000-0000-0000-000000000001/late.pdf', 'application/pdf', 10) $$,
  '42501', null,
  'documents cannot be added after submitting'
);
select is_empty(
  $$ delete from public.application_documents where id = '70000000-0000-0000-0000-000000000001' returning 1 $$,
  'documents cannot be removed after submitting'
);
select isnt_empty(
  $$ select 1 from storage.objects where bucket_id = 'application-documents' and name = '60000000-0000-0000-0000-000000000001/id.pdf' $$,
  'the applicant can still read their own file'
);

-- ---------------------------------------------------------------------------
-- Who can see the submitted application
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002a1","role":"authenticated"}', true);
select isnt_empty(
  $$ select 1 from public.rental_applications where id = '60000000-0000-0000-0000-000000000001' $$,
  'the listing''s agent can see a submitted application'
);
select is(
  (select count(*) from public.application_documents where application_id = '60000000-0000-0000-0000-000000000001'),
  2::bigint,
  'and its documents'
);
select isnt_empty(
  $$ select 1 from storage.objects where bucket_id = 'application-documents' and name = '60000000-0000-0000-0000-000000000001/id.pdf' $$,
  'and the files'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002a2","role":"authenticated"}', true);
select is_empty(
  $$ select 1 from public.rental_applications $$,
  'another agent cannot see it'
);
select is_empty(
  $$ select 1 from storage.objects where bucket_id = 'application-documents' $$,
  'or its files'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002c1","role":"authenticated"}', true);
select is_empty(
  $$ select 1 from public.rental_applications $$,
  'finance cannot see applications'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002b1","role":"authenticated"}', true);
select isnt_empty(
  $$ select 1 from public.rental_applications where id = '60000000-0000-0000-0000-000000000001' $$,
  'a manager can see it'
);

-- ---------------------------------------------------------------------------
-- Review by the listing's agent
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002a2","role":"authenticated"}', true);
select is_empty(
  $$ update public.rental_applications set status = 'in_review' where id = '60000000-0000-0000-0000-000000000001' returning 1 $$,
  'another agent cannot review it'
);
select throws_ok(
  $$ select public.record_document_view('70000000-0000-0000-0000-000000000001') $$,
  '42501', null,
  'another agent cannot open its documents'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002a1","role":"authenticated"}', true);
select lives_ok(
  $$ update public.rental_applications set status = 'in_review' where id = '60000000-0000-0000-0000-000000000001' $$,
  'the listing''s agent can start a review'
);
select is(
  (select reviewed_by::text from public.rental_applications where id = '60000000-0000-0000-0000-000000000001'),
  '00000000-0000-0000-0000-0000000002a1',
  'who reviewed it is recorded'
);
select throws_ok(
  $$ update public.rental_applications set status = 'submitted' where id = '60000000-0000-0000-0000-000000000001' $$,
  '23514', null,
  'a review cannot be sent back to submitted'
);
select throws_ok(
  $$ update public.rental_applications set phone = '000' where id = '60000000-0000-0000-0000-000000000001' $$,
  '42501', null,
  'a reviewer cannot change the applicant''s details'
);
select lives_ok(
  $$ select public.record_document_view('70000000-0000-0000-0000-000000000001') $$,
  'the agent can open a document'
);
select lives_ok(
  $$ update public.rental_applications set status = 'approved', decision_note = 'Good references'
     where id = '60000000-0000-0000-0000-000000000001' $$,
  'the agent can approve'
);

-- Leases ------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002a2","role":"authenticated"}', true);
select throws_ok(
  $$ select public.create_lease_from_application('60000000-0000-0000-0000-000000000001',
       (date_trunc('month', current_date) - interval '2 months')::date,
       (date_trunc('month', current_date) + interval '10 months' - interval '1 day')::date,
       1200000, 1200000, 1::smallint) $$,
  '42501', null,
  'another agent cannot create the lease'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002a1","role":"authenticated"}', true);
select lives_ok(
  $$ select public.create_lease_from_application('60000000-0000-0000-0000-000000000001',
       (date_trunc('month', current_date) - interval '2 months')::date,
       (date_trunc('month', current_date) + interval '10 months' - interval '1 day')::date,
       1200000, 1200000, 1::smallint) $$,
  'the agent can create a lease from the approved application'
);
select is(
  (select count(*) from public.rent_charges c join public.leases l on l.id = c.lease_id
    where l.application_id = '60000000-0000-0000-0000-000000000001'),
  12::bigint,
  'a twelve-month lease gets twelve monthly rent charges'
);
select is(
  (select status::text from public.listings where id = '50000000-0000-0000-0000-000000000001'),
  'let',
  'the rental is marked as let'
);
select throws_ok(
  $$ select public.create_lease_from_application('60000000-0000-0000-0000-000000000001',
       current_date, (current_date + interval '6 months')::date, 1200000, 0, 1::smallint) $$,
  '23514', null,
  'an application cannot become a second lease'
);

-- Who sees the lease
select isnt_empty($$ select 1 from public.leases $$, 'the agent sees the lease');

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002a2","role":"authenticated"}', true);
select is_empty($$ select 1 from public.leases $$, 'another agent does not see the lease');
select is_empty($$ select 1 from public.rent_charges $$, 'or its rent charges');

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002d1","role":"authenticated"}', true);
select is(
  (select count(*) from public.rent_charges),
  12::bigint,
  'the tenant sees their own rent schedule'
);
select is_empty(
  $$ update public.rent_charges set amount_paid_cents = 1200000, paid_on = current_date returning 1 $$,
  'a tenant cannot mark their own rent as paid'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002d2","role":"authenticated"}', true);
select is_empty($$ select 1 from public.leases $$, 'another tenant sees no leases');

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002c1","role":"authenticated"}', true);
-- (Limited to this file's lease: the demo seed has a lease of its own.)
select is(
  (select count(*) from public.rent_charges c join public.leases l on l.id = c.lease_id
    where l.application_id = '60000000-0000-0000-0000-000000000001'),
  12::bigint,
  'finance can see rent'
);
select is_empty(
  $$ update public.rent_charges set amount_paid_cents = 1 returning 1 $$,
  'finance cannot change rent records'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002a1","role":"authenticated"}', true);
select lives_ok(
  $$ update public.rent_charges set amount_paid_cents = 1200000, paid_on = current_date
     where period = (date_trunc('month', current_date) - interval '2 months')::date $$,
  'the agent can record a payment'
);
select throws_ok(
  $$ update public.leases set end_date = end_date + 400 $$,
  '42501', null,
  'the end date cannot be edited directly (only through renewal)'
);
select throws_ok(
  $$ select public.renew_lease((select id from public.leases limit 1), current_date) $$,
  '23514', null,
  'a renewal must move the end date forward'
);
select lives_ok(
  $$ select public.renew_lease((select id from public.leases limit 1),
       (date_trunc('month', current_date) + interval '16 months' - interval '1 day')::date, 1300000) $$,
  'the agent can renew a lease with a new rent'
);
select is(
  (select count(*) from public.rent_charges),
  18::bigint,
  'six more months of rent charges are added'
);
select is(
  (select amount_due_cents from public.rent_charges order by period desc limit 1),
  1300000::bigint,
  'the new months use the new rent'
);
select is(
  (select amount_due_cents from public.rent_charges order by period asc limit 1),
  1200000::bigint,
  'the old months keep the old rent'
);
select lives_ok(
  $$ update public.leases set status = 'ended' $$,
  'the agent can end a lease'
);
select is_empty(
  $$ select 1 from public.rent_charges where due_date > current_date and amount_paid_cents = 0 $$,
  'ending a lease removes the rent that has not fallen due'
);
select isnt_empty(
  $$ select 1 from public.rent_charges $$,
  'but keeps the history'
);

-- ---------------------------------------------------------------------------
-- Document access log
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002d1","role":"authenticated"}', true);
select lives_ok(
  $$ select public.record_document_view('70000000-0000-0000-0000-000000000001') $$,
  'the applicant can open their own document'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002e1","role":"authenticated"}', true);
select is(
  (select count(*) from public.audit_log where action = 'VIEW' and record_id = '70000000-0000-0000-0000-000000000001'),
  1::bigint,
  'the audit log shows the agent opened the document, and does not log the applicant opening their own'
);
select is(
  (select count(*) from public.audit_log
    where table_name = 'rental_applications' and record_id = '60000000-0000-0000-0000-000000000001'
      and (new_data::text like '%Tia Tenant%' or new_data::text like '%082 000 0001%' or new_data::text like '%Acme%')),
  0::bigint,
  'the audit log of an application holds no personal details'
);
select isnt_empty(
  $$ select 1 from public.audit_log where table_name = 'rental_applications'
       and record_id = '60000000-0000-0000-0000-000000000001' and new_data ->> 'status' = 'approved' $$,
  'but it does record the status changes'
);

-- ---------------------------------------------------------------------------
-- Deletion on request
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002d1","role":"authenticated"}', true);
select lives_ok(
  $$ update public.rental_applications set erasure_requested_at = now() where id = '60000000-0000-0000-0000-000000000001' $$,
  'the applicant can ask for their application to be deleted'
);
select isnt(
  (select erasure_requested_at from public.rental_applications where id = '60000000-0000-0000-0000-000000000001'),
  null,
  'and the request is recorded'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002a1","role":"authenticated"}', true);
select throws_ok(
  $$ select public.erase_application('60000000-0000-0000-0000-000000000001') $$,
  '42501', null,
  'an agent cannot erase an application'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000002e1","role":"authenticated"}', true);
select isnt_empty(
  $$ delete from storage.objects where bucket_id = 'application-documents' and name = '60000000-0000-0000-0000-000000000001/id.pdf' returning 1 $$,
  'an admin can remove the stored file'
);
select lives_ok(
  $$ select public.erase_application('60000000-0000-0000-0000-000000000001') $$,
  'an admin can erase the application'
);
select is(
  (select status::text || '/' || full_name || '/' || phone || '/' || coalesce(employer, 'none')
     from public.rental_applications where id = '60000000-0000-0000-0000-000000000001'),
  'erased/Erased applicant//none',
  'the personal details are gone'
);
select is(
  (select count(*) from public.application_documents where application_id = '60000000-0000-0000-0000-000000000001'),
  0::bigint,
  'and so are the document records'
);
select isnt_empty(
  $$ select 1 from public.audit_log where action = 'ERASE' and record_id = '60000000-0000-0000-0000-000000000001' $$,
  'the erasure is written to the audit log'
);
select throws_ok(
  $$ update public.rental_applications set decision_note = 'late' where id = '60000000-0000-0000-0000-000000000001' $$,
  '23514', null,
  'an erased application cannot be changed'
);
select is(
  (select tenant_name from public.leases where application_id = '60000000-0000-0000-0000-000000000001'),
  'Tia Tenant',
  'the lease record is kept'
);

-- ---------------------------------------------------------------------------
-- Anonymous
-- ---------------------------------------------------------------------------
reset role;
set local role anon;
select throws_ok($$ select * from public.rental_applications $$, '42501', null, 'anonymous users cannot read applications');
select throws_ok($$ select * from public.available_rentals $$, '42501', null, 'anonymous users cannot browse rentals');
select throws_ok($$ select * from public.leases $$, '42501', null, 'anonymous users cannot read leases');

select * from finish();
rollback;
