// mensagens.js — modelos de mensagem e envio pelo WhatsApp (admin)
import { api } from './api.js';
import { state } from './state.js';
import { html, render, $, $$, icon, toast, msgErro, modal, confirmar, carregando, waLink, telefoneBR, vazio } from './ui.js';

export const VARIAVEIS = [
  ['{nome}', 'primeiro nome da cliente'],
  ['{servico}', 'serviço filtrado ou o último que ela fez'],
  ['{dias}', 'dias desde o último atendimento'],
  ['{bairro}', '“no bairro X” (ou “na sua região”)'],
  ['{marca}', 'nome da marca'],
];

const minusculaInicial = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);

/** Troca as variáveis do modelo pelos dados da cliente */
export function preencher(texto, { nome, servico, dias, bairro } = {}) {
  const primeiro = String(nome || '').trim().split(/\s+/)[0] || '';
  const vars = {
    nome: primeiro ? primeiro.charAt(0).toUpperCase() + primeiro.slice(1).toLowerCase() : 'tudo bem',
    servico: minusculaInicial(servico || '') || 'beleza',
    dias: Number.isFinite(dias) && dias >= 0 ? String(dias) : 'alguns',
    bairro: bairro ? `no bairro ${bairro}` : 'na sua região',
    marca: state.config?.nome_marca || 'Bru Polak',
  };
  return String(texto || '').replace(/\{(nome|servico|dias|bairro|marca)\}/g, (_, k) => vars[k]);
}

/** Cadastro de modelos. Resolve true se algo mudou. */
export function gerenciarModelos() {
  return new Promise((resolve) => {
    let mudou = false;
    let modelos = [];
    const m = modal({
      titulo: 'Modelos de mensagem',
      largura: 'lg',
      conteudo: html`<div id="mm"><div class="loading-view"><span class="spinner"></span></div></div>`,
      onClose: () => resolve(mudou),
    });
    const box = $('#mm', m.body);

    async function carregar() {
      modelos = await api.modelosMensagem();
      render(box, html`
        <p class="small muted">Use as variáveis para personalizar automaticamente:
          ${VARIAVEIS.map(([v, d]) => html`<code class="var">${v}</code> <span class="muted">${d}</span>; `)}</p>
        <div class="list-card mm-list">${modelos.length ? modelos.map((x) => html`
          <button class="list-row ${x.ativo ? '' : 'faded'}" data-id="${x.id}">
            <span class="grow"><strong>${x.nome}</strong><small class="muted mm-prev">${x.texto}</small></span>
            ${icon('edit')}
          </button>`) : vazio('Nenhum modelo cadastrado.')}</div>
        <button class="btn btn-primary btn-sm mt" id="mm-novo">${icon('plus')} Novo modelo</button>`);
      $$('[data-id]', box).forEach((b) => b.addEventListener('click', () => editar(modelos.find((x) => x.id === b.dataset.id))));
      $('#mm-novo', box).addEventListener('click', () => editar(null));
    }

    function editar(x) {
      render(box, html`
        <form class="form" id="mm-f" novalidate>
          <label class="fld"><span>Nome do modelo</span><input name="nome" maxlength="60" value="${x?.nome || ''}" placeholder="Ex.: Promoção de lash"></label>
          <label class="fld"><span>Mensagem</span><textarea name="texto" rows="5" maxlength="1000">${x?.texto || ''}</textarea></label>
          <div class="var-chips">${VARIAVEIS.map(([v, d]) => html`<button type="button" class="chip" data-var="${v}" title="${d}">${v}</button>`)}</div>
          <div class="fld"><span>Como fica (exemplo)</span><div class="wa-bubble" id="mm-prev"></div></div>
          <label class="check"><input type="checkbox" name="ativo" ${x?.ativo === false ? '' : 'checked'}> Ativo</label>
          <p class="form-erro"></p>
          <div class="orc-card-actions">
            ${x ? html`<button type="button" class="btn btn-text btn-sm danger" id="mm-del">${icon('trash')} Excluir</button>` : ''}
            <span class="grow"></span>
            <button type="button" class="btn btn-ghost btn-sm" id="mm-volta">Voltar</button>
            <button type="submit" class="btn btn-primary btn-sm">Salvar modelo</button>
          </div>
        </form>`);
      const f = $('#mm-f', box);
      const prev = () => { $('#mm-prev', box).textContent = preencher(f.texto.value, { nome: 'Mariana Costa', servico: 'Lash lifting', dias: 62, bairro: 'Batel' }); };
      f.texto.addEventListener('input', prev); prev();
      $$('[data-var]', box).forEach((b) => b.addEventListener('click', () => {
        const t = f.texto; const i = t.selectionStart ?? t.value.length;
        t.value = t.value.slice(0, i) + b.dataset.var + t.value.slice(t.selectionEnd ?? i);
        t.focus(); t.selectionStart = t.selectionEnd = i + b.dataset.var.length; prev();
      }));
      $('#mm-volta', box).addEventListener('click', carregar);
      $('#mm-del', box)?.addEventListener('click', async () => {
        if (!(await confirmar(`Excluir o modelo “${x.nome}”?`, { ok: 'Excluir', perigo: true }))) return;
        try { await api.excluirModelo(x.id); mudou = true; toast('Modelo excluído.'); carregar(); } catch (e) { toast(msgErro(e), 'erro'); }
      });
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const nome = f.nome.value.trim(); const texto = f.texto.value.trim();
        if (!nome || !texto) { $('.form-erro', f).textContent = 'Preencha o nome e a mensagem.'; return; }
        const b = $('button[type=submit]', f); carregando(b, true, 'Salvando…');
        try { await api.salvarModelo({ id: x?.id, nome, texto, ativo: f.ativo.checked, ordem: x?.ordem ?? modelos.length + 1 }); mudou = true; toast('Modelo salvo.'); carregar(); }
        catch (ex) { $('.form-erro', f).textContent = msgErro(ex); carregando(b, false); }
      });
    }
    carregar().catch((e) => render(box, html`<p class="form-erro">${msgErro(e)}</p>`));
  });
}

