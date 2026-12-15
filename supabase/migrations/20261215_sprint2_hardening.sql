-- =============================================================================
-- Migration: 20261215_sprint2_hardening.sql
-- Idempotent security, LGPD & performance hardening for Dirole (Supabase)
-- =============================================================================

-- 1. Ensure columns exist on older production databases
alter table public.locations
  add column if not exists submitted_by uuid references auth.users(id) on delete set null;

-- 2. Unique case-insensitive nickname & bidirectional friendship uniqueness
create unique index if not exists idx_profiles_nickname_unique
  on public.profiles (lower(nickname))
  where nickname is not null;

create unique index if not exists idx_friendships_pair_unique
  on public.friendships (least(requester_id, receiver_id), greatest(requester_id, receiver_id));

-- 3. Missing performance indexes (safe if optional tables don't exist yet)
create index if not exists idx_reviews_created_at_desc on public.reviews (created_at desc);
create index if not exists idx_locations_submitted_by on public.locations (submitted_by);
create index if not exists idx_reports_reporter_id on public.reports (reporter_id);

do $$
begin
  if to_regclass('public.gallery_photos') is not null then
    execute 'create index if not exists idx_gallery_photos_user_id on public.gallery_photos (user_id)';
  end if;
end $$;

-- 3. Harden friendships & invites RLS (enforce blocked_users & accepted friendship)
drop policy if exists "friendships_insert_requester" on public.friendships;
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

drop policy if exists "invites_insert_sender" on public.invites;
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

-- 4. Relax stories clock-skew window (client now uses DB defaults)
drop policy if exists "stories_insert_own" on public.stories;
create policy "stories_insert_own" on public.stories
  for insert with check (
    auth.uid() = user_id
    and expires_at > now()
    and expires_at <= now() + interval '6 hours 5 minutes'
    and created_at <= now() + interval '5 minutes'
  );

-- 5. Add with check on avatars_owner_update
drop policy if exists "avatars_owner_update" on storage.objects;
create policy "avatars_owner_update" on storage.objects
  for update using (bucket_id = 'avatars' and auth.uid() = owner)
  with check (bucket_id = 'avatars' and auth.uid() = owner);

-- 6. Fix delete_user_account() (no direct DELETE on storage.objects; scrub viewed_by & owned locations)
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

  update public.stories
  set viewed_by = coalesce(
    (select jsonb_agg(elem) from jsonb_array_elements(coalesce(viewed_by, '[]'::jsonb)) elem where elem <> to_jsonb(v_user_id::text)),
    '[]'::jsonb
  )
  where coalesce(viewed_by, '[]'::jsonb) @> to_jsonb(v_user_id::text);

  update public.locations
  set is_official = false, owner_id = null, cnpj = null, whatsapp = null, updated_at = now()
  where owner_id = v_user_id;

  delete from auth.users where id = v_user_id;
end;
$$;

revoke all on function public.delete_user_account() from public, anon;
grant execute on function public.delete_user_account() to authenticated;

-- 7. Optimize submit_review() to 1 scan and ignore 0 ("Sem dados") in averages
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
