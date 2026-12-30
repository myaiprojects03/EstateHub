-- Phase 1, migration 1: roles, profiles, helper functions, audit log.
-- Security model: every table has Row Level Security (RLS) enabled and
-- nothing is readable by `anon`. Access is decided by the user's role in
-- public.profiles, never by anything the browser sends.

-- ---------------------------------------------------------------------------
-- Roles
-- ---------------------------------------------------------------------------
create type public.app_role as enum ('agent', 'manager', 'finance', 'tenant', 'admin');

-- ---------------------------------------------------------------------------
-- Profiles (one row per auth user)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  full_name   text not null default '',
  -- Least privilege: everyone starts as a tenant. Only an admin can promote.
  role        public.app_role not null default 'tenant',
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Role helpers used by RLS policies
-- SECURITY DEFINER so they can read profiles without recursing into the
-- profiles policies. An inactive user has no role, so passes no checks.
-- ---------------------------------------------------------------------------
create function public.app_current_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = (select auth.uid())
    and p.is_active
$$;

create function public.has_role(variadic allowed public.app_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.app_current_role() = any (allowed), false)
$$;

revoke all on function public.app_current_role() from public, anon;
revoke all on function public.has_role(public.app_role[]) from public, anon;
grant execute on function public.app_current_role() to authenticated;
grant execute on function public.has_role(public.app_role[]) to authenticated;

-- ---------------------------------------------------------------------------
-- Create a profile whenever someone signs up.
-- The role is ALWAYS 'tenant' here; sign-up data can never choose a role.
-- ---------------------------------------------------------------------------
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    'tenant'
  );
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Only an admin may change role, active status or email on a profile.
-- Runs for signed-in users; direct database sessions (migrations, SQL editor,
-- service role) have no auth.uid() and are allowed, which is how the first
-- admin is created.
-- ---------------------------------------------------------------------------
create function public.guard_profile_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
     and public.app_current_role() is distinct from 'admin' then
    if new.id is distinct from old.id
       or new.role is distinct from old.role
       or new.is_active is distinct from old.is_active
       or new.email is distinct from old.email then
      raise exception 'Only an admin can change role, status or email'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.guard_profile_update() from public, anon, authenticated;

create trigger profiles_guard_update
  before update on public.profiles
  for each row execute function public.guard_profile_update();

-- ---------------------------------------------------------------------------
-- RLS for profiles
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;

revoke all on public.profiles from anon, authenticated;
grant select, update on public.profiles to authenticated;

-- You can see your own profile. Admin, manager and finance can see everyone
-- (managers assign leads to agents; finance needs agent names).
create policy profiles_select
  on public.profiles for select to authenticated
  using (
    id = (select auth.uid())
    or public.has_role('admin', 'manager', 'finance')
  );

-- You can edit your own profile (the trigger above blocks role/status/email).
create policy profiles_update_own
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy profiles_update_admin
  on public.profiles for update to authenticated
  using (public.has_role('admin'))
  with check (public.has_role('admin'));

-- ---------------------------------------------------------------------------
-- Audit log: append-only record of who changed what.
-- Written only by the trigger below; no one can insert, update or delete
-- rows through the API. Only admins can read it.
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id          bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id    uuid,
  actor_role  public.app_role,
  action      text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  table_name  text not null,
  record_id   text,
  old_data    jsonb,
  new_data    jsonb
);

create index audit_log_table_record_idx on public.audit_log (table_name, record_id);
create index audit_log_occurred_at_idx on public.audit_log (occurred_at desc);

alter table public.audit_log enable row level security;

revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;

create policy audit_log_select_admin
  on public.audit_log for select to authenticated
  using (public.has_role('admin'));

create function public.log_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_json jsonb;
begin
  if tg_op = 'DELETE' then
    row_json := to_jsonb(old);
  else
    row_json := to_jsonb(new);
  end if;

  -- Ignore updates that changed nothing.
  if tg_op = 'UPDATE' and to_jsonb(old) = to_jsonb(new) then
    return null;
  end if;

  insert into public.audit_log
    (actor_id, actor_role, action, table_name, record_id, old_data, new_data)
  values (
    (select auth.uid()),
    public.app_current_role(),
    tg_op,
    tg_table_name,
    row_json ->> 'id',
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return null;
end;
$$;

revoke all on function public.log_row_change() from public, anon, authenticated;

create trigger profiles_audit
  after insert or update or delete on public.profiles
  for each row execute function public.log_row_change();
