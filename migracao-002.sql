-- Migração 002 — contato da cliente oculto para parceiras + comprovantes de repasse
alter table public.agendamento_equipe add column if not exists comprovante_path text;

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


select 'migracao 002 aplicada' as resultado;
