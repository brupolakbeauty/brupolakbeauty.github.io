// state.js — estado compartilhado da sessão
import { api } from './api.js';

export const state = {
  sessao: null,
  perfil: null,     // { id, nome, email, papel, cor }
  admin: false,
  config: null,
  profs: [],
  servicos: [],
};

export async function carregarBase() {
  if (!state.admin) return;
  const [config, profs, servicos] = await Promise.all([api.config(), api.profissionais(), api.servicos()]);
  state.config = config;
  state.profs = profs;
  state.servicos = servicos;
}
export async function recarregarProfs() { state.profs = await api.profissionais(); }
export async function recarregarServicos() { state.servicos = await api.servicos(); }

export const prof = (id) => state.profs.find((p) => p.id === id);
export const profNome = (id) => prof(id)?.nome || '—';
export const profCor = (id) => prof(id)?.cor || '#8C6E63';
export const profsAtivos = () => state.profs.filter((p) => p.ativo);
export const servico = (id) => state.servicos.find((s) => s.id === id);

/** Totais de um agendamento (visão da admin) */
export function totais(a) {
  const itens = a.itens || [];
  const servicos = itens.reduce((s, i) => s + Number(i.valor_unitario) * Number(i.quantidade), 0);
  const deslocamento = Number(a.valor_deslocamento) || 0;
  const desconto = Number(a.desconto) || 0;
  const total = Math.max(servicos + deslocamento - desconto, 0);
  const repItens = itens.reduce((s, i) => s + Number(i.valor_repasse), 0);
  const repDesl = (a.equipe || []).reduce((s, e) => s + Number(e.repasse_deslocamento), 0);
  const repasses = repItens + repDesl;
  return { servicos, deslocamento, desconto, total, repasses, liquido: total - repasses };
}

/** Repasse de uma profissional num agendamento (visão da admin) */
export function repasseDe(a, profId) {
  const it = (a.itens || []).filter((i) => i.profissional_id === profId);
  const e = (a.equipe || []).find((x) => x.profissional_id === profId);
  const servicos = it.reduce((s, i) => s + Number(i.valor_repasse), 0);
  const desl = Number(e?.repasse_deslocamento) || 0;
  return { itens: it, servicos, deslocamento: desl, total: servicos + desl, pago: !!e?.repasse_pago, pagoEm: e?.repasse_pago_em };
}

export const profsDoAgendamento = (a) => [...new Set([...(a.itens || []).map((i) => i.profissional_id), ...(a.equipe || []).map((e) => e.profissional_id)])];
