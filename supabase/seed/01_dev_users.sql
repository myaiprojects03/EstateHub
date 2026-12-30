-- LOCAL DEVELOPMENT SEED. Runs on `supabase db reset` against the local stack only.
-- It is NOT applied to the hosted project by `db push`.
--
-- Demo logins (synthetic people, fake addresses). All use the same dev password:
--     EstateHub-dev-2026!
--   admin@estatehub.test     Admin
--   manager@estatehub.test   Manager
--   agent1@estatehub.test    Agent (Thandi Nkosi)
--   agent2@estatehub.test    Agent (Pieter van der Merwe)
--   finance@estatehub.test   Finance
--   tenant@estatehub.test    Tenant
-- Never reuse this password anywhere real.

do $$
declare
  u record;
  pw text := crypt('EstateHub-dev-2026!', gen_salt('bf'));
begin
  for u in
    select * from (values
      ('00000000-0000-4000-8000-000000000001'::uuid, 'admin@estatehub.test',   'Admin User',            'admin'),
      ('00000000-0000-4000-8000-000000000002'::uuid, 'manager@estatehub.test', 'Lerato Dlamini',        'manager'),
      ('00000000-0000-4000-8000-000000000003'::uuid, 'agent1@estatehub.test',  'Thandi Nkosi',          'agent'),
      ('00000000-0000-4000-8000-000000000004'::uuid, 'agent2@estatehub.test',  'Pieter van der Merwe',  'agent'),
      ('00000000-0000-4000-8000-000000000005'::uuid, 'finance@estatehub.test', 'Fatima Patel',          'finance'),
      ('00000000-0000-4000-8000-000000000006'::uuid, 'tenant@estatehub.test',  'Sipho Khumalo',         'tenant')
    ) as t(id, email, full_name, role)
  loop
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
      '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, pw, now(),
      '{"provider":"email","providers":["email"]}',
      jsonb_build_object('full_name', u.full_name),
      now(), now(), '', '', '', ''
    ) on conflict (id) do nothing;

    insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
    values (
      gen_random_uuid(), u.id, u.id::text, 'email',
      jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
      now(), now(), now()
    ) on conflict do nothing;
  end loop;
end $$;

-- The sign-up trigger made everyone a tenant; promote the staff (no auth.uid() here, so allowed).
update public.profiles set role = 'admin'   where id = '00000000-0000-4000-8000-000000000001';
update public.profiles set role = 'manager' where id = '00000000-0000-4000-8000-000000000002';
update public.profiles set role = 'agent'   where id in ('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000004');
update public.profiles set role = 'finance' where id = '00000000-0000-4000-8000-000000000005';

-- Sample leads (synthetic). Budgets are in cents.
insert into public.leads
  (full_name, email, phone, source, interest, budget_min_cents, budget_max_cents, preferred_areas, stage,
   assigned_agent_id, created_by, consent_given, consent_at, consent_note)
values
  ('Naledi Mokoena',   'naledi.m@example.test',  '0821110001', 'Website',  'buy',  180000000, 250000000, '{Sandton,Rosebank}',        'enquiry',   '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000003', true,  now(), 'Web enquiry form'),
  ('Johan Pretorius',  'johan.p@example.test',   '0821110002', 'Referral', 'buy',  300000000, 450000000, '{Waterkloof,Brooklyn}',     'contacted', '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000003', true,  now(), 'Verbal at open house'),
  ('Ayesha Moosa',     'ayesha.m@example.test',  '0821110003', 'Walk-in',  'rent', 1200000,   1800000,   '{Claremont,Newlands}',      'viewing',   '00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000004', false, null,  null),
  ('Bongani Zulu',     'bongani.z@example.test', '0821110004', 'Website',  'buy',  120000000, 160000000, '{Umhlanga}',                'offer',     '00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000004', true,  now(), 'Web enquiry form'),
  ('Karen Botha',      'karen.b@example.test',   '0821110005', 'Referral', 'sell', null,      null,      '{Stellenbosch}',           'enquiry',   null,                                    '00000000-0000-4000-8000-000000000002', true,  now(), 'Phone call');

insert into public.prospects (full_name, email, phone, source, consent_status, added_by)
values
  ('Themba Sithole',  'themba.s@example.test', '0831110001', 'Property expo', 'granted', '00000000-0000-4000-8000-000000000003'),
  ('Marlene Jacobs',  'marlene.j@example.test', null,        'Cold list',     'unknown', '00000000-0000-4000-8000-000000000004');
