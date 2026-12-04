// view-repasses.js — pagamentos às parceiras (admin)
import { api } from './api.js';
import { state, repasseDe, profsDoAgendamento } from './state.js';
import { html, render, $, $$, icon, toast, msgErro, brl, dataBR, horaBR, inicioMes, fimMes, mesAno, waLink, vazio, carregando, confirmar } from './ui.js';

export default async function (el) {
  let ref = new Date();
  let soPend = false;

  async function carregar() {
    const ags = (await api.agendamentos(inicioMes(ref), fimMes(ref))).filter((a) => !['cancelado', 'orcamento'].includes(a.status));
    const parceiras = state.profs.filter((p) => p.papel !== 'admin');
    const grupos = parceiras.map((p) => {
      const linhas = ags.filter((a) => profsDoAgendamento(a).includes(p.id)).map((a) => ({ a, r: repasseDe(a, p.id) }))
        .filter((x) => x.r.total > 0 || x.r.itens.length);
      const total = linhas.reduce((s, x) => s + x.r.total, 0);
      const pago = linhas.filter((x) => x.r.pago).reduce((s, x) => s + x.r.total, 0);
      return { p, linhas, total, pago, pend: total - pago };
    }).filter((g) => g.linhas.length);

    const totalGeral = grupos.reduce((s, g) => s + g.total, 0);
    const pendGeral = grupos.reduce((s, g) => s + g.pend, 0);

    render(el, html`
      <div class="page-head"><div><h1>Repasses</h1><p class="muted">Quanto pagar para cada parceira e o que já foi pago.</p></div></div>
      <div class="toolbar">
        <div class="day-nav">
          <button class="icon-btn" id="ant" aria-label="Mês anterior">${icon('arrowLeft')}</button>
          <strong class="mes">${mesAno(ref)}</strong>
          <button class="icon-btn flip" id="prox" aria-label="Próximo mês">${icon('arrowLeft')}</button>
        </div>
        <label class="check"><input type="checkbox" id="pend" ${soPend ? 'checked' : ''}> Só pendentes</label>
      </div>
      <div class="stats">
        <div class="stat"><small>Total de repasses no mês</small><strong>${brl(totalGeral)}</strong></div>
        <div class="stat"><small>Já pago</small><strong>${brl(totalGeral - pendGeral)}</strong></div>
        <div class="stat accent"><small>Falta pagar</small><strong>${brl(pendGeral)}</strong></div>
      </div>
      ${grupos.length ? grupos.map((g) => html`
        <section class="card rep-card">
          <div class="sec-head">
            <div class="cli-top"><span class="avatar" style="background:${g.p.cor}">${g.p.nome.charAt(0)}</span>
              <div><strong>${g.p.nome}</strong><small class="muted">${g.p.chave_pix ? `Pix: ${g.p.chave_pix}` : 'Sem chave Pix cadastrada'}</small></div></div>
            <div class="right"><small class="muted">Pendente</small><strong class="money">${brl(g.pend)}</strong></div>
          </div>
          <div class="table-wrap"><table class="tbl">
            <thead><tr><th>Data</th><th>Cliente</th><th>Serviços</th><th class="r">Valor</th><th class="c">Pago</th></tr></thead>
            <tbody>${g.linhas.filter((x) => !soPend || !x.r.pago).map((x) => html`
              <tr class="${new Date(x.a.inicio) > new Date() ? 'futuro' : ''}">
                <td>${dataBR(x.a.inicio)}<br><small class="muted">${horaBR(x.a.inicio)}</small></td>
                <td>${x.a.cliente?.nome}</td>
                <td><small>${x.r.itens.map((i) => `${i.quantidade > 1 ? i.quantidade + '× ' : ''}${i.descricao}`).join(', ')}${x.r.deslocamento ? ' + deslocamento' : ''}</small></td>
                <td class="r">${brl(x.r.total)}</td>
                <td class="c"><input type="checkbox" class="big-check" data-ag="${x.a.id}" data-p="${g.p.id}" ${x.r.pago ? 'checked' : ''} aria-label="Pago"></td>
              </tr>`)}</tbody>
            <tfoot><tr><td colspan="3">Total do mês</td><td class="r">${brl(g.total)}</td><td></td></tr></tfoot>
          </table></div>
          <div class="orc-card-actions">
            ${g.pend > 0 ? html`<button class="btn btn-primary btn-sm" data-todos="${g.p.id}">${icon('check')} Marcar tudo como pago</button>` : ''}
            ${waLink(g.p.telefone) ? html`<a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="${waLink(g.p.telefone, extrato(g))}">${icon('whatsapp')} Enviar extrato</a>` : ''}
          </div>
        </section>`) : vazio('Nenhum repasse neste mês.')}`);

    $('#ant', el).addEventListener('click', () => { ref = new Date(ref.getFullYear(), ref.getMonth() - 1, 1); carregar(); });
    $('#prox', el).addEventListener('click', () => { ref = new Date(ref.getFullYear(), ref.getMonth() + 1, 1); carregar(); });
    $('#pend', el).addEventListener('change', (e) => { soPend = e.target.checked; carregar(); });
    $$('[data-ag]', el).forEach((c) => c.addEventListener('change', async () => {
      try { await api.marcarRepasse(c.dataset.ag, c.dataset.p, c.checked); toast(c.checked ? 'Marcado como pago.' : 'Marcado como pendente.'); carregar(); }
      catch (e) { c.checked = !c.checked; toast(msgErro(e), 'erro'); }
    }));
    $$('[data-todos]', el).forEach((b) => b.addEventListener('click', async () => {
      const g = grupos.find((x) => x.p.id === b.dataset.todos);
      if (!(await confirmar(`Marcar ${brl(g.pend)} como pago para ${g.p.nome}?`, { ok: 'Marcar como pago' }))) return;
      carregando(b, true);
      try { for (const x of g.linhas.filter((y) => !y.r.pago)) await api.marcarRepasse(x.a.id, g.p.id, true); toast('Tudo marcado como pago.'); carregar(); }
      catch (e) { toast(msgErro(e), 'erro'); carregando(b, false); }
    }));
  }

  function extrato(g) {
    return [`Olá, ${g.p.nome.split(' ')[0]}! Segue seu extrato de ${mesAno(ref)}:`, '',
      ...g.linhas.map((x) => `• ${dataBR(x.a.inicio)} — ${x.a.cliente?.nome}: ${brl(x.r.total)}${x.r.pago ? ' ✓ pago' : ''}`),
      '', `Total: ${brl(g.total)}`, `Pago: ${brl(g.pago)}`, `A receber: ${brl(g.pend)}`].join('\n');
  }

  await carregar();
}
