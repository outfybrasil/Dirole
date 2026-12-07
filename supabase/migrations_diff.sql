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
