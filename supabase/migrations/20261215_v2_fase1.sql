-- =============================================================================
-- Migration: 20261215_v2_fase1.sql
-- Dirole v2.0.0 (Fase 1): Coupons QR, RSVPs ("Eu vou hoje!"), Queue/Entry/Music
--   check-in, Verified GPS badge, Owner replies & opening hours, Featured Boost,
--   Rei do Local, Weekend Streak, and Admin Backoffice RPCs.
-- =============================================================================

-- 1. Extend locations
alter table public.locations
  add column if not exists featured_until timestamptz,
  add column if not exists is_pro boolean not null default false,
  add column if not exists opening_hours_json jsonb,
  add column if not exists ticket_url text,
  add column if not exists avg_drink_price text,
  add column if not exists occasions text[] default '{}',
  add column if not exists music_styles text[] default '{}',
  add column if not exists neighborhood text;

create index if not exists idx_locations_featured_until on public.locations (featured_until desc) where featured_until is not null;
create index if not exists idx_locations_neighborhood on public.locations (lower(neighborhood)) where neighborhood is not null;

-- Allow owners to update new B2B fields
grant update (official_description, instagram, whatsapp, is_open, image_url, opening_hours_json, ticket_url, avg_drink_price, occasions, music_styles, neighborhood, updated_at)
  on public.locations to authenticated;

-- 2. Extend reviews
alter table public.reviews
  add column if not exists queue_level integer not null default 0,
  add column if not exists entry_price integer not null default 0,
  add column if not exists music_style text,
  add column if not exists photo_url text,
  add column if not exists gps_verified boolean not null default false,
  add column if not exists owner_reply text,
  add column if not exists owner_reply_at timestamptz;

-- 3. Extend stories
alter table public.stories
  add column if not exists caption text;

grant insert (user_id, user_name, user_nickname, user_avatar, location_id, location_name, photo_url, caption, created_at, expires_at)
  on public.stories to authenticated;

-- 4. Extend profiles
alter table public.profiles
  add column if not exists is_admin boolean not null default false,
  add column if not exists weekend_streak integer not null default 0,
  add column if not exists last_checkin_week text,
  add column if not exists preferences text[] default '{}';

grant select (is_admin, weekend_streak, preferences) on public.profiles to authenticated;
grant update (preferences) on public.profiles to authenticated;

