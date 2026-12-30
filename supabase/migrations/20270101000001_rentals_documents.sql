-- Phase 3: tenant applications, private documents, leases and rent tracking.
--
-- Access rules in plain words:
--   tenant           : browses available rentals (a limited view with no owner details),
--                      applies, uploads documents while the application is a draft,
--                      submits, can withdraw, and can ask for deletion. Sees only their
--                      own applications, lease and rent schedule.
--   agent            : reviews applications for their own listings (never drafts),
--                      creates and manages leases for them.
--   manager, admin   : the same for every listing. Admins also carry out deletion requests.
--   finance          : read-only view of leases and rent; no access to applications.
-- The audit log records WHO did WHAT to an application, but never the applicant's personal
-- details, so a deletion request can really remove them. Every time staff open a document,
-- that is logged too.

-- ---------------------------------------------------------------------------
-- Audit log: two new kinds of entry (a document being opened, an erasure) and a
-- trigger variant that leaves named columns out of what it records.
-- ---------------------------------------------------------------------------
alter table public.audit_log drop constraint audit_log_action_check;
alter table public.audit_log add constraint audit_log_action_check
  check (action in ('INSERT', 'UPDATE', 'DELETE', 'VIEW', 'ERASE'));

-- Usage: execute function public.log_row_change_redacted('full_name', 'phone')
create function public.log_row_change_redacted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_json jsonb;
  new_json jsonb;
begin
  if tg_op in ('UPDATE', 'DELETE') then old_json := to_jsonb(old) - tg_argv; end if;
  if tg_op in ('INSERT', 'UPDATE') then new_json := to_jsonb(new) - tg_argv; end if;

  -- Ignore updates that changed nothing we record.
  if tg_op = 'UPDATE' and old_json = new_json then
    return null;
  end if;

  insert into public.audit_log
    (actor_id, actor_role, action, table_name, record_id, old_data, new_data)
  values (
    (select auth.uid()),
    public.app_current_role(),
    tg_op,
    tg_table_name,
    coalesce(new_json, old_json) ->> 'id',
    old_json,
    new_json
  );
  return null;
end;
$$;

revoke all on function public.log_row_change_redacted() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.application_status as enum
  ('draft', 'submitted', 'in_review', 'approved', 'declined', 'withdrawn', 'erased');

create type public.document_type as enum
  ('id_document', 'proof_of_income', 'proof_of_address', 'other');

create type public.lease_status as enum ('active', 'ended');

-- ---------------------------------------------------------------------------
-- Tenants browse rentals through a view that leaves out owner details and the
-- street address. It only returns rows to a signed-in tenant.
-- ---------------------------------------------------------------------------
create view public.available_rentals
with (security_barrier = true)
as
select
  l.id, l.reference, l.title, l.description, l.property_type, l.price_cents,
  l.suburb, l.city, l.province, l.bedrooms, l.bathrooms, l.parking_spaces,
  l.floor_area_m2, l.features, l.created_at
from public.listings l
where l.listing_type = 'rent'
  and l.status = 'available'
  and public.has_role('tenant');

revoke all on public.available_rentals from anon, authenticated;
grant select on public.available_rentals to authenticated;

-- Is this listing an available rental? (text so it also works on storage paths)
create function public.is_open_rental(p_listing_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.listings l
    where l.id::text = p_listing_id
      and l.listing_type = 'rent'
      and l.status = 'available'
  );
$$;

revoke all on function public.is_open_rental(text) from public, anon;
grant execute on function public.is_open_rental(text) to authenticated;

-- Tenants can see the photos of available rentals (rows and files).
drop policy listing_photos_select on public.listing_photos;
create policy listing_photos_select
  on public.listing_photos for select to authenticated
  using (
    exists (select 1 from public.listings l where l.id = listing_id)
    or (public.has_role('tenant') and public.is_open_rental(listing_id::text))
  );

