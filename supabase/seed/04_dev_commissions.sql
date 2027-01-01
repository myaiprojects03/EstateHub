-- LOCAL DEVELOPMENT SEED. Runs on `supabase db reset` against the local stack only.
-- No real people or amounts are used.
--
-- Starter commissions, so the dashboard and the Commissions pages have something to show:
--   * a "Senior agent" plan (5%, agent keeps 70%) for Thandi Nkosi (agent1)
--   * Johan Pretorius (agent1), R3 800 000 sale: approved and paid
--   * Bongani Zulu (agent2), R1 450 000 sale: approved, waiting to be paid
--   * Ayesha Moosa (agent2), rental worked out on a first-year rent of R168 000: needs approval
--   * Mandla Dube (agent1), R2 950 000 sale: needs approval
-- Leads are closed the same way the app does it, so the database creates each commission.
-- Decisions are made as the finance user (Fatima Patel), so the history shows who decided.

do $$
declare
  agent1 constant uuid := '00000000-0000-4000-8000-000000000003';
  agent2 constant uuid := '00000000-0000-4000-8000-000000000004';
  finance constant uuid := '00000000-0000-4000-8000-000000000005';
  senior_id uuid;
  johan uuid;
  bongani uuid;
  ayesha uuid;
  mandla uuid;
begin
  select id into johan   from public.leads where full_name = 'Johan Pretorius' limit 1;
  select id into bongani from public.leads where full_name = 'Bongani Zulu' limit 1;
  select id into ayesha  from public.leads where full_name = 'Ayesha Moosa' limit 1;
  if johan is null or bongani is null or ayesha is null then
    raise notice 'Seed leads not found; skipping starter commissions.';
    return;
  end if;

  insert into public.commission_plans (name, rate_bps, agent_share_bps, vat_rate_bps, vat_mode)
  values ('Senior agent', 500, 7000, 1500, 'exclusive')
  returning id into senior_id;
  insert into public.agent_commission_plans (agent_id, plan_id) values (agent1, senior_id);

  insert into public.leads
    (full_name, email, phone, source, interest, stage, assigned_agent_id, created_by, consent_given, consent_at, consent_note)
  values
    ('Mandla Dube', 'mandla.d@example.test', '0821110006', 'Referral', 'buy', 'offer', agent1, agent1, true, now(), 'Verbal at viewing')
  returning id into mandla;

  -- Close the deals. The database works out each commission from the agent's plan.
  update public.leads set stage = 'closed_won', deal_value_cents = 380000000 where id = johan;
  update public.leads set stage = 'closed_won', deal_value_cents = 145000000 where id = bongani;
  update public.leads set stage = 'closed_won', deal_value_cents = 16800000  where id = ayesha;
  update public.leads set stage = 'closed_won', deal_value_cents = 295000000 where id = mandla;

  -- Finance decides: act as the finance user for these calls.
  perform set_config('request.jwt.claims', json_build_object('sub', finance, 'role', 'authenticated')::text, true);
  perform public.decide_commission(c.id, 'approve', 'Offer to purchase and invoice checked')
    from public.commissions c where c.lead_id in (johan, bongani);
  perform public.decide_commission(c.id, 'pay', 'Paid with the month-end run', current_date - 3)
    from public.commissions c where c.lead_id = johan;
  perform set_config('request.jwt.claims', '', true);
end $$;
