-- Supabase storage and auth profiles for the active CRM data model.
-- Public sign-ups should remain disabled; create accounts from Supabase Auth.

create table if not exists public.crm_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null default '',
  role text not null default 'staff' check (role in ('partner', 'staff')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.crm_records (
  collection text not null check (collection in ('students', 'leads', 'country_guide', 'settings')),
  id text not null,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (collection, id)
);

create or replace function public.crm_create_profile_for_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.crm_profiles (id, email, full_name, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    'staff'
  )
  on conflict (id) do update
  set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists crm_auth_user_created on auth.users;
create trigger crm_auth_user_created
  after insert on auth.users
  for each row execute function public.crm_create_profile_for_auth_user();

insert into public.crm_profiles (id, email, full_name, role)
select
  id,
  coalesce(email, ''),
  coalesce(raw_user_meta_data ->> 'full_name', ''),
  'staff'
from auth.users
on conflict (id) do nothing;

create or replace function public.crm_user_is_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.crm_profiles
    where id = (select auth.uid())
      and active = true
  );
$$;

create or replace function public.crm_user_is_partner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.crm_profiles
    where id = (select auth.uid())
      and active = true
      and role = 'partner'
  );
$$;

revoke all on function public.crm_user_is_active() from public;
revoke all on function public.crm_user_is_partner() from public;
grant execute on function public.crm_user_is_active() to authenticated;
grant execute on function public.crm_user_is_partner() to authenticated;

alter table public.crm_profiles enable row level security;
alter table public.crm_records enable row level security;

drop policy if exists "CRM users can read their own profile or partners can read all" on public.crm_profiles;
create policy "CRM users can read their own profile or partners can read all"
  on public.crm_profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.crm_user_is_partner()));

drop policy if exists "Partners can update CRM profiles" on public.crm_profiles;
create policy "Partners can update CRM profiles"
  on public.crm_profiles for update to authenticated
  using ((select public.crm_user_is_partner()))
  with check ((select public.crm_user_is_partner()));

drop policy if exists "Active CRM users can read records" on public.crm_records;
create policy "Active CRM users can read records"
  on public.crm_records for select to authenticated
  using ((select public.crm_user_is_active()));

drop policy if exists "Active CRM users can write leads and students; partners can write settings" on public.crm_records;
create policy "Active CRM users can write leads and students; partners can write settings"
  on public.crm_records for all to authenticated
  using (
    (select public.crm_user_is_active())
    and (collection in ('leads', 'students') or (select public.crm_user_is_partner()))
  )
  with check (
    (select public.crm_user_is_active())
    and (collection in ('leads', 'students') or (select public.crm_user_is_partner()))
  );

grant select, insert, update, delete on public.crm_records to authenticated;
grant select, update on public.crm_profiles to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'crm_records'
     ) then
    alter publication supabase_realtime add table public.crm_records;
  end if;
end;
$$;
