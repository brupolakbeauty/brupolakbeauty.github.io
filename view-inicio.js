// view-inicio.js — painel inicial
import { api } from './api.js';
import { state, totais, profNome, profCor, profsDoAgendamento, repasseDe } from './state.js';
import { carregarCustosSeguro, materialAgendamento, taxaCartao } from './custos.js';
import { carregarDespesasSeguro, despesasNoPeriodo } from './despesas.js';
import {
  html, render, $, $$, icon, brl, horaBR, dataCurta, dataLonga, inicioDia, fimDia, addDias, inicioMes, fimMes,
  waLink, aniversario, statusBadge, vazio, resumoItens,
} from './ui.js';
import { linkMaps } from './geo.js';

const saud = () => { const h = new Date().getHours(); return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; };

export default async function (el) {
  return state.admin ? admin(el) : parceira(el);
}

async function admin(el) {
  const hoje = new Date();
  const [mes, proximos, orcs, clientes, custos, desps] = await Promise.all([
    api.agendamentos(inicioMes(hoje), fimMes(hoje)),
    api.agendamentos(inicioDia(hoje), fimDia(addDias(hoje, 7))),
    api.orcamentos(),
    api.clientes(),
    carregarCustosSeguro(),
    carregarDespesasSeguro(true),
  ]);
  const validos = mes.filter((a) => !['cancelado', 'orcamento'].includes(a.status));
  const fat = validos.reduce((s, a) => s + totais(a).total, 0);
  const liq = validos.reduce((s, a) => { const t = totais(a); return s + t.liquido - (custos ? materialAgendamento(a) : 0) - taxaCartao(a, t.total); }, 0)
    - despesasNoPeriodo(desps, inicioMes(hoje), fimMes(hoje)).total;
  const pend = validos.reduce((s, a) => s + (a.equipe || []).filter((e) => !e.repasse_pago)
    .reduce((x, e) => x + repasseDe(a, e.profissional_id).total, 0), 0);
  const agHoje = proximos.filter((a) => a.status !== 'cancelado' && a.status !== 'orcamento' && new Date(a.inicio) <= fimDia(hoje));
  const agProx = proximos.filter((a) => a.status !== 'cancelado' && a.status !== 'orcamento' && new Date(a.inicio) > fimDia(hoje));
  const m = hoje.getMonth() + 1;
  const anivs = clientes.filter((c) => c.aniversario_mes === m).sort((a, b) => a.aniversario_dia - b.aniversario_dia);
  const orcAbertos = orcs.filter((o) => new Date(o.fim) >= inicioDia(hoje));

  render(el, html`
    <div class="hello">
      <p class="muted">${dataLonga(hoje)}</p>
      <h1>${saud()}, ${state.perfil.nome.split(' ')[0]} ✨</h1>
    </div>
    <div class="stats">
      <a class="stat" href="#/relatorios"><small>Faturamento do mês</small><strong>${brl(fat)}</strong></a>
      <a class="stat accent" href="#/relatorios"><small>Lucro líquido do mês</small><strong>${brl(liq)}</strong></a>
      <a class="stat" href="#/agenda"><small>Atendimentos no mês</small><strong>${validos.length}</strong></a>
      <a class="stat" href="#/repasses"><small>Repasses a pagar</small><strong>${brl(pend)}</strong></a>
    </div>
    <div class="grid-2">
      <section class="card">
        <div class="sec-head"><h3>Hoje</h3><a class="link" href="#/roteiro">${icon('route')} Ver roteiro</a></div>
        ${agHoje.length ? listaAg(agHoje) : vazio('Nenhum atendimento hoje.', html`<button class="btn btn-ghost btn-sm" id="agendar">${icon('plus')} Agendar</button>`)}
      </section>
      <section class="card">
        <div class="sec-head"><h3>Próximos 7 dias</h3><a class="link" href="#/agenda">Agenda</a></div>
        ${agProx.length ? listaAg(agProx, true) : vazio('Nada agendado para os próximos dias.')}
      </section>
      <section class="card">
        <div class="sec-head"><h3>Orçamentos em aberto</h3><a class="link" href="#/orcamentos">Ver todos</a></div>
        ${orcAbertos.length ? html`<ul class="mini-list">${orcAbertos.slice(0, 5).map((o) => html`
          <li><button class="row-btn" data-ag="${o.id}"><span class="row-txt"><strong>${o.cliente?.nome}</strong><small class="muted">${dataCurta(o.inicio)} · ${o.titulo || resumoItens(o.itens)}</small></span>
          <strong>${brl(totais(o).total)}</strong></button></li>`)}</ul>` : vazio('Nenhum orçamento aguardando resposta.')}
      </section>
      <section class="card">
        <div class="sec-head"><h3>${icon('cake')} Aniversariantes do mês</h3></div>
        ${anivs.length ? html`<ul class="mini-list">${anivs.slice(0, 8).map((c) => {
          const wa = waLink(c.telefone, `Feliz aniversário, ${c.nome.split(' ')[0]}! 🎉✨ Que seu dia seja lindo! Um beijo da ${state.config?.nome_marca || 'Bru Polak'}.`);
          return html`<li class="row"><span><strong>${c.nome}</strong><small class="muted">${aniversario(c)}</small></span>
            ${wa ? html`<a class="btn btn-ghost btn-sm" href="${wa}" target="_blank" rel="noopener">${icon('whatsapp')} Parabéns</a>` : ''}</li>`;
        })}</ul>` : vazio('Nenhum aniversário este mês.')}
      </section>
    </div>`);

  $('#agendar', el)?.addEventListener('click', async () => {
    const { abrirAgendamento } = await import('./agendamento-form.js');
    abrirAgendamento({ onSalvo: () => admin(el) });
  });
  $$('[data-ag]', el).forEach((b) => b.addEventListener('click', async () => {
    const { abrirAgendamento } = await import('./agendamento-form.js');
    abrirAgendamento({ id: b.dataset.ag, onSalvo: () => admin(el) });
  }));
}

