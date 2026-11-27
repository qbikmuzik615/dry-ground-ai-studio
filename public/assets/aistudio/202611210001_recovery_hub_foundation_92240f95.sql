-- DRY GROUND RECOVERY -- PROPOSED SUPABASE FOUNDATION (NOT APPLIED).
-- Review in a disposable project and security-test RLS before ANY production deployment.
-- All UUID auth_user ids refer to auth.users; roles are NOT trusted from user_metadata.
create extension if not exists pgcrypto;
create schema if not exists private;

create type public.dryg_role as enum ('resident','manager','admin','finance','grievance_reviewer');
create type public.dryg_channel_kind as enum ('global','house','dm','activity');
create type public.dryg_document_state as enum ('draft','review','approved','published','retired');

create table public.houses (
 id uuid primary key default gen_random_uuid(),
 slug text unique not null,
 name text not null,
 address text not null,
 manager_contact text,
 quiet_hours text,
 description text,
 created_at timestamptz not null default now()
);
create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null,
 contact_email text,
 clean_date date,
 clean_date_visibility text not null default 'private' check (clean_date_visibility in ('private','shared')),
 directory_opt_in boolean not null default false,
 created_at timestamptz not null default now()
);
create table public.memberships (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 house_id uuid references public.houses(id),
 role public.dryg_role not null,
 active boolean not null default true,
 created_at timestamptz not null default now(),
 unique nulls not distinct (user_id, role, house_id)
);
-- Only the privileged provisioning service may mutate memberships. No direct insert/update/delete grants.
create index memberships_house_role_idx on public.memberships (house_id,role) where active;

