-- =============================================================================
-- DIROLE - Migração Incremental para o Banco Supabase Existente
-- Cole e execute este script no SQL Editor do Supabase.
-- Seguro para rodar em banco já populado (usa IF NOT EXISTS / CREATE OR REPLACE).
-- =============================================================================

-- 1. Colunas opcionais úteis que faltam nas tabelas existentes
alter table public.locations add column if not exists is_open boolean not null default true;
alter table public.locations add column if not exists cnpj text;

-- 2. Índices de performance (usando as colunas reais: latitude/longitude)
create index if not exists idx_profiles_points on public.profiles (points desc);
create index if not exists idx_profiles_nickname_lower on public.profiles (lower(nickname));
create index if not exists idx_locations_geo on public.locations (latitude, longitude);
create index if not exists idx_locations_owner_id on public.locations (owner_id);
create index if not exists idx_reviews_location_created on public.reviews (location_id, created_at desc);
create index if not exists idx_reviews_user_location_created on public.reviews (user_id, location_id, created_at desc);
create index if not exists idx_friendships_requester on public.friendships (requester_id, status);
create index if not exists idx_friendships_receiver on public.friendships (receiver_id, status);
create index if not exists idx_invites_to_user_status on public.invites (to_user_id, status);
create index if not exists idx_invites_from_user on public.invites (from_user_id);
create index if not exists idx_stories_location_expires on public.stories (location_id, expires_at desc);
create index if not exists idx_stories_user_id on public.stories (user_id);
create index if not exists idx_stories_expires_at on public.stories (expires_at);
create index if not exists idx_business_claims_user_id on public.business_claims (user_id);
create index if not exists idx_blocked_users_blocker on public.blocked_users (blocker_id);

-- 3. Garantir Realtime para friendships e invites (idempotente)
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'friendships'
  ) then
    alter publication supabase_realtime add table public.friendships;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'invites'
  ) then
    alter publication supabase_realtime add table public.invites;
  end if;
end $$;

-- 4. RPC: Exclusão permanente da própria conta (LGPD / Play Store / App Store)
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

  -- Remove arquivos do Storage pertencentes ao usuário
  delete from storage.objects where owner = v_user_id;

  -- Remove dados ligados ao usuário caso alguma FK não tenha ON DELETE CASCADE
  delete from public.blocked_users where blocker_id = v_user_id or blocked_id = v_user_id;
  delete from public.friendships where requester_id = v_user_id or receiver_id = v_user_id;
  delete from public.invites where from_user_id = v_user_id or to_user_id = v_user_id;
  delete from public.stories where user_id = v_user_id;
  delete from public.reviews where user_id = v_user_id;
  delete from public.verifications where user_id = v_user_id;
  delete from public.business_claims where user_id = v_user_id;
  delete from public.profiles where id = v_user_id or user_id = v_user_id;

  -- Apaga o usuário no auth.users
  delete from auth.users where id = v_user_id;
end;
$$;

grant execute on function public.delete_user_account() to authenticated;

-- 5. RPC: Limpeza de stories expirados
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

-- SEGURANÇA: Impedir que usuários anon/authenticated chamem RPCs administrativas diretamente
revoke execute on function public.cleanup_expired_stories() from public, anon, authenticated;
grant execute on function public.cleanup_expired_stories() to service_role;

-- 6. RPC: Reset mensal do ranking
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

-- 7. Hardening RLS: reports (privado do autor), gallery_delete (dono) e RPC mark_story_viewed
drop policy if exists reports_select on public.reports;
drop policy if exists reports_update on public.reports;
create policy reports_select on public.reports
  for select using (auth.uid() = reporter_id);

drop policy if exists gallery_delete on storage.objects;
create policy gallery_delete on storage.objects
  for delete using (bucket_id = 'gallery' and auth.uid() = owner);

