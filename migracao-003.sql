-- Migração 003 — modelos de mensagem (WhatsApp) e histórico de envios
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

select 'migracao 003 aplicada' as resultado;