create or replace function private.is_active(p_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
 select auth.uid() is not null and auth.uid()=p_uid and exists
 (select 1 from public.memberships m where m.user_id=p_uid and m.active)
$$;
create or replace function private.has_role(p_role public.dryg_role) returns boolean
language sql stable security definer set search_path = '' as $$
 select auth.uid() is not null and exists (select 1 from public.memberships m where m.user_id=auth.uid() and m.role=p_role and m.active)
$$;
create or replace function private.in_house(p_house uuid) returns boolean
language sql stable security definer set search_path = '' as $$
 select auth.uid() is not null and exists (select 1 from public.memberships m where m.user_id=auth.uid() and m.house_id=p_house and m.active)
$$;
create or replace function private.manages_house(p_house uuid) returns boolean
language sql stable security definer set search_path = '' as $$
 select auth.uid() is not null and (private.has_role('admin'::public.dryg_role) or exists
 (select 1 from public.memberships m where m.user_id=auth.uid() and m.house_id=p_house and m.role='manager' and m.active))
$$;
revoke all on schema private from public;
grant usage on schema private to authenticated;
revoke execute on all functions in schema private from public;
grant execute on function private.is_active(uuid),private.has_role(public.dryg_role),private.in_house(uuid),private.manages_house(uuid) to authenticated;

create table public.directory_entries (
 user_id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null,
 house_id uuid references public.houses(id),
 visible boolean not null default false,
 updated_at timestamptz not null default now()
);
-- Materialized opt-in directory only; never expose recovery dates or contact details.
create table public.channels (
 id uuid primary key default gen_random_uuid(),
 house_id uuid references public.houses(id),
 kind public.dryg_channel_kind not null,
 name text not null,
 description text,
 created_by uuid references auth.users(id),
 created_at timestamptz not null default now(),
 constraint house_channel_consistent check ((kind='house' and house_id is not null) or (kind<>'house'))
);
create table public.channel_members (
 channel_id uuid not null references public.channels(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 joined_at timestamptz not null default now(),
 primary key(channel_id,user_id)
);
create or replace function private.can_view_channel(p_cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
 select auth.uid() is not null and exists (
  select 1 from public.channels c where c.id=p_cid and (
   (c.kind='global' and private.is_active(auth.uid())) or
   (c.kind='house' and (private.in_house(c.house_id) or private.has_role('admin'::public.dryg_role))) or
   (c.kind='activity' and exists(select 1 from public.channel_members cm where cm.channel_id=c.id and cm.user_id=auth.uid())) or
   (c.kind='dm' and exists(select 1 from public.channel_members cm where cm.channel_id=c.id and cm.user_id=auth.uid()))
  )
 )
$$;
grant execute on function private.can_view_channel(uuid) to authenticated;
create table public.messages (
 id uuid primary key default gen_random_uuid(),
 channel_id uuid not null references public.channels(id) on delete cascade,
 sender_id uuid not null references auth.users(id),
 body text not null check (char_length(body) between 1 and 3000),
 created_at timestamptz not null default now(),
 removed_at timestamptz
);
create index messages_channel_time_idx on public.messages(channel_id,created_at desc);

create table public.bulletins (
 id uuid primary key default gen_random_uuid(),
 house_id uuid references public.houses(id),
 author_id uuid not null references auth.users(id),
 title text not null,
 body text not null,
 created_at timestamptz not null default now()
);
create table public.ride_requests (
 id uuid primary key default gen_random_uuid(),
 house_id uuid references public.houses(id),
 owner_id uuid not null references auth.users(id),
 destination text not null,
 origin_area text not null,
 depart_at timestamptz not null,
 seats int not null check(seats between 1 and 8),
 details text,
 status text not null default 'open' check(status in ('open','full','cancelled','completed')),
 created_at timestamptz not null default now()
);
create table public.ride_members (
 ride_id uuid not null references public.ride_requests(id) on delete cascade,
 user_id uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 primary key (ride_id,user_id)
);

create table public.intake_applications (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id),
 house_id uuid not null references public.houses(id),
 details jsonb not null default '{}'::jsonb,
 status text not null default 'draft' check(status in ('draft','submitted','under_review','approved','needs_changes','rejected')),
 reviewer_id uuid references auth.users(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table public.private_uploads (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id),
 house_id uuid references public.houses(id),
 purpose text not null check(purpose in ('id','meeting_evidence','other')),
 storage_path text unique not null,
 mime text not null,
 sha256 text,
 created_at timestamptz not null default now()
);
create table public.document_versions (
 id uuid primary key default gen_random_uuid(),
 house_id uuid references public.houses(id),
 doc_type text not null,
 title text not null,
 version integer not null check(version>0),
 state public.dryg_document_state not null default 'draft',
 storage_path text not null,
 sha256 text,
 effective_at timestamptz,
 reviewed_by uuid references auth.users(id),
 published_by uuid references auth.users(id),
 created_at timestamptz not null default now(),
 unique nulls not distinct (house_id,doc_type,version)
);
create table public.document_signatures (
 id uuid primary key default gen_random_uuid(),
 document_id uuid not null references public.document_versions(id),
 user_id uuid not null references auth.users(id),
 signed_packet_path text,
 signed_packet_sha256 text,
 signer_consent boolean not null,
 signature_evidence jsonb not null default '{}'::jsonb,
 signed_at timestamptz not null default now(),
 unique(document_id,user_id)
);

create table public.meeting_sources (
 id uuid primary key default gen_random_uuid(),
 fellowship text not null,
 provider_name text not null,
 provider_url text not null,
 license_note text,
 synced_at timestamptz
);
create table public.meetings (
 id uuid primary key default gen_random_uuid(),
 source_id uuid references public.meeting_sources(id),
 external_id text,
 name text not null,
 fellowship text not null,
 starts_at_local text,
 tzid text not null default 'America/Chicago',
 weekday int check(weekday between 0 and 6),
 venue text,
 address text,
 latitude double precision,
 longitude double precision,
 online_url text,
 last_verified_at timestamptz
);
create table public.meeting_attendance (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id),
 meeting_id uuid references public.meetings(id),
 meeting_label text not null,
 attended_at timestamptz not null,
 verification_status text not null default 'pending' check(verification_status in ('pending','verified','needs_changes','rejected')),
 proof_upload_id uuid references public.private_uploads(id),
 verified_by uuid references auth.users(id),
 verified_at timestamptz,
 created_at timestamptz not null default now()
);
create table public.house_tasks (
 id uuid primary key default gen_random_uuid(),
 house_id uuid not null references public.houses(id),
 assigned_to uuid not null references auth.users(id),
 title text not null,
 due_at timestamptz,
 completed_at timestamptz,
 assigned_by uuid references auth.users(id),
 created_at timestamptz not null default now()
);
create table public.private_checkins (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id),
 kind text not null,
 answers jsonb not null,
 share_with_staff boolean not null default false,
 created_at timestamptz not null default now()
);
create table public.requests (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id),
 house_id uuid references public.houses(id),
 kind text not null,
 body text not null,
 visibility text not null default 'private' check(visibility in ('private','house','global')),
 status text not null default 'open',
 assigned_to uuid references auth.users(id),
 created_at timestamptz not null default now()
);
-- Confidential cases intentionally segregated; staff/manager role alone does not grant read.
create table public.grievance_cases (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id),
 house_id uuid references public.houses(id),
 reviewer_id uuid references auth.users(id),
 description text not null,
 status text not null default 'open',
 created_at timestamptz not null default now()
);
create table public.invoices (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id),
 house_id uuid not null references public.houses(id),
 label text not null,
 amount_cents bigint not null check(amount_cents>=0),
 due_at timestamptz not null,
 status text not null default 'unpaid' check(status in ('unpaid','reported','confirmed','disputed','reversed')),
 reported_reference text,
 reconciled_by uuid references auth.users(id),
 created_at timestamptz not null default now()
);
create table public.notifications (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id),
 title text not null,
 body text not null,
 link text,
 read_at timestamptz,
 created_at timestamptz not null default now()
);
create table public.audit_events (
 id bigint generated by default as identity primary key,
 actor_id uuid references auth.users(id),
 action text not null,
 resource_kind text not null,
 resource_id uuid,
 data jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);