drop policy listing_photos_objects_select on storage.objects;
create policy listing_photos_objects_select
  on storage.objects for select to authenticated
  using (
    bucket_id = 'listing-photos'
    and (
      exists (
        select 1 from public.listings l
        where l.id::text = (storage.foldername(name))[1]
      )
      or public.has_role('admin', 'manager')
      or (public.has_role('tenant') and public.is_open_rental((storage.foldername(name))[1]))
    )
  );

-- ---------------------------------------------------------------------------
-- Rental applications
-- ---------------------------------------------------------------------------
create sequence public.application_ref_seq;

create table public.rental_applications (
  id                    uuid primary key default gen_random_uuid(),
  reference             text not null unique
                          default ('RA-' || lpad(nextval('public.application_ref_seq')::text, 5, '0')),
  applicant_id          uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  listing_id            uuid not null references public.listings (id) on delete restrict,
  -- What the listing looked like when they applied (filled in by a trigger), so the
  -- application still reads properly after the listing is let or changed.
  listing_reference     text not null default '',
  listing_title         text not null default '',
  listing_suburb        text not null default '',
  monthly_rent_cents    bigint not null default 0,
  -- Personal details. Cleared when the application is erased.
  full_name             text not null default '' check (length(full_name) <= 120),
  phone                 text not null default '' check (length(phone) <= 40),
  employer              text check (length(employer) <= 120),
  monthly_income_cents  bigint check (monthly_income_cents >= 0),
  occupants             smallint not null default 1 check (occupants between 1 and 20),
  move_in_date          date,
  has_pets              boolean not null default false,
  message               text check (length(message) <= 2000),
  -- POPIA: when they agreed to us processing these details.
  consent_at            timestamptz,
  status                public.application_status not null default 'draft',
  submitted_at          timestamptz,
  reviewed_by           uuid references public.profiles (id) on delete set null,
  reviewed_at           timestamptz,
  decision_note         text check (length(decision_note) <= 1000),
  erasure_requested_at  timestamptz,
  erased_at             timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create index rental_applications_applicant_idx on public.rental_applications (applicant_id);
create index rental_applications_listing_idx on public.rental_applications (listing_id);
create index rental_applications_status_idx on public.rental_applications (status);
-- One live application per person per rental.
create unique index rental_applications_one_live
  on public.rental_applications (applicant_id, listing_id)
  where status in ('draft', 'submitted', 'in_review', 'approved');

create trigger rental_applications_set_updated_at
  before update on public.rental_applications
  for each row execute function public.set_updated_at();

-- On insert: only an available rental can be applied for, the application starts as
-- a draft, and the listing details are copied in.
create function public.rental_applications_prepare()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.listings;
begin
  select * into l
  from public.listings
  where id = new.listing_id and listing_type = 'rent' and status = 'available';
  if not found then
    raise exception 'This rental is not available for applications' using errcode = 'check_violation';
  end if;

  new.listing_reference := l.reference;
  new.listing_title := l.title;
  new.listing_suburb := l.suburb;
  new.monthly_rent_cents := l.price_cents;

  -- A signed-in user cannot choose the status or the review fields. (With no
  -- signed-in user this is the demo seed or a trusted backend task.)
  if (select auth.uid()) is not null then
    new.status := 'draft';
    new.submitted_at := null;
    new.reviewed_by := null;
    new.reviewed_at := null;
    new.decision_note := null;
    new.consent_at := null;
    new.erasure_requested_at := null;
    new.erased_at := null;
  end if;
  return new;
end;
$$;

revoke all on function public.rental_applications_prepare() from public, anon, authenticated;

create trigger rental_applications_prepare
  before insert on public.rental_applications
  for each row execute function public.rental_applications_prepare();

-- ---------------------------------------------------------------------------
-- Who may see an application?
--   the applicant; an admin; or whoever manages the listing, once it is submitted
-- SECURITY DEFINER so documents and files can reuse the exact same rule.
-- ---------------------------------------------------------------------------
create function public.can_view_application(p_application_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.rental_applications a
    where a.id = p_application_id
      and (
        (a.applicant_id = (select auth.uid()) and public.has_role('tenant'))
        or public.has_role('admin')
        or (a.status <> 'draft' and public.can_edit_listing(a.listing_id::text))
      )
  );
$$;

revoke all on function public.can_view_application(uuid) from public, anon;
grant execute on function public.can_view_application(uuid) to authenticated;

alter table public.rental_applications enable row level security;

revoke all on public.rental_applications from anon, authenticated;
grant select, insert, update on public.rental_applications to authenticated;
grant usage on sequence public.application_ref_seq to authenticated;

create policy rental_applications_select
  on public.rental_applications for select to authenticated
  -- The applicant check is repeated here, without a table lookup, so that
  -- "insert ... returning" works: the helper cannot see a row created by the
  -- very statement that is running.
  using (
    (applicant_id = (select auth.uid()) and public.has_role('tenant'))
    or public.can_view_application(id)
  );

create policy rental_applications_insert
  on public.rental_applications for insert to authenticated
  with check (applicant_id = (select auth.uid()) and public.has_role('tenant'));

-- The guard trigger below decides which fields and status changes each person may make.
create policy rental_applications_update
  on public.rental_applications for update to authenticated
  using (public.can_view_application(id))
  with check (public.can_view_application(id));

-- Which changes are allowed?
--   applicant, draft        : edit their details; submit (needs consent, ID and proof of income)
--   applicant, submitted    : withdraw
--   applicant, any time     : ask for deletion (once)
--   reviewer                : submitted -> in review -> approved or declined
--   admin                   : erase
create function public.rental_applications_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  actor_role public.app_role := public.app_current_role();
  personal_changed boolean;
begin
  -- No signed-in user: the demo seed or a trusted backend task.
  if actor is null then
    return new;
  end if;

  if (new.id, new.reference, new.applicant_id, new.listing_id, new.listing_reference,
      new.listing_title, new.listing_suburb, new.monthly_rent_cents, new.created_at)
     is distinct from
     (old.id, old.reference, old.applicant_id, old.listing_id, old.listing_reference,
      old.listing_title, old.listing_suburb, old.monthly_rent_cents, old.created_at) then
    raise exception 'These fields cannot be changed' using errcode = 'check_violation';
  end if;

  if old.status = 'erased' then
    raise exception 'This application has been erased and can no longer be changed'
      using errcode = 'check_violation';
  end if;

  -- Erasure is an admin task (the erase_application function does the rest).
  if new.status = 'erased' then
    if actor_role <> 'admin' then
      raise exception 'Only an admin can erase an application' using errcode = 'insufficient_privilege';
    end if;
    new.erased_at := now();
    return new;
  end if;

  personal_changed :=
    (new.full_name, new.phone, new.employer, new.monthly_income_cents, new.occupants,
     new.move_in_date, new.has_pets, new.message, new.consent_at)
    is distinct from
    (old.full_name, old.phone, old.employer, old.monthly_income_cents, old.occupants,
     old.move_in_date, old.has_pets, old.message, old.consent_at);

  if old.applicant_id = actor and actor_role = 'tenant' then
    -- The applicant.
    if (new.reviewed_by, new.reviewed_at, new.decision_note)
       is distinct from (old.reviewed_by, old.reviewed_at, old.decision_note) then
      raise exception 'Only a reviewer can record a decision' using errcode = 'insufficient_privilege';
    end if;

    if new.erasure_requested_at is distinct from old.erasure_requested_at then
      if old.erasure_requested_at is not null then
        raise exception 'A deletion request has already been made' using errcode = 'check_violation';
      end if;
      new.erasure_requested_at := now();
    end if;

    new.submitted_at := old.submitted_at;

    if old.status = 'draft' then
      if new.status not in ('draft', 'submitted') then
        raise exception 'A draft can only be saved or submitted' using errcode = 'check_violation';
      end if;
      if new.status = 'submitted' then
        if new.consent_at is null then
          raise exception 'Please agree to the use of your details before submitting' using errcode = 'check_violation';
        end if;
        if length(trim(new.full_name)) = 0 or length(trim(new.phone)) = 0 then
          raise exception 'Add your name and phone number before submitting' using errcode = 'check_violation';
        end if;
        if not exists (select 1 from public.application_documents d where d.application_id = old.id and d.doc_type = 'id_document')
           or not exists (select 1 from public.application_documents d where d.application_id = old.id and d.doc_type = 'proof_of_income') then
          raise exception 'Add your ID document and proof of income before submitting' using errcode = 'check_violation';
        end if;
        new.submitted_at := now();
      end if;
    else
      -- Once submitted, the details are frozen.
      if personal_changed then
        raise exception 'A submitted application cannot be edited' using errcode = 'check_violation';
      end if;
      if new.status <> old.status
         and not (old.status in ('submitted', 'in_review') and new.status = 'withdrawn') then
        raise exception 'This application can only be withdrawn while it is under review' using errcode = 'check_violation';
      end if;
    end if;
    return new;
  end if;

  if public.can_edit_listing(old.listing_id::text) then
    -- A reviewer.
    if old.status = 'draft' then
      raise exception 'A draft application is still being completed by the applicant' using errcode = 'check_violation';
    end if;
    if personal_changed
       or new.erasure_requested_at is distinct from old.erasure_requested_at
       or new.submitted_at is distinct from old.submitted_at then
      raise exception 'Reviewers cannot change the applicant''s details' using errcode = 'insufficient_privilege';
    end if;

    if new.status <> old.status then
      if not (
        (old.status = 'submitted' and new.status in ('in_review', 'approved', 'declined'))
        or (old.status = 'in_review' and new.status in ('approved', 'declined'))
      ) then
        raise exception 'That status change is not allowed' using errcode = 'check_violation';
      end if;
      new.reviewed_by := actor;
      new.reviewed_at := now();
    end if;
    return new;
  end if;

  raise exception 'You cannot change this application' using errcode = 'insufficient_privilege';
end;
$$;

create trigger rental_applications_guard
  before update on public.rental_applications
  for each row execute function public.rental_applications_guard();

-- The audit log records who did what, without the applicant's personal details.
create trigger rental_applications_audit
  after insert or update or delete on public.rental_applications
  for each row execute function public.log_row_change_redacted(
    'full_name', 'phone', 'employer', 'monthly_income_cents', 'occupants',
    'move_in_date', 'has_pets', 'message'
  );

-- ---------------------------------------------------------------------------
-- Application documents (the rows; the files live in Storage)
-- ---------------------------------------------------------------------------
create table public.application_documents (
  id              uuid primary key default gen_random_uuid(),
  application_id  uuid not null references public.rental_applications (id) on delete cascade,
  doc_type        public.document_type not null,
  -- The name the file had on the applicant's phone or computer.
  file_name       text not null check (length(file_name) between 1 and 200),
  -- Path inside the application-documents bucket: <application id>/<random name>
  storage_path    text not null unique,
  content_type    text not null,
  size_bytes      bigint not null check (size_bytes > 0),
  uploaded_by     uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at      timestamptz not null default now(),
  constraint application_documents_path_in_folder
    check (storage_path like (application_id::text || '/%'))
);

create index application_documents_application_idx on public.application_documents (application_id);

-- At most 10 documents per application.
create function public.application_documents_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.application_documents where application_id = new.application_id) >= 10 then
    raise exception 'An application can have at most 10 documents' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger application_documents_limit
  before insert on public.application_documents
  for each row execute function public.application_documents_limit();

