-- Phase 4: commissions, approval before payout, change history, dashboard views.
-- Access rules in plain words:
--   agent                 : sees only their own commissions
--   manager, admin        : see every commission; set up commission plans and say which plan an agent is on
--   finance               : sees every commission; approves, rejects and marks them paid. Cannot change plans
--   tenant                : no access
-- Nobody changes a commission with a plain update. A commission is created and recalculated
-- by a database trigger when a lead is closed as won, and moved through its steps by
-- decide_commission(), which only finance and admin can call. Every step is kept in
-- commission_events (the history) and in the audit log.
--
-- How a commission is worked out (all money is integer cents, each step rounded to the
-- nearest cent with halves rounded up):
--   commission = deal value x rate
--   VAT        = added on top of the commission ("exclusive") or taken out of it ("inclusive")
--   agent      = agent share x commission excluding VAT
--   agency     = commission excluding VAT minus the agent's part (so the parts always add up)
-- The agency also holds the VAT it has to pay over to SARS.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.commission_status as enum ('pending', 'approved', 'paid', 'rejected', 'void');
create type public.vat_mode as enum ('exclusive', 'inclusive');

-- ---------------------------------------------------------------------------
-- The calculation, in one place. The app and the tests both use this.
-- Rates are in basis points: 500 = 5.00%.
-- ---------------------------------------------------------------------------
create function public.calculate_commission(
  p_deal_cents  bigint,
  p_rate_bps    integer,
  p_agent_bps   integer,
  p_vat_bps     integer,
  p_vat_mode    public.vat_mode
)
returns table (
  commission_cents bigint,
  vat_cents        bigint,
  total_cents      bigint,
  agent_cents      bigint,
  agency_cents     bigint
)
language plpgsql
immutable
set search_path = ''
as $$
declare
  gross bigint;
  net   bigint;
  vat   bigint;
  total bigint;
  agent bigint;
begin
  gross := (p_deal_cents * p_rate_bps + 5000) / 10000;
  if p_vat_mode = 'inclusive' then
    total := gross;
    net   := (total * 10000 + (10000 + p_vat_bps) / 2) / (10000 + p_vat_bps);
    vat   := total - net;
  else
    net   := gross;
    vat   := (net * p_vat_bps + 5000) / 10000;
    total := net + vat;
  end if;
  agent := (net * p_agent_bps + 5000) / 10000;
  return query select net, vat, total, agent, net - agent;
end;
$$;

revoke all on function public.calculate_commission(bigint, integer, integer, integer, public.vat_mode) from public, anon;
grant execute on function public.calculate_commission(bigint, integer, integer, integer, public.vat_mode) to authenticated;

-- ---------------------------------------------------------------------------
-- Commission plans (the configurable split)
-- ---------------------------------------------------------------------------
create table public.commission_plans (
  id               uuid primary key default gen_random_uuid(),
  name             text not null unique check (length(trim(name)) > 0),
  -- Share of the deal value the agency charges, in basis points (500 = 5%).
  rate_bps         integer not null check (rate_bps between 0 and 10000),
  -- Share of the commission (excluding VAT) that goes to the agent.
  agent_share_bps  integer not null check (agent_share_bps between 0 and 10000),
  vat_rate_bps     integer not null default 1500 check (vat_rate_bps between 0 and 10000),
  vat_mode         public.vat_mode not null default 'exclusive',
  is_default       boolean not null default false,
  is_active        boolean not null default true,
  created_by       uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint commission_plans_default_is_active check (not is_default or is_active)
);

-- Exactly one default plan at most; agents without their own plan use it.
create unique index commission_plans_one_default on public.commission_plans (is_default) where is_default;

create trigger commission_plans_set_updated_at
  before update on public.commission_plans
  for each row execute function public.set_updated_at();

create trigger commission_plans_audit
  after insert or update or delete on public.commission_plans
  for each row execute function public.log_row_change();

-- The standard plan every installation starts with. Change it on the Plans page.
insert into public.commission_plans (name, rate_bps, agent_share_bps, vat_rate_bps, vat_mode, is_default, created_by)
values ('Standard', 500, 6000, 1500, 'exclusive', true, null);

alter table public.commission_plans enable row level security;

