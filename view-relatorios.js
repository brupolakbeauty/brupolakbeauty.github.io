// view-relatorios.js — relatórios gerenciais (admin)
import { api } from './api.js';
import { state, totais, profNome, repasseDe, profsDoAgendamento, prof } from './state.js';
import {
  html, render, $, $$, icon, brl, pct, dataBR, inicioMes, fimMes, inicioDia, fimDia, addDias, mesCurto, toDateInput,
  csv, baixarArquivo, vazio, PAGTO, STATUS, LOCAL,
} from './ui.js';
import { carregarCustos, materialAgendamento, materialItem, itemSemFicha, contaMaterial, taxaCartao } from './custos.js';
import { carregarDespesas, despesasNoPeriodo } from './despesas.js';

// Paleta validada (contraste, daltonismo e separação) para os gráficos
const COR_LIQ = '#9E4466';   // lucro líquido
const COR_DESP = '#4F8F3A';  // despesas (gastos e equipamentos)
const COR_MAT = '#3567B5';   // material e taxas de cartão
const COR_REP = '#C0852C';   // repasses
const SURF = '#FFFDFB';

const PERIODOS = {
  mes: 'Este mês', mes_ant: 'Mês passado', tri: 'Últimos 3 meses', sem: 'Últimos 6 meses', ano: 'Este ano', custom: 'Personalizado',
};
function intervalo(p, de, ate) {
  const h = new Date();
  switch (p) {
    case 'mes_ant': { const r = new Date(h.getFullYear(), h.getMonth() - 1, 1); return [inicioMes(r), fimMes(r)]; }
    case 'tri': return [new Date(h.getFullYear(), h.getMonth() - 2, 1), fimMes(h)];
    case 'sem': return [new Date(h.getFullYear(), h.getMonth() - 5, 1), fimMes(h)];
    case 'ano': return [new Date(h.getFullYear(), 0, 1), new Date(h.getFullYear(), 11, 31, 23, 59, 59)];
    case 'custom': return [inicioDia(de), fimDia(ate)];
    default: return [inicioMes(h), fimMes(h)];
  }
}

