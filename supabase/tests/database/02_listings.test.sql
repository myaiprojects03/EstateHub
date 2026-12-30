-- Listings, photos, storage and buyer-matching tests (run with: npx supabase test db).
-- Each block runs as a real database role with a simulated login, so Row Level
-- Security is enforced exactly as it is for the app.

begin;
select plan(45);

-- ---------------------------------------------------------------------------
-- Fixtures (created as the superuser)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000001a1', 'l.agent.a@test.local',  '{"full_name":"L Agent A"}'),
  ('00000000-0000-0000-0000-0000000001a2', 'l.agent.b@test.local',  '{"full_name":"L Agent B"}'),
  ('00000000-0000-0000-0000-0000000001b1', 'l.manager@test.local',  '{"full_name":"L Manager"}'),
  ('00000000-0000-0000-0000-0000000001c1', 'l.finance@test.local',  '{"full_name":"L Finance"}'),
  ('00000000-0000-0000-0000-0000000001d1', 'l.tenant@test.local',   '{"full_name":"L Tenant"}'),
  ('00000000-0000-0000-0000-0000000001e1', 'l.admin@test.local',    '{"full_name":"L Admin"}'),
  ('00000000-0000-0000-0000-0000000001f1', 'l.inactive@test.local', '{"full_name":"L Inactive Agent"}');

update public.profiles set role = 'agent'   where id in ('00000000-0000-0000-0000-0000000001a1', '00000000-0000-0000-0000-0000000001a2', '00000000-0000-0000-0000-0000000001f1');
update public.profiles set role = 'manager' where id = '00000000-0000-0000-0000-0000000001b1';
update public.profiles set role = 'finance' where id = '00000000-0000-0000-0000-0000000001c1';
update public.profiles set role = 'admin'   where id = '00000000-0000-0000-0000-0000000001e1';
update public.profiles set is_active = false where id = '00000000-0000-0000-0000-0000000001f1';

-- Listings (ids end in the number used in the test names):
--   L1 A available sale  R2 000 000 Sandton       L2 A draft     sale R1 500 000 Sandton
--   L3 B available sale  R1 800 000 Cape Town     L4 B draft     sale R1 500 000 Sandton
--   L5 B available rent  R15 000   Claremont      L6 B available sale R5 000 000 Sandton
--   L7 A available sale  R2 100 000 Pretoria (used for the photo-limit test)
insert into public.listings
  (id, title, listing_type, property_type, status, price_cents, suburb, city, agent_id, created_by)
values
  ('30000000-0000-0000-0000-000000000001', 'L1', 'sale', 'house',     'available', 200000000, 'Sandton',   'Johannesburg', '00000000-0000-0000-0000-0000000001a1', '00000000-0000-0000-0000-0000000001a1'),
  ('30000000-0000-0000-0000-000000000002', 'L2', 'sale', 'house',     'draft',     150000000, 'Sandton',   'Johannesburg', '00000000-0000-0000-0000-0000000001a1', '00000000-0000-0000-0000-0000000001a1'),
  ('30000000-0000-0000-0000-000000000003', 'L3', 'sale', 'apartment', 'available', 180000000, 'Gardens',    'Cape Town',    '00000000-0000-0000-0000-0000000001a2', '00000000-0000-0000-0000-0000000001a2'),
  ('30000000-0000-0000-0000-000000000004', 'L4', 'sale', 'house',     'draft',     150000000, 'Sandton',   'Johannesburg', '00000000-0000-0000-0000-0000000001a2', '00000000-0000-0000-0000-0000000001a2'),
  ('30000000-0000-0000-0000-000000000005', 'L5', 'rent', 'apartment', 'available', 1500000,   'Claremont',  'Cape Town',    '00000000-0000-0000-0000-0000000001a2', '00000000-0000-0000-0000-0000000001a2'),
  ('30000000-0000-0000-0000-000000000006', 'L6', 'sale', 'house',     'available', 500000000, 'Sandton',   'Johannesburg', '00000000-0000-0000-0000-0000000001a2', '00000000-0000-0000-0000-0000000001a2'),
  ('30000000-0000-0000-0000-000000000007', 'L7', 'sale', 'townhouse', 'available', 210000000, 'Waterkloof', 'Pretoria',     '00000000-0000-0000-0000-0000000001a1', '00000000-0000-0000-0000-0000000001a1');