/**
 * Envia, uma a uma, pelo WhatsApp (o WhatsApp não permite envio em massa por link).
 * itens: [{ cliente, contexto }]  · modelo: { nome, texto }
 */
export function filaEnvio(itens, modelo, { aoEnviar, aoFechar } = {}) {
  let i = 0;
  const enviados = new Set();
  const m = modal({ titulo: 'Enviar pelo WhatsApp', largura: 'md', conteudo: html`<div id="fila"></div>`, onClose: () => aoFechar && aoFechar() });
  const box = $('#fila', m.body);

  function passo() {
    if (i >= itens.length) {
      render(box, html`<div class="empty">${icon('check', 'empty-ico')}
        <p><strong>${enviados.size} de ${itens.length}</strong> mensagens abertas no WhatsApp.</p>
        <button class="btn btn-primary" id="f-ok">Concluir</button></div>`);
      $('#f-ok', box).addEventListener('click', () => m.close());
      return;
    }
    const { cliente, contexto } = itens[i];
    const texto = preencher(modelo.texto, contexto);
    render(box, html`
      <div class="fila-top"><span class="muted small">${i + 1} de ${itens.length}</span>
        <div class="fila-bar"><i style="width:${Math.round(((i) / itens.length) * 100)}%"></i></div></div>
      <div class="cli-chip"><span class="avatar soft">${cliente.nome.charAt(0)}</span>
        <div class="grow"><strong>${cliente.nome}</strong><small class="muted">${telefoneBR(cliente.telefone)}</small></div>
        ${enviados.has(cliente.id) ? html`<span class="badge st-confirmado">${icon('check')} aberto</span>` : ''}</div>
      <label class="fld mt"><span>Mensagem (pode ajustar antes de enviar)</span><textarea id="f-txt" rows="6">${texto}</textarea></label>
      <div class="orc-card-actions">
        <button class="btn btn-ghost btn-sm" id="f-ant" ${i === 0 ? 'disabled' : ''}>Anterior</button>
        <span class="grow"></span>
        <button class="btn btn-ghost btn-sm" id="f-pular">Pular</button>
        <a class="btn btn-primary btn-sm" id="f-wa" target="_blank" rel="noopener">${icon('whatsapp')} Abrir no WhatsApp</a>
      </div>`);
    const a = $('#f-wa', box);
    const atualizaLink = () => { a.href = waLink(cliente.telefone, $('#f-txt', box).value) || '#'; };
    $('#f-txt', box).addEventListener('input', atualizaLink); atualizaLink();
    a.addEventListener('click', () => {
      const txt = $('#f-txt', box).value;
      enviados.add(cliente.id);
      api.registrarEnvio(cliente.id, modelo.nome, txt).then(() => aoEnviar && aoEnviar(cliente.id, modelo.nome)).catch(() => {});
      setTimeout(() => { i++; passo(); }, 400);
    });
    $('#f-pular', box).addEventListener('click', () => { i++; passo(); });
    $('#f-ant', box).addEventListener('click', () => { i = Math.max(0, i - 1); passo(); });
  }
  passo();
  return m;
}
