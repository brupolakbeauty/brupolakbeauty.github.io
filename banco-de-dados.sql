-- =====================================================================
--  Bru Polak · Sistema de Gestão
--  Banco de dados (Supabase / PostgreSQL)
--
--  Segurança:
--   * Toda tabela tem RLS ligada. Só a administradora (papel = 'admin')
--     lê e grava as tabelas diretamente.
--   * Parceiras NÃO acessam tabelas: usam funções (RPC) que devolvem só
--     os próprios atendimentos e o valor de repasse — nunca o valor
--     cobrado da cliente, desconto ou taxa da Bruna.
--   * Cadastro de login só com código de convite (gerado pela admin,
--     guardado como hash bcrypt, uso único, expira em 7 dias).
--   * Senhas ficam no Supabase Auth (hash bcrypt), nunca nestas tabelas.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

create schema if not exists interno;
revoke all on schema interno from public;

-- ---------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------

create table if not exists public.configuracoes (
  id                      int primary key default 1 check (id = 1),
  nome_marca              text not null default 'Bru Polak',
  subtitulo               text not null default 'Maquiagem & Lash Design',
  whatsapp                text default '5541999037035',
  instagram               text default '@brupolak.beauty',
  cidade                  text default 'Curitiba - PR',
  endereco_base           text,
  base_lat                double precision default -25.4284,
  base_lng                double precision default -49.2733,
  taxa_padrao             numeric(5,2) not null default 20 check (taxa_padrao between 0 and 100),
  valor_km                numeric(10,2) not null default 0 check (valor_km >= 0),
  deslocamento_minimo     numeric(10,2) not null default 0 check (deslocamento_minimo >= 0),
  validade_orcamento_dias int not null default 7 check (validade_orcamento_dias between 1 and 365),
  observacoes_orcamento   text default 'Orçamento sujeito à disponibilidade de agenda.',
  chave_pix               text,
  logo_data_url           text check (logo_data_url is null or length(logo_data_url) < 600000),
  updated_at              timestamptz not null default now()
);

