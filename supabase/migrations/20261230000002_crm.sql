-- Phase 1, migration 2: CRM (leads, activities, follow-ups, prospects, scorecard).
-- Access rules in plain words:
--   admin, manager : see and change every lead and prospect
--   agent          : sees only leads assigned to them, and prospects they added
--   finance, tenant: no access to leads or prospects
-- A lead belongs to exactly one agent; only a manager or admin can hand it to
-- someone else (an agent cannot move a lead off themselves or onto another agent).

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.lead_stage as enum
  ('enquiry', 'contacted', 'viewing', 'offer', 'closed_won', 'closed_lost');

create type public.lead_interest as enum ('buy', 'rent', 'sell', 'let');

create type public.lead_activity_type as enum
  ('note', 'call', 'email', 'whatsapp', 'viewing', 'stage_change');

create type public.consent_status as enum ('granted', 'pending', 'refused', 'unknown');

-- ---------------------------------------------------------------------------
-- Leads
-- ---------------------------------------------------------------------------
create table public.leads (
  id                  uuid primary key default gen_random_uuid(),
  full_name           text not null check (length(trim(full_name)) > 0),
  email               text,
  phone               text,
  source              text,
  interest            public.lead_interest not null default 'buy',
  budget_min_cents    bigint check (budget_min_cents >= 0),
  budget_max_cents    bigint check (budget_max_cents >= 0),
  preferred_areas     text[] not null default '{}',
  notes               text not null default '',
  stage               public.lead_stage not null default 'enquiry',
  assigned_agent_id   uuid references public.profiles (id) on delete set null,
  created_by          uuid references public.profiles (id) on delete set null default auth.uid(),
  -- POPIA: record whether and when the person agreed to be contacted.
  consent_given       boolean not null default false,
  consent_at          timestamptz,
  consent_note        text,
  marketing_opt_out   boolean not null default false,
  -- Used for the response-time metric on the agent scorecard.
  first_contacted_at  timestamptz,
  -- Amount of the deal in cents (ZAR), required when a lead is won.
  deal_value_cents    bigint check (deal_value_cents >= 0),
  closed_at           timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint leads_contact_required check (email is not null or phone is not null),
  constraint leads_consent_has_date check (not consent_given or consent_at is not null),
  constraint leads_won_has_value check (stage <> 'closed_won' or deal_value_cents is not null),
  constraint leads_budget_order check (
    budget_min_cents is null or budget_max_cents is null or budget_min_cents <= budget_max_cents
  )
);

create index leads_assigned_agent_idx on public.leads (assigned_agent_id);
create index leads_stage_idx on public.leads (stage);
create index leads_created_at_idx on public.leads (created_at desc);

create trigger leads_set_updated_at
  before update on public.leads
  for each row execute function public.set_updated_at();

-- Stamp closed_at when a lead reaches a closed stage (and clear it if reopened).
create function public.leads_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.stage in ('closed_won', 'closed_lost') then
    if tg_op = 'INSERT' or old.stage not in ('closed_won', 'closed_lost') then
      new.closed_at := now();
    end if;
  else
    new.closed_at := null;
  end if;
  return new;
end;
$$;

create trigger leads_before_write
  before insert or update on public.leads
  for each row execute function public.leads_before_write();

alter table public.leads enable row level security;

revoke all on public.leads from anon, authenticated;
grant select, insert, update, delete on public.leads to authenticated;

create policy leads_select
  on public.leads for select to authenticated
  using (
    public.has_role('admin', 'manager')
    or (public.has_role('agent') and assigned_agent_id = (select auth.uid()))
  );

-- An agent can only create a lead assigned to themselves.
create policy leads_insert
  on public.leads for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (
      public.has_role('admin', 'manager')
      or (public.has_role('agent') and assigned_agent_id = (select auth.uid()))
    )
  );

-- WITH CHECK means an agent cannot reassign a lead away from themselves.
create policy leads_update
  on public.leads for update to authenticated
  using (
    public.has_role('admin', 'manager')
    or (public.has_role('agent') and assigned_agent_id = (select auth.uid()))
  )
  with check (
    public.has_role('admin', 'manager')
    or (public.has_role('agent') and assigned_agent_id = (select auth.uid()))
  );

