-- Run after 20261211160000_lostlink_setup.sql. This migration preserves all rows.
begin;

alter table public.lostlink_notifications
  add column if not exists claim_id uuid references public.lostlink_claims(id) on delete cascade;
alter table public.lostlink_notifications
  drop constraint if exists lostlink_notifications_kind_check,
  drop constraint if exists lostlink_notifications_recipient_id_report_id_kind_key;
alter table public.lostlink_notifications
  add constraint lostlink_notifications_kind_check check (
    (kind in ('report_submitted', 'claim_submitted') and claim_id is null)
    or (kind in ('claim_received', 'claim_approved', 'claim_rejected') and claim_id is not null)
  );
create unique index if not exists lostlink_notifications_submission_key
  on public.lostlink_notifications (recipient_id, report_id, kind) where claim_id is null;
create unique index if not exists lostlink_notifications_claim_event_key
  on public.lostlink_notifications (claim_id, kind) where claim_id is not null;

create or replace function lostlink_private.notify_finder() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Recheck availability while holding a lock that conflicts with a review decision.
  perform 1 from public.lostlink_reports r
  where r.id = new.report_id and r.report_type = 'Found' and r.status = 'Active'
    and r.user_id <> new.claimant_user_id
  for share;
  if not found then
    raise exception 'This report is no longer available for claims' using errcode = '55000';
  end if;
  insert into public.lostlink_notifications (recipient_id, report_id, claim_id, kind, message, created_at)
  select r.user_id, r.id, new.id, 'claim_received',
    'Someone has submitted an ownership claim for your found item: ' || r.item_name || '.', new.created_at
  from public.lostlink_reports r
  where r.id = new.report_id and r.report_type = 'Found' and r.user_id <> new.claimant_user_id
  on conflict do nothing;
  return new;
end;
$$;
revoke all on function lostlink_private.notify_finder() from public;
drop trigger if exists lostlink_notify_finder on public.lostlink_claims;
create trigger lostlink_notify_finder after insert on public.lostlink_claims
  for each row execute function lostlink_private.notify_finder();

insert into public.lostlink_notifications (recipient_id, report_id, claim_id, kind, message, created_at)
select r.user_id, r.id, c.id, 'claim_received',
  'Someone has submitted an ownership claim for your found item: ' || r.item_name || '.', c.created_at
from public.lostlink_claims c join public.lostlink_reports r on r.id = c.report_id
where r.report_type = 'Found' and r.user_id <> c.claimant_user_id
on conflict do nothing;

drop policy if exists "Finders read claims for own reports" on public.lostlink_claims;
create policy "Finders read claims for own reports" on public.lostlink_claims for select to authenticated
  using ((select lostlink_private.is_campus_user()) and exists (
    select 1 from public.lostlink_reports r where r.id = report_id
      and r.report_type = 'Found' and r.user_id = (select auth.uid())
  ));
drop policy if exists "Finders read evidence for own reports" on storage.objects;
create policy "Finders read evidence for own reports" on storage.objects for select to authenticated
  using (bucket_id = 'lostlink-claim-evidence' and (select lostlink_private.is_campus_user()) and exists (
    select 1 from public.lostlink_claims c join public.lostlink_reports r on r.id = c.report_id
    where c.supporting_evidence = name and r.report_type = 'Found' and r.user_id = (select auth.uid())
  ));

create or replace function public.lostlink_decide_claim(p_claim_id uuid, p_decision text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  target_report public.lostlink_reports%rowtype;
  claimant uuid;
begin
  if p_decision is null or p_decision not in ('Approved', 'Rejected') then
    raise exception 'Invalid claim decision' using errcode = '22023';
  end if;
  if not lostlink_private.is_campus_user() then
    raise exception 'Claim not available to this account' using errcode = '42501';
  end if;
  -- Serialize decisions on the same item, including decisions on different claims.
  select r.* into target_report from public.lostlink_reports r
  join public.lostlink_claims c on c.report_id = r.id
  where c.id = p_claim_id and r.user_id = auth.uid() and r.report_type = 'Found'
  for no key update of r;
  if not found then
    raise exception 'Claim not available to this account' using errcode = '42501';
  end if;
  if p_decision = 'Approved' and (target_report.status <> 'Active' or exists (
    select 1 from public.lostlink_claims where report_id = target_report.id and status = 'Approved'
  )) then
    raise exception 'This report is no longer available for approval' using errcode = '55000';
  end if;
  update public.lostlink_claims set status = p_decision
  where id = p_claim_id and status = 'Claim Pending' returning claimant_user_id into claimant;
  if not found then
    raise exception 'This claim has already been decided' using errcode = '55000';
  end if;
  if p_decision = 'Approved' then
    update public.lostlink_reports set status = 'Resolved' where id = target_report.id;
  end if;
  insert into public.lostlink_notifications (recipient_id, report_id, claim_id, kind, message)
  values (claimant, target_report.id, p_claim_id,
    case p_decision when 'Approved' then 'claim_approved' else 'claim_rejected' end,
    'Your ownership claim for ' || target_report.item_name || ' was ' || lower(p_decision) || '.');
end;
$$;
revoke all on function public.lostlink_decide_claim(uuid, text) from public, anon, authenticated;
grant execute on function public.lostlink_decide_claim(uuid, text) to authenticated;
notify pgrst, 'reload schema';
commit;
