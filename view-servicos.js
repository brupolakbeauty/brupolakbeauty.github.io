// view-servicos.js — catálogo de serviços e preços
import { api } from './api.js';
import { state, recarregarServicos } from './state.js';
import { html, render, $, $$, icon, toast, msgErro, modal, confirmar, lerForm, carregando, brl, vazio } from './ui.js';

export default async function servicos(el) {
  await recarregarServicos();
  const lista = state.servicos;
  const semPreco = lista.filter((s) => s.ativo && !(Number(s.preco) > 0)).length;
  render(el, html`
    <div class="page-head">
      <div><h1>Serviços</h1><p class="muted">Preços cobrados da cliente e duração média de cada serviço.</p></div>
      <button class="btn btn-primary" id="novo">${icon('plus')} Novo serviço</button>
    </div>
    ${semPreco ? html`<div class="alert alert-warn">${icon('sparkle')} <div><strong>Defina os preços</strong><div class="small">${semPreco} serviço(s) ainda sem preço. Toque em um serviço para editar.</div></div></div>` : ''}
    ${lista.length ? html`<div class="card list-card">${lista.map((s) => html`
      <button class="list-row ${s.ativo ? '' : 'faded'}" data-id="${s.id}">
        <span class="grow"><strong>${s.nome}</strong><small class="muted">${s.descricao || ''}${s.ativo ? '' : ' · inativo'}</small></span>
        <span class="muted small">${s.duracao_min} min</span>
        <strong class="money ${Number(s.preco) > 0 ? '' : 'warn-txt'}">${Number(s.preco) > 0 ? brl(s.preco) : 'sem preço'}</strong>
      </button>`)}</div>` : vazio('Nenhum serviço cadastrado.')}`);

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
      rodape: html`${s ? html`<button class="btn btn-text danger" id="del">${icon('trash')}</button>` : ''}<span class="grow"></span>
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
    $('#del', m.foot)?.addEventListener('click', async () => {
      if (!(await confirmar(`Excluir “${s.nome}”? Agendamentos antigos mantêm o nome do serviço. Se preferir, apenas desative.`, { ok: 'Excluir', perigo: true }))) return;
      try { await api.excluirServico(s.id); ok = true; toast('Excluído.'); m.close(); } catch (ex) { toast(msgErro(ex), 'erro'); }
    });
  });
}
