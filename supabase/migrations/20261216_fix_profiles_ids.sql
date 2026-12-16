-- =============================================================================
-- DIROLE - Correção do login em loop (rodar ANTES de supabase/migrations_diff.sql)
--
-- Problema: desde a v1.3.6 o app busca o perfil por profiles.id = auth.uid()
-- e lê a coluna profiles.age. No banco de produção:
--   * profiles.id é um UUID aleatório e o id do login está em profiles.user_id;
--   * a coluna profiles.age não existe;
--   * profiles.level é texto ('Novato') em vez de inteiro.
-- Resultado: o perfil nunca carrega e o app volta para a tela de login.
--
-- Este script:
--   1. Faz profiles.id = profiles.user_id, atualizando todas as tabelas que
--      apontam para profiles(id) (friendships, invites, blocked_users, ...);
--   2. Cria profiles.age;
--   3. Converte profiles.level para inteiro (1..5).
-- Tudo roda numa transação: se algo falhar, nada é alterado.
-- =============================================================================

begin;

-- 0. Checagens de segurança -------------------------------------------------
do $$
begin
  if exists (select 1 from public.profiles where user_id is null) then
    raise exception 'Há perfis sem user_id. Corrija-os antes de continuar.';
  end if;
  if exists (
    select 1 from public.profiles p
    left join auth.users u on u.id = p.user_id
    where u.id is null
  ) then
    raise exception 'Há perfis cujo user_id não existe em auth.users.';
  end if;
  if exists (
    select user_id from public.profiles group by user_id having count(*) > 1
  ) then
    raise exception 'Há mais de um perfil para o mesmo user_id.';
  end if;
end $$;

-- 1. Reconciliar profiles.id com profiles.user_id --------------------------
create temporary table _profile_fks on commit drop as
select
  c.conname,
  c.conrelid::regclass as child_table,
  a.attname as child_column,
  pg_get_constraintdef(c.oid) as definition
from pg_constraint c
join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
join pg_attribute pa on pa.attrelid = c.confrelid and pa.attnum = c.confkey[1]
where c.contype = 'f'
  and c.confrelid = 'public.profiles'::regclass
  and array_length(c.conkey, 1) = 1
  and pa.attname = 'id';

do $$
declare
  fk record;
begin
  -- Remove temporariamente as FKs que apontam para profiles(id)
  for fk in select * from _profile_fks loop
    execute format('alter table %s drop constraint %I', fk.child_table, fk.conname);
  end loop;

  -- Atualiza as tabelas filhas: id antigo -> user_id
  for fk in select * from _profile_fks loop
    execute format(
      'update %s t set %I = p.user_id from public.profiles p where t.%I = p.id and p.id <> p.user_id',
      fk.child_table, fk.child_column, fk.child_column
    );
  end loop;

  -- Atualiza a própria tabela de perfis
  update public.profiles set id = user_id where id <> user_id;

  -- Recria as FKs exatamente como eram
  for fk in select * from _profile_fks loop
    execute format('alter table %s add constraint %I %s', fk.child_table, fk.conname, fk.definition);
  end loop;
end $$;

-- Novos perfis: id e user_id = usuário logado
alter table public.profiles alter column id set default auth.uid();
alter table public.profiles alter column user_id set default auth.uid();

-- 2. Coluna age --------------------------------------------------------------
alter table public.profiles add column if not exists age text;

-- 3. level texto -> inteiro --------------------------------------------------
do $$
begin
  if (select data_type from information_schema.columns
      where table_schema = 'public' and table_name = 'profiles' and column_name = 'level') <> 'integer' then
    alter table public.profiles alter column level drop default;
    alter table public.profiles alter column level type integer using (
      case
        when level::text ~ '^\d+$' then level::text::integer
        when level::text = 'Explorador' then 2
        when level::text = 'Rolezeiro' then 3
        when level::text = 'VIP' then 4
        when level::text = 'Lenda Urbana' then 5
        else 1
      end
    );
    alter table public.profiles alter column level set default 1;
    update public.profiles set level = 1 where level is null;
    alter table public.profiles alter column level set not null;
  end if;
end $$;

commit;

-- Conferência (deve retornar 0)
select count(*) as perfis_com_id_divergente from public.profiles where id <> user_id;
