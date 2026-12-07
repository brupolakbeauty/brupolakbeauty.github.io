-- =====================================================================
-- Migração 004 — Produtos e custo por serviço
-- Somente ACRÉSCIMOS: tabelas novas e colunas novas com valor padrão.
-- Nenhum dado existente é alterado ou apagado.
-- Tudo numa transação: se qualquer passo falhar, nada é aplicado.
-- =====================================================================
begin;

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
-- Salvar agendamento: agora registra o custo de material de cada serviço.
-- Ao editar um atendimento, o custo já registrado é mantido (histórico);
-- serviços novos no atendimento recebem o custo atual da ficha.
-- (Restante da função idêntico à versão anterior.)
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
revoke all on function public.salvar_agendamento(jsonb) from public, anon;
grant execute on function public.salvar_agendamento(jsonb) to authenticated;

commit;