function listaAg(ags, comData = false) {
  return html`<ul class="ag-list">${ags.map((a) => html`
    <li><button class="ag-item" data-ag="${a.id}">
      <div class="ag-time"><strong>${horaBR(a.inicio)}</strong>${comData ? html`<small>${dataCurta(a.inicio)}</small>` : html`<small>${horaBR(a.fim)}</small>`}</div>
      <div class="ag-body">
        <span class="ag-title"><strong>${a.cliente?.nome}</strong>${a.titulo ? html` <span class="muted">· ${a.titulo}</span>` : ''}</span>
        <small class="muted ag-line">${resumoItens(a.itens)}</small>
        <span class="dots">${profsDoAgendamento(a).map((p) => html`<span class="pchip"><i class="dot" style="background:${profCor(p)}"></i>${profNome(p).split(' ')[0]}</span>`)}</span>
      </div>
      ${statusBadge(a.status)}
    </button></li>`)}</ul>`;
}

async function parceira(el) {
  const hoje = new Date();
  const [prox, mes] = await Promise.all([
    api.minhaAgenda(inicioDia(hoje), fimDia(addDias(hoje, 14))),
    api.minhaAgenda(inicioMes(hoje), fimMes(hoje)),
  ]);
  const ativos = (l) => l.filter((a) => a.status !== 'cancelado');
  const mesA = ativos(mes);
  const total = mesA.reduce((s, a) => s + Number(a.repasse_total), 0);
  const recebido = mesA.filter((a) => a.repasse_pago).reduce((s, a) => s + Number(a.repasse_total), 0);
  const proximos = ativos(prox);

  render(el, html`
    <div class="hello">
      <p class="muted">${dataLonga(hoje)}</p>
      <h1>${saud()}, ${state.perfil.nome.split(' ')[0]} ✨</h1>
    </div>
    <div class="stats">
      <a class="stat accent" href="#/rendimentos"><small>Seus ganhos no mês</small><strong>${brl(total)}</strong></a>
      <a class="stat" href="#/rendimentos"><small>Já recebido</small><strong>${brl(recebido)}</strong></a>
      <a class="stat" href="#/rendimentos"><small>A receber</small><strong>${brl(total - recebido)}</strong></a>
      <a class="stat" href="#/agenda"><small>Atendimentos no mês</small><strong>${mesA.length}</strong></a>
    </div>
    <section class="card">
      <div class="sec-head"><h3>Próximos atendimentos</h3><a class="link" href="#/roteiro">${icon('route')} Roteiro</a></div>
      ${proximos.length ? html`<ul class="ag-list">${proximos.map((a, idx) => html`
        <li><button class="ag-item" data-i="${idx}">
          <div class="ag-time"><strong>${horaBR(a.inicio)}</strong><small>${dataCurta(a.inicio)}</small></div>
          <div class="ag-body"><span class="ag-title"><strong>${a.cliente?.nome}</strong>${a.titulo ? html` <span class="muted">· ${a.titulo}</span>` : ''}</span>
            <small class="muted ag-line">${resumoItens(a.itens)}</small>
            ${a.endereco ? html`<small class="muted ag-line">${icon('pin')} ${a.endereco}</small>` : ''}</div>
          <strong class="money">${brl(a.repasse_total)}</strong>
        </button></li>`)}</ul>` : vazio('Nenhum atendimento nos próximos 14 dias.')}
    </section>`);
  $$('[data-i]', el).forEach((b) => b.addEventListener('click', async () => {
    const { detalheParceira } = await import('./view-agenda.js');
    detalheParceira(proximos[Number(b.dataset.i)]);
  }));
}
