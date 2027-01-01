-- LOCAL DEVELOPMENT SEED. Runs on `supabase db reset` against the local stack only.
-- No real people or properties are used.
--
-- Starter rental data for the tenant login (tenant@estatehub.test, Sipho Khumalo):
--   * an active lease on the Berea townhouse (EH ref FEED-013), started in April 2026,
--     rent paid up to October, November part paid, December overdue, ending in February 2027
--     so it shows up under "Renewals due"
--   * a submitted application for the Brooklyn flat (FEED-011), waiting for review
-- Documents are not seeded: they need real files. Upload some on an application as the
-- tenant to try opening them as an agent.

do $$
declare
  tenant_id constant uuid := '00000000-0000-4000-8000-000000000006';
  berea public.listings;
  brooklyn public.listings;
  app_id uuid;
  new_lease_id uuid;
begin
  select * into berea from public.listings where external_ref = 'FEED-013' limit 1;
  select * into brooklyn from public.listings where external_ref = 'FEED-011' limit 1;
  if berea.id is null or brooklyn.id is null then
    raise notice 'Starter listings not found; skipping starter rental data.';
    return;
  end if;

  -- An approved application, then its lease.
  insert into public.rental_applications
    (applicant_id, listing_id, full_name, phone, employer, monthly_income_cents, occupants,
     move_in_date, has_pets, message, consent_at, status, submitted_at, reviewed_by, reviewed_at, decision_note)
  values
    (tenant_id, berea.id, 'Sipho Khumalo', '082 555 0106', 'Table Bay Logistics', 4200000, 2,
     '2026-04-01', false, 'Looking for a long-term home close to work.', '2026-03-10 09:00+02',
     'approved', '2026-03-10 09:00+02', berea.agent_id, '2026-03-14 11:30+02', 'Good references and stable income.')
  returning id into app_id;

  insert into public.leases
    (listing_id, application_id, tenant_id, tenant_name, tenant_phone,
     listing_reference, listing_title, listing_suburb, start_date, end_date,
     monthly_rent_cents, deposit_cents, rent_due_day, agent_id, created_by)
  values
    (berea.id, app_id, tenant_id, 'Sipho Khumalo', '082 555 0106',
     berea.reference, berea.title, berea.suburb, '2026-04-01', '2027-02-15',
     berea.price_cents, berea.price_cents, 1, berea.agent_id, berea.agent_id)
  returning id into new_lease_id;

  perform public.generate_rent_charges(new_lease_id);
  update public.listings set status = 'let' where id = berea.id;

  -- April to October paid on time, November part paid, December and later unpaid.
  update public.rent_charges
  set amount_paid_cents = amount_due_cents, paid_on = due_date
  where rent_charges.lease_id = new_lease_id and period between '2026-04-01' and '2026-10-01';
  update public.rent_charges
  set amount_paid_cents = amount_due_cents / 2, paid_on = '2026-11-10', note = 'Half paid, rest promised by month end'
  where rent_charges.lease_id = new_lease_id and period = '2026-11-01';

  -- A second application, submitted and waiting for the agent.
  insert into public.rental_applications
    (applicant_id, listing_id, full_name, phone, employer, monthly_income_cents, occupants,
     move_in_date, has_pets, message, consent_at, status, submitted_at)
  values
    (tenant_id, brooklyn.id, 'Sipho Khumalo', '082 555 0106', 'Table Bay Logistics', 4200000, 1,
     '2027-02-01', false, 'Moving closer to the office.', '2026-12-28 16:00+02',
     'submitted', '2026-12-28 16:00+02');
end;
$$;
