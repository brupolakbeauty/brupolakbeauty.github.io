// view-orcamentos.js — orçamentos em aberto (status "orçamento")
import { api } from './api.js';
import { totais, profNome } from './state.js';
import { html, render, $, $$, icon, toast, msgErro, confirmar, brl, dataCurta, horaBR, inicioDia, vazio } from './ui.js';

export default async function orcamentos(el) {
  const orcs = await api.orcamentos();
  const hoje = inicioDia(new Date());
  const abertos = orcs.filter((o) => new Date(o.fim) >= hoje);
  const vencidos = orcs.filter((o) => new Date(o.fim) < hoje);

  const card = (o) => html`
    <div class="card orc-card">
      <div class="orc-card-top">
        <div><strong>${o.cliente?.nome}</strong>${o.titulo ? html` <span class="muted">· ${o.titulo}</span>` : ''}
          <small class="muted">${dataCurta(o.inicio)} · ${horaBR(o.inicio)}</small></div>
        <strong class="money">${brl(totais(o).total)}</strong>
      </div>
      <small class="muted">${(o.itens || []).map((i) => `${i.quantidade > 1 ? i.quantidade + '× ' : ''}${i.descricao} (${profNome(i.profissional_id).split(' ')[0]})`).join(', ')}</small>
      <div class="orc-card-actions">
        <button class="btn btn-ghost btn-sm" data-img="${o.id}">${icon('file')} Imagem</button>
        <button class="btn btn-ghost btn-sm" data-edit="${o.id}">${icon('edit')} Editar</button>
        <button class="btn btn-primary btn-sm" data-ok="${o.id}">${icon('check')} Aprovado</button>
        <button class="btn btn-text btn-sm danger" data-del="${o.id}">${icon('trash')}</button>
      </div>
    </div>`;

  render(el, html`
    <div class="page-head">
      <div><h1>Orçamentos</h1><p class="muted">Quando a cliente aprovar, toque em “Aprovado” para ir para a agenda.</p></div>
      <button class="btn btn-primary" id="novo">${icon('plus')} Novo orçamento</button>
    </div>
    ${abertos.length ? html`<div class="cards-grid">${abertos.map(card)}</div>` : vazio('Nenhum orçamento em aberto.')}
    ${vencidos.length ? html`<h3 class="mt">Datas que já passaram</h3><div class="cards-grid faded">${vencidos.map(card)}</div>` : ''}`);

  const recarregar = () => { el.innerHTML = ''; return orcamentos(el); };
  const abrir = async (o) => { const { abrirAgendamento } = await import('./agendamento-form.js'); abrirAgendamento({ ...o, onSalvo: recarregar }); };

  $('#novo', el).addEventListener('click', () => abrir({ status: 'orcamento' }));
  $$('[data-edit]', el).forEach((b) => b.addEventListener('click', () => abrir({ id: b.dataset.edit })));
  $$('[data-img]', el).forEach((b) => b.addEventListener('click', async () => {
    const { gerarOrcamento } = await import('./orcamento-img.js');
    gerarOrcamento(orcs.find((o) => o.id === b.dataset.img));
  }));
  $$('[data-ok]', el).forEach((b) => b.addEventListener('click', async () => {
    try { await api.mudarStatus(b.dataset.ok, 'confirmado'); toast('Aprovado! Agora está na agenda.'); recarregar(); }
    catch (e) { toast(msgErro(e), 'erro'); }
  }));
  $$('[data-del]', el).forEach((b) => b.addEventListener('click', async () => {
    if (!(await confirmar('Excluir este orçamento?', { ok: 'Excluir', perigo: true }))) return;
    try { await api.excluirAgendamento(b.dataset.del); toast('Orçamento excluído.'); recarregar(); }
    catch (e) { toast(msgErro(e), 'erro'); }
  }));
}