create table if not exists public.profissionais (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid unique references auth.users(id) on delete set null,
  nome               text not null check (length(trim(nome)) > 0),
  email              text,
  telefone           text,
  especialidades     text,
  papel              text not null default 'parceira' check (papel in ('admin','parceira')),
  taxa_percentual    numeric(5,2) not null default 20 check (taxa_percentual between 0 and 100),
  cor                text not null default '#B08D7E' check (cor ~ '^#[0-9A-Fa-f]{6}$'),
  chave_pix          text,
  observacoes        text,
  ativo              boolean not null default true,
  codigo_hash        text,
  convite_expira_em  timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create unique index if not exists profissionais_email_uk on public.profissionais (lower(email)) where email is not null;

create table if not exists public.clientes (
  id               uuid primary key default gen_random_uuid(),
  nome             text not null check (length(trim(nome)) > 0),
  telefone         text,
  email            text,
  data_nascimento  date,
  instagram        text,
  cep              text,
  logradouro       text,
  numero           text,
  complemento      text,
  bairro           text,
  cidade           text,
  uf               text,
  referencia       text,
  lat              double precision,
  lng              double precision,
  observacoes      text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists clientes_nome_idx on public.clientes (lower(nome));

create table if not exists public.servicos (
  id           uuid primary key default gen_random_uuid(),
  nome         text not null check (length(trim(nome)) > 0),
  descricao    text,
  preco        numeric(10,2) not null default 0 check (preco >= 0),
  duracao_min  int not null default 60 check (duracao_min between 5 and 1440),
  ativo        boolean not null default true,
  ordem        int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.agendamentos (
  id                  uuid primary key default gen_random_uuid(),
  cliente_id          uuid not null references public.clientes(id) on delete restrict,
  titulo              text,
  inicio              timestamptz not null,
  fim                 timestamptz not null,
  local_tipo          text not null default 'domicilio' check (local_tipo in ('domicilio','estudio','outro')),
  endereco            text,
  lat                 double precision,
  lng                 double precision,
  valor_deslocamento  numeric(10,2) not null default 0 check (valor_deslocamento >= 0),
  desconto            numeric(10,2) not null default 0 check (desconto >= 0),
  status              text not null default 'agendado' check (status in ('orcamento','agendado','confirmado','concluido','cancelado')),
  pagamento_status    text not null default 'pendente' check (pagamento_status in ('pendente','sinal','pago')),
  valor_recebido      numeric(10,2) not null default 0 check (valor_recebido >= 0),
  forma_pagamento     text,
  obs_interna         text,
  obs_equipe          text,
  created_by          uuid default auth.uid(),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (fim > inicio)
);
create index if not exists agendamentos_inicio_idx on public.agendamentos (inicio);
create index if not exists agendamentos_cliente_idx on public.agendamentos (cliente_id);

create table if not exists public.agendamento_itens (
  id               uuid primary key default gen_random_uuid(),
  agendamento_id   uuid not null references public.agendamentos(id) on delete cascade,
  servico_id       uuid references public.servicos(id) on delete set null,
  descricao        text not null,
  profissional_id  uuid not null references public.profissionais(id) on delete restrict,
  quantidade       int not null default 1 check (quantidade between 1 and 100),
  valor_unitario   numeric(10,2) not null default 0 check (valor_unitario >= 0),
  taxa_percentual  numeric(5,2) not null default 0 check (taxa_percentual between 0 and 100),
  valor_repasse    numeric(10,2) not null default 0 check (valor_repasse >= 0),
  ordem            int not null default 0
);
create index if not exists itens_agendamento_idx on public.agendamento_itens (agendamento_id);
create index if not exists itens_profissional_idx on public.agendamento_itens (profissional_id);

create table if not exists public.agendamento_equipe (
  agendamento_id        uuid not null references public.agendamentos(id) on delete cascade,
  profissional_id       uuid not null references public.profissionais(id) on delete restrict,
  repasse_deslocamento  numeric(10,2) not null default 0 check (repasse_deslocamento >= 0),
  repasse_pago          boolean not null default false,
  repasse_pago_em       date,
  comprovante_path      text,
  primary key (agendamento_id, profissional_id)
);
alter table public.agendamento_equipe add column if not exists comprovante_path text;
create index if not exists equipe_profissional_idx on public.agendamento_equipe (profissional_id);

-- ---------------------------------------------------------------------
-- updated_at automático
-- ---------------------------------------------------------------------
create or replace function interno.tg_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

do $$
declare t text;
begin
  foreach t in array array['configuracoes','profissionais','clientes','servicos','agendamentos'] loop
    execute format('drop trigger if exists trg_updated_at on public.%I', t);
    execute format('create trigger trg_updated_at before update on public.%I for each row execute function interno.tg_updated_at()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Funções auxiliares de permissão
-- ---------------------------------------------------------------------
create or replace function public.eh_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profissionais p
    where p.user_id = auth.uid() and p.papel = 'admin' and p.ativo
  );
$$;

create or replace function public.minha_profissional_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.profissionais p
  where p.user_id = auth.uid() and p.ativo
  limit 1;
$$;

-- ---------------------------------------------------------------------
-- RLS: somente admin acessa as tabelas diretamente
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['configuracoes','profissionais','clientes','servicos','agendamentos','agendamento_itens','agendamento_equipe'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists admin_tudo on public.%I', t);
    execute format('create policy admin_tudo on public.%I for all to authenticated using ((select public.eh_admin())) with check ((select public.eh_admin()))', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
-- Obs.: as funções SECURITY DEFINER pertencem ao dono das tabelas e por isso
-- conseguem ler os dados para devolver às parceiras somente o que é permitido.

-- ---------------------------------------------------------------------
-- Proteção: sempre precisa existir ao menos uma admin ativa
-- ---------------------------------------------------------------------
create or replace function interno.tg_protege_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (tg_op = 'DELETE' and old.papel = 'admin')
     or (tg_op = 'UPDATE' and old.papel = 'admin' and (new.papel <> 'admin' or not new.ativo)) then
    if not exists (select 1 from public.profissionais p
                   where p.papel = 'admin' and p.ativo and p.id <> old.id) then
      raise exception 'precisa_existir_admin' using errcode = 'P0001',
        hint = 'O sistema precisa de pelo menos uma administradora ativa.';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

drop trigger if exists trg_protege_admin on public.profissionais;
create trigger trg_protege_admin before update or delete on public.profissionais
for each row execute function interno.tg_protege_admin();

-- ---------------------------------------------------------------------
-- Convites (primeiro acesso)
-- ---------------------------------------------------------------------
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

create or replace function public.gerar_convite(p_profissional_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.eh_admin() then
    raise exception 'sem_permissao' using errcode = '42501';
  end if;
  return interno.gerar_codigo(p_profissional_id);
end $$;

create or replace function public.resetar_acesso(p_profissional_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid;
begin
  if not public.eh_admin() then
    raise exception 'sem_permissao' using errcode = '42501';
  end if;
  select user_id into v_uid from public.profissionais where id = p_profissional_id;
  if v_uid is not null and v_uid = auth.uid() then
    raise exception 'nao_pode_resetar_proprio_acesso' using errcode = 'P0001';
  end if;
  update public.profissionais set user_id = null where id = p_profissional_id;
  if v_uid is not null then
    delete from auth.users where id = v_uid;
  end if;
  return interno.gerar_codigo(p_profissional_id);
end $$;

-- Valida o código no cadastro de login (auth.users). Sem código válido, o cadastro é recusado.
create or replace function interno.tg_valida_convite() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_code text := upper(regexp_replace(coalesce(new.raw_user_meta_data->>'codigo_convite', ''), '[^A-Za-z0-9]', '', 'g'));
  v_prof uuid;
begin
  if length(v_code) <> 10 then
    raise exception 'convite_invalido' using errcode = 'P0001';
  end if;
  select p.id into v_prof
    from public.profissionais p
   where p.ativo
     and p.user_id is null
     and p.codigo_hash is not null
     and p.convite_expira_em > now()
     and (p.email is null or lower(p.email) = lower(new.email))
     and p.codigo_hash = extensions.crypt(v_code, p.codigo_hash)
   limit 1;
  if v_prof is null then
    raise exception 'convite_invalido' using errcode = 'P0001';
  end if;
  -- remove o código dos metadados e registra a profissional vinculada
  new.raw_user_meta_data := (coalesce(new.raw_user_meta_data, '{}'::jsonb) - 'codigo_convite')
                            || jsonb_build_object('profissional_id', v_prof);
  return new;
end $$;

create or replace function interno.tg_vincula_profissional() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_prof uuid := nullif(new.raw_user_meta_data->>'profissional_id', '')::uuid;
begin
  update public.profissionais
     set user_id = new.id,
         email = coalesce(email, lower(new.email)),
         codigo_hash = null,
         convite_expira_em = null
   where id = v_prof and user_id is null;
  if not found then
    raise exception 'convite_invalido' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists trg_valida_convite on auth.users;
create trigger trg_valida_convite before insert on auth.users
for each row execute function interno.tg_valida_convite();

drop trigger if exists trg_vincula_profissional on auth.users;
create trigger trg_vincula_profissional after insert on auth.users
for each row execute function interno.tg_vincula_profissional();

-- ---------------------------------------------------------------------
-- Perfil e agenda da profissional logada (somente dados permitidos)
-- ---------------------------------------------------------------------
create or replace function public.meu_perfil() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'nome', p.nome, 'email', p.email, 'telefone', p.telefone,
    'papel', p.papel, 'cor', p.cor)
  from public.profissionais p
  where p.user_id = auth.uid() and p.ativo
  limit 1;
$$;

create or replace function public.minha_agenda(p_inicio timestamptz, p_fim timestamptz) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_pid uuid := public.minha_profissional_id();
begin
  if v_pid is null then
    raise exception 'sem_acesso' using errcode = '42501';
  end if;
  if p_fim - p_inicio > interval '400 days' then
    raise exception 'periodo_muito_longo' using errcode = 'P0001';
  end if;
  return coalesce((
    select jsonb_agg(x.j order by x.inicio)
    from (
      select a.inicio,
        jsonb_build_object(
          'id', a.id,
          'inicio', a.inicio,
          'fim', a.fim,
          'status', a.status,
          'titulo', a.titulo,
          'local_tipo', a.local_tipo,
          'endereco', a.endereco,
          'lat', a.lat,
          'lng', a.lng,
          'obs_equipe', a.obs_equipe,
          -- Somente o nome da cliente: telefone, WhatsApp e e-mail NÃO são enviados às parceiras
          'cliente', jsonb_build_object('nome', c.nome, 'referencia', c.referencia),
          'itens', coalesce((
              select jsonb_agg(jsonb_build_object(
                       'descricao', i.descricao,
                       'quantidade', i.quantidade,
                       'valor_repasse', i.valor_repasse) order by i.ordem)
              from public.agendamento_itens i
              where i.agendamento_id = a.id and i.profissional_id = v_pid), '[]'::jsonb),
          'repasse_servicos', coalesce((
              select sum(i.valor_repasse) from public.agendamento_itens i
              where i.agendamento_id = a.id and i.profissional_id = v_pid), 0),
          'repasse_deslocamento', e.repasse_deslocamento,
          'repasse_total', coalesce((
              select sum(i.valor_repasse) from public.agendamento_itens i
              where i.agendamento_id = a.id and i.profissional_id = v_pid), 0) + e.repasse_deslocamento,
          'repasse_pago', e.repasse_pago,
          'repasse_pago_em', e.repasse_pago_em,
          'comprovante_path', e.comprovante_path,
          'equipe', coalesce((
              select jsonb_agg(p2.nome order by p2.nome)
              from public.agendamento_equipe e2
              join public.profissionais p2 on p2.id = e2.profissional_id
              where e2.agendamento_id = a.id and e2.profissional_id <> v_pid), '[]'::jsonb)
        ) as j
      from public.agendamento_equipe e
      join public.agendamentos a on a.id = e.agendamento_id
      left join public.clientes c on c.id = a.cliente_id
      where e.profissional_id = v_pid
        and a.status <> 'orcamento'
        and a.inicio < p_fim
        and a.fim > p_inicio
    ) x
  ), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------------
-- Salvar agendamento/orçamento (admin) — atômico
-- ---------------------------------------------------------------------
create or replace function public.salvar_agendamento(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id     uuid := nullif(p->>'id', '')::uuid;
  v_item   jsonb;
  v_ordem  int := 0;
  v_prof   record;
  v_qtd    int;
  v_unit   numeric;
  v_taxa   numeric;
  v_rep    numeric;
  v_serv   uuid;
  v_custo  numeric;
  v_custos jsonb := '{}'::jsonb;
begin
  if not public.eh_admin() then
    raise exception 'sem_permissao' using errcode = '42501';
  end if;

  if v_id is null then
    insert into public.agendamentos (
      cliente_id, titulo, inicio, fim, local_tipo, endereco, lat, lng,
      valor_deslocamento, desconto, status, pagamento_status, valor_recebido,
      forma_pagamento, obs_interna, obs_equipe)
    values (
      (p->>'cliente_id')::uuid, nullif(p->>'titulo', ''), (p->>'inicio')::timestamptz, (p->>'fim')::timestamptz,
      coalesce(nullif(p->>'local_tipo', ''), 'domicilio'), nullif(p->>'endereco', ''),
      nullif(p->>'lat', '')::double precision, nullif(p->>'lng', '')::double precision,
      coalesce(nullif(p->>'valor_deslocamento', '')::numeric, 0), coalesce(nullif(p->>'desconto', '')::numeric, 0),
      coalesce(nullif(p->>'status', ''), 'agendado'), coalesce(nullif(p->>'pagamento_status', ''), 'pendente'),
      coalesce(nullif(p->>'valor_recebido', '')::numeric, 0), nullif(p->>'forma_pagamento', ''),
      nullif(p->>'obs_interna', ''), nullif(p->>'obs_equipe', ''))
    returning id into v_id;
  else
    update public.agendamentos set
      cliente_id         = (p->>'cliente_id')::uuid,
      titulo             = nullif(p->>'titulo', ''),
      inicio             = (p->>'inicio')::timestamptz,
      fim                = (p->>'fim')::timestamptz,
      local_tipo         = coalesce(nullif(p->>'local_tipo', ''), 'domicilio'),
      endereco           = nullif(p->>'endereco', ''),
      lat                = nullif(p->>'lat', '')::double precision,
      lng                = nullif(p->>'lng', '')::double precision,
      valor_deslocamento = coalesce(nullif(p->>'valor_deslocamento', '')::numeric, 0),
      desconto           = coalesce(nullif(p->>'desconto', '')::numeric, 0),
      status             = coalesce(nullif(p->>'status', ''), 'agendado'),
      pagamento_status   = coalesce(nullif(p->>'pagamento_status', ''), 'pendente'),
      valor_recebido     = coalesce(nullif(p->>'valor_recebido', '')::numeric, 0),
      forma_pagamento    = nullif(p->>'forma_pagamento', ''),
      obs_interna        = nullif(p->>'obs_interna', ''),
      obs_equipe         = nullif(p->>'obs_equipe', '')
    where id = v_id;
    if not found then
      raise exception 'agendamento_nao_encontrado' using errcode = 'P0002';
    end if;
    -- custo de material já registrado em cada serviço deste atendimento
    select coalesce(jsonb_object_agg(t.servico_id::text, t.custo_unitario), '{}'::jsonb) into v_custos
      from (select distinct on (i.servico_id) i.servico_id, i.custo_unitario
              from public.agendamento_itens i
             where i.agendamento_id = v_id and i.servico_id is not null and i.custo_unitario is not null
             order by i.servico_id, i.ordem) t;
  end if;

  -- Itens (serviços)
  delete from public.agendamento_itens where agendamento_id = v_id;
  for v_item in select * from jsonb_array_elements(coalesce(p->'itens', '[]'::jsonb)) loop
    select id, papel, taxa_percentual into v_prof
      from public.profissionais where id = (v_item->>'profissional_id')::uuid;
    if v_prof.id is null then
      raise exception 'profissional_invalida' using errcode = 'P0001';
    end if;
    v_qtd  := greatest(coalesce(nullif(v_item->>'quantidade', '')::int, 1), 1);
    v_unit := greatest(coalesce(nullif(v_item->>'valor_unitario', '')::numeric, 0), 0);
    if v_prof.papel = 'admin' then
      v_taxa := 0;
      v_rep  := 0;
    else
      v_taxa := coalesce(nullif(v_item->>'taxa_percentual', '')::numeric, v_prof.taxa_percentual);
      v_rep  := coalesce(nullif(v_item->>'valor_repasse', '')::numeric,
                         round(v_qtd * v_unit * (1 - v_taxa / 100), 2));
    end if;
    v_serv  := nullif(v_item->>'servico_id', '')::uuid;
    v_custo := case when v_serv is null then null
                    else coalesce((v_custos->>v_serv::text)::numeric, interno.custo_servico(v_serv)) end;
    insert into public.agendamento_itens (
      agendamento_id, servico_id, descricao, profissional_id, quantidade,
      valor_unitario, taxa_percentual, valor_repasse, ordem, custo_unitario)
    values (
      v_id, v_serv,
      coalesce(nullif(trim(v_item->>'descricao'), ''), 'Serviço'),
      v_prof.id, v_qtd, v_unit, v_taxa, greatest(v_rep, 0), v_ordem, v_custo);
    v_ordem := v_ordem + 1;
  end loop;

  -- Equipe = profissionais dos itens + informadas em "equipe" (ex.: só deslocamento)
  with eq as (
    select distinct on (pid) pid, desl from (
      select (e->>'profissional_id')::uuid as pid,
             greatest(coalesce(nullif(e->>'repasse_deslocamento', '')::numeric, 0), 0) as desl, 0 as pri
        from jsonb_array_elements(coalesce(p->'equipe', '[]'::jsonb)) e
      union all
      select i.profissional_id, 0, 1 from public.agendamento_itens i where i.agendamento_id = v_id
    ) u
    order by pid, pri
  ),
  eq2 as (
    select eq.pid, case when pr.papel = 'admin' then 0 else eq.desl end as desl
      from eq join public.profissionais pr on pr.id = eq.pid
  ),
  del as (
    delete from public.agendamento_equipe ae
     where ae.agendamento_id = v_id
       and ae.profissional_id not in (select pid from eq2)
  )
  insert into public.agendamento_equipe (agendamento_id, profissional_id, repasse_deslocamento)
  select v_id, pid, desl from eq2
  on conflict (agendamento_id, profissional_id)
  do update set repasse_deslocamento = excluded.repasse_deslocamento;

  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Comprovantes de repasse (Supabase Storage, bucket privado)
--   caminho: <profissional_id>/<arquivo>.jpg
--   admin: tudo · parceira: só lê os comprovantes da própria pasta
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comprovantes', 'comprovantes', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists comprovantes_admin on storage.objects;
create policy comprovantes_admin on storage.objects for all to authenticated
  using (bucket_id = 'comprovantes' and (select public.eh_admin()))
  with check (bucket_id = 'comprovantes' and (select public.eh_admin()));

drop policy if exists comprovantes_parceira_le on storage.objects;
create policy comprovantes_parceira_le on storage.objects for select to authenticated
  using (bucket_id = 'comprovantes' and (storage.foldername(name))[1] = (select public.minha_profissional_id())::text);

-- ---------------------------------------------------------------------
-- Modelos de mensagem (WhatsApp) e histórico de envios
-- ---------------------------------------------------------------------
create table if not exists public.mensagens_modelos (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null check (length(trim(nome)) between 1 and 60),
  texto       text not null check (length(trim(texto)) between 1 and 1000),
  ordem       int not null default 0,
  ativo       boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.mensagens_enviadas (
  id           uuid primary key default gen_random_uuid(),
  cliente_id   uuid not null references public.clientes(id) on delete cascade,
  modelo_nome  text,
  texto        text not null check (length(texto) <= 2000),
  enviado_em   timestamptz not null default now(),
  enviado_por  uuid default auth.uid()
);
create index if not exists mensagens_enviadas_cliente_idx on public.mensagens_enviadas (cliente_id, enviado_em desc);

drop trigger if exists trg_updated_at on public.mensagens_modelos;
create trigger trg_updated_at before update on public.mensagens_modelos
for each row execute function interno.tg_updated_at();

do $$
declare t text;
begin
  foreach t in array array['mensagens_modelos', 'mensagens_enviadas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists admin_tudo on public.%I', t);
    execute format('create policy admin_tudo on public.%I for all to authenticated using ((select public.eh_admin())) with check ((select public.eh_admin()))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- Modelos iniciais (variáveis: {nome} {servico} {dias} {bairro} {marca})
insert into public.mensagens_modelos (nome, texto, ordem)
select * from (values
  ('Promoção',
   'Oi, {nome}! ✨ Abri alguns horários com uma condição especial essa semana. Que tal aproveitar pra fazer um horário de {servico}? Me chama aqui que eu te passo os detalhes 💕', 1),
  ('Lembrei de você',
   'Oi, {nome}! Passando pra dizer que lembrei de você 🤍 Já faz {dias} dias desde o seu último atendimento de {servico}. Bora deixar tudo lindo de novo? Tenho horários essa semana ✨', 2),
  ('Estarei perto de você hoje',
   'Oi, {nome}! Hoje vou estar atendendo pertinho de você, {bairro} 📍 Se quiser aproveitar pra fazer {servico}, ainda tenho um horário livre hoje. Me avisa! ✨', 3),
  ('Saudade',
   'Oi, {nome}! Faz {dias} dias que você não aparece por aqui e eu já tô com saudade 🥰 Que tal marcar um horário de {servico}? Tenho datas livres essa semana!', 4),
  ('Hora da manutenção',
   'Oi, {nome}! ✨ Já está na hora da manutenção de {servico} pra manter o resultado sempre lindo. Quer que eu reserve um horário pra você? 💕', 5)
) v(nome, texto, ordem)
where not exists (select 1 from public.mensagens_modelos);

-- ---------------------------------------------------------------------
-- Produtos usados nos atendimentos e ficha de custo de cada serviço
-- ---------------------------------------------------------------------
create table if not exists public.produtos (
  id            uuid primary key default gen_random_uuid(),
  nome          text not null check (length(trim(nome)) between 1 and 120),
  marca         text check (marca is null or length(marca) <= 80),
  categoria     text check (categoria is null or length(categoria) <= 40),
  preco_compra  numeric(10,2) not null default 0 check (preco_compra >= 0),
  conteudo      numeric(12,3) not null check (conteudo > 0),           -- quanto vem na embalagem
  unidade       text not null default 'ml' check (unidade in ('ml', 'g', 'un', 'aplic')),
  observacoes   text check (observacoes is null or length(observacoes) <= 500),
  ativo         boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists public.servico_produtos (
  servico_id  uuid not null references public.servicos(id) on delete cascade,
  produto_id  uuid not null references public.produtos(id) on delete cascade,
  quantidade  numeric(12,3) not null check (quantidade > 0),             -- quanto se usa por atendimento
  primary key (servico_id, produto_id)
);
create index if not exists servico_produtos_produto_idx on public.servico_produtos (produto_id);

-- Outros custos fixos por atendimento do serviço (ex.: descartáveis não listados)
alter table public.servicos
  add column if not exists custo_extra numeric(10,2) not null default 0 check (custo_extra >= 0);

-- Custo de material registrado em cada serviço do atendimento (por unidade).
-- Vazio = ainda não registrado: os relatórios usam o custo atual da ficha.
alter table public.agendamento_itens
  add column if not exists custo_unitario numeric(12,4) check (custo_unitario is null or custo_unitario >= 0);

-- Descontar o material também nos serviços feitos pelas parceiras? (padrão: não)
alter table public.configuracoes
  add column if not exists custo_material_parceiras boolean not null default false;

drop trigger if exists trg_updated_at on public.produtos;
create trigger trg_updated_at before update on public.produtos
for each row execute function interno.tg_updated_at();

do $$
declare t text;
begin
  foreach t in array array['produtos', 'servico_produtos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists admin_tudo on public.%I', t);
    execute format('create policy admin_tudo on public.%I for all to authenticated using ((select public.eh_admin())) with check ((select public.eh_admin()))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- Custo de material de 1 atendimento do serviço, pela ficha atual.
-- Retorna vazio quando o serviço ainda não tem ficha de custo.
create or replace function interno.custo_servico(p_servico uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select case
           when s.custo_extra > 0 or exists (select 1 from public.servico_produtos sp where sp.servico_id = s.id)
           then round(s.custo_extra + coalesce((
                  select sum(sp.quantidade * p.preco_compra / p.conteudo)
                  from public.servico_produtos sp
                  join public.produtos p on p.id = sp.produto_id
                  where sp.servico_id = s.id), 0), 4)
         end
  from public.servicos s
  where s.id = p_servico;
$$;
revoke all on function interno.custo_servico(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Aniversário da cliente (dia e mês, sem ano)
-- ---------------------------------------------------------------------
alter table public.clientes
  add column if not exists aniversario_dia smallint check (aniversario_dia between 1 and 31),
  add column if not exists aniversario_mes smallint check (aniversario_mes between 1 and 12);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'clientes_aniversario_valido') then
    alter table public.clientes add constraint clientes_aniversario_valido check (
      (aniversario_dia is null and aniversario_mes is null)
      or (aniversario_dia is not null and aniversario_mes is not null
          and aniversario_dia <= case when aniversario_mes = 2 then 29
                                      when aniversario_mes in (4, 6, 9, 11) then 30 else 31 end));
  end if;
end $$;

-- Versões antigas do aplicativo (ainda abertas em algum aparelho) gravam só a
-- data de nascimento: o banco copia o dia e o mês para o aniversário.
create or replace function interno.tg_aniversario() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.data_nascimento is not null
     and (tg_op = 'INSERT' or new.data_nascimento is distinct from old.data_nascimento)
     and (case when tg_op = 'INSERT' then new.aniversario_mes is null
               else new.aniversario_dia is not distinct from old.aniversario_dia
                and new.aniversario_mes is not distinct from old.aniversario_mes end) then
    new.aniversario_dia := extract(day from new.data_nascimento)::smallint;
    new.aniversario_mes := extract(month from new.data_nascimento)::smallint;
  end if;
  return new;
end $$;
revoke all on function interno.tg_aniversario() from public, anon, authenticated;

drop trigger if exists trg_aniversario on public.clientes;
create trigger trg_aniversario before insert or update on public.clientes
for each row execute function interno.tg_aniversario();

-- ---------------------------------------------------------------------
-- Despesas: gastos do mês e compras de equipamento
-- ---------------------------------------------------------------------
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

-- Keep-alive (evita pausa do projeto gratuito por inatividade)
create or replace function public.ping() returns text
language sql stable set search_path = '' as $$ select 'ok'::text $$;

-- ---------------------------------------------------------------------
-- Permissões de execução
-- ---------------------------------------------------------------------
revoke all on all functions in schema interno from public, anon, authenticated;
revoke usage on schema interno from anon, authenticated;

revoke all on function public.eh_admin() from public, anon;
revoke all on function public.minha_profissional_id() from public, anon;
revoke all on function public.meu_perfil() from public, anon;
revoke all on function public.minha_agenda(timestamptz, timestamptz) from public, anon;
revoke all on function public.salvar_agendamento(jsonb) from public, anon;
revoke all on function public.gerar_convite(uuid) from public, anon;
revoke all on function public.resetar_acesso(uuid) from public, anon;

grant execute on function public.eh_admin() to authenticated;
grant execute on function public.minha_profissional_id() to authenticated;
grant execute on function public.meu_perfil() to authenticated;
grant execute on function public.minha_agenda(timestamptz, timestamptz) to authenticated;
grant execute on function public.salvar_agendamento(jsonb) to authenticated;
grant execute on function public.gerar_convite(uuid) to authenticated;
grant execute on function public.resetar_acesso(uuid) to authenticated;
grant execute on function public.ping() to anon, authenticated;

-- ---------------------------------------------------------------------
-- Dados iniciais
-- ---------------------------------------------------------------------
insert into public.configuracoes (id) values (1) on conflict (id) do nothing;

insert into public.servicos (nome, descricao, preco, duracao_min, ordem)
select * from (values
  ('Maquiagem',                               'Maquiagem social / eventos', 0::numeric, 60, 1),
  ('Design de sobrancelha',                   null, 0::numeric, 30, 2),
  ('Design de sobrancelha com tintura',       null, 0::numeric, 45, 3),
  ('Brow lamination',                         null, 0::numeric, 60, 4),
  ('Design de sobrancelha com henna',         null, 0::numeric, 45, 5),
  ('Lash lifting',                            null, 0::numeric, 60, 6)
) v(nome, descricao, preco, duracao_min, ordem)
where not exists (select 1 from public.servicos);

insert into public.profissionais (nome, papel, taxa_percentual, cor)
select 'Bru Polak', 'admin', 0, '#8C6E63'
where not exists (select 1 from public.profissionais where papel = 'admin');

-- Gera o código de primeiro acesso da administradora (rode no SQL Editor).
create or replace function interno.convite_inicial_admin() returns text
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if exists (select 1 from public.profissionais where papel = 'admin' and user_id is not null) then
    raise exception 'admin_ja_tem_acesso';
  end if;
  select id into v_id from public.profissionais where papel = 'admin' and ativo order by created_at limit 1;
  return interno.gerar_codigo(v_id);
end $$;
revoke all on function interno.convite_inicial_admin() from public, anon, authenticated;

select interno.convite_inicial_admin() as codigo_primeiro_acesso_admin;
