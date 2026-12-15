-- =============================================================================
-- DIROLE - Supabase PostgreSQL Schema, Indexes, RLS Policies, Storage & RPCs
-- Execute este arquivo no SQL Editor do Supabase (Database -> SQL Editor).
-- =============================================================================

create extension if not exists "pgcrypto";

-- =============================================================================
-- 1. TABLES
-- =============================================================================

create table if not exists public.profiles (
  id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  user_id uuid unique default auth.uid() references auth.users(id) on delete cascade,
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

create or replace function public.sync_profile_auth_ids()
returns trigger
language plpgsql
set search_path = public, auth
as $$
begin
  if new.id is null then new.id := coalesce(new.user_id, auth.uid()); end if;
  if new.user_id is null then new.user_id := new.id; end if;
  if new.id is distinct from new.user_id then raise exception 'Profile auth IDs must match'; end if;
  return new;
end;
$$;

drop trigger if exists profiles_sync_auth_ids on public.profiles;
create trigger profiles_sync_auth_ids
before insert or update of id, user_id on public.profiles
for each row execute function public.sync_profile_auth_ids();

create table if not exists public.locations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text not null default '',
  type text not null,
  latitude double precision not null check (latitude >= -90 and latitude <= 90),
  longitude double precision not null check (longitude >= -180 and longitude <= 180),
  image_url text,
  verified boolean not null default false,
  votes_for_verification integer not null default 0,
  is_official boolean not null default false,
  owner_id uuid references public.profiles(id) on delete set null,
  submitted_by uuid references public.profiles(id) on delete set null,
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
  details text not null default '',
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
  description text not null default '',
  instagram text not null default '',
  whatsapp text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);