-- Deleting a person's data on request (POPIA) is an admin action.
create policy leads_delete
  on public.leads for delete to authenticated
  using (public.has_role('admin'));

-- ---------------------------------------------------------------------------
-- Lead activities: the history of a lead (notes, calls, viewings, stage moves).
-- Visible to whoever can see the lead. Append-only except for admin delete.
-- ---------------------------------------------------------------------------
create table public.lead_activities (
  id            uuid primary key default gen_random_uuid(),
  lead_id       uuid not null references public.leads (id) on delete cascade,
  author_id     uuid references public.profiles (id) on delete set null default auth.uid(),
  type          public.lead_activity_type not null,
  body          text not null default '',
  scheduled_at  timestamptz,
  created_at    timestamptz not null default now()
);

create index lead_activities_lead_idx on public.lead_activities (lead_id, created_at desc);
create index lead_activities_author_type_idx on public.lead_activities (author_id, type);

alter table public.lead_activities enable row level security;

revoke all on public.lead_activities from anon, authenticated;
grant select, insert, delete on public.lead_activities to authenticated;

-- The subquery on leads is itself filtered by the leads policies above.
create policy lead_activities_select
  on public.lead_activities for select to authenticated
  using (exists (select 1 from public.leads l where l.id = lead_activities.lead_id));

create policy lead_activities_insert
  on public.lead_activities for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (select 1 from public.leads l where l.id = lead_activities.lead_id)
  );

create policy lead_activities_delete_admin
  on public.lead_activities for delete to authenticated
  using (public.has_role('admin'));

-- First contact time: the first call, email or WhatsApp on a lead.
create function public.lead_activities_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.type in ('call', 'email', 'whatsapp') then
    update public.leads
       set first_contacted_at = coalesce(first_contacted_at, new.created_at)
     where id = new.lead_id;
  end if;
  return null;
end;
$$;

revoke all on function public.lead_activities_after_insert() from public, anon, authenticated;

create trigger lead_activities_after_insert
  after insert on public.lead_activities
  for each row execute function public.lead_activities_after_insert();

-- Record every stage change as an activity, so the history is complete.
create function public.leads_after_stage_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.stage is distinct from old.stage then
    insert into public.lead_activities (lead_id, author_id, type, body)
    values (new.id, (select auth.uid()), 'stage_change', old.stage || ' -> ' || new.stage);
  end if;
  return null;
end;
$$;

revoke all on function public.leads_after_stage_change() from public, anon, authenticated;

create trigger leads_after_stage_change
  after update of stage on public.leads
  for each row execute function public.leads_after_stage_change();

-- ---------------------------------------------------------------------------
-- Follow-up reminders
-- ---------------------------------------------------------------------------
create table public.follow_ups (
  id           uuid primary key default gen_random_uuid(),
  lead_id      uuid not null references public.leads (id) on delete cascade,
  assigned_to  uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  due_at       timestamptz not null,
  note         text not null default '',
  done_at      timestamptz,
  created_at   timestamptz not null default now()
);

create index follow_ups_due_idx on public.follow_ups (assigned_to, due_at) where done_at is null;
create index follow_ups_lead_idx on public.follow_ups (lead_id);

alter table public.follow_ups enable row level security;

revoke all on public.follow_ups from anon, authenticated;
grant select, insert, update, delete on public.follow_ups to authenticated;

create policy follow_ups_select
  on public.follow_ups for select to authenticated
  using (exists (select 1 from public.leads l where l.id = follow_ups.lead_id));

create policy follow_ups_insert
  on public.follow_ups for insert to authenticated
  with check (
    exists (select 1 from public.leads l where l.id = follow_ups.lead_id)
    and (assigned_to = (select auth.uid()) or public.has_role('admin', 'manager'))
  );

create policy follow_ups_update
  on public.follow_ups for update to authenticated
  using (exists (select 1 from public.leads l where l.id = follow_ups.lead_id))
  with check (
    exists (select 1 from public.leads l where l.id = follow_ups.lead_id)
    and (assigned_to = (select auth.uid()) or public.has_role('admin', 'manager'))
  );

