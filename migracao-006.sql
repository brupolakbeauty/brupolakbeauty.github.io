-- =====================================================================
-- Migração 006 — Despesas (gastos do mês e compras de equipamento), taxa da
-- maquininha de cartão e integridade do acesso das profissionais.
-- Somente ACRÉSCIMOS: uma tabela e colunas novas. Nenhum dado existente é alterado.
-- Tudo numa transação: se qualquer passo falhar, nada é aplicado.
-- =====================================================================
begin;

create table if not exists public.despesas (
  id           uuid primary key default gen_random_uuid(),
  tipo         text not null check (tipo in ('gasto', 'equipamento')),
  descricao    text not null check (length(trim(descricao)) between 1 and 120),
  categoria    text check (categoria is null or length(categoria) <= 40),
  valor        numeric(10,2) not null check (valor > 0),
  data         date not null,                                   -- dia do gasto / da compra
  recorrente   boolean not null default false,                  -- gasto que se repete todo mês
  ate          date,                                            -- último mês do gasto recorrente (vazio = sem fim)
  meses        smallint not null default 1 check (meses between 1 and 120),   -- equipamento: em quantos meses dividir
  observacoes  text check (observacoes is null or length(observacoes) <= 500),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint despesas_tipo_coerente check (
    (tipo = 'gasto' and meses = 1)
    or (tipo = 'equipamento' and recorrente = false and ate is null)),
  constraint despesas_ate_valido check (ate is null or (recorrente and ate >= date_trunc('month', data)::date))
);
create index if not exists despesas_data_idx on public.despesas (data);

drop trigger if exists trg_updated_at on public.despesas;
create trigger trg_updated_at before update on public.despesas
for each row execute function interno.tg_updated_at();

alter table public.despesas enable row level security;
drop policy if exists admin_tudo on public.despesas;
create policy admin_tudo on public.despesas for all to authenticated
  using ((select public.eh_admin())) with check ((select public.eh_admin()));
revoke all on public.despesas from anon;
grant select, insert, update, delete on public.despesas to authenticated;

-- ---------------------------------------------------------------------
-- Taxa da maquininha de cartão (% configurado e % registrado no pagamento)
-- ---------------------------------------------------------------------
alter table public.configuracoes
  add column if not exists taxa_cartao_debito numeric(5,2) not null default 0 check (taxa_cartao_debito between 0 and 30),
  add column if not exists taxa_cartao_credito numeric(5,2) not null default 0 check (taxa_cartao_credito between 0 and 30);

-- % da taxa vigente quando o pagamento com cartão foi registrado.
-- Vazio = ainda não registrado: os relatórios usam a taxa atual das configurações.
alter table public.agendamentos
  add column if not exists taxa_cartao numeric(5,2) check (taxa_cartao is null or taxa_cartao between 0 and 30);

create or replace function interno.tg_taxa_cartao() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Na criação, guarda a taxa atual (se não veio preenchida); depois, só quando a forma de pagamento muda.
  if (case when tg_op = 'INSERT' then new.taxa_cartao is null
           else new.forma_pagamento is distinct from old.forma_pagamento end) then
    new.taxa_cartao := nullif((
      select case new.forma_pagamento
               when 'Cartão de crédito' then c.taxa_cartao_credito
               when 'Cartão de débito' then c.taxa_cartao_debito
             end
        from public.configuracoes c where c.id = 1), 0);
  end if;
  return new;
end $$;
revoke all on function interno.tg_taxa_cartao() from public, anon, authenticated;

drop trigger if exists trg_taxa_cartao on public.agendamentos;
create trigger trg_taxa_cartao before insert or update on public.agendamentos
for each row execute function interno.tg_taxa_cartao();

-- ---------------------------------------------------------------------
-- Integridade do acesso das profissionais
-- ---------------------------------------------------------------------
-- 1) Excluir a profissional exclui também o login dela.
--    (Antes o login ficava "solto": o e-mail não podia ser usado de novo.)
create or replace function interno.tg_remove_login() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.user_id is not null then
    delete from auth.users where id = old.user_id;
  end if;
  return old;
end $$;
revoke all on function interno.tg_remove_login() from public, anon, authenticated;
drop trigger if exists trg_remove_login on public.profissionais;
create trigger trg_remove_login after delete on public.profissionais
for each row execute function interno.tg_remove_login();

-- 2) O e-mail de login não muda enquanto a profissional tem acesso
--    (o login continuaria com o e-mail antigo). Para trocar: Resetar senha.
create or replace function interno.tg_email_com_acesso() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.user_id is not null and new.user_id is not distinct from old.user_id
     and lower(coalesce(new.email, '')) is distinct from lower(coalesce(old.email, '')) then
    raise exception 'email_com_acesso' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function interno.tg_email_com_acesso() from public, anon, authenticated;
drop trigger if exists trg_email_com_acesso on public.profissionais;
create trigger trg_email_com_acesso before update on public.profissionais
for each row execute function interno.tg_email_com_acesso();

-- 3) Gerar convite também limpa um login "solto" com o mesmo e-mail
--    (login sem nenhuma profissional ligada, que não dá acesso a nada).
create or replace function interno.gerar_codigo(p_profissional_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_alfabeto text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  -- sem 0/O/1/I
  v_bytes bytea := extensions.gen_random_bytes(10);
  v_code text := '';
  v_email text;
  i int;
begin
  for i in 0..9 loop
    v_code := v_code || substr(v_alfabeto, (get_byte(v_bytes, i) % 32) + 1, 1);
  end loop;
  update public.profissionais
     set codigo_hash = extensions.crypt(v_code, extensions.gen_salt('bf', 8)),
         convite_expira_em = now() + interval '7 days'
   where id = p_profissional_id and ativo and user_id is null
  returning lower(email) into v_email;
  if not found then
    raise exception 'convite_nao_gerado' using errcode = 'P0001',
      hint = 'Profissional inativa ou já possui acesso.';
  end if;
  if v_email is not null then
    delete from auth.users u
     where lower(u.email) = v_email
       and not exists (select 1 from public.profissionais p where p.user_id = u.id);
  end if;
  return substr(v_code, 1, 5) || '-' || substr(v_code, 6, 5);
end $$;
revoke all on function interno.gerar_codigo(uuid) from public, anon, authenticated;

-- 4) Situação do próprio login (para a mensagem certa na tela de entrada)
create or replace function public.situacao_acesso() returns text
language sql stable security definer set search_path = '' as $$
  select case
    when auth.uid() is null then 'sem_login'
    when exists (select 1 from public.profissionais p where p.user_id = auth.uid() and p.ativo) then 'ativo'
    when exists (select 1 from public.profissionais p where p.user_id = auth.uid()) then 'inativo'
    else 'sem_cadastro'
  end;
$$;
revoke all on function public.situacao_acesso() from public, anon;
grant execute on function public.situacao_acesso() to authenticated;

commit;