-- Leads. Areas are lower case on purpose: matching ignores case.
insert into public.leads
  (id, full_name, email, interest, budget_min_cents, budget_max_cents, preferred_areas, stage, assigned_agent_id, created_by)
values
  ('40000000-0000-0000-0000-0000000000a1', 'A buyer',        'a1@x.test', 'buy',  180000000, 250000000, '{sandton}',   'enquiry',    '00000000-0000-0000-0000-0000000001a1', '00000000-0000-0000-0000-0000000001a1'),
  ('40000000-0000-0000-0000-0000000000a2', 'A renter',       'a2@x.test', 'rent', 1200000,   1800000,   '{claremont}', 'enquiry',    '00000000-0000-0000-0000-0000000001a1', '00000000-0000-0000-0000-0000000001a1'),
  ('40000000-0000-0000-0000-0000000000a3', 'A rich buyer',   'a3@x.test', 'buy',  300000000, 400000000, '{sandton}',   'enquiry',    '00000000-0000-0000-0000-0000000001a1', '00000000-0000-0000-0000-0000000001a1'),
  ('40000000-0000-0000-0000-0000000000a4', 'A closed buyer', 'a4@x.test', 'buy',  180000000, 250000000, '{sandton}',   'closed_lost','00000000-0000-0000-0000-0000000001a1', '00000000-0000-0000-0000-0000000001a1'),
  ('40000000-0000-0000-0000-0000000000b1', 'B buyer',        'b1@x.test', 'buy',  null,      null,      '{sandton}',   'enquiry',    '00000000-0000-0000-0000-0000000001a2', '00000000-0000-0000-0000-0000000001a2');

-- Photos and files placed by the superuser, to test who can see them.
insert into public.listing_photos (listing_id, storage_path) values
  ('30000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000003/seed.jpg'),
  ('30000000-0000-0000-0000-000000000004', '30000000-0000-0000-0000-000000000004/seed.jpg');

insert into storage.objects (bucket_id, name) values
  ('listing-photos', '30000000-0000-0000-0000-000000000003/seed.jpg'),
  ('listing-photos', '30000000-0000-0000-0000-000000000004/seed.jpg'),
  -- A file whose listing no longer exists (left behind by a deleted listing)
  ('listing-photos', '30000000-0000-0000-0000-0000000000ee/orphan.jpg');

-- Supabase refuses plain SQL deletes on storage tables unless this is set (the app
-- uses the Storage API). Row Level Security still applies to every delete below.
select set_config('storage.allow_delete_query', 'true', true);

-- A listing can hold at most 20 photos.
select lives_ok(
  $$ insert into public.listing_photos (listing_id, storage_path)
     select '30000000-0000-0000-0000-000000000007', '30000000-0000-0000-0000-000000000007/p' || g || '.jpg'
     from generate_series(1, 20) g $$,
  'a listing can have 20 photos'
);
select throws_ok(
  $$ insert into public.listing_photos (listing_id, storage_path)
     values ('30000000-0000-0000-0000-000000000007', '30000000-0000-0000-0000-000000000007/p21.jpg') $$,
  '23514', null,
  'a 21st photo is refused'
);

-- ---------------------------------------------------------------------------
-- Agent A
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000001a1","role":"authenticated"}', true);

