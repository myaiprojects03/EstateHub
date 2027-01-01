-- POPIA review fixes.
--
-- 1. The audit log is append-only, so anything written to it cannot be deleted later.
--    Until now the triggers on profiles, leads, prospects, leases, listings, commissions
--    and AI drafts copied whole rows into it, names, email addresses, phone numbers and
--    owner details included. A person erased on request would still be in the log.
--    These tables now use the redacted trigger, which records what changed and who did
--    it but leaves the personal columns out, and the entries already written are scrubbed.
-- 2. Deletion on request existed only for rental applications. An admin can now also
--    erase a lead or a prospect.

-- ---------------------------------------------------------------------------
-- 1a. Redacted audit triggers
-- ---------------------------------------------------------------------------
drop trigger profiles_audit on public.profiles;
create trigger profiles_audit
  after insert or update or delete on public.profiles
  for each row execute function public.log_row_change_redacted('email', 'full_name');

drop trigger leads_audit on public.leads;
create trigger leads_audit
  after insert or update or delete on public.leads
  for each row execute function public.log_row_change_redacted('full_name', 'email', 'phone', 'consent_note', 'notes');

drop trigger prospects_audit on public.prospects;
create trigger prospects_audit
  after insert or update or delete on public.prospects
  for each row execute function public.log_row_change_redacted('full_name', 'email', 'phone', 'notes');

drop trigger leases_audit on public.leases;
create trigger leases_audit
  after insert or update or delete on public.leases
  for each row execute function public.log_row_change_redacted('tenant_name', 'tenant_phone', 'notes');

drop trigger listings_audit on public.listings;
create trigger listings_audit
  after insert or update or delete on public.listings
  for each row execute function public.log_row_change_redacted('owner_name', 'owner_contact');

drop trigger commissions_audit on public.commissions;
create trigger commissions_audit
  after insert or update or delete on public.commissions
  for each row execute function public.log_row_change_redacted('lead_name');

drop trigger ai_drafts_audit on public.ai_drafts;
create trigger ai_drafts_audit
  after insert or update or delete on public.ai_drafts
  for each row execute function public.log_row_change_redacted('content', 'original_content', 'facts');

-- ---------------------------------------------------------------------------
-- 1b. Scrub the entries written before this change.
-- (Runs as the migration owner; nobody can change the log through the API.)
-- ---------------------------------------------------------------------------
do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('profiles',    array['email', 'full_name']),
      ('leads',       array['full_name', 'email', 'phone', 'consent_note', 'notes']),
      ('prospects',   array['full_name', 'email', 'phone', 'notes']),
      ('leases',      array['tenant_name', 'tenant_phone', 'notes']),
      ('listings',    array['owner_name', 'owner_contact']),
      ('commissions', array['lead_name']),
      ('ai_drafts',   array['content', 'original_content', 'facts'])
    ) as v(table_name, keys)
  loop
    update public.audit_log
    set old_data = old_data - t.keys,
        new_data = new_data - t.keys
    where table_name = t.table_name;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Deletion on request for leads and prospects. Admin only.
-- A lead's notes, follow-ups and AI drafts go with it. A commission worked out from the
-- lead stays as a financial record (it keeps the buyer's name as it was, and loses its
-- link to the lead). The erasure is written to the audit log without personal details.
-- ---------------------------------------------------------------------------
create function public.erase_lead(p_lead_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_role('admin') then
    raise exception 'Only an admin can erase a lead' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.leads where id = p_lead_id) then
    raise exception 'Lead not found' using errcode = 'no_data_found';
  end if;

  delete from public.leads where id = p_lead_id;

  insert into public.audit_log (actor_id, actor_role, action, table_name, record_id)
  values ((select auth.uid()), public.app_current_role(), 'ERASE', 'leads', p_lead_id::text);
end;
$$;

revoke all on function public.erase_lead(uuid) from public, anon;
grant execute on function public.erase_lead(uuid) to authenticated;

create function public.erase_prospect(p_prospect_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_role('admin') then
    raise exception 'Only an admin can erase a prospect' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.prospects where id = p_prospect_id) then
    raise exception 'Prospect not found' using errcode = 'no_data_found';
  end if;

  delete from public.prospects where id = p_prospect_id;

  insert into public.audit_log (actor_id, actor_role, action, table_name, record_id)
  values ((select auth.uid()), public.app_current_role(), 'ERASE', 'prospects', p_prospect_id::text);
end;
$$;

revoke all on function public.erase_prospect(uuid) from public, anon;
grant execute on function public.erase_prospect(uuid) to authenticated;
