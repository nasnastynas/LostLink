-- LostLink complete setup: execute this entire file in the connected project.
-- Safe for a fresh project or one running the original LostLink migration.
begin;

-- Read the verified address from Auth, not user-editable profile metadata.
create schema if not exists lostlink_private;
revoke all on schema lostlink_private from public;
grant usage on schema lostlink_private to authenticated;
create or replace function lostlink_private.is_campus_user() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users
    where id = (select auth.uid()) and email_confirmed_at is not null
      and email ~* '^[^@[:space:]]+@([a-z0-9-]+\.)*unimas\.my$'
  );
$$;
revoke all on function lostlink_private.is_campus_user() from public;
grant execute on function lostlink_private.is_campus_user() to authenticated;

create table if not exists public.lostlink_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_name text not null check (char_length(btrim(item_name)) between 1 and 80),
  description text not null check (char_length(btrim(description)) between 1 and 1000),
  category text not null check (category in ('Personal Items','Electronics','Documents / Cards','Bags','Bottles & Containers','Others')),
  location text not null check (location in ('UNIMAS Library','Faculty Building','Student Cafeteria','Residential College','Bus Stop','Sports Centre','Hospital Prima UNIMAS')),
  item_date date not null,
  report_type text not null check (report_type in ('Lost','Found')),
  -- Stable private Storage reference; the app resolves a short-lived display URL.
  image_url text check (image_url ~ ('^' || user_id::text || '/[a-f0-9-]+\.(jpg|png)$')),
  colour text check (char_length(colour) <= 40),
  status text not null default 'Active' check (status in ('Active','Resolved')),
  created_at timestamptz not null default now()
);
create index if not exists lostlink_reports_item_date_id_idx on public.lostlink_reports (item_date desc, id desc);
create index if not exists lostlink_reports_user_id_idx on public.lostlink_reports (user_id);

create table if not exists public.lostlink_claims (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.lostlink_reports(id) on delete restrict,
  claimant_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 1 and 1000),
  features text not null check (char_length(btrim(features)) between 1 and 1000),
  contact text not null check (char_length(btrim(contact)) between 1 and 120),
  ownership_verification_details text not null check (char_length(btrim(ownership_verification_details)) between 1 and 1500),
  supporting_evidence text check (supporting_evidence ~ ('^' || claimant_user_id::text || '/[a-f0-9-]+\.(jpg|png)$')),
  status text not null default 'Claim Pending' check (status in ('Claim Pending','Approved','Rejected')),
  created_at timestamptz not null default now(),
  unique (claimant_user_id, report_id)
);
create index if not exists lostlink_claims_report_id_idx on public.lostlink_claims (report_id);

alter table public.lostlink_reports enable row level security;
alter table public.lostlink_claims enable row level security;
revoke all on public.lostlink_reports, public.lostlink_claims from public, anon, authenticated;
grant select, delete on public.lostlink_reports to authenticated;
grant insert (item_name, description, category, location, item_date, report_type, image_url, colour),
  update (item_name, description, category, location, item_date, image_url, colour, status)
  on public.lostlink_reports to authenticated;
grant select on public.lostlink_claims to authenticated;
grant insert (report_id, reason, features, contact, ownership_verification_details, supporting_evidence)
  on public.lostlink_claims to authenticated;

drop policy if exists "Campus reads reports" on public.lostlink_reports;
create policy "Campus reads reports" on public.lostlink_reports for select to authenticated
  using ((select lostlink_private.is_campus_user()));
drop policy if exists "Campus creates own reports" on public.lostlink_reports;
create policy "Campus creates own reports" on public.lostlink_reports for insert to authenticated
  with check ((select lostlink_private.is_campus_user()) and user_id = (select auth.uid()));
drop policy if exists "Owners update reports" on public.lostlink_reports;
create policy "Owners update reports" on public.lostlink_reports for update to authenticated
  using ((select lostlink_private.is_campus_user()) and user_id = (select auth.uid()))
  with check ((select lostlink_private.is_campus_user()) and user_id = (select auth.uid()));
drop policy if exists "Owners delete reports" on public.lostlink_reports;
create policy "Owners delete reports" on public.lostlink_reports for delete to authenticated
  using ((select lostlink_private.is_campus_user()) and user_id = (select auth.uid()));
drop policy if exists "Claimants read own claims" on public.lostlink_claims;
create policy "Claimants read own claims" on public.lostlink_claims for select to authenticated
  using ((select lostlink_private.is_campus_user()) and claimant_user_id = (select auth.uid()));