-- 5. Flash Coupons (Cupons Relâmpago com QR Code)
create table if not exists public.location_coupons (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text default '',
  code text not null,
  expires_at timestamptz not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_coupons_location_active on public.location_coupons (location_id, expires_at desc) where active = true;

alter table public.location_coupons enable row level security;

drop policy if exists "coupons_select_active" on public.location_coupons;
create policy "coupons_select_active" on public.location_coupons
  for select using (active = true and expires_at > now() or auth.uid() = owner_id);

drop policy if exists "coupons_owner_insert" on public.location_coupons;
create policy "coupons_owner_insert" on public.location_coupons
  for insert with check (
    auth.uid() = owner_id
    and exists (select 1 from public.locations l where l.id = location_id and l.owner_id = auth.uid() and l.is_official = true)
  );

drop policy if exists "coupons_owner_delete" on public.location_coupons;
create policy "coupons_owner_delete" on public.location_coupons
  for delete using (auth.uid() = owner_id);

grant select on public.location_coupons to anon, authenticated;
grant insert, update, delete on public.location_coupons to authenticated;

-- 6. RSVPs ("Eu vou hoje!")
create table if not exists public.location_rsvps (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  rsvp_date date not null default (now() at time zone 'America/Sao_Paulo')::date,
  created_at timestamptz not null default now(),
  unique (location_id, user_id, rsvp_date)
);

create index if not exists idx_rsvps_loc_date on public.location_rsvps (location_id, rsvp_date);

alter table public.location_rsvps enable row level security;

drop policy if exists "rsvps_select_public" on public.location_rsvps;
create policy "rsvps_select_public" on public.location_rsvps
  for select using (rsvp_date >= (now() at time zone 'America/Sao_Paulo')::date);

drop policy if exists "rsvps_insert_own" on public.location_rsvps;
create policy "rsvps_insert_own" on public.location_rsvps
  for insert with check (auth.uid() = user_id);

drop policy if exists "rsvps_delete_own" on public.location_rsvps;
create policy "rsvps_delete_own" on public.location_rsvps
  for delete using (auth.uid() = user_id);

grant select on public.location_rsvps to anon, authenticated;
grant insert, delete on public.location_rsvps to authenticated;

-- 7. RPC: submit_review_v2 (Queue, Entry, Music, Photo, Verified GPS, King, Streak, Badges)
create or replace function public.submit_review_v2(
  p_location_id uuid,
  p_price integer,
  p_crowd integer,
  p_gender integer,
  p_vibe integer,
  p_comment text default '',
  p_queue_level integer default 0,
  p_entry_price integer default 0,
  p_music_style text default null,
  p_photo_url text default null,
  p_gps_verified boolean default false
)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_user_id uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_total_reviews integer;
  v_comment_reviews integer;
  v_distinct_locations integer;
  v_first_today boolean;
  v_xp_gain integer := 10;
  v_new_xp integer;
  v_new_level integer;
  v_badges jsonb;
  v_hour integer;
  v_cur_week text;
  v_prev_week text;
  v_streak integer;
  v_king jsonb;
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

  -- Pioneer bonus (+30 XP if first check-in in this location in last 12h)
  v_first_today := not exists (
    select 1 from public.reviews
    where location_id = p_location_id and created_at >= now() - interval '12 hours'
  );
  if v_first_today then v_xp_gain := 30; end if;

  select * into v_profile from public.profiles where id = v_user_id for update;
  if not found then raise exception 'Profile not found'; end if;

  insert into public.reviews (
    location_id, user_id, user_name, user_avatar, price, crowd, gender, vibe,
    comment, queue_level, entry_price, music_style, photo_url, gps_verified
  ) values (
    p_location_id, v_user_id, v_profile.name, v_profile.avatar,
    p_price, p_crowd, p_gender, p_vibe, left(coalesce(p_comment, ''), 1000),
    greatest(0, least(3, coalesce(p_queue_level, 0))),
    greatest(0, least(4, coalesce(p_entry_price, 0))),
    nullif(trim(coalesce(p_music_style, '')), ''),
    nullif(trim(coalesce(p_photo_url, '')), ''),
    coalesce(p_gps_verified, false)
  );

  -- Compute Rei do Local (top reviewer in last 30 days)
  select jsonb_build_object(
    'userId', r.user_id,
    'userName', max(r.user_name),
    'userAvatar', max(r.user_avatar),
    'checkInCount', count(*)
  ) into v_king
  from public.reviews r
  where r.location_id = p_location_id and r.created_at >= now() - interval '30 days'
  group by r.user_id
  order by count(*) desc, max(r.created_at) desc
  limit 1;

  update public.locations set stats = (
    select jsonb_build_object(
      'avgPrice', coalesce(avg(nullif(price, 0))::numeric, 0),
      'avgCrowd', coalesce(avg(nullif(crowd, 0))::numeric, 0),
      'avgGender', coalesce(avg(nullif(gender, 0))::numeric, 0),
      'avgVibe', coalesce(avg(nullif(vibe, 0))::numeric, 0),
      'avgQueue', coalesce(avg(nullif(queue_level, 0))::numeric, 0),
      'avgEntry', coalesce(avg(nullif(entry_price, 0))::numeric, 0),
      'topMusic', (select music_style from public.reviews where location_id = p_location_id and music_style is not null and created_at >= now() - interval '12 hours' order by created_at desc limit 1),
      'reviewCount', count(*),
      'lastUpdated', now(),
      'king', v_king
    )
    from public.reviews
    where location_id = p_location_id and created_at >= now() - interval '6 hours'
  ), updated_at = now() where id = p_location_id;

  -- Streak calculation (ISO year-week)
  v_cur_week := to_char(now() at time zone 'America/Sao_Paulo', 'IYYY-"W"IW');
  v_prev_week := to_char((now() at time zone 'America/Sao_Paulo') - interval '7 days', 'IYYY-"W"IW');
  if v_profile.last_checkin_week = v_cur_week then
    v_streak := greatest(1, coalesce(v_profile.weekend_streak, 1));
  elsif v_profile.last_checkin_week = v_prev_week then
    v_streak := coalesce(v_profile.weekend_streak, 0) + 1;
  else
    v_streak := 1;
  end if;

  select count(*), count(*) filter (where length(trim(coalesce(comment, ''))) > 0), count(distinct location_id)
  into v_total_reviews, v_comment_reviews, v_distinct_locations
  from public.reviews where user_id = v_user_id;

  v_new_xp := coalesce(v_profile.xp, 0) + v_xp_gain;
  v_new_level := case
    when v_new_xp >= 1000 then 5
    when v_new_xp >= 600 then 4
    when v_new_xp >= 300 then 3
    when v_new_xp >= 100 then 2
    else 1
  end;

  v_badges := coalesce(v_profile.badges, '[]'::jsonb);
  v_hour := extract(hour from (now() at time zone 'America/Sao_Paulo'));

  if not (v_badges @> '[{"id":"first_checkin"}]'::jsonb) then
    v_badges := v_badges || '[{"id":"first_checkin","icon":"🔥","name":"Primeiro Rolê","description":"Fez sua primeira avaliação no Dirole"}]'::jsonb;
  end if;
  if v_first_today and not (v_badges @> '[{"id":"pioneer"}]'::jsonb) then
    v_badges := v_badges || '[{"id":"pioneer","icon":"🚀","name":"Pioneiro da Noite","description":"Foi o primeiro a medir a temperatura de um local"}]'::jsonb;
  end if;
  if v_distinct_locations >= 5 and not (v_badges @> '[{"id":"explorer"}]'::jsonb) then
    v_badges := v_badges || '[{"id":"explorer","icon":"🧭","name":"Explorador","description":"Avaliou 5 locais diferentes"}]'::jsonb;
  end if;
  if v_total_reviews >= 20 and not (v_badges @> '[{"id":"veteran"}]'::jsonb) then
    v_badges := v_badges || '[{"id":"veteran","icon":"🏆","name":"Veterano da Noite","description":"Completou 20 avaliações no Dirole"}]'::jsonb;
  end if;
  if v_comment_reviews >= 10 and not (v_badges @> '[{"id":"critic"}]'::jsonb) then
    v_badges := v_badges || '[{"id":"critic","icon":"📝","name":"Crítico Oficial","description":"Deixou 10 comentários úteis para a galera"}]'::jsonb;
  end if;
  if v_hour between 0 and 5 and not (v_badges @> '[{"id":"night_owl"}]'::jsonb) then
    v_badges := v_badges || '[{"id":"night_owl","icon":"🦉","name":"Coruja da Madrugada","description":"Fez check-in após a meia-noite"}]'::jsonb;
  end if;
  if v_streak >= 3 and not (v_badges @> '[{"id":"streak_3"}]'::jsonb) then
    v_badges := v_badges || '[{"id":"streak_3","icon":"⚡","name":"Fiel ao Rolê","description":"3 semanas seguidas saindo com o Dirole"}]'::jsonb;
  end if;
  if v_new_level >= 4 and not (v_badges @> '[{"id":"vip"}]'::jsonb) then
    v_badges := v_badges || '[{"id":"vip","icon":"👑","name":"VIP do Rolê","description":"Alcançou o nível 4 no Dirole"}]'::jsonb;
  end if;

  update public.profiles set
    points = coalesce(points, 0) + v_xp_gain,
    xp = v_new_xp,
    level = v_new_level,
    badges = v_badges,
    weekend_streak = v_streak,
    last_checkin_week = v_cur_week,
    updated_at = now()
  where id = v_user_id;

  return true;
end;
$$;

revoke all on function public.submit_review_v2(uuid, integer, integer, integer, integer, text, integer, integer, text, text, boolean) from public, anon;
grant execute on function public.submit_review_v2(uuid, integer, integer, integer, integer, text, integer, integer, text, text, boolean) to authenticated;

-- 8. RPC: update_own_review
create or replace function public.update_own_review(
  p_review_id uuid,
  p_price integer,
  p_crowd integer,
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
  v_location_id uuid;
begin
  if v_user_id is null then raise exception 'Not authenticated'; end if;
  update public.reviews
  set price = p_price, crowd = p_crowd, vibe = p_vibe, comment = left(coalesce(p_comment, ''), 1000)
  where id = p_review_id and user_id = v_user_id
  returning location_id into v_location_id;

  if v_location_id is null then return false; end if;

  update public.locations set stats = (
    select jsonb_build_object(
      'avgPrice', coalesce(avg(nullif(price, 0))::numeric, 0),
      'avgCrowd', coalesce(avg(nullif(crowd, 0))::numeric, 0),
      'avgGender', coalesce(avg(nullif(gender, 0))::numeric, 0),
      'avgVibe', coalesce(avg(nullif(vibe, 0))::numeric, 0),
      'avgQueue', coalesce(avg(nullif(queue_level, 0))::numeric, 0),
      'avgEntry', coalesce(avg(nullif(entry_price, 0))::numeric, 0),
      'reviewCount', count(*),
      'lastUpdated', now()
    )
    from public.reviews
    where location_id = v_location_id and created_at >= now() - interval '6 hours'
  ), updated_at = now() where id = v_location_id;

  return true;
end;
$$;

revoke all on function public.update_own_review(uuid, integer, integer, integer, text) from public, anon;
grant execute on function public.update_own_review(uuid, integer, integer, integer, text) to authenticated;

-- 9. RPC: reply_to_review (Business Owner official reply)
create or replace function public.reply_to_review(p_review_id uuid, p_reply text)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then raise exception 'Not authenticated'; end if;
  update public.reviews r
  set owner_reply = left(trim(coalesce(p_reply, '')), 600), owner_reply_at = now()
  from public.locations l
  where r.id = p_review_id and l.id = r.location_id and l.owner_id = v_user_id and l.is_official = true;
  return found;
end;
$$;

revoke all on function public.reply_to_review(uuid, text) from public, anon;
grant execute on function public.reply_to_review(uuid, text) to authenticated;

-- 10. Admin Backoffice RPCs (restricted to profiles.is_admin = true)
create or replace function public.admin_get_overview()
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_is_admin boolean;
begin
  select is_admin into v_is_admin from public.profiles where id = auth.uid();
  if not coalesce(v_is_admin, false) then raise exception 'Forbidden'; end if;

  return jsonb_build_object(
    'totalUsers', (select count(*) from public.profiles),
    'totalLocations', (select count(*) from public.locations),
    'reviewsToday', (select count(*) from public.reviews where created_at >= now() - interval '24 hours'),
    'pendingClaims', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'locationId', c.location_id, 'userId', c.user_id,
        'cnpj', c.cnpj, 'description', c.description, 'instagram', c.instagram,
        'whatsapp', c.whatsapp, 'status', c.status, 'createdAt', c.created_at
      ) order by c.created_at desc)
      from public.business_claims c where c.status = 'pending'
    ), '[]'::jsonb),
    'openReports', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'targetId', r.target_id, 'targetType', r.target_type,
        'reason', r.reason, 'details', r.details, 'status', r.status, 'createdAt', r.created_at
      ) order by r.created_at desc)
      from public.reports r where r.status = 'open'
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.admin_get_overview() from public, anon;
grant execute on function public.admin_get_overview() to authenticated;

