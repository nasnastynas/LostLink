begin;

-- Read the verified address from Auth, not user-editable profile metadata.
create schema if not exists lostlink_private;
revoke all on schema lostlink_private from public;
grant usage on schema lostlink_private to authenticated;
create function lostlink_private.is_campus_user() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users
    where id = (select auth.uid()) and email_confirmed_at is not null
      and email ~* '^[^@[:space:]]+@([a-z0-9-]+\.)*unimas\.my$'
  );
$$;
revoke all on function lostlink_private.is_campus_user() from public;
grant execute on function lostlink_private.is_campus_user() to authenticated;

create table public.lostlink_reports (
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
create index on public.lostlink_reports (item_date desc, id desc);
create index on public.lostlink_reports (user_id);

create table public.lostlink_claims (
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
create index on public.lostlink_claims (report_id);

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

create policy "Campus reads reports" on public.lostlink_reports for select to authenticated
  using ((select lostlink_private.is_campus_user()));
create policy "Campus creates own reports" on public.lostlink_reports for insert to authenticated
  with check ((select lostlink_private.is_campus_user()) and user_id = (select auth.uid()));
create policy "Owners update reports" on public.lostlink_reports for update to authenticated
  using ((select lostlink_private.is_campus_user()) and user_id = (select auth.uid()))
  with check ((select lostlink_private.is_campus_user()) and user_id = (select auth.uid()));
create policy "Owners delete reports" on public.lostlink_reports for delete to authenticated
  using ((select lostlink_private.is_campus_user()) and user_id = (select auth.uid()));
create policy "Claimants read own claims" on public.lostlink_claims for select to authenticated
  using ((select lostlink_private.is_campus_user()) and claimant_user_id = (select auth.uid()));
create policy "Campus claims available reports" on public.lostlink_claims for insert to authenticated
  with check ((select lostlink_private.is_campus_user()) and claimant_user_id = (select auth.uid())
    and exists (select 1 from public.lostlink_reports r where r.id = report_id
      and r.user_id <> (select auth.uid()) and r.report_type = 'Found' and r.status = 'Active'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lostlink-report-images','lostlink-report-images',false,5000000,array['image/jpeg','image/png']),
       ('lostlink-claim-evidence','lostlink-claim-evidence',false,5000000,array['image/jpeg','image/png']);

create policy "Campus uploads own LostLink files" on storage.objects for insert to authenticated
  with check (bucket_id in ('lostlink-report-images','lostlink-claim-evidence')
    and (select lostlink_private.is_campus_user())
    and name ~ ('^' || (select auth.uid())::text || '/[a-f0-9-]+\.(jpg|png)$'));
create policy "Campus reads report images" on storage.objects for select to authenticated
  using (bucket_id = 'lostlink-report-images' and (select lostlink_private.is_campus_user())
    and ((storage.foldername(name))[1] = (select auth.uid())::text
      or exists (select 1 from public.lostlink_reports r where r.image_url = name)));
create policy "Claimants read own evidence" on storage.objects for select to authenticated
  using (bucket_id = 'lostlink-claim-evidence' and (select lostlink_private.is_campus_user())
    and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Owners remove unreferenced LostLink uploads" on storage.objects for delete to authenticated
  using ((select lostlink_private.is_campus_user()) and (storage.foldername(name))[1] = (select auth.uid())::text
    and ((bucket_id = 'lostlink-report-images' and not exists (select 1 from public.lostlink_reports r where r.image_url = name))
      or (bucket_id = 'lostlink-claim-evidence' and not exists (select 1 from public.lostlink_claims c where c.supporting_evidence = name))));
commit;
