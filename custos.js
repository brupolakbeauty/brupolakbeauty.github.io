// custos.js — custo de material dos serviços (produtos + ficha de custo de cada serviço)
import { api } from './api.js';
import { state, prof } from './state.js';
import { brl } from './ui.js';

export const UNIDADES = {
  ml: { curto: 'ml', nome: 'mililitros (ml)' },
  g: { curto: 'g', nome: 'gramas (g)' },
  un: { curto: 'un.', nome: 'unidades' },
  aplic: { curto: 'aplic.', nome: 'aplicações (usos)' },
};
export const un = (u) => UNIDADES[u]?.curto || u || '';
export const CATEGORIAS = ['Pele', 'Olhos', 'Sobrancelha', 'Cílios', 'Lábios', 'Cabelo', 'Descartáveis', 'Higienização', 'Outros'];

export const qtdBR = (n) => (Number(n) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
/** Valores pequenos (custo por ml, por aplicação) com mais casas decimais */
export const brlFino = (n) => {
  n = Number(n) || 0;
  if (n === 0 || n >= 1) return brl(n);
  return `R$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
};

export const custoPorUnidade = (p) => (Number(p?.conteudo) > 0 ? Number(p.preco_compra) / Number(p.conteudo) : 0);

let cache = null;
export function invalidarCustos() { cache = null; }
/** Produtos e fichas (fica em memória até alguma alteração) */
export async function carregarCustos(forcar = false) {
  if (cache && !forcar) return cache;
  const [produtos, fichas] = await Promise.all([api.produtos(), api.fichas()]);
  cache = { produtos, fichas, prodMap: new Map(produtos.map((p) => [p.id, p])) };
  return cache;
}
/** Igual a carregarCustos, mas nunca derruba a tela: sem acesso, considera custo zero */
export async function carregarCustosSeguro() {
  try { return await carregarCustos(); } catch (e) { console.warn('custos indisponíveis', e); return null; }
}

/** Ficha de custo de um serviço, pelos preços atuais dos produtos */
export function fichaDe(servicoId, c = cache) {
  const s = state.servicos.find((x) => x.id === servicoId);
  const linhas = (c?.fichas || []).filter((f) => f.servico_id === servicoId).map((f) => {
    const p = c.prodMap.get(f.produto_id);
    return { ...f, produto: p, custo: p ? Number(f.quantidade) * custoPorUnidade(p) : 0 };
  }).sort((a, b) => (a.produto?.nome || '').localeCompare(b.produto?.nome || ''));
  const extra = Number(s?.custo_extra) || 0;
  const definido = linhas.length > 0 || extra > 0;
  return { linhas, extra, definido, custo: definido ? linhas.reduce((t, l) => t + l.custo, 0) + extra : null };
}
export const custoAtual = (servicoId) => (servicoId && cache ? fichaDe(servicoId).custo : null);

/** O material deste serviço entra na conta? Serviços da Bruna sempre; das parceiras, só se a opção estiver ligada */
export const contaMaterial = (i) => prof(i.profissional_id)?.papel === 'admin' || !!state.config?.custo_material_parceiras;

/** Custo de material por unidade do serviço: o registrado no atendimento ou, se ainda não houver, o da ficha atual */
export function custoUnitItem(i) {
  if (i.custo_unitario !== null && i.custo_unitario !== undefined && i.custo_unitario !== '') return Number(i.custo_unitario);
  return custoAtual(i.servico_id);
}
export function materialItem(i) {
  if (!contaMaterial(i)) return 0;
  const c = custoUnitItem(i);
  return c == null ? 0 : c * (Number(i.quantidade) || 1);
}
export const materialAgendamento = (a) => (a.itens || []).reduce((s, i) => s + materialItem(i), 0);
/** Serviço do catálogo realizado sem ficha de custo (para avisar nos relatórios) */
export const itemSemFicha = (i) => !!i.servico_id && contaMaterial(i) && custoUnitItem(i) == null;

// ---------------------------------------------------------------------
// Taxa da maquininha de cartão
// ---------------------------------------------------------------------
export const FORMAS_CARTAO = { 'Cartão de crédito': 'taxa_cartao_credito', 'Cartão de débito': 'taxa_cartao_debito' };
/** % da taxa do pagamento: a registrada no atendimento ou, se ainda não houver, a atual das configurações */
export function taxaPct(a) {
  const k = FORMAS_CARTAO[a?.forma_pagamento];
  if (!k) return 0;
  if (a.taxa_cartao !== null && a.taxa_cartao !== undefined && a.taxa_cartao !== '') return Number(a.taxa_cartao);
  return Number(state.config?.[k]) || 0;
}
/** Valor da taxa do cartão: sobre o que foi recebido (ou sobre o total, se marcado como pago sem valor) */
export function taxaCartao(a, total, { estimar = false } = {}) {
  const p = taxaPct(a);
  if (!p) return 0;
  const rec = Number(a.valor_recebido) || 0;
  const base = rec > 0 ? rec : (estimar || a.pagamento_status === 'pago' ? Number(total) || 0 : 0);
  return (base * p) / 100;
}