create or replace function public.admin_review_claim(p_claim_id uuid, p_approve boolean)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_is_admin boolean;
  v_claim public.business_claims%rowtype;
begin
  select is_admin into v_is_admin from public.profiles where id = auth.uid();
  if not coalesce(v_is_admin, false) then raise exception 'Forbidden'; end if;

  select * into v_claim from public.business_claims where id = p_claim_id;
  if not found then return false; end if;

  update public.business_claims
  set status = case when p_approve then 'approved' else 'rejected' end
  where id = p_claim_id;

  if p_approve then
    update public.locations
    set owner_id = v_claim.user_id,
        is_official = true,
        is_pro = true,
        verified = true,
        cnpj = coalesce(v_claim.cnpj, cnpj),
        official_description = coalesce(nullif(v_claim.description, ''), official_description),
        instagram = coalesce(nullif(v_claim.instagram, ''), instagram),
        whatsapp = coalesce(nullif(v_claim.whatsapp, ''), whatsapp),
        updated_at = now()
    where id::text = v_claim.location_id;
  end if;
  return true;
end;
$$;

revoke all on function public.admin_review_claim(uuid, boolean) from public, anon;
grant execute on function public.admin_review_claim(uuid, boolean) to authenticated;

create or replace function public.admin_set_location_boost(
  p_location_id uuid,
  p_is_pro boolean,
  p_featured_hours integer default 0
)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_is_admin boolean;
begin
  select is_admin into v_is_admin from public.profiles where id = auth.uid();
  if not coalesce(v_is_admin, false) then raise exception 'Forbidden'; end if;

  update public.locations
  set is_pro = coalesce(p_is_pro, is_pro),
      is_official = case when coalesce(p_is_pro, false) then true else is_official end,
      featured_until = case
        when coalesce(p_featured_hours, 0) > 0 then now() + make_interval(hours => p_featured_hours)
        when p_featured_hours = 0 then null
        else featured_until
      end,
      updated_at = now()
  where id = p_location_id;
  return found;
end;
$$;

revoke all on function public.admin_set_location_boost(uuid, boolean, integer) from public, anon;
grant execute on function public.admin_set_location_boost(uuid, boolean, integer) to authenticated;

create or replace function public.admin_close_report(p_report_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_is_admin boolean;
begin
  select is_admin into v_is_admin from public.profiles where id = auth.uid();
  if not coalesce(v_is_admin, false) then raise exception 'Forbidden'; end if;

  update public.reports set status = 'closed' where id = p_report_id;
  return found;
end;
$$;

revoke all on function public.admin_close_report(uuid) from public, anon;
grant execute on function public.admin_close_report(uuid) to authenticated;