create policy follow_ups_delete
  on public.follow_ups for delete to authenticated
  using (
    exists (select 1 from public.leads l where l.id = follow_ups.lead_id)
    and (assigned_to = (select auth.uid()) or public.has_role('admin', 'manager'))
  );

-- ---------------------------------------------------------------------------
-- Prospecting list, with consent and opt-out status (POPIA).
-- `contactable` is true only when consent was granted AND the person has not
-- opted out. The app must only offer contact actions when it is true.
-- ---------------------------------------------------------------------------
create table public.prospects (
  id                    uuid primary key default gen_random_uuid(),
  full_name             text not null check (length(trim(full_name)) > 0),
  email                 text,
  phone                 text,
  source                text,
  consent_status        public.consent_status not null default 'unknown',
  consent_recorded_at   timestamptz,
  opted_out             boolean not null default false,
  opted_out_at          timestamptz,
  notes                 text not null default '',
  added_by              uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  contactable           boolean generated always as (consent_status = 'granted' and not opted_out) stored,
  constraint prospects_contact_required check (email is not null or phone is not null)
);

create index prospects_added_by_idx on public.prospects (added_by);

create trigger prospects_set_updated_at
  before update on public.prospects
  for each row execute function public.set_updated_at();

create function public.prospects_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.opted_out and (tg_op = 'INSERT' or not old.opted_out) then
    new.opted_out_at := now();
  end if;
  if new.consent_status = 'granted'
     and (tg_op = 'INSERT' or old.consent_status is distinct from 'granted') then
    new.consent_recorded_at := now();
  end if;
  return new;
end;
$$;

create trigger prospects_before_write
  before insert or update on public.prospects
  for each row execute function public.prospects_before_write();

alter table public.prospects enable row level security;

revoke all on public.prospects from anon, authenticated;
grant select, insert, update, delete on public.prospects to authenticated;

create policy prospects_select
  on public.prospects for select to authenticated
  using (
    public.has_role('admin', 'manager')
    or (public.has_role('agent') and added_by = (select auth.uid()))
  );

create policy prospects_insert
  on public.prospects for insert to authenticated
  with check (
    added_by = (select auth.uid())
    and public.has_role('admin', 'manager', 'agent')
  );

create policy prospects_update
  on public.prospects for update to authenticated
  using (
    public.has_role('admin', 'manager')
    or (public.has_role('agent') and added_by = (select auth.uid()))
  )
  with check (
    public.has_role('admin', 'manager')
    or (public.has_role('agent') and added_by = (select auth.uid()))
  );

create policy prospects_delete
  on public.prospects for delete to authenticated
  using (public.has_role('admin', 'manager'));

-- ---------------------------------------------------------------------------
-- Agent scorecard. security_invoker makes the view obey the caller's RLS:
-- an agent sees only their own row; managers and admins see every agent.
-- ---------------------------------------------------------------------------
create view public.agent_scorecard
with (security_invoker = true) as
select
  p.id as agent_id,
  p.full_name,
  count(l.id) as leads_total,
  count(l.id) filter (where l.stage = 'closed_won') as deals_won,
  coalesce(sum(l.deal_value_cents) filter (where l.stage = 'closed_won'), 0)::bigint as revenue_cents,
  round(
    avg(extract(epoch from (l.first_contacted_at - l.created_at)) / 60)
      filter (where l.first_contacted_at is not null)
  )::int as avg_response_minutes,
  (
    select count(*)
    from public.lead_activities a
    where a.author_id = p.id and a.type = 'viewing'
  ) as viewings
from public.profiles p
left join public.leads l on l.assigned_agent_id = p.id
where p.role = 'agent'
group by p.id, p.full_name;

revoke all on public.agent_scorecard from anon, authenticated;
grant select on public.agent_scorecard to authenticated;

-- ---------------------------------------------------------------------------
-- Audit triggers for the CRM tables
-- ---------------------------------------------------------------------------
create trigger leads_audit
  after insert or update or delete on public.leads
  for each row execute function public.log_row_change();

create trigger prospects_audit
  after insert or update or delete on public.prospects
  for each row execute function public.log_row_change();