select is(
  (select count(*) from public.listings where id::text like '30000000-%'),
  6::bigint,
  'agent sees available listings plus their own drafts (6 of the 7 fixtures)'
);
select is_empty(
  $$ select 1 from public.listings where id = '30000000-0000-0000-0000-000000000004' $$,
  'agent cannot see another agent''s draft'
);
select isnt_empty(
  $$ select 1 from public.listings where id = '30000000-0000-0000-0000-000000000003' $$,
  'agent can see another agent''s available listing'
);
select is_empty(
  $$ update public.listings set description = 'hacked' where id = '30000000-0000-0000-0000-000000000003' returning 1 $$,
  'agent cannot edit another agent''s listing'
);
select throws_ok(
  $$ update public.listings set agent_id = '00000000-0000-0000-0000-0000000001a2'
     where id = '30000000-0000-0000-0000-000000000001' $$,
  '42501', null,
  'agent cannot hand their listing to another agent'
);
select throws_ok(
  $$ insert into public.listings (title, listing_type, property_type, price_cents, suburb, city, agent_id, created_by)
     values ('For B', 'sale', 'house', 100000000, 'X', 'Y', '00000000-0000-0000-0000-0000000001a2', '00000000-0000-0000-0000-0000000001a1') $$,
  '42501', null,
  'agent cannot create a listing for another agent'
);
select lives_ok(
  $$ insert into public.listings (title, listing_type, property_type, price_cents, suburb, city, agent_id, created_by)
     values ('Mine', 'sale', 'house', 100000000, 'X', 'Y', '00000000-0000-0000-0000-0000000001a1', '00000000-0000-0000-0000-0000000001a1') $$,
  'agent can create their own listing'
);
select is_empty(
  $$ delete from public.listings where id = '30000000-0000-0000-0000-000000000001' returning 1 $$,
  'agent cannot delete listings'
);
select throws_ok(
  $$ update public.listings set status = 'let' where id = '30000000-0000-0000-0000-000000000001' $$,
  '23514', null,
  'a sale listing cannot be marked as let'
);
select throws_ok(
  $$ insert into public.listings (title, listing_type, property_type, price_cents, suburb, city, agent_id, created_by)
     values ('Free', 'sale', 'house', 0, 'X', 'Y', '00000000-0000-0000-0000-0000000001a1', '00000000-0000-0000-0000-0000000001a1') $$,
  '23514', null,
  'a price of zero is refused'
);

-- Photos
select lives_ok(
  $$ insert into public.listing_photos (listing_id, storage_path)
     values ('30000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001/front.jpg') $$,
  'agent can add a photo to their own listing'
);
select throws_ok(
  $$ insert into public.listing_photos (listing_id, storage_path)
     values ('30000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000003/x.jpg') $$,
  '42501', null,
  'agent cannot add a photo to another agent''s listing'
);
select throws_ok(
  $$ insert into public.listing_photos (listing_id, storage_path)
     values ('30000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000003/x.jpg') $$,
  '23514', null,
  'a photo path must sit in its own listing''s folder'
);
select isnt_empty(
  $$ select 1 from public.listing_photos where listing_id = '30000000-0000-0000-0000-000000000003' $$,
  'agent can see photos of a visible listing'
);
select is_empty(
  $$ select 1 from public.listing_photos where listing_id = '30000000-0000-0000-0000-000000000004' $$,
  'agent cannot see photos of another agent''s draft'
);

-- Files in Storage
select lives_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('listing-photos', '30000000-0000-0000-0000-000000000001/front.jpg') $$,
  'agent can upload a file into their own listing''s folder'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('listing-photos', '30000000-0000-0000-0000-000000000003/x.jpg') $$,
  '42501', null,
  'agent cannot upload into another agent''s listing folder'
);
select isnt_empty(
  $$ select 1 from storage.objects where bucket_id = 'listing-photos' and name = '30000000-0000-0000-0000-000000000003/seed.jpg' $$,
  'agent can read a file of a visible listing'
);
select is_empty(
  $$ select 1 from storage.objects where bucket_id = 'listing-photos' and name = '30000000-0000-0000-0000-000000000004/seed.jpg' $$,
  'agent cannot read a file of another agent''s draft'
);
select is_empty(
  $$ delete from storage.objects where bucket_id = 'listing-photos' and name = '30000000-0000-0000-0000-0000000000ee/orphan.jpg' returning 1 $$,
  'agent cannot remove a file whose listing is gone'
);
select lives_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('imports', '00000000-0000-0000-0000-0000000001a1/feed.csv') $$,
  'agent can upload an import file into their own folder'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('imports', '00000000-0000-0000-0000-0000000001a2/feed.csv') $$,
  '42501', null,
  'agent cannot upload an import file into someone else''s folder'
);

