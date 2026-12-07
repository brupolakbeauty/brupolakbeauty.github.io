// view-servicos.js — catálogo de serviços e preços
import { api } from './api.js';
import { state, recarregarServicos } from './state.js';
import { html, render, $, $$, icon, toast, msgErro, modal, confirmar, lerForm, carregando, brl, pct, vazio } from './ui.js';
import { carregarCustosSeguro, fichaDe } from './custos.js';

export default async function servicos(el) {
  await recarregarServicos();
  const custos = await carregarCustosSeguro();
  const lista = state.servicos;
  const semPreco = lista.filter((s) => s.ativo && !(Number(s.preco) > 0)).length;
  render(el, html`
    <div class="page-head">
      <div><h1>Serviços</h1><p class="muted">Preços cobrados da cliente, duração média e custo de material de cada serviço.</p></div>
      <div class="actions"><a class="btn btn-ghost" href="#/produtos/custos">${icon('box')} Produtos e custos</a>
        <button class="btn btn-primary" id="novo">${icon('plus')} Novo serviço</button></div>
    </div>
    ${semPreco ? html`<div class="alert alert-warn">${icon('sparkle')} <div><strong>Defina os preços</strong><div class="small">${semPreco} serviço(s) ainda sem preço. Toque em um serviço para editar.</div></div></div>` : ''}
    ${lista.length ? html`<div class="card list-card">${lista.map((s) => html`
      <button class="list-row ${s.ativo ? '' : 'faded'}" data-id="${s.id}">
        <span class="grow"><strong>${s.nome}</strong><small class="muted">${s.descricao || ''}${s.ativo ? '' : ' · inativo'}</small>
          ${custos ? linhaCusto(s) : ''}</span>
        <span class="muted small">${s.duracao_min} min</span>
        <strong class="money ${Number(s.preco) > 0 ? '' : 'warn-txt'}">${Number(s.preco) > 0 ? brl(s.preco) : 'sem preço'}</strong>
      </button>`)}</div>` : vazio('Nenhum serviço cadastrado.')}`);

  function linhaCusto(s) {
    const f = fichaDe(s.id);
    if (!f.definido) return html`<small class="custo-mini muted">${icon('box')} sem custo de material definido</small>`;
    const preco = Number(s.preco) || 0;
    return html`<small class="custo-mini">${icon('box')} material ${brl(f.custo)}${preco > 0 ? html` · lucro <strong>${brl(preco - f.custo)}</strong> (${pct(((preco - f.custo) / preco) * 100)})` : ''}</small>`;
  }
  const abrir = async (s) => { if (await editar(s)) servicos(el); };
  $('#novo', el).addEventListener('click', () => abrir(null));
  $$('[data-id]', el).forEach((b) => b.addEventListener('click', () => abrir(lista.find((s) => s.id === b.dataset.id))));
}

function editar(s) {
  return new Promise((resolve) => {
    let ok = false;
    const m = modal({
      titulo: s ? 'Editar serviço' : 'Novo serviço',
      largura: 'sm',
      conteudo: html`<form class="form" id="f-s" novalidate>
        <label class="fld"><span>Nome *</span><input name="nome" required value="${s?.nome || ''}"></label>
        <label class="fld"><span>Descrição</span><input name="descricao" value="${s?.descricao || ''}"></label>
        <div class="grid-form">
          <label class="fld"><span>Preço (R$)</span><input name="preco" type="number" min="0" step="0.01" inputmode="decimal" value="${s?.preco ?? ''}"></label>
          <label class="fld"><span>Duração (min)</span><input name="duracao_min" type="number" min="5" max="1440" step="5" value="${s?.duracao_min ?? 60}"></label>
          <label class="fld"><span>Ordem na lista</span><input name="ordem" type="number" step="1" value="${s?.ordem ?? (state.servicos.length + 1)}"></label>
        </div>
        <label class="check"><input type="checkbox" name="ativo" ${s?.ativo === false ? '' : 'checked'}> Ativo (aparece ao agendar)</label>
        <p class="form-erro"></p></form>`,
      rodape: html`${s ? html`<button class="btn btn-text danger" id="del" aria-label="Excluir serviço">${icon('trash')}</button>
        <button class="btn btn-ghost btn-sm" id="ficha">${icon('box')} Custo do material</button>` : ''}<span class="grow"></span>
        <button class="btn btn-ghost" id="cx">Cancelar</button><button class="btn btn-primary" id="ok">Salvar</button>`,
      onClose: () => resolve(ok),
    });
    const f = $('#f-s', m.el);
    $('#cx', m.foot).addEventListener('click', () => m.close());
    $('#ok', m.foot).addEventListener('click', async (e) => {
      const d = lerForm(f);
      if (!d.nome) { $('.form-erro', f).textContent = 'Informe o nome.'; return; }
      const dados = { nome: d.nome, descricao: d.descricao || null, preco: Number(d.preco) || 0, duracao_min: parseInt(d.duracao_min, 10) || 60, ordem: parseInt(d.ordem, 10) || 0, ativo: d.ativo };
      if (s) dados.id = s.id;
      carregando(e.currentTarget, true);
      try { await api.salvarServico(dados); ok = true; toast('Serviço salvo.'); m.close(); }
      catch (ex) { $('.form-erro', f).textContent = msgErro(ex); carregando(e.currentTarget, false); }
    });
    $('#ficha', m.foot)?.addEventListener('click', async () => {
      const { editarFicha } = await import('./view-produtos.js');
      if (await editarFicha(s)) ok = true;
    });
    $('#del', m.foot)?.addEventListener('click', async () => {
      if (!(await confirmar(`Excluir “${s.nome}”? Agendamentos antigos mantêm o nome do serviço. Se preferir, apenas desative.`, { ok: 'Excluir', perigo: true }))) return;
      try { await api.excluirServico(s.id); ok = true; toast('Excluído.'); m.close(); } catch (ex) { toast(msgErro(ex), 'erro'); }
    });
  });
}
