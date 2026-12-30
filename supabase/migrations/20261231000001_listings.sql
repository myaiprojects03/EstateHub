-- Phase 2: listings, photos, search support, buyer matching, import storage.
-- Access rules in plain words:
--   admin, manager : see and change every listing, including drafts
--   agent          : sees every listing that is not a draft, plus their own drafts;
--                    can create and change only their own listings
--   finance, tenant: no access yet (tenant browsing of rentals is decided in Phase 3)
-- Photos follow the listing: whoever can see a listing can see its photos, and
-- whoever can edit it can add or remove them. The photo bucket is private; the
-- app hands out short-lived signed links.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.listing_type as enum ('sale', 'rent');

create type public.property_type as enum ('house', 'apartment', 'townhouse', 'land', 'commercial');

create type public.listing_status as enum
  ('draft', 'available', 'under_offer', 'sold', 'let', 'withdrawn');

-- ---------------------------------------------------------------------------
-- Listings
-- ---------------------------------------------------------------------------
create sequence public.listing_ref_seq;

create table public.listings (
  id              uuid primary key default gen_random_uuid(),
  -- Short human reference, for example EH-00042.
  reference       text not null unique
                    default ('EH-' || lpad(nextval('public.listing_ref_seq')::text, 5, '0')),
  -- The id this listing has in an imported file, so re-importing updates it
  -- instead of creating a duplicate.
  external_ref    text,
  title           text not null check (length(trim(title)) > 0),
  description     text not null default '',
  listing_type    public.listing_type not null,
  property_type   public.property_type not null,
  status          public.listing_status not null default 'draft',
  -- Sale price, or monthly rent for a rental. Integer cents (ZAR).
  price_cents     bigint not null check (price_cents > 0),
  address_line    text,
  suburb          text not null check (length(trim(suburb)) > 0),
  city            text not null check (length(trim(city)) > 0),
  province        text,
  bedrooms        smallint check (bedrooms between 0 and 50),
  bathrooms       numeric(3, 1) check (bathrooms between 0 and 50),
  parking_spaces  smallint check (parking_spaces between 0 and 50),
  floor_area_m2   integer check (floor_area_m2 > 0),
  stand_size_m2   integer check (stand_size_m2 > 0),
  -- Tags from a fixed list kept in the app (pool, garden, security, ...).
  features        text[] not null default '{}',
  -- The seller or landlord. Only people who can see the listing can see this.
  owner_name      text,
  owner_contact   text,
  -- The agent responsible for the listing.
  agent_id        uuid references public.profiles (id) on delete set null default auth.uid(),
  created_by      uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  -- A sale ends as "sold", a rental ends as "let".
  constraint listings_status_fits_type check (
    (listing_type = 'sale' and status <> 'let')
    or (listing_type = 'rent' and status <> 'sold')
  ),
  constraint listings_agent_external_ref_key unique (agent_id, external_ref)
);

create index listings_status_idx on public.listings (status);
create index listings_type_status_idx on public.listings (listing_type, status);
create index listings_price_idx on public.listings (price_cents);
create index listings_suburb_idx on public.listings (lower(suburb));
create index listings_city_idx on public.listings (lower(city));
create index listings_features_idx on public.listings using gin (features);
create index listings_agent_idx on public.listings (agent_id);

create trigger listings_set_updated_at
  before update on public.listings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Helper: may the signed-in user change this listing?
-- Takes text so it can also be used on storage paths without a risky cast.
-- SECURITY DEFINER so it can look at the row whatever its visibility; it only
-- ever answers yes or no.
-- ---------------------------------------------------------------------------
create function public.can_edit_listing(p_listing_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.listings l
    where l.id::text = p_listing_id
      and (
        public.has_role('admin', 'manager')
        or (public.has_role('agent') and l.agent_id = (select auth.uid()))
      )
  );
$$;

