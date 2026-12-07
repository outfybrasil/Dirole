-- =============================================================================
-- DIROLE - Supabase PostgreSQL Schema, Indexes, RLS Policies, Storage & RPCs
-- Execute este arquivo no SQL Editor do Supabase (Database -> SQL Editor).
-- =============================================================================

create extension if not exists "pgcrypto";

-- =============================================================================
-- 1. TABLES
-- =============================================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  nickname text unique,
  avatar text not null default '😎',
  points integer not null default 0,
  xp integer not null default 0,
  level integer not null default 1,
  gender text default 'Outro',
  age text,
  badges jsonb not null default '[]'::jsonb,
  favorites jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.locations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text not null default '',
  type text not null,
  lat double precision not null check (lat >= -90 and lat <= 90),
  lng double precision not null check (lng >= -180 and lng <= 180),
  image_url text,
  verified boolean not null default false,
  votes_for_verification integer not null default 0,
  is_official boolean not null default false,
  owner_id uuid references public.profiles(id) on delete set null,
  cnpj text,
  official_description text,
  instagram text,
  whatsapp text,
  is_open boolean not null default true,
  stats jsonb not null default '{"avgPrice":0,"avgCrowd":0,"avgVibe":0,"avgGender":0,"reviewCount":0}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  user_name text,
  user_avatar text,
  price integer not null default 0,
  crowd integer not null default 0,
  vibe integer not null default 0,
  gender integer not null default 0,
  comment text default '',
  created_at timestamptz not null default now()
);

create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint friendships_no_self check (requester_id <> receiver_id),
  constraint friendships_unique_pair unique (requester_id, receiver_id)
);

create table if not exists public.invites (
  id uuid primary key default gen_random_uuid(),
  from_user_id uuid not null references public.profiles(id) on delete cascade,
  to_user_id uuid not null references public.profiles(id) on delete cascade,
  location_id text not null,
  location_name text not null,
  message text not null default 'Bora pro rolê!',
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now()
);

create table if not exists public.stories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  user_name text not null,
  user_nickname text default '',
  user_avatar text not null default '😎',
  location_id text not null,
  location_name text not null,
  photo_url text not null,
  viewed_by jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '6 hours')
);

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  target_id text not null,
  target_type text not null check (target_type in ('location', 'review', 'photo', 'user')),
  reporter_id uuid references public.profiles(id) on delete set null,
  reason text not null,
  status text not null default 'open' check (status in ('open', 'reviewed', 'closed')),
  created_at timestamptz not null default now()
);

create table if not exists public.blocked_users (
  id uuid primary key default gen_random_uuid(),
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint blocked_users_unique unique (blocker_id, blocked_id)
);

create table if not exists public.verifications (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint verifications_unique unique (location_id, user_id)
);

create table if not exists public.business_claims (
  id uuid primary key default gen_random_uuid(),
  location_id text not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  cnpj text not null,
  phone text not null,
  email text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);

-- =============================================================================
-- 2. INDEXES
-- =============================================================================

create index if not exists idx_profiles_points on public.profiles (points desc);
create index if not exists idx_profiles_nickname on public.profiles (lower(nickname));

create index if not exists idx_locations_geo on public.locations (lat, lng);
create index if not exists idx_locations_owner_id on public.locations (owner_id);
create index if not exists idx_locations_name on public.locations (lower(name));

create index if not exists idx_reviews_location_created on public.reviews (location_id, created_at desc);
create index if not exists idx_reviews_user_location_created on public.reviews (user_id, location_id, created_at desc);

create index if not exists idx_friendships_requester on public.friendships (requester_id, status);
create index if not exists idx_friendships_receiver on public.friendships (receiver_id, status);

create index if not exists idx_invites_to_user_status on public.invites (to_user_id, status);
create index if not exists idx_invites_created_at on public.invites (created_at);

create index if not exists idx_stories_location_expires on public.stories (location_id, expires_at desc);
create index if not exists idx_stories_expires_at on public.stories (expires_at);

create index if not exists idx_reports_status_created on public.reports (status, created_at);
create index if not exists idx_blocked_users_blocker on public.blocked_users (blocker_id);

-- =============================================================================
-- 3. ROW LEVEL SECURITY (RLS)
-- =============================================================================

alter table public.profiles enable row level security;
alter table public.locations enable row level security;
alter table public.reviews enable row level security;
alter table public.friendships enable row level security;
alter table public.invites enable row level security;
alter table public.stories enable row level security;
alter table public.reports enable row level security;
alter table public.blocked_users enable row level security;
alter table public.verifications enable row level security;
alter table public.business_claims enable row level security;

-- PROFILES
create policy "profiles_select_public" on public.profiles
  for select using (true);
create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = id);
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);
create policy "profiles_delete_own" on public.profiles
  for delete using (auth.uid() = id);

-- LOCATIONS
create policy "locations_select_public" on public.locations
  for select using (true);
create policy "locations_insert_auth" on public.locations
  for insert with check (auth.role() = 'authenticated');
create policy "locations_update_owner_or_stats" on public.locations
  for update using (auth.role() = 'authenticated');