-- RLS ON EVERY TABLE EXPOSED THROUGH THE DATA API.
alter table public.houses enable row level security;
alter table public.profiles enable row level security;
alter table public.memberships enable row level security;
alter table public.directory_entries enable row level security;
alter table public.channels enable row level security;
alter table public.channel_members enable row level security;
alter table public.messages enable row level security;
alter table public.bulletins enable row level security;
alter table public.ride_requests enable row level security;
alter table public.ride_members enable row level security;
alter table public.intake_applications enable row level security;
alter table public.private_uploads enable row level security;
alter table public.document_versions enable row level security;
alter table public.document_signatures enable row level security;
alter table public.meeting_sources enable row level security;
alter table public.meetings enable row level security;
alter table public.meeting_attendance enable row level security;
alter table public.house_tasks enable row level security;
alter table public.private_checkins enable row level security;
alter table public.requests enable row level security;
alter table public.grievance_cases enable row level security;
alter table public.invoices enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_events enable row level security;

-- AUTHENTICATED DATA API ACCESS ONLY (RLS FURTHER FILTERS ROWS).
grant usage on schema public to authenticated;
grant select on public.houses,public.profiles,public.memberships,public.channels,public.channel_members,
 public.directory_entries,public.messages,public.bulletins,public.ride_requests,public.ride_members,public.intake_applications,
 public.private_uploads,public.document_versions,public.document_signatures,public.meeting_sources,
 public.meetings,public.meeting_attendance,public.house_tasks,public.private_checkins,public.requests,
 public.grievance_cases,public.invoices,public.notifications to authenticated;
grant insert on public.messages,public.ride_requests,public.ride_members,public.intake_applications,
 public.private_uploads,public.meeting_attendance,public.private_checkins,
 public.requests,public.grievance_cases to authenticated;
grant update on public.profiles,public.ride_requests,public.ride_members,public.intake_applications,
 public.meeting_attendance,public.house_tasks,public.private_checkins,public.requests,
 public.notifications to authenticated;