export default async function (el, params = []) {
  const abas = html`<div class="tabs tabs-inline" role="tablist">
    <a role="tab" class="tab ${params[0] === 'inativas' ? '' : 'on'}" href="#/relatorios">Desempenho</a>
    <a role="tab" class="tab ${params[0] === 'inativas' ? 'on' : ''}" href="#/relatorios/inativas">Sem atendimento recente</a></div>`;
  if (params[0] === 'inativas') {
    render(el, html`<div class="page-head"><div><h1>Relatórios</h1><p class="muted">Clientes que não voltam há algum tempo.</p></div></div>${abas}<div id="rel-in"></div>`);
    const { default: inativas } = await import('./relatorio-inativas.js');
    await inativas($('#rel-in', el));
    return;
  }
  let per = 'mes';
  let de = inicioMes(new Date());
  let ate = fimMes(new Date());
  let charts = [];

  render(el, html`
    <div class="page-head"><div><h1>Relatórios</h1><p class="muted">Desempenho do negócio no período.</p></div>
      <button class="btn btn-ghost" id="exp">${icon('download')} Exportar planilha (CSV)</button></div>
    ${abas}
    <div class="toolbar">
      <select id="per" class="sel">${Object.entries(PERIODOS).map(([k, v]) => html`<option value="${k}">${v}</option>`)}</select>
      <span id="custom" class="hide day-nav"><input type="date" id="de" value="${toDateInput(de)}"> até <input type="date" id="ate" value="${toDateInput(ate)}"></span>
    </div>
    <div id="rel"></div>`);

  let dados = [];
  async function carregar() {
    const [a, b] = intervalo(per, de, ate);
    render($('#rel', el), html`<div class="loading-view"><span class="spinner"></span></div>`);
    charts.forEach((c) => c.destroy()); charts = [];
    const [ags, clientes, custos, desps] = await Promise.all([api.agendamentos(a, b), api.clientes(), carregarCustos(true).catch(() => null), carregarDespesas(true).catch(() => null)]);
    dados = ags;
    desenhar(ags, clientes, a, b, custos, desps);
  }

  function desenhar(ags, clientes, a, b, custos, desps) {
    const v = ags.filter((x) => !['cancelado', 'orcamento'].includes(x.status));
    const canc = ags.filter((x) => x.status === 'cancelado').length;
    const orc = ags.filter((x) => x.status === 'orcamento');
    const T = v.map((x) => { const t = totais(x); const mat = materialAgendamento(x); const tx = taxaCartao(x, t.total); return { x, t: { ...t, material: mat, taxa: tx, lucro: t.liquido - mat - tx } }; });
    const soma = (f) => T.reduce((s, o) => s + f(o), 0);
    const fat = soma((o) => o.t.total);
    const liq = soma((o) => o.t.liquido);
    const mat = soma((o) => o.t.material);
    const taxas = soma((o) => o.t.taxa);
    const lucroAt = liq - mat - taxas;   // lucro dos atendimentos
    const D = despesasNoPeriodo(desps, a, b);
    const lucro = lucroAt - D.total;
    const temCustos = !!custos && (custos.fichas.length > 0 || state.servicos.some((s) => Number(s.custo_extra) > 0));
    const semFicha = new Map();
    v.forEach((x) => (x.itens || []).forEach((i) => { if (itemSemFicha(i)) semFicha.set(i.servico_id, i.descricao); }));
    const rep = soma((o) => o.t.repasses);
    const desl = soma((o) => o.t.deslocamento);
    const desc = soma((o) => o.t.desconto);
    const recebido = v.reduce((s, x) => s + Number(x.valor_recebido || 0) + (x.pagamento_status === 'pago' && !Number(x.valor_recebido) ? totais(x).total : 0), 0);
    const domic = v.filter((x) => x.local_tipo === 'domicilio').length;

    if (!ags.length) { render($('#rel', el), vazio('Sem atendimentos no período escolhido.')); return; }

    // série temporal
    const dias = (b - a) / 86400000;
    const porSemana = dias <= 62;
    const chave = (d) => {
      d = new Date(d);
      if (porSemana) { const s = addDias(inicioDia(d), -((d.getDay() + 6) % 7)); return toDateInput(s); }
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    };
    const buckets = new Map();
    for (let d = new Date(a); d <= b; d = porSemana ? addDias(d, 7) : new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
      const k = chave(d);
      if (!buckets.has(k)) {
        const i0 = porSemana ? addDias(inicioDia(d), -((d.getDay() + 6) % 7)) : new Date(d.getFullYear(), d.getMonth(), 1);
        const f0 = porSemana ? addDias(i0, 6) : new Date(d.getFullYear(), d.getMonth() + 1, 0);
        const desp = despesasNoPeriodo(desps, i0 < a ? a : i0, f0 > b ? b : f0).total;
        buckets.set(k, { lucro: -desp, desp, mat: 0, rep: 0, n: 0, label: porSemana ? `sem. ${k.slice(8)}/${k.slice(5, 7)}` : mesCurto(new Date(d.getFullYear(), d.getMonth(), 1)) });
      }
    }
    T.forEach(({ x, t }) => { const k = chave(x.inicio); const bk = buckets.get(k); if (bk) { bk.lucro += t.lucro; bk.mat += t.material + t.taxa; bk.rep += t.repasses; bk.n++; } });
    const serie = [...buckets.values()];

    // serviços
    const serv = {};
    v.forEach((x) => (x.itens || []).forEach((i) => {
      const s = serv[i.descricao] || (serv[i.descricao] = { qtd: 0, qtdMat: 0, fat: 0, rep: 0, mat: 0, semFicha: false });
      s.qtd += Number(i.quantidade); s.fat += Number(i.quantidade) * Number(i.valor_unitario);
      s.rep += Number(i.valor_repasse) || 0; s.mat += materialItem(i); if (contaMaterial(i)) s.qtdMat += Number(i.quantidade); if (itemSemFicha(i)) s.semFicha = true;
    }));
    const servL = Object.entries(serv).sort((p, q) => q[1].qtd - p[1].qtd);

    // profissionais
    const profs = {};
    v.forEach((x) => {
      profsDoAgendamento(x).forEach((pid) => {
        const r = repasseDe(x, pid);
        const p = profs[pid] || (profs[pid] = { at: 0, serv: 0, fat: 0, rep: 0, mat: 0 });
        p.at++;
        r.itens.forEach((i) => { p.serv += Number(i.quantidade); p.fat += Number(i.quantidade) * Number(i.valor_unitario); p.mat += materialItem(i); });
        p.rep += prof(pid)?.papel === 'admin' ? 0 : r.total;
      });
    });
    const profL = Object.entries(profs).sort((p, q) => q[1].fat - p[1].fat);

    // clientes
    const cli = {};
    T.forEach(({ x, t }) => { const c = cli[x.cliente_id] || (cli[x.cliente_id] = { nome: x.cliente?.nome, n: 0, tot: 0 }); c.n++; c.tot += t.total; });
    const cliL = Object.values(cli).sort((p, q) => q.tot - p.tot).slice(0, 10);
    const novos = clientes.filter((c) => new Date(c.created_at) >= a && new Date(c.created_at) <= b).length;

    // pagamento
    const formas = {};
    v.forEach((x) => { const k = x.forma_pagamento || 'Não informado'; formas[k] = (formas[k] || 0) + totais(x).total; });

    render($('#rel', el), html`
      <div class="stats">
        <div class="stat"><small>Faturamento</small><strong>${brl(fat)}</strong></div>
        <div class="stat"><small>Custos dos atendimentos</small><strong>${brl(rep + mat + taxas)}</strong></div>
        <div class="stat"><small>Despesas</small><strong>${brl(D.total)}</strong></div>
        <div class="stat accent"><small>Lucro líquido</small><strong class="${lucro < 0 ? 'neg-txt' : ''}">${brl(lucro)}</strong></div>
        <div class="stat"><small>Atendimentos</small><strong>${v.length}</strong></div>
        <div class="stat"><small>Ticket médio</small><strong>${brl(v.length ? fat / v.length : 0)}</strong></div>
        <div class="stat"><small>Margem líquida</small><strong>${fat > 0 ? pct((lucro / fat) * 100) : '—'}</strong></div>
        <div class="stat"><small>A receber de clientes</small><strong>${brl(Math.max(fat - recebido, 0))}</strong></div>
      </div>
      ${!temCustos ? html`<div class="alert">${icon('box')}<div><strong>O lucro ainda não desconta o material</strong>
          <div class="small">Cadastre seus produtos e quanto cada serviço usa: o lucro líquido passa a descontar o custo de material. <a href="#/produtos">Produtos e custos</a></div></div></div>`
        : semFicha.size ? html`<div class="alert alert-warn">${icon('box')}<div><strong>Serviços sem custo de material definido</strong>
          <div class="small">${[...semFicha.values()].join(', ')}. O lucro desses serviços está sem o desconto do material. <a href="#/produtos/custos">Definir custo</a></div></div></div>` : ''}
      <div class="mini-stats">
        <span>Deslocamentos cobrados: <strong>${brl(desl)}</strong></span>
        <span>Descontos: <strong>${brl(desc)}</strong></span>
        <span>A domicílio: <strong>${pct(v.length ? (domic / v.length) * 100 : 0)}</strong></span>
        <span>Cancelados: <strong>${canc}</strong></span>
        <span>Orçamentos em aberto: <strong>${orc.length}</strong> (${brl(orc.reduce((s, x) => s + totais(x).total, 0))})</span>
        <span>Clientes novas: <strong>${novos}</strong></span>
      </div>
      ${desps && !desps.length ? html`<div class="alert">${icon('receipt')}<div><strong>Despesas ainda não cadastradas</strong>
          <div class="small">Lance gastos do mês (combustível, cursos, anúncios) e compras de equipamento para o lucro líquido descontar tudo. <a href="#/despesas">Despesas</a></div></div></div>` : ''}
      <section class="card">
        <div class="sec-head"><h3>Resultado do período</h3><a class="link" href="#/despesas">${icon('receipt')} Despesas</a></div>
        <div class="dre">
          <div class="res-l"><span>Faturamento <small>(serviços + deslocamentos − descontos)</small></span><span>${brl(fat)}</span></div>
          <div class="res-l"><span>− Repasses às parceiras</span><span>${brl(rep)}</span></div>
          <div class="res-l"><span>− Custo de material</span><span>${brl(mat)}</span></div>
          <div class="res-l"><span>− Taxas de cartão</span><span>${brl(taxas)}</span></div>
          <div class="res-l sub"><span>= Lucro dos atendimentos</span><span>${brl(lucroAt)}</span></div>
          <div class="res-l"><span>− Gastos do mês</span><span>${brl(D.gastos)}</span></div>
          <div class="res-l"><span>− Equipamentos <small>(parcelas do período)</small></span><span>${brl(D.equipamentos)}</span></div>
          <div class="res-l liq"><span>= Lucro líquido</span><span class="${lucro < 0 ? 'neg-txt' : ''}">${brl(lucro)}${fat > 0 ? html` <small>(${pct((lucro / fat) * 100)})</small>` : ''}</span></div>
        </div>
        <p class="small muted">Gastos que se repetem e equipamentos entram proporcionalmente aos dias do período.</p>
      </section>

      <section class="card">
        <div class="sec-head"><h3>Faturamento por ${porSemana ? 'semana' : 'mês'}</h3>
          <div class="legend"><span><i style="background:${COR_LIQ}"></i>Lucro líquido</span><span><i style="background:${COR_DESP}"></i>Despesas</span><span><i style="background:${COR_MAT}"></i>Material e taxas</span><span><i style="background:${COR_REP}"></i>Repasses</span></div></div>
        <div class="chart-box"><canvas id="ch-tempo" role="img" aria-label="Faturamento por período dividido em lucro líquido, despesas, material e taxas, e repasses"></canvas></div>
        <details class="tbl-details"><summary>Ver tabela</summary><div class="table-wrap"><table class="tbl">
          <thead><tr><th>Período</th><th class="r">Atend.</th><th class="r">Lucro líquido</th><th class="r">Despesas</th><th class="r">Material e taxas</th><th class="r">Repasses</th><th class="r">Faturamento</th></tr></thead>
          <tbody>${serie.map((s) => html`<tr><td>${s.label}</td><td class="r">${s.n}</td><td class="r ${s.lucro < 0 ? 'neg-txt' : ''}">${brl(s.lucro)}</td><td class="r">${brl(s.desp)}</td><td class="r">${brl(s.mat)}</td><td class="r">${brl(s.rep)}</td><td class="r">${brl(s.lucro + s.desp + s.mat + s.rep)}</td></tr>`)}</tbody></table></div></details>
      </section>

      ${servL.length ? html`<section class="card">
        <div class="sec-head"><h3>Custo e lucro por serviço</h3><a class="link" href="#/produtos/custos">${icon('box')} Custos dos serviços</a></div>
        <div class="table-wrap"><table class="tbl tbl-cards tbl-serv"><thead><tr><th>Serviço</th><th class="r">Qtd</th><th class="r">Faturado</th><th class="r">Repasses</th><th class="r">Material</th><th class="r">Custo médio</th><th class="r">Lucro</th><th class="r">Margem</th></tr></thead>
          <tbody>${servL.map(([k, s]) => { const l = s.fat - s.rep - s.mat; return html`<tr>
            <td data-label="Serviço"><strong>${k}</strong>${s.semFicha ? html` <span class="badge st-orcamento">sem custo</span>` : ''}</td>
            <td class="r" data-label="Qtd">${s.qtd}</td><td class="r" data-label="Faturado">${brl(s.fat)}</td><td class="r" data-label="Repasses">${brl(s.rep)}</td>
            <td class="r" data-label="Material">${brl(s.mat)}</td><td class="r" data-label="Custo médio">${s.qtdMat && !s.semFicha ? brl(s.mat / s.qtdMat) : '—'}</td>
            <td class="r ${l < 0 ? 'neg-txt' : ''}" data-label="Lucro"><strong>${brl(l)}</strong></td><td class="r" data-label="Margem">${s.fat > 0 ? pct((l / s.fat) * 100) : '—'}</td></tr>`; })}</tbody></table></div>
        <p class="small muted">Por serviço: faturado − repasses − material (taxas de cartão e despesas entram só no resultado do período). Custo médio = material por atendimento${state.config?.custo_material_parceiras ? '' : ' feito por você (as parceiras usam os próprios produtos)'}. Deslocamentos e descontos entram só no total do período.</p>
      </section>` : ''}

      <div class="grid-2 rel-grid">
        <section class="card">
          <h3>Serviços mais realizados</h3>
          ${servL.length ? html`<div class="chart-box" style="height:${Math.max(160, servL.length * 44)}px"><canvas id="ch-serv" role="img" aria-label="Quantidade por serviço"></canvas></div>` : vazio('—')}
        </section>
        <section class="card">
          <h3>Por profissional</h3>
          <div class="table-wrap"><table class="tbl tbl-cards"><thead><tr><th>Profissional</th><th class="r">Atend.</th><th class="r">Faturado</th><th class="r">Repasse</th><th class="r">Material</th><th class="r">Lucro</th></tr></thead>
            <tbody>${profL.map(([pid, p]) => html`<tr><td data-label="Profissional"><i class="dot" style="background:${prof(pid)?.cor || '#999'}"></i> ${profNome(pid)}</td><td class="r" data-label="Atend.">${p.at}</td><td class="r" data-label="Faturado">${brl(p.fat)}</td><td class="r" data-label="Repasse">${brl(p.rep)}</td><td class="r" data-label="Material">${brl(p.mat)}</td><td class="r" data-label="Lucro">${brl(p.fat - p.rep - p.mat)}</td></tr>`)}</tbody></table></div>
          <p class="small muted">“Faturado” considera só os serviços de cada profissional (sem deslocamento e desconto). Repasse inclui o deslocamento pago à parceira.</p>
          <h3 class="mt">Formas de pagamento</h3>
          <div class="rep-list">${Object.entries(formas).sort((p, q) => q[1] - p[1]).map(([k, val]) => html`<div class="res-l"><span>${k}</span><span>${brl(val)} <small class="muted">(${pct(fat ? (val / fat) * 100 : 0)})</small></span></div>`)}</div>
        </section>
      </div>

      <section class="card">
        <h3>Melhores clientes no período</h3>
        <div class="table-wrap"><table class="tbl"><thead><tr><th>#</th><th>Cliente</th><th class="r">Atendimentos</th><th class="r">Total</th></tr></thead>
          <tbody>${cliL.map((c, i) => html`<tr><td>${i + 1}</td><td>${c.nome}</td><td class="r">${c.n}</td><td class="r">${brl(c.tot)}</td></tr>`)}</tbody></table></div>
      </section>`);

    const Chart = window.Chart;
    Chart.defaults.font.family = 'Montserrat, system-ui, sans-serif';
    Chart.defaults.color = '#6E625C';
    Chart.defaults.animation.duration = 350;
    const moeda = (n) => brl(n);
    const tooltip = { backgroundColor: '#3A2E29', titleColor: '#fff', bodyColor: '#F3ECE6', padding: 10, cornerRadius: 8, displayColors: true, boxPadding: 4 };
    charts.push(new Chart($('#ch-tempo', el), {
      type: 'bar',
      data: {
        labels: serie.map((s) => s.label),
        datasets: [
          { label: 'Lucro líquido', data: serie.map((s) => s.lucro), backgroundColor: COR_LIQ, borderColor: SURF, borderWidth: { top: 2 }, borderRadius: 0, borderSkipped: false, maxBarThickness: 46 },
          { label: 'Despesas', data: serie.map((s) => s.desp), backgroundColor: COR_DESP, borderColor: SURF, borderWidth: { top: 2, bottom: 2 }, borderRadius: 0, borderSkipped: false, maxBarThickness: 46 },
          { label: 'Material e taxas', data: serie.map((s) => s.mat), backgroundColor: COR_MAT, borderColor: SURF, borderWidth: { top: 2, bottom: 2 }, borderRadius: 0, borderSkipped: false, maxBarThickness: 46 },
          { label: 'Repasses', data: serie.map((s) => s.rep), backgroundColor: COR_REP, borderColor: SURF, borderWidth: { bottom: 2 }, borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: false, maxBarThickness: 46 },
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: { ...tooltip, callbacks: { label: (c) => ` ${c.dataset.label}: ${moeda(c.parsed.y)}`, footer: (it) => `Faturamento: ${moeda(it.reduce((s, i) => s + i.parsed.y, 0))}` } },
        },
        scales: {
          x: { stacked: true, grid: { display: false }, border: { color: '#E6DCD4' } },
          y: { stacked: true, grid: { color: '#F1E9E3' }, border: { display: false }, ticks: { callback: (val) => `R$ ${Number(val).toLocaleString('pt-BR')}`, maxTicksLimit: 6 } },
        },
      },
    }));
    if (servL.length) {
      charts.push(new Chart($('#ch-serv', el), {
        type: 'bar',
        data: { labels: servL.map(([k]) => k), datasets: [{ label: 'Quantidade', data: servL.map(([, s]) => s.qtd), backgroundColor: COR_LIQ, borderRadius: 4, borderSkipped: 'start', maxBarThickness: 22 }] },
        options: {
          indexAxis: 'y', responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false }, tooltip: { ...tooltip, callbacks: { label: (c) => ` ${c.parsed.x} realizado(s) · ${moeda(servL[c.dataIndex][1].fat)}` } } },
          scales: { x: { grid: { color: '#F1E9E3' }, border: { display: false }, ticks: { precision: 0 } },
            y: { grid: { display: false }, border: { color: '#E6DCD4' }, ticks: { callback(v) { const t = this.getLabelForValue(v); const max = window.innerWidth < 500 ? 16 : 26; return t.length > max ? t.slice(0, max - 1) + '…' : t; } } } },
        },
      }));
    }
  }

  $('#per', el).addEventListener('change', (e) => { per = e.target.value; $('#custom', el).classList.toggle('hide', per !== 'custom'); carregar(); });
  $('#de', el).addEventListener('change', (e) => { if (e.target.value) { de = new Date(e.target.value + 'T00:00'); if (per === 'custom') carregar(); } });
  $('#ate', el).addEventListener('change', (e) => { if (e.target.value) { ate = new Date(e.target.value + 'T00:00'); if (per === 'custom') carregar(); } });
  $('#exp', el).addEventListener('click', () => {
    const linhas = [['Data', 'Hora', 'Cliente', 'Telefone', 'Ocasião', 'Status', 'Local', 'Serviços', 'Profissionais', 'Serviços (R$)', 'Deslocamento (R$)', 'Desconto (R$)', 'Total (R$)', 'Repasses (R$)', 'Após repasses (R$)', 'Material (R$)', 'Taxa cartão (R$)', 'Lucro do atendimento (R$)', 'Pagamento', 'Forma', 'Recebido (R$)']];
    const n = (x) => x.toFixed(2).replace('.', ',');
    dados.forEach((x) => {
      const t = totais(x);
      const mt = materialAgendamento(x);
      const tx = taxaCartao(x, t.total);
      linhas.push([dataBR(x.inicio), new Date(x.inicio).toTimeString().slice(0, 5), x.cliente?.nome, x.cliente?.telefone, x.titulo, STATUS[x.status]?.nome, LOCAL[x.local_tipo],
        (x.itens || []).map((i) => `${i.quantidade}x ${i.descricao}`).join(' | '), profsDoAgendamento(x).map(profNome).join(' | '),
        n(t.servicos), n(t.deslocamento), n(t.desconto), n(t.total), n(t.repasses), n(t.liquido), n(mt), n(tx), n(t.liquido - mt - tx), PAGTO[x.pagamento_status], x.forma_pagamento, n(Number(x.valor_recebido || 0))]);
    });
    baixarArquivo(`relatorio-bru-polak-${toDateInput(new Date())}.csv`, csv(linhas), 'text/csv;charset=utf-8');
  });

  await carregar();
  return () => charts.forEach((c) => c.destroy());
}
