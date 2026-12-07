-- =====================================================================
-- Migração 005 — Aniversário da cliente só com dia e mês (sem ano)
-- Somente ACRÉSCIMOS: duas colunas novas, preenchidas a partir da data de
-- nascimento já cadastrada. A data de nascimento antiga NÃO é apagada nem
-- alterada (o ano continua guardado). Tudo numa transação.
-- =====================================================================
begin;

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

-- Preenche o aniversário das clientes que já têm data de nascimento.
-- (sem mexer na data de última alteração do cadastro)
alter table public.clientes disable trigger trg_updated_at;
update public.clientes
   set aniversario_dia = extract(day from data_nascimento)::smallint,
       aniversario_mes = extract(month from data_nascimento)::smallint
 where data_nascimento is not null and aniversario_mes is null;
alter table public.clientes enable trigger trg_updated_at;

commit;
