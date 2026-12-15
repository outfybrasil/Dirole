-- =============================================================================
-- Migration: 20261215_sprint5_product.sql
-- Sprint 5: Push device tokens, Owner Event CRUD RLS, Review edit/delete RPCs,
--           Gamification 2.0 badges in submit_review
-- =============================================================================

-- 1. Device tokens table for Push Notifications (FCM / APNs / Web Push)
create table if not exists public.device_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  token text not null,
  platform text not null check (platform in ('android', 'ios', 'web')),
  updated_at timestamptz not null default now(),
  unique (user_id, token)
);

alter table public.device_tokens enable row level security;

drop policy if exists "device_tokens_select_own" on public.device_tokens;
create policy "device_tokens_select_own" on public.device_tokens
  for select using (auth.uid() = user_id);

drop policy if exists "device_tokens_insert_own" on public.device_tokens;
create policy "device_tokens_insert_own" on public.device_tokens
  for insert with check (auth.uid() = user_id);

drop policy if exists "device_tokens_update_own" on public.device_tokens;
create policy "device_tokens_update_own" on public.device_tokens
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "device_tokens_delete_own" on public.device_tokens;
create policy "device_tokens_delete_own" on public.device_tokens
  for delete using (auth.uid() = user_id);

grant select, insert, update, delete on public.device_tokens to authenticated;

-- 2. Business Owner CRUD policies for location_events (Agenda)
drop policy if exists "location_events_owner_insert" on public.location_events;
create policy "location_events_owner_insert" on public.location_events
  for insert with check (
    exists (
      select 1 from public.locations l
      where l.id = location_id and l.owner_id = auth.uid() and l.is_official = true
    )
  );

drop policy if exists "location_events_owner_update" on public.location_events;
create policy "location_events_owner_update" on public.location_events
  for update using (
    exists (
      select 1 from public.locations l
      where l.id = location_id and l.owner_id = auth.uid() and l.is_official = true
    )
  );

drop policy if exists "location_events_owner_delete" on public.location_events;
create policy "location_events_owner_delete" on public.location_events
  for delete using (
    exists (
      select 1 from public.locations l
      where l.id = location_id and l.owner_id = auth.uid() and l.is_official = true
    )
  );

grant insert, update, delete on public.location_events to authenticated;

-- 3. RPC: delete_own_review (deletes own review & recalculates location stats)
create or replace function public.delete_own_review(p_review_id uuid)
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

  delete from public.reviews
  where id = p_review_id and user_id = v_user_id
  returning location_id into v_location_id;

  if v_location_id is null then return false; end if;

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
    where location_id = v_location_id and created_at >= now() - interval '6 hours'
  ), updated_at = now() where id = v_location_id;

  return true;
end;
$$;

revoke all on function public.delete_own_review(uuid) from public, anon;
grant execute on function public.delete_own_review(uuid) to authenticated;

-- 4. Upgrade submit_review with Gamification 2.0 badge awards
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
  v_total_reviews integer;
  v_comment_reviews integer;
  v_distinct_locations integer;
  v_new_xp integer;
  v_new_level integer;
  v_badges jsonb;
  v_hour integer;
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

  -- Gamification 2.0 calculation
  select
    count(*),
    count(*) filter (where length(trim(coalesce(comment, ''))) > 0),
    count(distinct location_id)
  into v_total_reviews, v_comment_reviews, v_distinct_locations
  from public.reviews
  where user_id = v_user_id;

  v_new_xp := coalesce(v_profile.xp, 0) + 10;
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
  if v_new_level >= 4 and not (v_badges @> '[{"id":"vip"}]'::jsonb) then
    v_badges := v_badges || '[{"id":"vip","icon":"👑","name":"VIP do Rolê","description":"Alcançou o nível 4 no Dirole"}]'::jsonb;
  end if;

  update public.profiles set
    points = coalesce(points, 0) + 10,
    xp = v_new_xp,
    level = v_new_level,
    badges = v_badges,
    updated_at = now()
  where id = v_user_id;

  return true;
end;
$$;

revoke all on function public.submit_review(uuid, integer, integer, integer, integer, text) from public, anon;
grant execute on function public.submit_review(uuid, integer, integer, integer, integer, text) to authenticated;

-- 5. Enable Realtime for reviews so "Ao Vivo" feed updates live
do $$
begin
  alter publication supabase_realtime add table public.reviews;
exception when duplicate_object then
  null;
end $$;