create or replace function public.mark_story_viewed(p_story_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid text := auth.uid()::text;
begin
  if v_uid is null then
    return false;
  end if;

  update public.stories
  set viewed_by = case
    when viewed_by @> to_jsonb(v_uid) then viewed_by
    else coalesce(viewed_by, '[]'::jsonb) || to_jsonb(v_uid)
  end
  where id = p_story_id and expires_at > now();

  return found;
end;
$$;

grant execute on function public.mark_story_viewed(uuid) to authenticated;

-- =============================================================================
-- 8. Alinhamento do schema com o app + hardening das escritas do cliente
-- Revisar o schema atual do projeto antes de executar em produção.
-- =============================================================================

alter table public.locations add column if not exists submitted_by uuid references public.profiles(id) on delete set null;
alter table public.reports add column if not exists details text not null default '';
alter table public.business_claims add column if not exists description text not null default '';
alter table public.business_claims add column if not exists instagram text not null default '';
alter table public.business_claims add column if not exists whatsapp text not null default '';
alter table public.business_claims add column if not exists phone text not null default '';
alter table public.business_claims add column if not exists email text not null default '';

alter table public.profiles add column if not exists user_id uuid;
alter table public.profiles alter column id set default auth.uid();
alter table public.profiles add column if not exists age text;
alter table public.profiles add column if not exists favorites jsonb not null default '[]'::jsonb;
alter table public.profiles add column if not exists created_at timestamptz not null default now();
alter table public.profiles add column if not exists updated_at timestamptz not null default now();
do $$
begin
  if exists (select 1 from public.profiles where user_id is not null and user_id <> id) then
    raise exception 'profiles.id and profiles.user_id diverge; reconcile IDs and foreign keys before applying this migration';
  end if;
end; $$;
update public.profiles set user_id = id where user_id is null;
alter table public.profiles alter column user_id set default auth.uid();
alter table public.profiles alter column user_id set not null;
create unique index if not exists idx_profiles_user_id on public.profiles (user_id);
create or replace function public.sync_profile_auth_ids()
returns trigger language plpgsql set search_path = public, auth as $$
begin
  if new.id is null then new.id := coalesce(new.user_id, auth.uid()); end if;
  if new.user_id is null then new.user_id := new.id; end if;
  if new.id is distinct from new.user_id then raise exception 'Profile auth IDs must match'; end if;
  return new;
end; $$;
drop trigger if exists profiles_sync_auth_ids on public.profiles;
create trigger profiles_sync_auth_ids before insert or update of id, user_id on public.profiles
for each row execute function public.sync_profile_auth_ids();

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

create index if not exists idx_location_events_location_date on public.location_events (location_id, date);
create index if not exists idx_gallery_photos_location_created on public.gallery_photos (location_id, created_at desc);
alter table public.location_events enable row level security;
alter table public.gallery_photos enable row level security;

drop policy if exists locations_insert_auth on public.locations;
drop policy if exists locations_update_owner_or_stats on public.locations;
drop policy if exists locations_insert_submitter on public.locations;
drop policy if exists locations_update_owner on public.locations;
create policy locations_insert_submitter on public.locations
  for insert with check (auth.uid() = submitted_by and owner_id is null and not is_official and not verified);
create policy locations_update_owner on public.locations
  for update using (auth.uid() = owner_id and is_official)
  with check (auth.uid() = owner_id and is_official);

drop policy if exists stories_update_viewed on public.stories;
drop policy if exists stories_select_active on public.stories;
create policy stories_select_active on public.stories for select using (
  expires_at > now() or auth.uid() = user_id
);
drop policy if exists stories_insert_own on public.stories;
create policy stories_insert_own on public.stories for insert with check (
  auth.uid() = user_id and expires_at > now()
  and expires_at <= now() + interval '6 hours'
  and created_at <= now() + interval '1 minute'
);
drop policy if exists friendships_update_participants on public.friendships;
drop policy if exists friendships_insert_requester on public.friendships;
create policy friendships_insert_requester on public.friendships
  for insert with check (auth.uid() = requester_id and status = 'pending');
create policy friendships_update_participants on public.friendships
  for update using (auth.uid() = receiver_id and status = 'pending')
  with check (auth.uid() = receiver_id and status = 'accepted');
drop policy if exists invites_update_participants on public.invites;
drop policy if exists invites_insert_sender on public.invites;
create policy invites_insert_sender on public.invites
  for insert with check (auth.uid() = from_user_id and status = 'pending');
create policy invites_update_participants on public.invites
  for update using (auth.uid() = to_user_id and status = 'pending')
  with check (auth.uid() = to_user_id and status in ('accepted', 'declined'));

drop policy if exists location_events_select_public on public.location_events;
create policy location_events_select_public on public.location_events for select using (true);
drop policy if exists gallery_photos_select_public on public.gallery_photos;
create policy gallery_photos_select_public on public.gallery_photos for select using (true);
drop policy if exists gallery_photos_insert_own on public.gallery_photos;
create policy gallery_photos_insert_own on public.gallery_photos for insert with check (auth.uid() = user_id);
drop policy if exists gallery_photos_delete_own on public.gallery_photos;
create policy gallery_photos_delete_own on public.gallery_photos for delete using (auth.uid() = user_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gallery', 'gallery', true, 10485760, array['image/jpeg', 'image/png', 'image/gif', 'image/webp'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists avatars_auth_insert on storage.objects;
create policy avatars_auth_insert on storage.objects for insert with check (
  bucket_id = 'avatars' and auth.uid()::text = (storage.foldername(name))[1]
);
drop policy if exists gallery_public_read on storage.objects;
create policy gallery_public_read on storage.objects for select using (bucket_id = 'gallery');
drop policy if exists gallery_owner_insert on storage.objects;
create policy gallery_owner_insert on storage.objects for insert with check (
  bucket_id = 'gallery' and auth.uid()::text = (storage.foldername(name))[1]
);
drop policy if exists gallery_owner_delete on storage.objects;
create policy gallery_owner_delete on storage.objects for delete using (
  bucket_id = 'gallery' and auth.uid() = owner
);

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

create or replace function public.submit_review(
  p_location_id uuid, p_price integer, p_crowd integer, p_gender integer,
  p_vibe integer, p_comment text default ''
)
returns boolean language plpgsql security definer set search_path = public, auth as $$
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
  if exists (select 1 from public.reviews where user_id = v_user_id and location_id = p_location_id
    and created_at >= now() - interval '24 hours') then return false; end if;
  select * into v_profile from public.profiles where id = v_user_id for update;
  if not found then raise exception 'Profile not found'; end if;
  insert into public.reviews (location_id, user_id, user_name, user_avatar, price, crowd, gender, vibe, comment)
  values (p_location_id, v_user_id, v_profile.name, v_profile.avatar,
    p_price, p_crowd, p_gender, p_vibe, left(coalesce(p_comment, ''), 1000));
  select count(*) into v_count from public.reviews
    where location_id = p_location_id and created_at >= now() - interval '6 hours';
  update public.locations set stats = jsonb_build_object(
    'avgPrice', (select avg(price)::numeric from public.reviews where location_id = p_location_id and created_at >= now() - interval '6 hours'),
    'avgCrowd', (select avg(crowd)::numeric from public.reviews where location_id = p_location_id and created_at >= now() - interval '6 hours'),
    'avgGender', (select avg(gender)::numeric from public.reviews where location_id = p_location_id and created_at >= now() - interval '6 hours'),
    'avgVibe', (select avg(vibe)::numeric from public.reviews where location_id = p_location_id and created_at >= now() - interval '6 hours'),
    'reviewCount', v_count, 'lastUpdated', now()
  ), updated_at = now() where id = p_location_id;
  update public.profiles set points = points + 10, xp = xp + 10,
    level = case when xp + 10 >= 1000 then 5 when xp + 10 >= 600 then 4
      when xp + 10 >= 300 then 3 when xp + 10 >= 100 then 2 else 1 end,
    badges = case when not (coalesce(badges, '[]'::jsonb) @> '[{"id":"first_checkin"}]'::jsonb)
      then coalesce(badges, '[]'::jsonb) || '[{"id":"first_checkin","icon":"🔥","name":"Primeiro Rolê","description":"Fez sua primeira avaliação no Dirole"}]'::jsonb
      else coalesce(badges, '[]'::jsonb) end,
    updated_at = now() where id = v_user_id;
  return true;
end; $$;
revoke all on function public.submit_review(uuid, integer, integer, integer, integer, text) from public, anon;
grant execute on function public.submit_review(uuid, integer, integer, integer, integer, text) to authenticated;

create or replace function public.verify_location(p_location_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_user_id uuid := auth.uid(); v_inserted_id uuid;
begin
  if v_user_id is null then raise exception 'Not authenticated'; end if;
  insert into public.verifications (location_id, user_id) values (p_location_id, v_user_id)
    on conflict (location_id, user_id) do nothing returning id into v_inserted_id;
  if v_inserted_id is null then return false; end if;
  update public.locations set votes_for_verification = votes_for_verification + 1,
    verified = verified or votes_for_verification + 1 >= 3, updated_at = now()
    where id = p_location_id;
  return found;
end; $$;
revoke all on function public.verify_location(uuid) from public, anon;
grant execute on function public.verify_location(uuid) to authenticated;

create or replace function public.mark_story_viewed(p_story_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_uid text := auth.uid()::text;
begin
  if v_uid is null then return false; end if;
  update public.stories set viewed_by = case
    when coalesce(viewed_by, '[]'::jsonb) @> to_jsonb(v_uid) then coalesce(viewed_by, '[]'::jsonb)
    else coalesce(viewed_by, '[]'::jsonb) || to_jsonb(v_uid) end
    where id = p_story_id and expires_at > now();
  return found;
end; $$;
revoke all on function public.mark_story_viewed(uuid) from public, anon;
grant execute on function public.mark_story_viewed(uuid) to authenticated;

-- Reaplica as permissões de colunas da v2 (o revoke acima as remove)
grant select (is_admin, weekend_streak, preferences) on public.profiles to authenticated;
grant update (preferences) on public.profiles to authenticated;