drop policy if exists "Campus claims available reports" on public.lostlink_claims;
create policy "Campus claims available reports" on public.lostlink_claims for insert to authenticated
  with check ((select lostlink_private.is_campus_user()) and claimant_user_id = (select auth.uid())
    and exists (select 1 from public.lostlink_reports r where r.id = report_id
      and r.user_id <> (select auth.uid()) and r.report_type = 'Found' and r.status = 'Active'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lostlink-report-images','lostlink-report-images',false,5000000,array['image/jpeg','image/png']),
       ('lostlink-claim-evidence','lostlink-claim-evidence',false,5000000,array['image/jpeg','image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Campus uploads own LostLink files" on storage.objects;
create policy "Campus uploads own LostLink files" on storage.objects for insert to authenticated
  with check (bucket_id in ('lostlink-report-images','lostlink-claim-evidence')
    and (select lostlink_private.is_campus_user())
    and name ~ ('^' || (select auth.uid())::text || '/[a-f0-9-]+\.(jpg|png)$'));
drop policy if exists "Campus reads report images" on storage.objects;
create policy "Campus reads report images" on storage.objects for select to authenticated
  using (bucket_id = 'lostlink-report-images' and (select lostlink_private.is_campus_user())
    and ((storage.foldername(name))[1] = (select auth.uid())::text
      or exists (select 1 from public.lostlink_reports r where r.image_url = name)));
drop policy if exists "Claimants read own evidence" on storage.objects;
create policy "Claimants read own evidence" on storage.objects for select to authenticated
  using (bucket_id = 'lostlink-claim-evidence' and (select lostlink_private.is_campus_user())
    and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Owners remove unreferenced LostLink uploads" on storage.objects;
create policy "Owners remove unreferenced LostLink uploads" on storage.objects for delete to authenticated
  using ((select lostlink_private.is_campus_user()) and (storage.foldername(name))[1] = (select auth.uid())::text
    and ((bucket_id = 'lostlink-report-images' and not exists (select 1 from public.lostlink_reports r where r.image_url = name))
      or (bucket_id = 'lostlink-claim-evidence' and not exists (select 1 from public.lostlink_claims c where c.supporting_evidence = name))));

create table if not exists public.lostlink_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  created_at timestamptz not null default now()
);
alter table public.lostlink_profiles enable row level security;
revoke all on public.lostlink_profiles from public, anon, authenticated;
grant select on public.lostlink_profiles to authenticated;
drop policy if exists "Users read own LostLink profile" on public.lostlink_profiles;
create policy "Users read own LostLink profile" on public.lostlink_profiles for select to authenticated
  using ((select lostlink_private.is_campus_user()) and user_id = (select auth.uid()));

create or replace function lostlink_private.campus_display_name(address text) returns text
language sql immutable set search_path = '' as $$
  select left(initcap(coalesce(nullif(split_part(split_part(address, '@', 1), '.', 1), ''), 'Student')), 80);
$$;
revoke all on function lostlink_private.campus_display_name(text) from public;

create or replace function lostlink_private.initialize_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email_confirmed_at is not null and new.email ~* '^[^@[:space:]]+@([a-z0-9-]+\.)*unimas\.my$' then
    insert into public.lostlink_profiles (user_id, display_name, created_at)
    values (new.id, lostlink_private.campus_display_name(new.email), coalesce(new.created_at, now()))
    on conflict (user_id) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function lostlink_private.initialize_profile() from public;
drop trigger if exists lostlink_initialize_profile on auth.users;
create trigger lostlink_initialize_profile after insert or update of email, email_confirmed_at on auth.users
  for each row execute function lostlink_private.initialize_profile();

insert into public.lostlink_profiles (user_id, display_name, created_at)
select id, lostlink_private.campus_display_name(email), coalesce(created_at, now()) from auth.users
where email_confirmed_at is not null and email ~* '^[^@[:space:]]+@([a-z0-9-]+\.)*unimas\.my$'
on conflict (user_id) do nothing;

create table if not exists public.lostlink_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  report_id uuid not null references public.lostlink_reports(id) on delete cascade,
  kind text not null check (kind in ('report_submitted', 'claim_submitted')),
  message text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (recipient_id, report_id, kind)
);
create index if not exists lostlink_notifications_recipient_created_idx
  on public.lostlink_notifications (recipient_id, created_at desc, id desc);
alter table public.lostlink_notifications enable row level security;
revoke all on public.lostlink_notifications from public, anon, authenticated;
grant select, update (read_at) on public.lostlink_notifications to authenticated;
drop policy if exists "Recipients read LostLink notifications" on public.lostlink_notifications;
create policy "Recipients read LostLink notifications" on public.lostlink_notifications for select to authenticated
  using ((select lostlink_private.is_campus_user()) and recipient_id = (select auth.uid()));
drop policy if exists "Recipients mark LostLink notifications read" on public.lostlink_notifications;
create policy "Recipients mark LostLink notifications read" on public.lostlink_notifications for update to authenticated
  using ((select lostlink_private.is_campus_user()) and recipient_id = (select auth.uid()))
  with check ((select lostlink_private.is_campus_user()) and recipient_id = (select auth.uid()) and read_at is not null);

create or replace function lostlink_private.notify_submission() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_relid = 'public.lostlink_reports'::regclass then
    insert into public.lostlink_notifications (recipient_id, report_id, kind, message, created_at)
    values (new.user_id, new.id, 'report_submitted', 'Your new item report is now listed in My Reports.', new.created_at);
  else
    insert into public.lostlink_notifications (recipient_id, report_id, kind, message, created_at)
    select new.claimant_user_id, r.id, 'claim_submitted', 'Your claim for ' || r.item_name || ' has been received.', new.created_at
    from public.lostlink_reports r where r.id = new.report_id;
  end if;
  return new;
end;
$$;
revoke all on function lostlink_private.notify_submission() from public;
drop trigger if exists lostlink_notify_report_submission on public.lostlink_reports;
create trigger lostlink_notify_report_submission after insert on public.lostlink_reports
  for each row execute function lostlink_private.notify_submission();
drop trigger if exists lostlink_notify_claim_submission on public.lostlink_claims;
create trigger lostlink_notify_claim_submission after insert on public.lostlink_claims
  for each row execute function lostlink_private.notify_submission();

-- Create submission history for existing records without overwriting any notification.
insert into public.lostlink_notifications (recipient_id, report_id, kind, message, created_at, read_at)
select user_id, id, 'report_submitted', 'Your new item report is now listed in My Reports.', created_at, created_at
from public.lostlink_reports on conflict do nothing;
insert into public.lostlink_notifications (recipient_id, report_id, kind, message, created_at, read_at)
select c.claimant_user_id, r.id, 'claim_submitted', 'Your claim for ' || r.item_name || ' has been received.', c.created_at, c.created_at
from public.lostlink_claims c join public.lostlink_reports r on r.id = c.report_id
on conflict do nothing;

notify pgrst, 'reload schema';
commit;
