-- Phase 5: AI drafts.
-- Access rules in plain words:
--   agent          : sees and works with the drafts they asked for
--   manager, admin : see and review every draft
--   finance, tenant: no access
-- A draft is only ever a suggestion. It cannot be used until a person approves it, it
-- cannot be approved while the app's check still finds problems with it, and once it is
-- approved or discarded it cannot be changed. Nothing here sends anything to anyone.
-- The facts column records exactly what the AI was told, so it can be shown and audited.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.ai_draft_kind as enum ('description', 'social_post', 'follow_up');

create type public.ai_draft_status as enum ('draft', 'approved', 'discarded');

-- ---------------------------------------------------------------------------
-- Drafts
-- ---------------------------------------------------------------------------
create table public.ai_drafts (
  id                uuid primary key default gen_random_uuid(),
  kind              public.ai_draft_kind not null,
  -- facebook, instagram or linkedin for a post; whatsapp or email for a follow-up.
  channel           text,
  listing_id        uuid references public.listings (id) on delete cascade,
  lead_id           uuid references public.leads (id) on delete cascade,
  -- The text the agent reviews and may edit.
  content           text not null check (length(trim(content)) > 0 and length(content) <= 4000),
  -- The text exactly as the AI wrote it, kept so edits are visible.
  original_content  text not null,
  -- Exactly what the AI was told: a short list of facts, never a whole record.
  facts             jsonb not null,
  provider          text not null,
  model             text,
  -- What the app's check found wrong with `content`, and whether it came out clean.
  check_issues      jsonb not null default '[]'::jsonb,
  check_passed      boolean not null default false,
  status            public.ai_draft_status not null default 'draft',
  created_by        uuid references public.profiles (id) on delete set null default auth.uid(),
  reviewed_by       uuid references public.profiles (id) on delete set null,
  reviewed_at       timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint ai_drafts_target check (
    (kind in ('description', 'social_post') and listing_id is not null and lead_id is null)
    or (kind = 'follow_up' and lead_id is not null and listing_id is null)
  ),
  constraint ai_drafts_channel check (
    (kind = 'description' and channel is null)
    or (kind = 'social_post' and channel in ('facebook', 'instagram', 'linkedin'))
    or (kind = 'follow_up' and channel in ('whatsapp', 'email'))
  ),
  -- Approved means a person looked at it and the check found nothing wrong.
  constraint ai_drafts_approved_is_checked check (
    status <> 'approved' or (check_passed and reviewed_by is not null and reviewed_at is not null)
  )
);

create index ai_drafts_listing_idx on public.ai_drafts (listing_id) where listing_id is not null;
create index ai_drafts_lead_idx on public.ai_drafts (lead_id) where lead_id is not null;
create index ai_drafts_creator_idx on public.ai_drafts (created_by, created_at desc);

-- ---------------------------------------------------------------------------
-- Rules enforced by the database
-- ---------------------------------------------------------------------------

-- A daily limit keeps a free AI plan (and the bill, on a paid one) safe.
create function public.ai_drafts_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  used integer;
begin
  select count(*) into used
  from public.ai_drafts
  where created_by is not distinct from new.created_by
    and created_at > now() - interval '24 hours';
  if used >= 40 then
    raise exception 'You have used your 40 AI drafts for the last 24 hours. Try again later.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.ai_drafts_before_insert() from public, anon, authenticated;

create trigger ai_drafts_before_insert
  before insert on public.ai_drafts
  for each row execute function public.ai_drafts_before_insert();

-- What a draft was written from never changes. A reviewed draft never changes at all.
create function public.ai_drafts_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (old.kind, old.channel, old.listing_id, old.lead_id, old.facts, old.provider,
      old.model, old.original_content, old.created_at)
     is distinct from
     (new.kind, new.channel, new.listing_id, new.lead_id, new.facts, new.provider,
      new.model, new.original_content, new.created_at) then
    raise exception 'The details a draft was written from cannot be changed.' using errcode = '23514';
  end if;

  if old.status <> 'draft'
     and (old.status, old.content, old.check_issues, old.check_passed)
         is distinct from
         (new.status, new.content, new.check_issues, new.check_passed) then
    raise exception 'A draft that has been reviewed cannot be changed.' using errcode = '23514';
  end if;

  -- Whoever approves or discards it is recorded, whatever the caller sends.
  if old.status = 'draft' and new.status <> 'draft' then
    new.reviewed_by := (select auth.uid());
    new.reviewed_at := now();
  end if;

  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.ai_drafts_before_update() from public, anon, authenticated;

create trigger ai_drafts_before_update
  before update on public.ai_drafts
  for each row execute function public.ai_drafts_before_update();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.ai_drafts enable row level security;

revoke all on public.ai_drafts from anon, authenticated;
grant select, insert, update on public.ai_drafts to authenticated;

create policy ai_drafts_select
  on public.ai_drafts for select to authenticated
  using (
    public.has_role('admin', 'manager')
    or (public.has_role('agent') and created_by = (select auth.uid()))
  );

-- A draft starts as a draft, made by the person asking, for something they may work on:
-- a listing they can edit, or a lead they can see (Row Level Security applies to the lead lookup).
create policy ai_drafts_insert
  on public.ai_drafts for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and status = 'draft'
    and public.has_role('agent', 'manager', 'admin')
    and (
      (kind in ('description', 'social_post') and public.can_edit_listing(listing_id::text))
      or (kind = 'follow_up' and exists (select 1 from public.leads l where l.id = lead_id))
    )
  );

create policy ai_drafts_update
  on public.ai_drafts for update to authenticated
  using (
    public.has_role('admin', 'manager')
    or (public.has_role('agent') and created_by = (select auth.uid()))
  )
  with check (
    public.has_role('admin', 'manager')
    or (public.has_role('agent') and created_by = (select auth.uid()))
  );

-- No delete policy: drafts are discarded, not deleted. They disappear with their listing or lead.

create trigger ai_drafts_audit
  after insert or update or delete on public.ai_drafts
  for each row execute function public.log_row_change();

-- ---------------------------------------------------------------------------
-- Approving a draft
-- ---------------------------------------------------------------------------
-- Runs with the caller's rights (security invoker), so Row Level Security decides who may
-- approve and who may change the listing. An approved description becomes the listing's
-- description in the same step, so the two cannot get out of step.
create function public.approve_ai_draft(p_draft_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  d public.ai_drafts%rowtype;
begin
  select * into d from public.ai_drafts where id = p_draft_id;
  if not found then
    raise exception 'Draft not found.' using errcode = 'P0002';
  end if;
  if d.status <> 'draft' then
    raise exception 'This draft has already been reviewed.' using errcode = '23514';
  end if;
  if not d.check_passed then
    raise exception 'This draft still has problems. Fix them first.' using errcode = '23514';
  end if;

  if d.kind = 'description' then
    update public.listings set description = d.content where id = d.listing_id;
    if not found then
      raise exception 'You cannot change this listing.' using errcode = '42501';
    end if;
  end if;

  update public.ai_drafts set status = 'approved' where id = d.id;
end;
$$;

revoke all on function public.approve_ai_draft(uuid) from public, anon;
grant execute on function public.approve_ai_draft(uuid) to authenticated;
