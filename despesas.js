// despesas.js — gastos do mês e compras de equipamento: quanto cada um pesa em cada período
import { api } from './api.js';

export const CAT_GASTO = ['Transporte e combustível', 'Divulgação e anúncios', 'Cursos e eventos', 'Celular e internet', 'Impostos e taxas (MEI)', 'Aluguel de espaço', 'Manutenção', 'Outros'];
export const CAT_EQUIP = ['Pincéis e ferramentas', 'Malas e organização', 'Iluminação', 'Móveis', 'Eletrônicos', 'Outros'];

/** 'aaaa-mm-dd' → Date local (sem fuso) */
export const dataLocal = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const idxMes = (d) => d.getFullYear() * 12 + d.getMonth();
const inicio = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Valor mensal de uma despesa que se espalha por meses (gasto recorrente ou equipamento) */
export const valorMensal = (dp) => (dp.tipo === 'equipamento' ? Number(dp.valor) / Number(dp.meses || 1) : Number(dp.valor));
/** Índices (ano*12+mês) do primeiro e do último mês em que a despesa conta */
export function mesesDa(dp) {
  const m0 = idxMes(dataLocal(dp.data));
  if (dp.tipo === 'equipamento') return [m0, m0 + Number(dp.meses || 1) - 1];
  if (dp.recorrente) return [m0, dp.ate ? idxMes(dataLocal(dp.ate)) : Infinity];
  return [m0, m0];
}

/**
 * Quanto da despesa cai no período [ini, fim] (fim incluído).
 * Gasto único: valor inteiro no dia do gasto.
 * Gasto mensal e equipamento: valor do mês, proporcional aos dias do mês que estão no período
 * (mês inteiro = valor inteiro; uma semana ≈ 7/30 do valor).
 */
export function valorNoPeriodo(dp, ini, fim) {
  const a = inicio(ini); const b = inicio(fim);
  if (b < a) return 0;
  if (dp.tipo === 'gasto' && !dp.recorrente) { const d = dataLocal(dp.data); return d >= a && d <= b ? Number(dp.valor) : 0; }
  const [m0, m1] = mesesDa(dp);
  const mensal = valorMensal(dp);
  let total = 0;
  for (let k = Math.max(idxMes(a), m0); k <= Math.min(idxMes(b), m1); k++) {
    const y = Math.floor(k / 12); const m = k % 12;
    const ini_ = new Date(y, m, 1); const fim_ = new Date(y, m + 1, 0);
    const de = a > ini_ ? a : ini_; const ate = b < fim_ ? b : fim_;
    const dias = Math.round((ate - de) / 86400000) + 1;
    if (dias > 0) total += (mensal * dias) / fim_.getDate();
  }
  return total;
}

/** Totais de despesas no período, separados em gastos e equipamentos */
export function despesasNoPeriodo(lista, ini, fim) {
  let gastos = 0; let equipamentos = 0;
  (lista || []).forEach((dp) => {
    const v = valorNoPeriodo(dp, ini, fim);
    if (dp.tipo === 'equipamento') equipamentos += v; else gastos += v;
  });
  return { gastos, equipamentos, total: gastos + equipamentos };
}

/** Situação de um equipamento num mês: parcela n de N, ou fora do período */
export function parcelaNoMes(dp, ano, mes) {
  const [m0, m1] = mesesDa(dp); const k = ano * 12 + mes;
  if (k < m0) return { estado: 'futuro' };
  if (k > m1) return { estado: 'quitado', fim: new Date(Math.floor(m1 / 12), m1 % 12, 1) };
  return { estado: 'ativo', n: k - m0 + 1, de: m1 - m0 + 1 };
}

let cache = null;
export function invalidarDespesas() { cache = null; }
export async function carregarDespesas(forcar = false) {
  if (cache && !forcar) return cache;
  cache = await api.despesas();
  return cache;
}
/** Nunca derruba a tela: sem acesso (ou antes da atualização do banco), considera sem despesas */
export async function carregarDespesasSeguro(forcar = false) {
  try { return await carregarDespesas(forcar); } catch (e) { console.warn('despesas indisponíveis', e); return null; }
}