revoke all on function public.can_edit_listing(text) from public, anon;
grant execute on function public.can_edit_listing(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Listings: Row Level Security
-- ---------------------------------------------------------------------------
alter table public.listings enable row level security;

revoke all on public.listings from anon, authenticated;
grant select, insert, update, delete on public.listings to authenticated;
grant usage on sequence public.listing_ref_seq to authenticated;

create policy listings_select
  on public.listings for select to authenticated
  using (
    public.has_role('admin', 'manager')
    or (
      public.has_role('agent')
      and (status <> 'draft' or agent_id = (select auth.uid()))
    )
  );

-- An agent can only create a listing for themselves.
create policy listings_insert
  on public.listings for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (
      public.has_role('admin', 'manager')
      or (public.has_role('agent') and agent_id = (select auth.uid()))
    )
  );

-- WITH CHECK means an agent cannot hand a listing to someone else.
create policy listings_update
  on public.listings for update to authenticated
  using (
    public.has_role('admin', 'manager')
    or (public.has_role('agent') and agent_id = (select auth.uid()))
  )
  with check (
    public.has_role('admin', 'manager')
    or (public.has_role('agent') and agent_id = (select auth.uid()))
  );

-- Removing a listing is for managers and admins. Agents withdraw instead.
create policy listings_delete
  on public.listings for delete to authenticated
  using (public.has_role('admin', 'manager'));

create trigger listings_audit
  after insert or update or delete on public.listings
  for each row execute function public.log_row_change();

-- ---------------------------------------------------------------------------
-- Listing photos (the rows; the files live in Storage)
-- ---------------------------------------------------------------------------
create table public.listing_photos (
  id            uuid primary key default gen_random_uuid(),
  listing_id    uuid not null references public.listings (id) on delete cascade,
  -- Path inside the listing-photos bucket: <listing id>/<file name>
  storage_path  text not null unique,
  alt_text      text not null default '',
  -- The photo with the lowest position is the cover.
  position      integer not null default 0,
  created_by    uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now(),
  constraint listing_photos_path_in_listing_folder
    check (storage_path like (listing_id::text || '/%'))
);

create index listing_photos_listing_idx on public.listing_photos (listing_id, position);

-- At most 20 photos per listing.
create function public.listing_photos_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.listing_photos where listing_id = new.listing_id) >= 20 then
    raise exception 'A listing can have at most 20 photos' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger listing_photos_limit
  before insert on public.listing_photos
  for each row execute function public.listing_photos_limit();

alter table public.listing_photos enable row level security;

revoke all on public.listing_photos from anon, authenticated;
grant select, insert, update, delete on public.listing_photos to authenticated;

-- The subquery on listings is itself filtered by listings' own policies, so a
-- photo is visible exactly when its listing is.
create policy listing_photos_select
  on public.listing_photos for select to authenticated
  using (exists (select 1 from public.listings l where l.id = listing_id));

create policy listing_photos_insert
  on public.listing_photos for insert to authenticated
  with check (public.can_edit_listing(listing_id::text) and created_by = (select auth.uid()));

create policy listing_photos_update
  on public.listing_photos for update to authenticated
  using (public.can_edit_listing(listing_id::text))
  with check (public.can_edit_listing(listing_id::text));

create policy listing_photos_delete
  on public.listing_photos for delete to authenticated
  using (public.can_edit_listing(listing_id::text));

-- ---------------------------------------------------------------------------
-- Storage buckets
--   listing-photos : private, images only, 5 MB each
--   imports        : private, CSV or JSON feeds, 2 MB each, one folder per user
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('listing-photos', 'listing-photos', false, 5242880,
    array['image/jpeg', 'image/png', 'image/webp']),
  ('imports', 'imports', false, 2097152,
    array['text/csv', 'application/csv', 'application/vnd.ms-excel', 'application/json', 'text/plain'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Photos: path is <listing id>/<file name>.
create policy listing_photos_objects_select
  on storage.objects for select to authenticated
  using (
    bucket_id = 'listing-photos'
    and (
      exists (
        select 1 from public.listings l
        where l.id::text = (storage.foldername(name))[1]
      )
      -- Managers and admins can also see files whose listing is gone, to clean them up.
      or public.has_role('admin', 'manager')
    )
  );

create policy listing_photos_objects_insert
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'listing-photos'
    and public.can_edit_listing((storage.foldername(name))[1])
  );

create policy listing_photos_objects_update
  on storage.objects for update to authenticated
  using (
    bucket_id = 'listing-photos'
    and public.can_edit_listing((storage.foldername(name))[1])
  )
  with check (
    bucket_id = 'listing-photos'
    and public.can_edit_listing((storage.foldername(name))[1])
  );

-- Managers and admins can also remove files whose listing is already gone, so
-- deleting a listing never leaves its photos behind.
create policy listing_photos_objects_delete
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'listing-photos'
    and (
      public.can_edit_listing((storage.foldername(name))[1])
      or public.has_role('admin', 'manager')
    )
  );