-- REVIEWS
create policy "reviews_select_public" on public.reviews
  for select using (true);
create policy "reviews_insert_own" on public.reviews
  for insert with check (auth.uid() = user_id);
create policy "reviews_delete_own" on public.reviews
  for delete using (auth.uid() = user_id);

-- FRIENDSHIPS (apenas remetente e destinatário têm acesso)
create policy "friendships_select_participants" on public.friendships
  for select using (auth.uid() = requester_id or auth.uid() = receiver_id);
create policy "friendships_insert_requester" on public.friendships
  for insert with check (auth.uid() = requester_id);
create policy "friendships_update_participants" on public.friendships
  for update using (auth.uid() = requester_id or auth.uid() = receiver_id);
create policy "friendships_delete_participants" on public.friendships
  for delete using (auth.uid() = requester_id or auth.uid() = receiver_id);

-- INVITES (apenas remetente e destinatário têm acesso)
create policy "invites_select_participants" on public.invites
  for select using (auth.uid() = from_user_id or auth.uid() = to_user_id);
create policy "invites_insert_sender" on public.invites
  for insert with check (auth.uid() = from_user_id);
create policy "invites_update_participants" on public.invites
  for update using (auth.uid() = from_user_id or auth.uid() = to_user_id);
create policy "invites_delete_participants" on public.invites
  for delete using (auth.uid() = from_user_id or auth.uid() = to_user_id);

-- STORIES
create policy "stories_select_active" on public.stories
  for select using (expires_at > now());
create policy "stories_insert_own" on public.stories
  for insert with check (auth.uid() = user_id);
create policy "stories_update_viewed" on public.stories
  for update using (auth.role() = 'authenticated');
create policy "stories_delete_own" on public.stories
  for delete using (auth.uid() = user_id);

-- REPORTS (usuários autenticados podem criar, apenas admin/service role lê)
create policy "reports_insert_auth" on public.reports
  for insert with check (auth.uid() = reporter_id);

-- BLOCKED USERS (privado do usuário)
create policy "blocked_users_select_own" on public.blocked_users
  for select using (auth.uid() = blocker_id);
create policy "blocked_users_insert_own" on public.blocked_users
  for insert with check (auth.uid() = blocker_id);
create policy "blocked_users_delete_own" on public.blocked_users
  for delete using (auth.uid() = blocker_id);

-- VERIFICATIONS
create policy "verifications_select_public" on public.verifications
  for select using (true);
create policy "verifications_insert_own" on public.verifications
  for insert with check (auth.uid() = user_id);

-- BUSINESS CLAIMS
create policy "business_claims_select_own" on public.business_claims
  for select using (auth.uid() = user_id);
create policy "business_claims_insert_own" on public.business_claims
  for insert with check (auth.uid() = user_id);

-- =============================================================================
-- 4. STORAGE BUCKET ('avatars' para avatares, fotos de locais e stories)
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  10485760,
  array['image/jpeg', 'image/png', 'image/gif', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "avatars_public_read" on storage.objects
  for select using (bucket_id = 'avatars');

create policy "avatars_auth_insert" on storage.objects
  for insert with check (bucket_id = 'avatars' and auth.role() = 'authenticated');

create policy "avatars_owner_update" on storage.objects
  for update using (bucket_id = 'avatars' and auth.uid() = owner);

create policy "avatars_owner_delete" on storage.objects
  for delete using (bucket_id = 'avatars' and auth.uid() = owner);

-- =============================================================================
-- 5. REALTIME PUBLICATION
-- =============================================================================

alter publication supabase_realtime add table public.friendships;
alter publication supabase_realtime add table public.invites;

-- =============================================================================
-- 6. RPCs & MAINTENANCE FUNCTIONS
-- =============================================================================

-- Exclusão permanente da própria conta (LGPD / Google Play / App Store)
create or replace function public.delete_user_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  -- Remove arquivos do storage pertencentes ao usuário
  delete from storage.objects where owner = v_user_id;

  -- Apaga o usuário no auth.users (cascade apaga profiles, reviews, friendships, invites, stories, blocked_users, etc.)
  delete from auth.users where id = v_user_id;
end;
$$;

grant execute on function public.delete_user_account() to authenticated;

-- Limpeza de stories expirados (pode ser agendada via pg_cron no Supabase)
create or replace function public.cleanup_expired_stories()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer;
begin
  delete from public.stories where expires_at < now();
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke execute on function public.cleanup_expired_stories() from public, anon, authenticated;
grant execute on function public.cleanup_expired_stories() to service_role;

-- Reset mensal do ranking (pode ser agendado via pg_cron: '0 0 1 * *')
create or replace function public.reset_monthly_ranking()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profiles set points = 0 where points <> 0;
  delete from public.invites where created_at < now() - interval '30 days';
  delete from public.reports where status = 'closed' and created_at < now() - interval '30 days';
end;
$$;

revoke execute on function public.reset_monthly_ranking() from public, anon, authenticated;
grant execute on function public.reset_monthly_ranking() to service_role;