revoke all on public.commission_plans from anon, authenticated;
grant select on public.commission_plans to authenticated;
grant insert (name, rate_bps, agent_share_bps, vat_rate_bps, vat_mode, is_active) on public.commission_plans to authenticated;
grant update (name, rate_bps, agent_share_bps, vat_rate_bps, vat_mode, is_active) on public.commission_plans to authenticated;
grant delete on public.commission_plans to authenticated;

create policy commission_plans_select
  on public.commission_plans for select to authenticated
  using (public.has_role('admin', 'manager', 'finance'));

create policy commission_plans_insert
  on public.commission_plans for insert to authenticated
  with check (public.has_role('admin', 'manager'));

create policy commission_plans_update
  on public.commission_plans for update to authenticated
  using (public.has_role('admin', 'manager'))
  with check (public.has_role('admin', 'manager'));

-- The default plan cannot be deleted; make another plan the default first.
create policy commission_plans_delete
  on public.commission_plans for delete to authenticated
  using (public.has_role('admin', 'manager') and not is_default);

create function public.make_default_commission_plan(p_plan_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_role('admin', 'manager') then
    raise exception 'Only a manager or admin can change the default plan' using errcode = '42501';
  end if;
  if not exists (select 1 from public.commission_plans where id = p_plan_id and is_active) then
    raise exception 'Choose an active plan' using errcode = 'check_violation';
  end if;
  update public.commission_plans set is_default = false where is_default and id <> p_plan_id;
  update public.commission_plans set is_default = true where id = p_plan_id;
end;
$$;

revoke all on function public.make_default_commission_plan(uuid) from public, anon;
grant execute on function public.make_default_commission_plan(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Which plan an agent is on (no row = the default plan)
-- ---------------------------------------------------------------------------
create table public.agent_commission_plans (
  agent_id     uuid primary key references public.profiles (id) on delete cascade,
  plan_id      uuid not null references public.commission_plans (id) on delete cascade,
  assigned_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  assigned_at  timestamptz not null default now()
);

create function public.agent_plan_is_for_agent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.profiles where id = new.agent_id and role = 'agent') then
    raise exception 'A commission plan can only be set for an agent' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function public.agent_plan_is_for_agent() from public, anon, authenticated;

create trigger agent_commission_plans_check
  before insert or update on public.agent_commission_plans
  for each row execute function public.agent_plan_is_for_agent();

create trigger agent_commission_plans_audit
  after insert or update or delete on public.agent_commission_plans
  for each row execute function public.log_row_change();

alter table public.agent_commission_plans enable row level security;

revoke all on public.agent_commission_plans from anon, authenticated;
grant select, delete on public.agent_commission_plans to authenticated;
grant insert (agent_id, plan_id) on public.agent_commission_plans to authenticated;
grant update (plan_id) on public.agent_commission_plans to authenticated;

create policy agent_commission_plans_select
  on public.agent_commission_plans for select to authenticated
  using (
    public.has_role('admin', 'manager', 'finance')
    or (public.has_role('agent') and agent_id = (select auth.uid()))
  );

create policy agent_commission_plans_insert
  on public.agent_commission_plans for insert to authenticated
  with check (public.has_role('admin', 'manager'));

create policy agent_commission_plans_update
  on public.agent_commission_plans for update to authenticated
  using (public.has_role('admin', 'manager'))
  with check (public.has_role('admin', 'manager'));

create policy agent_commission_plans_delete
  on public.agent_commission_plans for delete to authenticated
  using (public.has_role('admin', 'manager'));

-- The plan that applies to an agent today: their own active plan, else the default.
create function public.commission_plan_for(p_agent_id uuid)
returns public.commission_plans
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  chosen public.commission_plans;
begin
  select p.* into chosen
  from public.commission_plans p
  join public.agent_commission_plans a on a.plan_id = p.id
  where a.agent_id = p_agent_id and p.is_active;
  if not found then
    select * into chosen from public.commission_plans where is_default;
  end if;
  return chosen;
end;
$$;

revoke all on function public.commission_plan_for(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Commissions
-- ---------------------------------------------------------------------------
create sequence public.commission_ref_seq;

create table public.commissions (
  id                 uuid primary key default gen_random_uuid(),
  -- Short human reference, for example CM-00007.
  reference          text not null unique
                       default ('CM-' || lpad(nextval('public.commission_ref_seq')::text, 5, '0')),
  -- If the lead is erased on request the commission stays as a financial record.
  lead_id            uuid unique references public.leads (id) on delete set null,
  lead_name          text not null default '',
  agent_id           uuid references public.profiles (id) on delete set null,
  -- The plan and the numbers it gave, kept as they were when the commission was worked out.
  plan_id            uuid references public.commission_plans (id) on delete set null,
  plan_name          text not null,
  deal_value_cents   bigint not null check (deal_value_cents >= 0),
  rate_bps           integer not null,
  agent_share_bps    integer not null,
  vat_rate_bps       integer not null,
  vat_mode           public.vat_mode not null,
  commission_cents   bigint not null check (commission_cents >= 0),
  vat_cents          bigint not null check (vat_cents >= 0),
  total_cents        bigint not null check (total_cents >= 0),
  agent_cents        bigint not null check (agent_cents >= 0),
  agency_cents       bigint not null check (agency_cents >= 0),
  status             public.commission_status not null default 'pending',
  decision_note      text,
  decided_by         uuid references public.profiles (id) on delete set null,
  decided_at         timestamptz,
  paid_on            date,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint commissions_parts_add_up check (
    agent_cents + agency_cents = commission_cents
    and commission_cents + vat_cents = total_cents
  ),
  constraint commissions_paid_has_date check (status <> 'paid' or paid_on is not null)
);

create index commissions_agent_idx on public.commissions (agent_id);
create index commissions_status_idx on public.commissions (status);
create index commissions_created_at_idx on public.commissions (created_at desc);

create trigger commissions_set_updated_at
  before update on public.commissions
  for each row execute function public.set_updated_at();

create trigger commissions_audit
  after insert or update or delete on public.commissions
  for each row execute function public.log_row_change();

alter table public.commissions enable row level security;

-- Read only. Rows are written by triggers and decide_commission().
revoke all on public.commissions from anon, authenticated;
grant select on public.commissions to authenticated;

create policy commissions_select
  on public.commissions for select to authenticated
  using (
    public.has_role('admin', 'manager', 'finance')
    or (public.has_role('agent') and agent_id = (select auth.uid()))
  );

-- ---------------------------------------------------------------------------
-- History: one row for every step a commission goes through, with the amounts
-- as they stood at that moment. Written by a trigger; nobody edits it.
-- ---------------------------------------------------------------------------
create table public.commission_events (
  id                bigint generated always as identity primary key,
  commission_id     uuid not null references public.commissions (id) on delete cascade,
  occurred_at       timestamptz not null default now(),
  actor_id          uuid references public.profiles (id) on delete set null,
  actor_role        public.app_role,
  event             text not null check (event in
                      ('created', 'recalculated', 'approved', 'rejected', 'reopened',
                       'approval_withdrawn', 'paid', 'voided')),
  from_status       public.commission_status,
  to_status         public.commission_status not null,
  note              text,
  deal_value_cents  bigint not null,
  commission_cents  bigint not null,
  vat_cents         bigint not null,
  total_cents       bigint not null,
  agent_cents       bigint not null,
  agency_cents      bigint not null
);

create index commission_events_commission_idx on public.commission_events (commission_id, occurred_at);

alter table public.commission_events enable row level security;

revoke all on public.commission_events from anon, authenticated;
grant select on public.commission_events to authenticated;

-- Whoever can see the commission can see its history (the subquery obeys the rules above).
create policy commission_events_select
  on public.commission_events for select to authenticated
  using (exists (select 1 from public.commissions c where c.id = commission_id));

create function public.commissions_log_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ev text;
begin
  if tg_op = 'INSERT' then
    ev := 'created';
  elsif new.status is distinct from old.status then
    ev := case
      when new.status = 'approved' then 'approved'
      when new.status = 'rejected' then 'rejected'
      when new.status = 'paid' then 'paid'
      when new.status = 'void' then 'voided'
      when new.status = 'pending' and old.status = 'approved' then 'approval_withdrawn'
      else 'reopened'
    end;
  elsif new.deal_value_cents is distinct from old.deal_value_cents
     or new.agent_id is distinct from old.agent_id
     or new.commission_cents is distinct from old.commission_cents
     or new.agent_cents is distinct from old.agent_cents then
    ev := 'recalculated';
  else
    return null;
  end if;

  insert into public.commission_events
    (commission_id, actor_id, actor_role, event, from_status, to_status, note,
     deal_value_cents, commission_cents, vat_cents, total_cents, agent_cents, agency_cents)
  values
    (new.id, (select auth.uid()), public.app_current_role(), ev,
     case when tg_op = 'UPDATE' then old.status end, new.status, new.decision_note,
     new.deal_value_cents, new.commission_cents, new.vat_cents, new.total_cents,
     new.agent_cents, new.agency_cents);
  return null;
end;
$$;

revoke all on function public.commissions_log_event() from public, anon, authenticated;

create trigger commissions_log_event
  after insert or update on public.commissions
  for each row execute function public.commissions_log_event();

-- ---------------------------------------------------------------------------
-- A won lead makes a commission
--   lead closed as won           : commission created (needs an agent on the lead)
--   deal value or agent changed  : commission recalculated, while it is not yet approved
--   lead reopened                : commission voided, while it is not yet approved
-- Once finance has approved it, the deal cannot be changed from the lead side;
-- finance has to withdraw the approval first.
-- ---------------------------------------------------------------------------
create function public.leads_sync_commission()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing public.commissions;
  chosen   public.commission_plans;
  calc     record;
  was_won  boolean := false;
begin
  if tg_op = 'UPDATE' then
    was_won := old.stage = 'closed_won';
  end if;

  select * into existing from public.commissions where lead_id = new.id;

  if new.stage = 'closed_won' then
    if new.assigned_agent_id is null then
      raise exception 'Assign an agent before closing this lead as won, so the commission can be worked out'
        using errcode = 'check_violation';
    end if;

    if existing.id is not null and existing.status in ('approved', 'paid') then
      if existing.agent_id is distinct from new.assigned_agent_id
         or existing.deal_value_cents is distinct from new.deal_value_cents then
        raise exception 'The commission for this deal is already approved. Ask finance to withdraw the approval before changing the deal'
          using errcode = 'check_violation';
      end if;
      return null;
    end if;

    if existing.id is null
       or existing.status = 'void'
       or existing.agent_id is distinct from new.assigned_agent_id
       or existing.deal_value_cents is distinct from new.deal_value_cents then
      chosen := public.commission_plan_for(new.assigned_agent_id);
      select * into calc from public.calculate_commission(
        new.deal_value_cents, chosen.rate_bps, chosen.agent_share_bps, chosen.vat_rate_bps, chosen.vat_mode);

      if existing.id is null then
        insert into public.commissions
          (lead_id, lead_name, agent_id, plan_id, plan_name, deal_value_cents, rate_bps, agent_share_bps,
           vat_rate_bps, vat_mode, commission_cents, vat_cents, total_cents, agent_cents, agency_cents)
        values
          (new.id, new.full_name, new.assigned_agent_id, chosen.id, chosen.name, new.deal_value_cents,
           chosen.rate_bps, chosen.agent_share_bps, chosen.vat_rate_bps, chosen.vat_mode,
           calc.commission_cents, calc.vat_cents, calc.total_cents, calc.agent_cents, calc.agency_cents);
      else
        update public.commissions set
          lead_name = new.full_name, agent_id = new.assigned_agent_id, plan_id = chosen.id,
          plan_name = chosen.name, deal_value_cents = new.deal_value_cents, rate_bps = chosen.rate_bps,
          agent_share_bps = chosen.agent_share_bps, vat_rate_bps = chosen.vat_rate_bps,
          vat_mode = chosen.vat_mode, commission_cents = calc.commission_cents, vat_cents = calc.vat_cents,
          total_cents = calc.total_cents, agent_cents = calc.agent_cents, agency_cents = calc.agency_cents,
          status = 'pending', decided_by = null, decided_at = null, paid_on = null,
          decision_note = case when existing.status = 'void' then 'Lead closed as won again'
                               else 'Recalculated: the deal value or the agent changed on the lead' end
        where id = existing.id;
      end if;
    end if;

  elsif was_won and existing.id is not null then
    if existing.status in ('approved', 'paid') then
      raise exception 'The commission for this deal is already approved. Ask finance to withdraw the approval before reopening the lead'
        using errcode = 'check_violation';
    end if;
    if existing.status <> 'void' then
      update public.commissions
      set status = 'void', decided_by = null, decided_at = null,
          decision_note = 'Lead was moved out of closed won'
      where id = existing.id;
    end if;
  end if;

  return null;
end;
$$;

revoke all on function public.leads_sync_commission() from public, anon, authenticated;

create trigger leads_sync_commission
  after insert or update of stage, deal_value_cents, assigned_agent_id on public.leads
  for each row execute function public.leads_sync_commission();

-- ---------------------------------------------------------------------------
-- Finance decisions
--   approve   : pending  -> approved
--   reject    : pending  -> rejected   (a note is required)
--   reopen    : rejected -> pending
--   withdraw  : approved -> pending    (a note is required)
--   pay       : approved -> paid       (records the payment date)
-- ---------------------------------------------------------------------------
create function public.decide_commission(
  p_commission_id uuid,
  p_action        text,
  p_note          text default null,
  p_paid_on       date default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c      public.commissions;
  target public.commission_status;
  n      text := nullif(trim(coalesce(p_note, '')), '');
begin
  if not public.has_role('finance', 'admin') then
    raise exception 'Only finance can decide on commissions' using errcode = '42501';
  end if;

  select * into c from public.commissions where id = p_commission_id for update;
  if not found then
    raise exception 'Commission not found' using errcode = 'P0002';
  end if;

  target := case
    when p_action = 'approve'  and c.status = 'pending'  then 'approved'
    when p_action = 'reject'   and c.status = 'pending'  then 'rejected'
    when p_action = 'reopen'   and c.status = 'rejected' then 'pending'
    when p_action = 'withdraw' and c.status = 'approved' then 'pending'
    when p_action = 'pay'      and c.status = 'approved' then 'paid'
  end;
  if target is null then
    raise exception 'This commission cannot be changed that way right now' using errcode = 'check_violation';
  end if;
  if p_action in ('reject', 'withdraw') and n is null then
    raise exception 'Write a short reason' using errcode = 'check_violation';
  end if;

  update public.commissions
  set status = target,
      decision_note = n,
      decided_by = (select auth.uid()),
      decided_at = now(),
      paid_on = case when target = 'paid'
                     then coalesce(p_paid_on, (now() at time zone 'Africa/Johannesburg')::date) end
  where id = c.id;
end;
$$;

revoke all on function public.decide_commission(uuid, text, text, date) from public, anon;
grant execute on function public.decide_commission(uuid, text, text, date) to authenticated;

-- ---------------------------------------------------------------------------
-- Dashboard and report numbers. These views run with the caller's own rights,
-- so an agent only ever counts what they are allowed to see.
-- ---------------------------------------------------------------------------
create view public.pipeline_summary with (security_invoker = true) as
select stage,
       count(*)::integer as lead_count,
       coalesce(sum(deal_value_cents), 0)::bigint as deal_value_cents
from public.leads
group by stage;

create view public.listing_summary with (security_invoker = true) as
select listing_type, status, count(*)::integer as listing_count
from public.listings
group by listing_type, status;

create view public.commission_summary with (security_invoker = true) as
select agent_id,
       status,
       date_trunc('month', created_at at time zone 'Africa/Johannesburg')::date as month,
       count(*)::integer as commission_count,
       sum(deal_value_cents)::bigint as deal_value_cents,
       sum(commission_cents)::bigint as commission_cents,
       sum(vat_cents)::bigint as vat_cents,
       sum(total_cents)::bigint as total_cents,
       sum(agent_cents)::bigint as agent_cents,
       sum(agency_cents)::bigint as agency_cents
from public.commissions
group by agent_id, status, date_trunc('month', created_at at time zone 'Africa/Johannesburg')::date;

revoke all on public.pipeline_summary, public.listing_summary, public.commission_summary from anon, authenticated;
grant select on public.pipeline_summary, public.listing_summary, public.commission_summary to authenticated;