alter table public.application_documents enable row level security;

revoke all on public.application_documents from anon, authenticated;
grant select, insert, delete on public.application_documents to authenticated;

create policy application_documents_select
  on public.application_documents for select to authenticated
  using (public.can_view_application(application_id));

-- Only the applicant, and only while the application is still a draft.
create policy application_documents_insert
  on public.application_documents for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and exists (
      select 1 from public.rental_applications a
      where a.id = application_id
        and a.applicant_id = (select auth.uid())
        and a.status = 'draft'
    )
  );

create policy application_documents_delete
  on public.application_documents for delete to authenticated
  using (
    exists (
      select 1 from public.rental_applications a
      where a.id = application_id
        and a.applicant_id = (select auth.uid())
        and a.status = 'draft'
    )
  );

create trigger application_documents_audit
  after insert or update or delete on public.application_documents
  for each row execute function public.log_row_change_redacted('file_name', 'storage_path');

-- ---------------------------------------------------------------------------
-- Storage: a private bucket for applicant documents, 10 MB each.
-- Files are encrypted at rest by Supabase Storage. They are never public: the app
-- hands out a link that lasts one minute, only after the rules below say yes.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('application-documents', 'application-documents', false, 10485760,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy application_documents_objects_select
  on storage.objects for select to authenticated
  using (
    bucket_id = 'application-documents'
    -- The subquery is filtered by the applications' own policy, so a file is visible
    -- exactly when its application is.
    and exists (
      select 1 from public.rental_applications a
      where a.id::text = (storage.foldername(name))[1]
    )
  );

create policy application_documents_objects_insert
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'application-documents'
    and exists (
      select 1 from public.rental_applications a
      where a.id::text = (storage.foldername(name))[1]
        and a.applicant_id = (select auth.uid())
        and a.status = 'draft'
    )
  );