create table if not exists public.location_events (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations(id) on delete cascade,
  title text not null,
  description text not null default '',
  date timestamptz not null,
  category text not null default 'Show' check (category in ('Show', 'DJ', 'Promo', 'Karaoke', 'Esporte')),
  image_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.gallery_photos (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  user_name text not null,
  user_avatar text not null default '😎',
  image_url text not null,
  created_at timestamptz not null default now()
);

-- =============================================================================
-- 2. INDEXES
-- =============================================================================

create index if not exists idx_profiles_points on public.profiles (points desc);
create index if not exists idx_profiles_nickname on public.profiles (lower(nickname));

create index if not exists idx_locations_geo on public.locations (latitude, longitude);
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
create index if not exists idx_location_events_location_date on public.location_events (location_id, date);
create index if not exists idx_gallery_photos_location_created on public.gallery_photos (location_id, created_at desc);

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
alter table public.location_events enable row level security;
alter table public.gallery_photos enable row level security;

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
  for insert with check (
    auth.uid() = submitted_by and owner_id is null and not is_official and not verified
  );
create policy "locations_update_owner" on public.locations
  for update using (auth.uid() = owner_id and is_official)
  with check (auth.uid() = owner_id and is_official);

-- REVIEWS
create policy "reviews_select_public" on public.reviews
  for select using (true);
create policy "reviews_insert_own" on public.reviews
  for insert with check (auth.uid() = user_id);
create policy "reviews_delete_own" on public.reviews
  for delete using (auth.uid() = user_id);

-- FRIENDSHIPS (apenas remetente e destinatário têm acesso; bloqueia self e usuários bloqueados)
create policy "friendships_select_participants" on public.friendships
  for select using (auth.uid() = requester_id or auth.uid() = receiver_id);
create policy "friendships_insert_requester" on public.friendships
  for insert with check (
    auth.uid() = requester_id
    and requester_id <> receiver_id
    and status = 'pending'
    and not exists (
      select 1 from public.blocked_users b
      where (b.blocker_id = requester_id and b.blocked_id = receiver_id)
         or (b.blocker_id = receiver_id and b.blocked_id = requester_id)
    )
  );
create policy "friendships_update_participants" on public.friendships
  for update using (auth.uid() = receiver_id and status = 'pending')
  with check (auth.uid() = receiver_id and status = 'accepted');
create policy "friendships_delete_participants" on public.friendships
  for delete using (auth.uid() = requester_id or auth.uid() = receiver_id);

-- INVITES (apenas amigos aceitos, sem auto-convite e sem usuários bloqueados)
create policy "invites_select_participants" on public.invites
  for select using (auth.uid() = from_user_id or auth.uid() = to_user_id);
create policy "invites_insert_sender" on public.invites
  for insert with check (
    auth.uid() = from_user_id
    and from_user_id <> to_user_id
    and status = 'pending'
    and length(coalesce(message, '')) <= 500
    and exists (
      select 1 from public.friendships f
      where f.status = 'accepted'
        and ((f.requester_id = from_user_id and f.receiver_id = to_user_id)
          or (f.requester_id = to_user_id and f.receiver_id = from_user_id))
    )
    and not exists (
      select 1 from public.blocked_users b
      where (b.blocker_id = from_user_id and b.blocked_id = to_user_id)
         or (b.blocker_id = to_user_id and b.blocked_id = from_user_id)
    )
  );
create policy "invites_update_participants" on public.invites
  for update using (auth.uid() = to_user_id and status = 'pending')
  with check (auth.uid() = to_user_id and status in ('accepted', 'declined'));
create policy "invites_delete_participants" on public.invites
  for delete using (auth.uid() = from_user_id or auth.uid() = to_user_id);

-- STORIES
create policy "stories_select_active" on public.stories
  for select using (expires_at > now() or auth.uid() = user_id);
create policy "stories_insert_own" on public.stories
  for insert with check (
    auth.uid() = user_id
    and expires_at > now()
    and expires_at <= now() + interval '6 hours 5 minutes'
    and created_at <= now() + interval '5 minutes'
  );
create policy "stories_delete_own" on public.stories
  for delete using (auth.uid() = user_id);

-- REPORTS (usuários autenticados podem criar, apenas admin/service role lê)
create policy "reports_insert_auth" on public.reports
  for insert with check (auth.uid() = reporter_id);
create policy "reports_select_own" on public.reports
  for select using (auth.uid() = reporter_id);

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

create policy "location_events_select_public" on public.location_events
  for select using (true);
create policy "gallery_photos_select_public" on public.gallery_photos
  for select using (true);
create policy "gallery_photos_insert_own" on public.gallery_photos
  for insert with check (auth.uid() = user_id);
create policy "gallery_photos_delete_own" on public.gallery_photos
  for delete using (auth.uid() = user_id);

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
  for insert with check (
    bucket_id = 'avatars' and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "avatars_owner_update" on storage.objects
  for update using (bucket_id = 'avatars' and auth.uid() = owner)
  with check (bucket_id = 'avatars' and auth.uid() = owner);

create policy "avatars_owner_delete" on storage.objects
  for delete using (bucket_id = 'avatars' and auth.uid() = owner);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gallery', 'gallery', true, 10485760, array['image/jpeg', 'image/png', 'image/gif', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "gallery_public_read" on storage.objects
  for select using (bucket_id = 'gallery');
create policy "gallery_owner_insert" on storage.objects
  for insert with check (
    bucket_id = 'gallery' and auth.uid()::text = (storage.foldername(name))[1]
  );
create policy "gallery_owner_delete" on storage.objects
  for delete using (bucket_id = 'gallery' and auth.uid() = owner);

-- Protect score, identity, ownership, and aggregate fields from direct browser writes.
revoke insert, update on public.profiles from public, anon, authenticated;
revoke delete on public.profiles from public, anon, authenticated;
revoke select on public.profiles from public, anon, authenticated;
grant select (id, user_id, name, nickname, avatar, points, xp, level, gender, badges)
  on public.profiles to anon, authenticated;
grant select (favorites, age, created_at, updated_at) on public.profiles to authenticated;
grant insert (id, user_id, name, nickname, avatar, gender) on public.profiles to authenticated;
grant update (name, nickname, avatar, gender, favorites, updated_at) on public.profiles to authenticated;
grant select on public.locations, public.reviews, public.stories, public.verifications,
  public.location_events, public.gallery_photos to anon, authenticated;
grant select on public.friendships, public.invites, public.reports, public.blocked_users,
  public.business_claims to authenticated;
revoke insert, update, delete on public.blocked_users from public, anon, authenticated;
grant insert (blocker_id, blocked_id) on public.blocked_users to authenticated;
grant delete on public.blocked_users to authenticated;

revoke insert, update on public.locations from public, anon, authenticated;
grant insert (name, address, type, latitude, longitude, image_url, submitted_by) on public.locations to authenticated;
grant update (official_description, instagram, whatsapp, is_open, image_url, updated_at) on public.locations to authenticated;

revoke insert, update on public.reviews from public, anon, authenticated;
revoke delete on public.reviews from public, anon, authenticated;
revoke insert on public.verifications from public, anon, authenticated;
revoke update on public.stories from public, anon, authenticated;
revoke update on public.friendships from public, anon, authenticated;
grant update (status, updated_at) on public.friendships to authenticated;
grant delete on public.friendships to authenticated;
revoke update on public.invites from public, anon, authenticated;
grant update (status) on public.invites to authenticated;
grant delete on public.invites to authenticated;
revoke insert, update on public.gallery_photos from public, anon, authenticated;
grant insert (location_id, user_id, user_name, user_avatar, image_url) on public.gallery_photos to authenticated;
grant delete on public.gallery_photos to authenticated;
revoke insert, update on public.business_claims from public, anon, authenticated;
grant insert (location_id, user_id, cnpj, phone, email, description, instagram, whatsapp) on public.business_claims to authenticated;
revoke insert on public.friendships from public, anon, authenticated;
grant insert (requester_id, receiver_id) on public.friendships to authenticated;
revoke insert on public.invites from public, anon, authenticated;
grant insert (from_user_id, to_user_id, location_id, location_name, message) on public.invites to authenticated;
revoke insert on public.reports from public, anon, authenticated;
grant insert (target_id, target_type, reporter_id, reason, details) on public.reports to authenticated;
revoke insert on public.stories from public, anon, authenticated;
grant insert (user_id, user_name, user_nickname, user_avatar, location_id, location_name, photo_url, created_at, expires_at)
  on public.stories to authenticated;

-- =============================================================================
-- 5. REALTIME PUBLICATION
-- =============================================================================

alter publication supabase_realtime add table public.friendships;
alter publication supabase_realtime add table public.invites;

-- =============================================================================
-- 6. RPCs & MAINTENANCE FUNCTIONS
-- =============================================================================

-- Exclusão permanente da própria conta (LGPD / Google Play / App Store)
-- Nota: arquivos do Storage são removidos via Storage API antes da chamada desta RPC
-- (Supabase Cloud bloqueia DELETE direto em storage.objects via trigger storage.protect_delete).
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

  -- Remove referências do usuário em stories.viewed_by de outros usuários
  update public.stories
  set viewed_by = coalesce(
    (select jsonb_agg(elem) from jsonb_array_elements(coalesce(viewed_by, '[]'::jsonb)) elem where elem <> to_jsonb(v_user_id::text)),
    '[]'::jsonb
  )
  where coalesce(viewed_by, '[]'::jsonb) @> to_jsonb(v_user_id::text);

  -- Revoga propriedade oficial e dados sensíveis de locais pertencentes ao usuário
  update public.locations
  set is_official = false, owner_id = null, cnpj = null, whatsapp = null, updated_at = now()
  where owner_id = v_user_id;

  -- Apaga o usuário no auth.users (cascade apaga profiles, reviews, friendships, invites, stories, gallery_photos, blocked_users, etc.)
  delete from auth.users where id = v_user_id;
end;
$$;

revoke all on function public.delete_user_account() from public, anon;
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

-- Keep score changes and review creation in one authenticated transaction.
create or replace function public.submit_review(
  p_location_id uuid,
  p_price integer,
  p_crowd integer,
  p_gender integer,
  p_vibe integer,
  p_comment text default ''
)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_user_id uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_count integer;
begin
  if v_user_id is null then raise exception 'Not authenticated'; end if;
  if p_price not between 0 and 5 or p_crowd not between 0 and 5
     or p_gender not between 0 and 5 or p_vibe not between 0 and 5 then
    raise exception 'Invalid review values';
  end if;
  if length(coalesce(p_comment, '')) > 1000 then raise exception 'Review is too long'; end if;

  perform pg_advisory_xact_lock(hashtext(v_user_id::text), hashtext(p_location_id::text));
  if not exists (select 1 from public.locations where id = p_location_id) then
    raise exception 'Location not found';
  end if;
  if exists (
    select 1 from public.reviews
    where user_id = v_user_id and location_id = p_location_id
      and created_at >= now() - interval '24 hours'
  ) then return false; end if;

  select * into v_profile from public.profiles where id = v_user_id for update;
  if not found then raise exception 'Profile not found'; end if;

  insert into public.reviews (
    location_id, user_id, user_name, user_avatar, price, crowd, gender, vibe, comment
  ) values (
    p_location_id, v_user_id, v_profile.name, v_profile.avatar,
    p_price, p_crowd, p_gender, p_vibe, left(coalesce(p_comment, ''), 1000)
  );

  -- Single aggregate scan ignoring 0 ("Sem dados") values so Quick Votes don't skew averages
  update public.locations set stats = (
    select jsonb_build_object(
      'avgPrice', coalesce(avg(nullif(price, 0))::numeric, 0),
      'avgCrowd', coalesce(avg(nullif(crowd, 0))::numeric, 0),
      'avgGender', coalesce(avg(nullif(gender, 0))::numeric, 0),
      'avgVibe', coalesce(avg(nullif(vibe, 0))::numeric, 0),
      'reviewCount', count(*),
      'lastUpdated', now()
    )
    from public.reviews
    where location_id = p_location_id and created_at >= now() - interval '6 hours'
  ), updated_at = now() where id = p_location_id;

  update public.profiles set
    points = points + 10,
    xp = xp + 10,
    level = case when xp + 10 >= 1000 then 5 when xp + 10 >= 600 then 4
                 when xp + 10 >= 300 then 3 when xp + 10 >= 100 then 2 else 1 end,
    badges = case when not (coalesce(badges, '[]'::jsonb) @> '[{"id":"first_checkin"}]'::jsonb)
      then coalesce(badges, '[]'::jsonb) || '[{"id":"first_checkin","icon":"🔥","name":"Primeiro Rolê","description":"Fez sua primeira avaliação no Dirole"}]'::jsonb
      else coalesce(badges, '[]'::jsonb) end,
    updated_at = now()
  where id = v_user_id;
  return true;
end;
$$;

revoke all on function public.submit_review(uuid, integer, integer, integer, integer, text) from public, anon;
grant execute on function public.submit_review(uuid, integer, integer, integer, integer, text) to authenticated;

create or replace function public.verify_location(p_location_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_inserted_id uuid;
begin
  if v_user_id is null then raise exception 'Not authenticated'; end if;
  insert into public.verifications (location_id, user_id)
  values (p_location_id, v_user_id)
  on conflict (location_id, user_id) do nothing
  returning id into v_inserted_id;
  if v_inserted_id is null then return false; end if;
  update public.locations set
    votes_for_verification = votes_for_verification + 1,
    verified = verified or votes_for_verification + 1 >= 3,
    updated_at = now()
  where id = p_location_id;
  return found;
end;
$$;

revoke all on function public.verify_location(uuid) from public, anon;
grant execute on function public.verify_location(uuid) to authenticated;

create or replace function public.mark_story_viewed(p_story_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid text := auth.uid()::text;
begin
  if v_uid is null then return false; end if;
  update public.stories
  set viewed_by = case
    when coalesce(viewed_by, '[]'::jsonb) @> to_jsonb(v_uid) then coalesce(viewed_by, '[]'::jsonb)
    else coalesce(viewed_by, '[]'::jsonb) || to_jsonb(v_uid)
  end
  where id = p_story_id and expires_at > now();
  return found;
end;
$$;

revoke all on function public.mark_story_viewed(uuid) from public, anon;
grant execute on function public.mark_story_viewed(uuid) to authenticated;