create policy "houses for active members" on public.houses for select to authenticated
using(private.is_active(auth.uid()));
create policy "profile own or opt in" on public.profiles for select to authenticated
using(id=auth.uid());
create policy "directory opt in safe entries" on public.directory_entries for select to authenticated
using(visible and private.is_active(auth.uid()));
create policy "profile owner update" on public.profiles for update to authenticated
using(id=auth.uid() and private.is_active(auth.uid())) with check(id=auth.uid() and private.is_active(auth.uid()));
-- Restrict profile updates to safe columns via column-level grants; role data is elsewhere.
revoke update on public.profiles from authenticated;
grant update(display_name,clean_date,clean_date_visibility,directory_opt_in) on public.profiles to authenticated;
create policy "memberships own" on public.memberships for select to authenticated
using(user_id=auth.uid() or private.has_role('admin'::public.dryg_role) or private.manages_house(house_id));
create policy "channels scoped" on public.channels for select to authenticated
using(private.can_view_channel(id));
create policy "channel members scoped" on public.channel_members for select to authenticated
using(user_id=auth.uid() or private.can_view_channel(channel_id));
create policy "messages visible" on public.messages for select to authenticated
using(private.can_view_channel(channel_id));
create policy "messages author" on public.messages for insert to authenticated
with check(sender_id=auth.uid() and private.can_view_channel(channel_id));
create policy "bulletins readable" on public.bulletins for select to authenticated
using(private.is_active(auth.uid()) and (house_id is null or private.in_house(house_id) or private.has_role('admin'::public.dryg_role)));
create policy "rides readable" on public.ride_requests for select to authenticated
using(private.is_active(auth.uid()) and (house_id is null or private.in_house(house_id) or private.has_role('admin'::public.dryg_role)));
create policy "rides create own" on public.ride_requests for insert to authenticated
with check(owner_id=auth.uid() and (house_id is null or private.in_house(house_id)) and private.is_active(auth.uid()));
create policy "rides update own" on public.ride_requests for update to authenticated
using(owner_id=auth.uid()) with check(owner_id=auth.uid() and (house_id is null or private.in_house(house_id)));
create policy "ride members visible" on public.ride_members for select to authenticated
using(private.is_active(auth.uid()) and exists(select 1 from public.ride_requests r where r.id=ride_id and (r.house_id is null or private.in_house(r.house_id))));
create policy "ride join self" on public.ride_members for insert to authenticated
with check(user_id=auth.uid() and private.is_active(auth.uid()) and exists(select 1 from public.ride_requests r where r.id=ride_id and r.status='open' and (r.house_id is null or private.in_house(r.house_id))));
create policy "intake scoped" on public.intake_applications for select to authenticated
using(owner_id=auth.uid() or private.manages_house(house_id));
create policy "intake self create" on public.intake_applications for insert to authenticated
with check(owner_id=auth.uid() and private.in_house(house_id));
create policy "intake owner draft" on public.intake_applications for update to authenticated
using(owner_id=auth.uid() and status='draft') with check(owner_id=auth.uid() and status in ('draft','submitted'));
revoke update on public.intake_applications from authenticated;
grant update(details,status,updated_at) on public.intake_applications to authenticated;
create policy "private uploads own" on public.private_uploads for select to authenticated
using(owner_id=auth.uid());
create policy "private uploads own insert" on public.private_uploads for insert to authenticated
with check(owner_id=auth.uid());
create policy "published documents" on public.document_versions for select to authenticated
using(private.has_role('admin'::public.dryg_role) or (state='published' and private.is_active(auth.uid()) and (house_id is null or private.in_house(house_id))));
create policy "signatures own" on public.document_signatures for select to authenticated
using(user_id=auth.uid());
-- E-signature creation is server-only so clients cannot spoof signed packet paths or hashes.
create policy "meeting sources all active" on public.meeting_sources for select to authenticated using(private.is_active(auth.uid()));
create policy "meetings all active" on public.meetings for select to authenticated using(private.is_active(auth.uid()));
create policy "attendance own or reviewer" on public.meeting_attendance for select to authenticated
using(user_id=auth.uid() or private.has_role('admin'::public.dryg_role) or exists(select 1 from public.memberships m join public.memberships t on t.house_id=m.house_id where t.user_id=user_id and t.active and m.user_id=auth.uid() and m.role='manager' and m.active));
create policy "attendance self submit" on public.meeting_attendance for insert to authenticated
with check(user_id=auth.uid() and verification_status='pending' and verified_by is null);
create policy "tasks own or manager" on public.house_tasks for select to authenticated
using(assigned_to=auth.uid() or private.manages_house(house_id));
create policy "tasks completed by assignee" on public.house_tasks for update to authenticated
using(assigned_to=auth.uid()) with check(assigned_to=auth.uid());
-- Use column-level grant so assignee cannot reassign or mutate due dates.
revoke update on public.house_tasks from authenticated;
grant update(completed_at) on public.house_tasks to authenticated;
create policy "private checkins own" on public.private_checkins for select to authenticated
using(user_id=auth.uid());
create policy "private checkins own create" on public.private_checkins for insert to authenticated
with check(user_id=auth.uid());
create policy "private checkins own edit" on public.private_checkins for update to authenticated
using(user_id=auth.uid()) with check(user_id=auth.uid());
create policy "requests scoped" on public.requests for select to authenticated
using(user_id=auth.uid() or (visibility='global' and private.is_active(auth.uid())) or (visibility='house' and private.in_house(house_id)) or private.manages_house(house_id));
create policy "requests self submit" on public.requests for insert to authenticated
with check(user_id=auth.uid() and (house_id is null or private.in_house(house_id)));
create policy "requests own edit" on public.requests for update to authenticated
using(user_id=auth.uid() and status='open') with check(user_id=auth.uid() and status='open');
revoke update on public.requests from authenticated;
grant update(body) on public.requests to authenticated;
create policy "grievances own or independent reviewer" on public.grievance_cases for select to authenticated
using(owner_id=auth.uid() or (reviewer_id=auth.uid() and private.has_role('grievance_reviewer'::public.dryg_role)));
create policy "grievances self submit" on public.grievance_cases for insert to authenticated
with check(owner_id=auth.uid());
create policy "invoices own and finance" on public.invoices for select to authenticated
using(user_id=auth.uid() or private.has_role('finance'::public.dryg_role) or private.has_role('admin'::public.dryg_role));
create policy "notifications own" on public.notifications for select to authenticated using(user_id=auth.uid());
create policy "notifications self mark read" on public.notifications for update to authenticated
using(user_id=auth.uid()) with check(user_id=auth.uid());
revoke update on public.notifications from authenticated;
grant update(read_at) on public.notifications to authenticated;
-- Audit events are service-only: RLS on, with no anon/authenticated grant.

-- PRIVATE buckets. Only owner may upload/read by path prefix; server-only review/download for designated staff.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values ('dryg-private-ids','dryg-private-ids',false,8388608,array['image/jpeg','image/png','application/pdf']),
 ('dryg-signed-packets','dryg-signed-packets',false,8388608,array['application/pdf'])
 on conflict (id) do nothing;
create policy "resident private ID upload" on storage.objects for insert to authenticated
with check(bucket_id='dryg-private-ids' and private.is_active(auth.uid()) and (storage.foldername(name))[1]=auth.uid()::text);
create policy "resident private ID read" on storage.objects for select to authenticated
using(bucket_id='dryg-private-ids' and private.is_active(auth.uid()) and (storage.foldername(name))[1]=auth.uid()::text);
create policy "resident packet read" on storage.objects for select to authenticated
using(bucket_id='dryg-signed-packets' and private.is_active(auth.uid()) and (storage.foldername(name))[1]=auth.uid()::text);

-- Privileged server-side operations (house assignments, policy publication, verification,
-- signed packet processing, invoice reconciliation, notifications and audit writes)
-- intentionally require secure trusted server/Edge Functions with explicit authorization.
-- Do not expose service_role secrets in the browser.