-- Imports: path is <user id>/<file name>. You can only touch your own folder.
create policy imports_objects_select
  on storage.objects for select to authenticated
  using (
    bucket_id = 'imports'
    and public.has_role('admin', 'manager', 'agent')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy imports_objects_insert
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'imports'
    and public.has_role('admin', 'manager', 'agent')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy imports_objects_delete
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'imports'
    and public.has_role('admin', 'manager', 'agent')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- ---------------------------------------------------------------------------
-- Buyer matching
-- Both functions run with the caller's rights (security invoker), so an agent
-- only ever matches against leads they own and listings they may see.
--   A buying lead matches sale listings; a renting lead matches rentals.
--   Only "available" listings match. The lead's budget must include the price
--   (an empty minimum or maximum means no limit). If the lead named areas, the
--   listing's suburb or city must be one of them.
-- ---------------------------------------------------------------------------
create function public.match_listings_for_lead(p_lead_id uuid)
returns table (
  listing_id     uuid,
  reference      text,
  title          text,
  listing_type   public.listing_type,
  property_type  public.property_type,
  suburb         text,
  city           text,
  price_cents    bigint,
  bedrooms       smallint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select li.id, li.reference, li.title, li.listing_type, li.property_type,
         li.suburb, li.city, li.price_cents, li.bedrooms
  from public.leads le
  join public.listings li
    on li.status = 'available'
   and (
        (le.interest = 'buy'  and li.listing_type = 'sale')
     or (le.interest = 'rent' and li.listing_type = 'rent')
   )
   and (le.budget_min_cents is null or li.price_cents >= le.budget_min_cents)
   and (le.budget_max_cents is null or li.price_cents <= le.budget_max_cents)
   and (
        cardinality(le.preferred_areas) = 0
     or exists (
          select 1
          from unnest(le.preferred_areas) as a
          where lower(trim(a)) in (lower(trim(li.suburb)), lower(trim(li.city)))
        )
   )
  where le.id = p_lead_id
  order by li.price_cents, li.reference
  limit 20;
$$;

create function public.match_leads_for_listing(p_listing_id uuid)
returns table (
  lead_id           uuid,
  full_name         text,
  interest          public.lead_interest,
  stage             public.lead_stage,
  budget_min_cents  bigint,
  budget_max_cents  bigint,
  preferred_areas   text[]
)
language sql
stable
security invoker
set search_path = ''
as $$
  select le.id, le.full_name, le.interest, le.stage,
         le.budget_min_cents, le.budget_max_cents, le.preferred_areas
  from public.listings li
  join public.leads le
    on le.stage not in ('closed_won', 'closed_lost')
   and (
        (le.interest = 'buy'  and li.listing_type = 'sale')
     or (le.interest = 'rent' and li.listing_type = 'rent')
   )
   and (le.budget_min_cents is null or li.price_cents >= le.budget_min_cents)
   and (le.budget_max_cents is null or li.price_cents <= le.budget_max_cents)
   and (
        cardinality(le.preferred_areas) = 0
     or exists (
          select 1
          from unnest(le.preferred_areas) as a
          where lower(trim(a)) in (lower(trim(li.suburb)), lower(trim(li.city)))
        )
   )
  where li.id = p_listing_id
    and li.status = 'available'
  order by le.created_at
  limit 50;
$$;

revoke all on function public.match_listings_for_lead(uuid) from public, anon;
revoke all on function public.match_leads_for_listing(uuid) from public, anon;
grant execute on function public.match_listings_for_lead(uuid) to authenticated;
grant execute on function public.match_leads_for_listing(uuid) to authenticated;
