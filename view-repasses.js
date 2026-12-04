// view-repasses.js — pagamentos às parceiras com comprovante (admin)
import { api } from './api.js';
import { state, repasseDe, profsDoAgendamento } from './state.js';
import {
  html, render, $, $$, icon, toast, msgErro, modal, confirmar, carregando, brl, dataBR, horaBR,
  inicioMes, fimMes, mesAno, waLink, vazio, toDateInput, resumoItens,
} from './ui.js';
import { escolherImagem, comprimirImagem, verComprovante } from './comprovante.js';

const dataCurtaISO = (iso) => (iso ? iso.split('-').reverse().slice(0, 2).join('/') : '');

export default async function (el) {
  let ref = new Date();
  let soPend = false;
  let grupos = [];

  async function carregar() {
    const ags = (await api.agendamentos(inicioMes(ref), fimMes(ref))).filter((a) => !['cancelado', 'orcamento'].includes(a.status));
    const parceiras = state.profs.filter((p) => p.papel !== 'admin');
    grupos = parceiras.map((p) => {
      const linhas = ags.filter((a) => profsDoAgendamento(a).includes(p.id))
        .map((a) => ({ a, r: repasseDe(a, p.id), comp: (a.equipe || []).find((e) => e.profissional_id === p.id)?.comprovante_path || null }))
        .filter((x) => x.r.total > 0 || x.r.itens.length);
      const total = linhas.reduce((s, x) => s + x.r.total, 0);
      const pago = linhas.filter((x) => x.r.pago).reduce((s, x) => s + x.r.total, 0);
      return { p, linhas, total, pago, pend: total - pago };
    }).filter((g) => g.linhas.length);

    const totalGeral = grupos.reduce((s, g) => s + g.total, 0);
    const pendGeral = grupos.reduce((s, g) => s + g.pend, 0);

    render(el, html`
      <div class="page-head"><div><h1>Repasses</h1><p class="muted">Quanto pagar para cada parceira, o que já foi pago e os comprovantes.</p></div></div>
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
          <div class="table-wrap"><table class="tbl tbl-rep tbl-cards">
            <thead><tr><th>Data</th><th>Cliente</th><th>Serviços</th><th class="r">Valor</th><th>Pagamento</th><th>Comprovante</th></tr></thead>
            <tbody>${g.linhas.filter((x) => !soPend || !x.r.pago).map((x) => html`
              <tr class="${new Date(x.a.inicio) > new Date() ? 'futuro' : ''}">
                <td data-label="Data"><span class="cell-row">${dataBR(x.a.inicio)} <small class="muted">${horaBR(x.a.inicio)}</small></span></td>
                <td data-label="Cliente">${x.a.cliente?.nome}</td>
                <td data-label="Serviços"><small>${resumoItens(x.r.itens)}${x.r.deslocamento ? ' + deslocamento' : ''}</small></td>
                <td data-label="Valor" class="r">${brl(x.r.total)}</td>
                <td data-label="Pagamento">${x.r.pago
                  ? html`<span class="cell-row"><span class="badge st-confirmado">${icon('check')} Pago ${dataCurtaISO(x.r.pagoEm)}</span>
                         <button class="btn btn-text btn-xs" data-desfazer="${x.a.id}" data-p="${g.p.id}">desfazer</button></span>`
                  : html`<button class="btn btn-primary btn-xs" data-pagar="${x.a.id}" data-p="${g.p.id}">Registrar pagamento</button>`}</td>
                <td data-label="Comprovante">${x.comp
                  ? html`<button class="btn btn-ghost btn-xs" data-ver="${x.a.id}" data-p="${g.p.id}">${icon('file')} Ver</button>`
                  : x.r.pago ? html`<button class="btn btn-ghost btn-xs" data-anexar="${x.a.id}" data-p="${g.p.id}">${icon('plus')} Anexar</button>` : html`<span class="muted">—</span>`}</td>
              </tr>`)}</tbody>
            <tfoot><tr><td colspan="3" class="tf-l">Total do mês</td><td class="r">${brl(g.total)}</td><td colspan="2" class="tf-x"></td></tr></tfoot>
          </table></div>
          <div class="orc-card-actions">
            ${g.pend > 0 ? html`<button class="btn btn-primary btn-sm" data-todos="${g.p.id}">${icon('check')} Registrar pagamento de tudo (${brl(g.pend)})</button>` : ''}
            ${waLink(g.p.telefone) ? html`<a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="${waLink(g.p.telefone, extrato(g))}">${icon('whatsapp')} Enviar extrato</a>` : ''}
          </div>
        </section>`) : vazio('Nenhum repasse neste mês.')}`);

    $('#ant', el).addEventListener('click', () => { ref = new Date(ref.getFullYear(), ref.getMonth() - 1, 1); carregar(); });
    $('#prox', el).addEventListener('click', () => { ref = new Date(ref.getFullYear(), ref.getMonth() + 1, 1); carregar(); });
    $('#pend', el).addEventListener('change', (e) => { soPend = e.target.checked; carregar(); });

    const linha = (b) => {
      const g = grupos.find((x) => x.p.id === b.dataset.p);
      return { g, x: g.linhas.find((l) => l.a.id === (b.dataset.pagar || b.dataset.desfazer || b.dataset.ver || b.dataset.anexar)) };
    };
    $$('[data-pagar]', el).forEach((b) => b.addEventListener('click', () => { const { g, x } = linha(b); registrarPagamento(g.p, [x]); }));
    $$('[data-todos]', el).forEach((b) => b.addEventListener('click', () => {
      const g = grupos.find((x) => x.p.id === b.dataset.todos);
      registrarPagamento(g.p, g.linhas.filter((x) => !x.r.pago));
    }));
    $$('[data-desfazer]', el).forEach((b) => b.addEventListener('click', async () => {
      const { g, x } = linha(b);
      if (!(await confirmar(`Desfazer o pagamento de ${brl(x.r.total)} para ${g.p.nome}?${x.comp ? ' O comprovante anexado também será retirado.' : ''}`, { ok: 'Desfazer', perigo: true }))) return;
      try {
        await api.marcarRepasse(x.a.id, g.p.id, false);
        if (x.comp) await api.removerComprovante(x.comp).catch(() => {});
        toast('Pagamento desfeito.'); carregar();
      } catch (e) { toast(msgErro(e), 'erro'); }
    }));
    $$('[data-anexar]', el).forEach((b) => b.addEventListener('click', () => { const { g, x } = linha(b); anexar(g.p, x); }));
    $$('[data-ver]', el).forEach((b) => b.addEventListener('click', () => {
      const { g, x } = linha(b);
      verComprovante(x.comp, {
        titulo: `Comprovante · ${g.p.nome}`,
        onSubstituir: () => anexar(g.p, x),
        onRemover: async () => {
          if (!(await confirmar('Remover este comprovante? O pagamento continua registrado.', { ok: 'Remover', perigo: true }))) return;
          try { await api.marcarRepasse(x.a.id, g.p.id, true, { data: x.r.pagoEm, comprovante: null }); await api.removerComprovante(x.comp).catch(() => {}); toast('Comprovante removido.'); carregar(); }
          catch (e) { toast(msgErro(e), 'erro'); }
        },
      });
    }));
  }

  /** Anexa (ou substitui) o comprovante de um repasse já pago */
  async function anexar(p, x) {
    const file = await escolherImagem();
    if (!file) return;
    try {
      toast('Enviando comprovante…', 'ok', 1800);
      const blob = await comprimirImagem(file);
      const path = await api.enviarComprovante(p.id, blob);
      const antigo = x.comp;
      await api.marcarRepasse(x.a.id, p.id, true, { data: x.r.pagoEm, comprovante: path });
      if (antigo) await api.removerComprovante(antigo).catch(() => {});
      toast('Comprovante anexado.'); carregar();
    } catch (e) { toast(msgErro(e), 'erro', 5000); }
  }

  /** Modal: registrar pagamento (um ou vários atendimentos) com data e comprovante opcional */
  function registrarPagamento(p, linhas) {
    const total = linhas.reduce((s, x) => s + x.r.total, 0);
    let blob = null;
    let previa = null;
    const m = modal({
      titulo: 'Registrar pagamento',
      largura: 'md',
      conteudo: html`
        <div class="form">
          <div class="pay-head"><span class="avatar" style="background:${p.cor}">${p.nome.charAt(0)}</span>
            <div><strong>${p.nome}</strong><small class="muted">${p.chave_pix ? `Pix: ${p.chave_pix}` : 'Sem chave Pix cadastrada'}</small></div>
            <strong class="money pay-total">${brl(total)}</strong></div>
          <div class="rep-list">${linhas.map((x) => html`<div class="res-l"><span>${dataBR(x.a.inicio)} · ${x.a.cliente?.nome}</span><span>${brl(x.r.total)}</span></div>`)}</div>
          <label class="fld"><span>Data do pagamento</span><input type="date" id="pg-data" value="${toDateInput(new Date())}"></label>
          <div class="fld"><span>Comprovante (opcional)</span>
            <div class="comp-drop" id="pg-drop">
              <div class="comp-thumb" id="pg-thumb">${icon('file')}</div>
              <div class="grow"><strong id="pg-nome">Nenhuma imagem escolhida</strong><small class="muted">Foto ou print do Pix/transferência</small></div>
              <button type="button" class="btn btn-ghost btn-sm" id="pg-escolher">${icon('plus')} Escolher imagem</button>
            </div>
          </div>
          ${linhas.length > 1 ? html`<p class="small muted">O mesmo comprovante fica ligado aos ${linhas.length} atendimentos.</p>` : ''}
          <p class="form-erro"></p>
        </div>`,
      rodape: html`<button class="btn btn-ghost" id="pg-cx">Cancelar</button><button class="btn btn-primary" id="pg-ok">${icon('check')} Confirmar pagamento</button>`,
      onClose: () => { if (previa) URL.revokeObjectURL(previa); },
    });
    $('#pg-cx', m.foot).addEventListener('click', () => m.close());
    $('#pg-escolher', m.body).addEventListener('click', async () => {
      const file = await escolherImagem();
      if (!file) return;
      try {
        blob = await comprimirImagem(file);
        if (previa) URL.revokeObjectURL(previa);
        previa = URL.createObjectURL(blob);
        render($('#pg-thumb', m.body), html`<img src="${previa}" alt="">`);
        $('#pg-nome', m.body).textContent = file.name || 'Imagem escolhida';
        $('#pg-escolher', m.body).innerHTML = 'Trocar';
      } catch (e) { $('.form-erro', m.body).textContent = e.message; }
    });
    $('#pg-ok', m.foot).addEventListener('click', async (e) => {
      const b = e.currentTarget;
      const data = $('#pg-data', m.body).value || toDateInput(new Date());
      carregando(b, true, 'Salvando…');
      try {
        const path = blob ? await api.enviarComprovante(p.id, blob) : undefined;
        for (const x of linhas) await api.marcarRepasse(x.a.id, p.id, true, { data, comprovante: path });
        toast(path ? 'Pagamento registrado com comprovante.' : 'Pagamento registrado.');
        m.close();
        carregar();
      } catch (ex) { $('.form-erro', m.body).textContent = msgErro(ex); carregando(b, false); }
    });
  }

  function extrato(g) {
    return [`Olá, ${g.p.nome.split(' ')[0]}! Segue seu extrato de ${mesAno(ref)}:`, '',
      ...g.linhas.map((x) => `• ${dataBR(x.a.inicio)} — ${x.a.cliente?.nome}: ${brl(x.r.total)}${x.r.pago ? ' ✓ pago' : ''}`),
      '', `Total: ${brl(g.total)}`, `Pago: ${brl(g.pago)}`, `A receber: ${brl(g.pend)}`].join('\n');
  }

  await carregar();
}