create policy application_documents_objects_delete
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'application-documents'
    and (
      public.has_role('admin')
      or exists (
        select 1 from public.rental_applications a
        where a.id::text = (storage.foldername(name))[1]
          and a.applicant_id = (select auth.uid())
          and a.status = 'draft'
      )
    )
  );

-- ---------------------------------------------------------------------------
-- Logging that staff opened a document. Not logged for the applicant themselves.
-- ---------------------------------------------------------------------------
create function public.record_document_view(p_document_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.application_documents;
  applicant uuid;
begin
  select * into d from public.application_documents where id = p_document_id;
  if not found or not public.can_view_application(d.application_id) then
    raise exception 'Document not found' using errcode = 'insufficient_privilege';
  end if;

  select a.applicant_id into applicant from public.rental_applications a where a.id = d.application_id;
  if applicant = (select auth.uid()) then
    return;
  end if;

  insert into public.audit_log (actor_id, actor_role, action, table_name, record_id, new_data)
  values (
    (select auth.uid()), public.app_current_role(), 'VIEW', 'application_documents', d.id::text,
    jsonb_build_object('application_id', d.application_id, 'doc_type', d.doc_type)
  );
end;
$$;

revoke all on function public.record_document_view(uuid) from public, anon;
grant execute on function public.record_document_view(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Deletion on request (POPIA). Admin only. The app removes the files through the
-- Storage API first; this clears the document rows and the personal details, keeps
-- a minimal shell (reference, status, dates) and writes an ERASE entry to the log.
-- ---------------------------------------------------------------------------
create function public.erase_application(p_application_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.rental_applications;
begin
  if not public.has_role('admin') then
    raise exception 'Only an admin can erase an application' using errcode = 'insufficient_privilege';
  end if;

  select * into a from public.rental_applications where id = p_application_id;
  if not found then
    raise exception 'Application not found' using errcode = 'no_data_found';
  end if;
  if a.status = 'erased' then
    return;
  end if;

  delete from public.application_documents where application_id = p_application_id;

  update public.rental_applications
  set status = 'erased',
      full_name = 'Erased applicant',
      phone = '',
      employer = null,
      monthly_income_cents = null,
      message = null,
      move_in_date = null,
      has_pets = false,
      occupants = 1,
      decision_note = null
  where id = p_application_id;

  insert into public.audit_log (actor_id, actor_role, action, table_name, record_id, new_data)
  values (
    (select auth.uid()), public.app_current_role(), 'ERASE', 'rental_applications', p_application_id::text,
    jsonb_build_object('reference', a.reference, 'requested_at', a.erasure_requested_at)
  );
end;
$$;

revoke all on function public.erase_application(uuid) from public, anon;
grant execute on function public.erase_application(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Leases and rent
-- ---------------------------------------------------------------------------
create sequence public.lease_ref_seq;

create table public.leases (
  id                  uuid primary key default gen_random_uuid(),
  reference           text not null unique
                        default ('LS-' || lpad(nextval('public.lease_ref_seq')::text, 5, '0')),
  listing_id          uuid not null references public.listings (id) on delete restrict,
  application_id      uuid unique references public.rental_applications (id) on delete set null,
  tenant_id           uuid not null references public.profiles (id) on delete restrict,
  -- Copied when the lease is made: the lease is a record we keep even if the
  -- application is erased.
  tenant_name         text not null,
  tenant_phone        text not null default '',
  -- The property, as it was when the lease was made (finance cannot read listings).
  listing_reference   text not null default '',
  listing_title       text not null default '',
  listing_suburb      text not null default '',
  start_date          date not null,
  end_date            date not null,
  monthly_rent_cents  bigint not null check (monthly_rent_cents > 0),
  deposit_cents       bigint not null default 0 check (deposit_cents >= 0),
  -- Day of the month rent is due (1 to 28, so every month has it).
  rent_due_day        smallint not null default 1 check (rent_due_day between 1 and 28),
  status              public.lease_status not null default 'active',
  renewal_count       smallint not null default 0,
  notes               text check (length(notes) <= 1000),
  agent_id            uuid references public.profiles (id) on delete set null,
  created_by          uuid references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint leases_term_valid check (
    end_date > start_date and end_date <= (start_date + interval '60 months')::date
  )
);

create index leases_listing_idx on public.leases (listing_id);
create index leases_tenant_idx on public.leases (tenant_id);
create index leases_agent_idx on public.leases (agent_id);
create index leases_end_idx on public.leases (end_date) where status = 'active';
-- A property has one active lease at a time.
create unique index leases_one_active_per_listing on public.leases (listing_id) where status = 'active';

create trigger leases_set_updated_at
  before update on public.leases
  for each row execute function public.set_updated_at();

create table public.rent_charges (
  id                 uuid primary key default gen_random_uuid(),
  lease_id           uuid not null references public.leases (id) on delete cascade,
  -- First day of the month this rent is for.
  period             date not null check (extract(day from period) = 1),
  due_date           date not null,
  amount_due_cents   bigint not null check (amount_due_cents > 0),
  amount_paid_cents  bigint not null default 0 check (amount_paid_cents >= 0),
  paid_on            date,
  note               text check (length(note) <= 300),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint rent_charges_one_per_month unique (lease_id, period)
);

create index rent_charges_due_idx on public.rent_charges (due_date);

create trigger rent_charges_set_updated_at
  before update on public.rent_charges
  for each row execute function public.set_updated_at();

-- Create the missing monthly charges for a lease. Internal: only other functions
-- here (and the demo seed) call it. The first and last months are charged in full.
create function public.generate_rent_charges(p_lease_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.rent_charges (lease_id, period, due_date, amount_due_cents)
  select l.id, m::date, (m::date + (l.rent_due_day - 1)), l.monthly_rent_cents
  from public.leases l,
       generate_series(date_trunc('month', l.start_date::timestamp),
                       date_trunc('month', l.end_date::timestamp),
                       interval '1 month') as m
  where l.id = p_lease_id
  on conflict (lease_id, period) do nothing;
$$;

revoke all on function public.generate_rent_charges(uuid) from public, anon, authenticated;

-- Ending a lease drops the charges that have not fallen due and have no payment.
create function public.leases_on_end()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.rent_charges
  where lease_id = new.id and due_date > current_date and amount_paid_cents = 0;
  return null;
end;
$$;

revoke all on function public.leases_on_end() from public, anon, authenticated;

create trigger leases_on_end
  after update of status on public.leases
  for each row
  when (old.status = 'active' and new.status = 'ended')
  execute function public.leases_on_end();

alter table public.leases enable row level security;
alter table public.rent_charges enable row level security;

revoke all on public.leases, public.rent_charges from anon, authenticated;
grant select on public.leases, public.rent_charges to authenticated;
-- Dates, rent and the term only change through renew_lease; staff can end a lease
-- and keep notes, and record what was paid.
grant update (status, notes) on public.leases to authenticated;
grant update (amount_paid_cents, paid_on, note) on public.rent_charges to authenticated;

create policy leases_select
  on public.leases for select to authenticated
  using (
    public.has_role('admin', 'manager', 'finance')
    or (public.has_role('agent') and public.can_edit_listing(listing_id::text))
    or (public.has_role('tenant') and tenant_id = (select auth.uid()))
  );

create policy leases_update
  on public.leases for update to authenticated
  using (public.can_edit_listing(listing_id::text))
  with check (public.can_edit_listing(listing_id::text));

create policy rent_charges_select
  on public.rent_charges for select to authenticated
  using (exists (select 1 from public.leases l where l.id = lease_id));

create policy rent_charges_update
  on public.rent_charges for update to authenticated
  using (exists (select 1 from public.leases l where l.id = lease_id and public.can_edit_listing(l.listing_id::text)))
  with check (exists (select 1 from public.leases l where l.id = lease_id and public.can_edit_listing(l.listing_id::text)));

create trigger leases_audit
  after insert or update or delete on public.leases
  for each row execute function public.log_row_change();

create trigger rent_charges_audit
  after insert or update or delete on public.rent_charges
  for each row execute function public.log_row_change();

-- Turn an approved application into a lease: one step that creates the lease, the
-- rent schedule, and marks the rental as let.
create function public.create_lease_from_application(
  p_application_id uuid,
  p_start date,
  p_end date,
  p_rent_cents bigint,
  p_deposit_cents bigint,
  p_due_day smallint
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.rental_applications;
  l public.listings;
  new_id uuid;
begin
  select * into a from public.rental_applications where id = p_application_id;
  if not found or not public.can_edit_listing(a.listing_id::text) then
    raise exception 'Application not found' using errcode = 'insufficient_privilege';
  end if;
  if a.status <> 'approved' then
    raise exception 'Only an approved application can become a lease' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.leases where application_id = p_application_id) then
    raise exception 'This application already has a lease' using errcode = 'check_violation';
  end if;

  select * into l from public.listings where id = a.listing_id;

  insert into public.leases
    (listing_id, application_id, tenant_id, tenant_name, tenant_phone,
     listing_reference, listing_title, listing_suburb, start_date, end_date,
     monthly_rent_cents, deposit_cents, rent_due_day, agent_id, created_by)
  values
    (a.listing_id, a.id, a.applicant_id, a.full_name, a.phone,
     a.listing_reference, a.listing_title, a.listing_suburb, p_start, p_end,
     p_rent_cents, p_deposit_cents, p_due_day, coalesce(l.agent_id, (select auth.uid())), (select auth.uid()))
  returning id into new_id;

  perform public.generate_rent_charges(new_id);
  update public.listings set status = 'let' where id = a.listing_id;
  return new_id;
end;
$$;

revoke all on function public.create_lease_from_application(uuid, date, date, bigint, bigint, smallint) from public, anon;
grant execute on function public.create_lease_from_application(uuid, date, date, bigint, bigint, smallint) to authenticated;

-- Renew: move the end date forward (and optionally change the rent for the new months).
create function public.renew_lease(p_lease_id uuid, p_new_end date, p_new_rent_cents bigint default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.leases;
begin
  select * into l from public.leases where id = p_lease_id;
  if not found or not public.can_edit_listing(l.listing_id::text) then
    raise exception 'Lease not found' using errcode = 'insufficient_privilege';
  end if;
  if l.status <> 'active' then
    raise exception 'Only an active lease can be renewed' using errcode = 'check_violation';
  end if;
  if p_new_end <= l.end_date then
    raise exception 'The new end date must be after the current one' using errcode = 'check_violation';
  end if;
  if p_new_rent_cents is not null and p_new_rent_cents <= 0 then
    raise exception 'The rent must be more than zero' using errcode = 'check_violation';
  end if;

  update public.leases
  set end_date = p_new_end,
      monthly_rent_cents = coalesce(p_new_rent_cents, monthly_rent_cents),
      renewal_count = renewal_count + 1
  where id = p_lease_id;

  perform public.generate_rent_charges(p_lease_id);
end;
$$;

revoke all on function public.renew_lease(uuid, date, bigint) from public, anon;
grant execute on function public.renew_lease(uuid, date, bigint) to authenticated;