-- Buyer matching
-- (Results are limited to this file's fixtures: the demo seed adds listings of its own.)
select is(
  (select array_agg(listing_id) from public.match_listings_for_lead('40000000-0000-0000-0000-0000000000a1')
    where listing_id::text like '30000000-%'),
  array['30000000-0000-0000-0000-000000000001']::uuid[],
  'buyer matches only the available sale listing inside budget and area (case ignored)'
);
select is_empty(
  $$ select 1 from public.match_listings_for_lead('40000000-0000-0000-0000-0000000000b1') $$,
  'matching cannot be used on another agent''s lead'
);
select is(
  (select array_agg(listing_id) from public.match_listings_for_lead('40000000-0000-0000-0000-0000000000a2')
    where listing_id::text like '30000000-%'),
  array['30000000-0000-0000-0000-000000000005']::uuid[],
  'a renting lead matches rentals only'
);
select is(
  (select array_agg(lead_id) from public.match_leads_for_listing('30000000-0000-0000-0000-000000000001')
    where lead_id::text like '40000000-%'),
  array['40000000-0000-0000-0000-0000000000a1']::uuid[],
  'a listing matches only the agent''s own open leads inside their budget'
);

-- ---------------------------------------------------------------------------
-- Manager
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000001b1","role":"authenticated"}', true);

select is(
  (select count(*) from public.listings where id::text like '30000000-%'),
  7::bigint,
  'manager sees every listing, including drafts'
);
select lives_ok(
  $$ update public.listings set description = 'updated by manager' where id = '30000000-0000-0000-0000-000000000003' $$,
  'manager can edit any listing'
);
select lives_ok(
  $$ update public.listings set agent_id = '00000000-0000-0000-0000-0000000001a1' where id = '30000000-0000-0000-0000-000000000003' $$,
  'manager can reassign a listing to another agent'
);
select isnt_empty(
  $$ delete from public.listings where id = '30000000-0000-0000-0000-000000000002' returning 1 $$,
  'manager can delete a listing'
);
select isnt_empty(
  $$ delete from storage.objects where bucket_id = 'listing-photos' and name = '30000000-0000-0000-0000-0000000000ee/orphan.jpg' returning 1 $$,
  'manager can remove a file whose listing is gone'
);
select is(
  (select count(*) from public.match_leads_for_listing('30000000-0000-0000-0000-000000000001')
    where lead_id::text like '40000000-%'),
  2::bigint,
  'manager matching covers every agent''s open leads (A buyer and B buyer, not the closed or out-of-budget ones)'
);

-- ---------------------------------------------------------------------------
-- Finance, tenant, inactive agent, anonymous
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000001c1","role":"authenticated"}', true);
select is_empty(
  $$ select 1 from public.listings $$,
  'finance cannot see listings'
);
select throws_ok(
  $$ insert into public.listings (title, listing_type, property_type, price_cents, suburb, city, created_by)
     values ('F', 'sale', 'house', 100000000, 'X', 'Y', '00000000-0000-0000-0000-0000000001c1') $$,
  '42501', null,
  'finance cannot create listings'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000001d1","role":"authenticated"}', true);
select is_empty(
  $$ select 1 from public.listings $$,
  'tenant cannot see listings'
);
select is_empty(
  $$ select 1 from public.listing_photos $$,
  'tenant cannot see listing photos'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('imports', '00000000-0000-0000-0000-0000000001d1/feed.csv') $$,
  '42501', null,
  'tenant cannot upload import files'
);
select is_empty(
  $$ select 1 from storage.objects where bucket_id = 'listing-photos' $$,
  'tenant cannot read listing photo files'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000001f1","role":"authenticated"}', true);
select is_empty(
  $$ select 1 from public.listings $$,
  'a deactivated agent cannot see listings'
);

reset role;
set local role anon;
select throws_ok($$ select * from public.listings $$, '42501', null, 'anonymous users cannot read listings');
select throws_ok(
  $$ select * from public.match_listings_for_lead('40000000-0000-0000-0000-0000000000a1') $$,
  '42501', null,
  'anonymous users cannot run matching'
);

-- ---------------------------------------------------------------------------
-- Admin: changes are written to the audit log
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000001e1","role":"authenticated"}', true);
select ok(
  exists (
    select 1 from public.audit_log
    where table_name = 'listings'
      and action = 'UPDATE'
      and record_id = '30000000-0000-0000-0000-000000000003'
      and actor_id = '00000000-0000-0000-0000-0000000001b1'
  ),
  'a listing edit by the manager is in the audit log'
);
select ok(
  exists (
    select 1 from public.audit_log
    where table_name = 'listings' and action = 'DELETE'
      and record_id = '30000000-0000-0000-0000-000000000002'
  ),
  'a listing deletion is in the audit log'
);

select * from finish();
rollback;
