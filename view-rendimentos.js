// view-rendimentos.js — ganhos da parceira (somente os valores dela)
import { api } from './api.js';
import { html, render, $, $$, icon, brl, dataBR, horaBR, inicioMes, fimMes, mesAno, vazio, resumoItens } from './ui.js';

export default async function (el) {
  let ref = new Date();
  async function carregar() {
    const ags = (await api.minhaAgenda(inicioMes(ref), fimMes(ref))).filter((a) => a.status !== 'cancelado');
    const agora = new Date();
    const recebido = ags.filter((a) => a.repasse_pago).reduce((s, a) => s + Number(a.repasse_total), 0);
    const aReceber = ags.filter((a) => !a.repasse_pago && new Date(a.inicio) <= agora).reduce((s, a) => s + Number(a.repasse_total), 0);
    const previsto = ags.filter((a) => !a.repasse_pago && new Date(a.inicio) > agora).reduce((s, a) => s + Number(a.repasse_total), 0);
    const porServ = {};
    ags.forEach((a) => (a.itens || []).forEach((i) => { porServ[i.descricao] = (porServ[i.descricao] || 0) + Number(i.valor_repasse); }));

    render(el, html`
      <div class="page-head"><div><h1>Meus rendimentos</h1><p class="muted">Valores que você recebe por atendimento.</p></div></div>
      <div class="toolbar"><div class="day-nav">
        <button class="icon-btn" id="ant" aria-label="Mês anterior">${icon('arrowLeft')}</button>
        <strong class="mes">${mesAno(ref)}</strong>
        <button class="icon-btn flip" id="prox" aria-label="Próximo mês">${icon('arrowLeft')}</button>
      </div></div>
      <div class="stats">
        <div class="stat accent"><small>Total do mês</small><strong>${brl(recebido + aReceber + previsto)}</strong></div>
        <div class="stat"><small>Recebido</small><strong>${brl(recebido)}</strong></div>
        <div class="stat"><small>A receber (já realizados)</small><strong>${brl(aReceber)}</strong></div>
        <div class="stat"><small>Previsto (agendados)</small><strong>${brl(previsto)}</strong></div>
      </div>
      <div class="grid-2">
        <section class="card">
          <h3>Atendimentos</h3>
          ${ags.length ? html`<div class="table-wrap"><table class="tbl tbl-cards">
            <thead><tr><th>Data</th><th>Cliente</th><th class="r">Você recebe</th><th class="c">Situação</th></tr></thead>
            <tbody>${ags.map((a, i) => html`<tr class="click" data-i="${i}">
              <td data-label="Data"><span class="cell-row">${dataBR(a.inicio)} <small class="muted">${horaBR(a.inicio)}</small></span></td>
              <td data-label="Cliente"><span class="cell"><span>${a.cliente?.nome}</span><small class="muted">${resumoItens(a.itens)}</small></span></td>
              <td data-label="Você recebe" class="r">${brl(a.repasse_total)}</td>
              <td data-label="Situação" class="c">${a.repasse_pago ? html`<span class="cell"><span class="badge st-confirmado">Pago</span>${a.comprovante_path ? html`<button class="btn btn-text btn-xs" data-comp="${i}">${icon('file')} comprovante</button>` : ''}</span>` : new Date(a.inicio) > agora ? html`<span class="badge st-agendado">Previsto</span>` : html`<span class="badge st-orcamento">A receber</span>`}</td>
            </tr>`)}</tbody></table></div>` : vazio('Nenhum atendimento neste mês.')}
        </section>
        <section class="card">
          <h3>Por serviço</h3>
          ${Object.keys(porServ).length ? html`<div class="rep-list">${Object.entries(porServ).sort((a, b) => b[1] - a[1]).map(([k, v]) => html`<div class="res-l"><span>${k}</span><span>${brl(v)}</span></div>`)}</div>` : vazio('—')}
        </section>
      </div>`);
    $('#ant', el).addEventListener('click', () => { ref = new Date(ref.getFullYear(), ref.getMonth() - 1, 1); carregar(); });
    $('#prox', el).addEventListener('click', () => { ref = new Date(ref.getFullYear(), ref.getMonth() + 1, 1); carregar(); });
    $$('[data-comp]', el).forEach((b) => b.addEventListener('click', async (e) => {
      e.stopPropagation();
      const { verComprovante } = await import('./comprovante.js');
      verComprovante(ags[Number(b.dataset.comp)].comprovante_path);
    }));
    $$('[data-i]', el).forEach((r) => r.addEventListener('click', async () => {
      const { detalheParceira } = await import('./view-agenda.js');
      detalheParceira(ags[Number(r.dataset.i)]);
    }));
  }
  await carregar();
}
