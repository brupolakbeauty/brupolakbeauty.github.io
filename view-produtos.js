// view-produtos.js — produtos usados nos atendimentos e custo de material de cada serviço (admin)
import { api } from './api.js';
import { state, recarregarServicos } from './state.js';
import { html, render, $, $$, icon, toast, msgErro, modal, confirmar, lerForm, carregando, brl, pct, vazio, num } from './ui.js';
import {
  UNIDADES, CATEGORIAS, un, qtdBR, brlFino, custoPorUnidade, carregarCustos, invalidarCustos, fichaDe,
} from './custos.js';

export default async function produtos(el, params = []) {
  const aba = params[0] === 'custos' ? 'custos' : 'produtos';
  await recarregarServicos();
  const c = await carregarCustos(true);
  const abas = html`<div class="tabs tabs-inline" role="tablist">
    <a role="tab" class="tab ${aba === 'produtos' ? 'on' : ''}" href="#/produtos">Produtos</a>
    <a role="tab" class="tab ${aba === 'custos' ? 'on' : ''}" href="#/produtos/custos">Custo por serviço</a></div>`;
  const recarregar = () => produtos(el, params);
  if (aba === 'custos') return telaCustos(el, c, abas, recarregar);
  return telaProdutos(el, c, abas, recarregar);
}

// ---------------------------------------------------------------------
// Aba Produtos
// ---------------------------------------------------------------------
function telaProdutos(el, c, abas, recarregar) {
  const usos = new Map();
  c.fichas.forEach((f) => usos.set(f.produto_id, (usos.get(f.produto_id) || 0) + 1));
  const cats = [...new Set(c.produtos.map((p) => p.categoria).filter(Boolean))].sort();
  render(el, html`
    <div class="page-head">
      <div><h1>Produtos e custos</h1><p class="muted">Produtos usados nos atendimentos e quanto custa cada um.</p></div>
      <button class="btn btn-primary" id="novo">${icon('plus')} Novo produto</button>
    </div>
    ${abas}
    ${c.produtos.length ? html`
      <div class="toolbar">
        <label class="search">${icon('search', 'ico')}<input id="busca" type="search" placeholder="Buscar produto ou marca" autocomplete="off"></label>
        ${cats.length > 1 ? html`<select id="cat" class="sel"><option value="">Todas as categorias</option>${cats.map((k) => html`<option>${k}</option>`)}</select>` : ''}
      </div>
      <div class="card list-card" id="lista">${c.produtos.map((p) => {
        const n = usos.get(p.id) || 0;
        return html`<button class="list-row prod-row ${p.ativo ? '' : 'faded'}" data-id="${p.id}" data-busca="${`${p.nome} ${p.marca || ''}`.toLowerCase()}" data-cat="${p.categoria || ''}">
          <span class="grow"><strong>${p.nome}</strong>
            <small class="muted">${[p.marca, p.categoria, n ? `usado em ${n} serviço${n > 1 ? 's' : ''}` : 'ainda não usado em serviços', p.ativo ? '' : 'inativo'].filter(Boolean).join(' · ')}</small></span>
          <span class="prod-preco"><small class="muted">${qtdBR(p.conteudo)} ${un(p.unidade)} por ${brl(p.preco_compra)}</small>
            <strong class="money">${brlFino(custoPorUnidade(p))}<small class="muted"> /${un(p.unidade)}</small></strong></span>
        </button>`;
      })}</div>
      <p class="small muted" id="nada" hidden>Nenhum produto encontrado.</p>`
    : html`<div class="card">${vazio('Nenhum produto cadastrado ainda.', html`<button class="btn btn-primary btn-sm" id="novo2">${icon('plus')} Cadastrar o primeiro produto</button>`)}
        <div class="info-card como-funciona">
          <h3>${icon('sparkle')} Como funciona</h3>
          <ol class="small">
            <li><strong>Cadastre os produtos</strong> com o preço que você pagou e quanto vem na embalagem. Ex.: base de 30 ml por R$ 189,90 = R$ 6,33 por ml.</li>
            <li>Em <strong>Custo por serviço</strong>, diga quanto de cada produto você usa em cada serviço. Ex.: maquiagem usa 1,5 ml de base.</li>
            <li>O sistema calcula o <strong>custo e o lucro de cada serviço</strong>, e os relatórios passam a mostrar o lucro líquido.</li>
          </ol>
          <p class="small muted">Produto difícil de medir (pó, sombra, máscara)? Use a unidade <strong>aplicações</strong> e informe quantas maquiagens a embalagem rende.</p>
        </div></div>`}`);

  const abrir = async (p) => { if (await editarProduto(p, usos.get(p?.id) || 0)) recarregar(); };
  $('#novo', el).addEventListener('click', () => abrir(null));
  $('#novo2', el)?.addEventListener('click', () => abrir(null));
  $$('[data-id]', el).forEach((b) => b.addEventListener('click', () => abrir(c.produtos.find((p) => p.id === b.dataset.id))));
  const filtrar = () => {
    const t = ($('#busca', el)?.value || '').trim().toLowerCase();
    const k = $('#cat', el)?.value || '';
    let vis = 0;
    $$('.prod-row', el).forEach((r) => { const ok = (!t || r.dataset.busca.includes(t)) && (!k || r.dataset.cat === k); r.hidden = !ok; if (ok) vis++; });
    const nada = $('#nada', el); if (nada) nada.hidden = vis > 0;
  };
  $('#busca', el)?.addEventListener('input', filtrar);
  $('#cat', el)?.addEventListener('change', filtrar);
}

/** Cadastro/edição de produto. Resolve com o produto salvo (ou null). */
export function editarProduto(p, usos = 0) {
  return new Promise((resolve) => {
    let salvo = null;
    const m = modal({
      titulo: p ? 'Editar produto' : 'Novo produto',
      largura: 'sm',
      conteudo: html`<form class="form" id="f-p" novalidate>
        <label class="fld"><span>Nome do produto *</span><input name="nome" required maxlength="120" value="${p?.nome || ''}" placeholder="Ex.: Base líquida HD"></label>
        <div class="grid-form">
          <label class="fld"><span>Marca</span><input name="marca" maxlength="80" value="${p?.marca || ''}"></label>
          <label class="fld"><span>Categoria</span><input name="categoria" maxlength="40" list="cats-prod" value="${p?.categoria || ''}" placeholder="Ex.: Pele">
            <datalist id="cats-prod">${CATEGORIAS.map((k) => html`<option value="${k}">`)}</datalist></label>
        </div>
        <label class="fld"><span>Preço que você pagou (R$) *</span><input name="preco_compra" type="number" min="0" step="0.01" inputmode="decimal" required value="${p?.preco_compra ?? ''}" placeholder="0,00"></label>
        <div class="grid-form emb-grid">
          <label class="fld"><span>Quanto vem na embalagem *</span><input name="conteudo" type="number" min="0" step="any" inputmode="decimal" required value="${p?.conteudo ?? ''}" placeholder="Ex.: 30"></label>
          <label class="fld"><span>Unidade *</span><select name="unidade">${Object.entries(UNIDADES).map(([k, u]) => html`<option value="${k}" ${(p?.unidade || 'ml') === k ? 'selected' : ''}>${u.nome}</option>`)}</select></label>
        </div>
        <p class="small muted dica-unid" id="dica-unid"></p>
        <div class="resumo"><div class="res-l liq"><span id="cu-lbl">Custo por ml</span><span id="cu-val">—</span></div></div>
        <label class="fld"><span>Observações</span><input name="observacoes" maxlength="500" value="${p?.observacoes || ''}" placeholder="Ex.: onde comprar, cor, validade"></label>
        <label class="check"><input type="checkbox" name="ativo" ${p?.ativo === false ? '' : 'checked'}> Ativo (aparece para montar a ficha dos serviços)</label>
        <p class="form-erro"></p></form>`,
      rodape: html`${p ? html`<button class="btn btn-text danger" id="del" aria-label="Excluir produto">${icon('trash')}</button>` : ''}<span class="grow"></span>
        <button class="btn btn-ghost" id="cx">Cancelar</button><button class="btn btn-primary" id="ok">Salvar</button>`,
      onClose: () => resolve(salvo),
    });
    const f = $('#f-p', m.el);
    const DICAS = {
      ml: 'Líquidos e cremes: veja no rótulo quantos ml vêm no frasco.',
      g: 'Pós e produtos em pasta: veja no rótulo quantos gramas vêm.',
      un: 'Itens contados um a um: cílios em tufo, esponjas, espátulas, pacotes (informe quantas unidades vêm).',
      aplic: 'Para produtos difíceis de medir: informe quantas aplicações (maquiagens) a embalagem rende, em média.',
    };
    const atualiza = () => {
      const u = f.unidade.value;
      $('#dica-unid', m.el).textContent = DICAS[u];
      $('#cu-lbl', m.el).textContent = `Custo por ${u === 'aplic' ? 'aplicação' : u === 'un' ? 'unidade' : u}`;
      const cu = custoPorUnidade({ preco_compra: num(f.preco_compra.value), conteudo: num(f.conteudo.value) });
      $('#cu-val', m.el).textContent = num(f.conteudo.value) > 0 ? brlFino(cu) : '—';
    };
    f.addEventListener('input', atualiza); f.unidade.addEventListener('change', atualiza); atualiza();
    $('#cx', m.foot).addEventListener('click', () => m.close());
    $('#ok', m.foot).addEventListener('click', async (e) => {
      const d = lerForm(f);
      const erro = (t) => { $('.form-erro', f).textContent = t; };
      if (!d.nome) return erro('Informe o nome do produto.');
      if (d.preco_compra === '' || num(d.preco_compra) < 0) return erro('Informe o preço que você pagou.');
      if (!(num(d.conteudo) > 0)) return erro('Informe quanto vem na embalagem (maior que zero).');
      const dados = { nome: d.nome, marca: d.marca || null, categoria: d.categoria || null, preco_compra: Math.round(num(d.preco_compra) * 100) / 100,
        conteudo: num(d.conteudo), unidade: d.unidade, observacoes: d.observacoes || null, ativo: d.ativo };
      if (p) dados.id = p.id;
      carregando(e.currentTarget, true);
      try { salvo = await api.salvarProduto(dados); invalidarCustos(); toast('Produto salvo.'); m.close(); }
      catch (ex) { erro(msgErro(ex)); carregando(e.currentTarget, false); }
    });
    $('#del', m.foot)?.addEventListener('click', async () => {
      const aviso = usos ? ` Ele será retirado da ficha de ${usos} serviço${usos > 1 ? 's' : ''}, e o custo desses serviços muda. Atendimentos já registrados não mudam.` : '';
      if (!(await confirmar(`Excluir “${p.nome}”?${aviso} Se preferir, apenas desative.`, { ok: 'Excluir', perigo: true }))) return;
      try { await api.excluirProduto(p.id); invalidarCustos(); salvo = { ...p, excluido: true }; toast('Produto excluído.'); m.close(); }
      catch (ex) { toast(msgErro(ex), 'erro'); }
    });
  });
}

// ---------------------------------------------------------------------
// Aba Custo por serviço
// ---------------------------------------------------------------------
function telaCustos(el, c, abas, recarregar) {
  const lista = state.servicos.slice().sort((a, b) => (b.ativo - a.ativo) || (a.ordem - b.ordem));
  const linhas = lista.map((s) => ({ s, f: fichaDe(s.id, c) }));
  const semFicha = linhas.filter((x) => x.s.ativo && !x.f.definido).length;
  render(el, html`
    <div class="page-head">
      <div><h1>Produtos e custos</h1><p class="muted">Quanto custa o material de cada serviço e quanto sobra de lucro.</p></div>
    </div>
    ${abas}
    ${!c.produtos.length ? html`<div class="alert alert-warn">${icon('sparkle')}<div><strong>Comece cadastrando os produtos</strong>
      <div class="small">A ficha de cada serviço é montada com os produtos cadastrados. <a href="#/produtos">Cadastrar produtos</a></div></div></div>`
      : semFicha ? html`<div class="alert">${icon('sparkle')}<div><strong>${semFicha} serviço${semFicha > 1 ? 's' : ''} sem ficha de custo</strong>
      <div class="small">Toque no serviço para dizer quais produtos e quanto de cada um você usa.</div></div></div>` : ''}
    <div class="card list-card">${linhas.map(({ s, f }) => {
      const preco = Number(s.preco) || 0;
      const lucro = f.definido ? preco - f.custo : null;
      const margem = f.definido && preco > 0 ? (lucro / preco) * 100 : null;
      return html`<button class="list-row custo-row ${s.ativo ? '' : 'faded'}" data-serv="${s.id}">
        <span class="grow"><strong>${s.nome}</strong>
          <small class="muted">${f.definido ? `${f.linhas.length} produto${f.linhas.length === 1 ? '' : 's'}${f.extra ? ' + outros custos' : ''}` : 'Sem ficha de custo'}${s.ativo ? '' : ' · inativo'}</small></span>
        <span class="custo-nums">
          <span><small class="muted">Preço</small><strong class="money">${preco > 0 ? brl(preco) : '—'}</strong></span>
          <span><small class="muted">Material</small><strong class="money">${f.definido ? brl(f.custo) : '—'}</strong></span>
          <span><small class="muted">Lucro</small><strong class="money ${lucro != null && lucro < 0 ? 'neg-txt' : ''}">${lucro != null ? brl(lucro) : '—'}</strong></span>
          <span class="badge ${margem == null ? 'st-orcamento' : margem < 50 ? 'st-agendado' : 'st-confirmado'}">${margem == null ? 'montar ficha' : `margem ${pct(margem)}`}</span>
        </span>
      </button>`;
    })}</div>
    <section class="card mt">
      <h3>${icon('users')} Serviços feitos pelas parceiras</h3>
      <label class="check"><input type="checkbox" id="parc" ${state.config?.custo_material_parceiras ? 'checked' : ''}> Descontar o material também quando o serviço é feito por uma parceira</label>
      <p class="small muted">Deixe desmarcado se as parceiras usam os próprios produtos. Os relatórios já descontam o repasse delas.</p>
      <p class="small muted">Lucro por serviço = preço − material. Nos relatórios também entram repasses às parceiras, deslocamentos e descontos.</p>
    </section>`);

  $$('[data-serv]', el).forEach((b) => b.addEventListener('click', async () => {
    if (await editarFicha(state.servicos.find((s) => s.id === b.dataset.serv))) recarregar();
  }));
  $('#parc', el).addEventListener('change', async (e) => {
    const v = e.target.checked;
    try { state.config = await api.salvarConfig({ ...state.config, custo_material_parceiras: v }); toast(v ? 'O material das parceiras passa a ser descontado.' : 'Material das parceiras não é descontado.'); }
    catch (ex) { e.target.checked = !v; toast(msgErro(ex), 'erro'); }
  });
}

/** Ficha de custo de um serviço: produtos e quantidade usada por atendimento. Resolve true se salvou. */
export async function editarFicha(servico) {
  let c = await carregarCustos();
  const f0 = fichaDe(servico.id, c);
  let linhas = f0.linhas.map((l) => ({ produto_id: l.produto_id, quantidade: Number(l.quantidade) }));
  if (!linhas.length) linhas.push({ produto_id: '', quantidade: '' });
  return new Promise((resolve) => {
    let ok = false;
    const m = modal({
      titulo: `Custo: ${servico.nome}`,
      largura: 'md',
      conteudo: html`<form class="form ficha" id="f-ficha" novalidate>
        <p class="small muted">Para <strong>1 atendimento</strong>, quanto de cada produto você usa? Preço cobrado da cliente: <strong>${Number(servico.preco) > 0 ? brl(servico.preco) : 'não definido'}</strong>.</p>
        <div class="ficha-head" aria-hidden="true"><span>Produto</span><span>Quantidade usada</span><span class="r">Custo</span><span></span></div>
        <div id="ficha-linhas"></div>
        <div class="ficha-acoes">
          <button type="button" class="btn btn-ghost btn-sm" id="add">${icon('plus')} Adicionar produto</button>
          <button type="button" class="btn btn-text btn-sm" id="novo-prod">${icon('plus')} Cadastrar produto novo</button>
        </div>
        <label class="fld"><span>Outros custos por atendimento (R$)</span>
          <input name="custo_extra" type="number" min="0" step="0.01" inputmode="decimal" value="${f0.extra || ''}" placeholder="0,00">
          <small class="muted">Itens pequenos que não vale cadastrar um a um: algodão, cotonetes, lenços, higienização.</small></label>
        <div class="resumo" id="ficha-res"></div>
        <label class="check"><input type="checkbox" name="aplicar"> Usar este custo também nos atendimentos já registrados deste serviço</label>
        <p class="small muted">Sem marcar, cada atendimento já salvo mantém o custo de quando foi registrado. Assim o lucro de meses anteriores não muda quando um produto fica mais caro.</p>
        <p class="form-erro"></p></form>`,
      rodape: html`<span class="grow"></span><button class="btn btn-ghost" id="cx">Cancelar</button><button class="btn btn-primary" id="ok">Salvar</button>`,
      onClose: () => resolve(ok),
    });
    const f = $('#f-ficha', m.el);
    const box = $('#ficha-linhas', m.el);
    const ativos = () => c.produtos.filter((p) => p.ativo || linhas.some((l) => l.produto_id === p.id));
    const opcoes = (sel) => {
      const grupos = new Map();
      ativos().forEach((p) => { const k = p.categoria || 'Sem categoria'; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(p); });
      const ord = [...grupos.keys()].sort((a, b) => (a === 'Sem categoria') - (b === 'Sem categoria') || a.localeCompare(b));
      return html`<option value="" ${sel ? '' : 'selected'}>Escolha o produto…</option>
        ${ord.map((k) => html`<optgroup label="${k}">${grupos.get(k).map((p) => html`<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${p.nome}${p.marca ? ` (${p.marca})` : ''}</option>`)}</optgroup>`)}`;
    };
    const custoLinha = (l) => { const p = c.prodMap.get(l.produto_id); return p && num(l.quantidade) > 0 ? num(l.quantidade) * custoPorUnidade(p) : 0; };
    function desenha() {
      render(box, html`${linhas.map((l, i) => {
        const p = c.prodMap.get(l.produto_id);
        return html`<div class="ficha-row" data-i="${i}">
          <label class="fld"><span class="lbl-m">Produto</span><select data-k="produto_id" aria-label="Produto">${opcoes(l.produto_id)}</select>
            ${p ? html`<small class="muted">${qtdBR(p.conteudo)} ${un(p.unidade)} por ${brl(p.preco_compra)} · ${brlFino(custoPorUnidade(p))}/${un(p.unidade)}</small>` : ''}</label>
          <label class="fld"><span class="lbl-m">Quantidade usada</span>
            <span class="qtd-un"><input data-k="quantidade" type="number" min="0" step="any" inputmode="decimal" value="${l.quantidade}" placeholder="0" aria-label="Quantidade usada">
              <span class="muted">${p ? un(p.unidade) : ''}</span></span></label>
          <strong class="money ficha-custo" data-custo>${brl(custoLinha(l))}</strong>
          <button type="button" class="icon-btn" data-del="${i}" aria-label="Remover produto">${icon('trash')}</button>
        </div>`;
      })}`);
      resumo();
    }
    function resumo() {
      const mat = linhas.reduce((s, l) => s + custoLinha(l), 0) + num(f.custo_extra.value);
      const preco = Number(servico.preco) || 0;
      const lucro = preco - mat;
      render($('#ficha-res', m.el), html`
        <div class="res-l"><span>Material por atendimento</span><span>${brl(mat)}</span></div>
        <div class="res-l"><span>Preço cobrado</span><span>${preco > 0 ? brl(preco) : '—'}</span></div>
        <div class="res-l liq"><span>Lucro por atendimento</span><span>${preco > 0 ? `${brl(lucro)} (${pct((lucro / preco) * 100)})` : '—'}</span></div>`);
    }
    box.addEventListener('change', (e) => {
      const row = e.target.closest('[data-i]'); if (!row || e.target.dataset.k !== 'produto_id') return;
      linhas[Number(row.dataset.i)].produto_id = e.target.value; desenha();
      $(`[data-i="${row.dataset.i}"] [data-k="quantidade"]`, box)?.focus();
    });
    box.addEventListener('input', (e) => {
      const row = e.target.closest('[data-i]'); if (!row || e.target.dataset.k !== 'quantidade') return;
      const l = linhas[Number(row.dataset.i)]; l.quantidade = e.target.value;
      $('[data-custo]', row).textContent = brl(custoLinha(l)); resumo();
    });
    box.addEventListener('click', (e) => {
      const b = e.target.closest('[data-del]'); if (!b) return;
      linhas.splice(Number(b.dataset.del), 1);
      if (!linhas.length) linhas.push({ produto_id: '', quantidade: '' });
      desenha();
    });
    f.custo_extra.addEventListener('input', resumo);
    $('#add', m.el).addEventListener('click', () => { linhas.push({ produto_id: '', quantidade: '' }); desenha(); $$('[data-k="produto_id"]', box).at(-1)?.focus(); });
    $('#novo-prod', m.el).addEventListener('click', async () => {
      const p = await editarProduto(null);
      if (!p) return;
      c = await carregarCustos(true);
      const vazia = linhas.find((l) => !l.produto_id);
      if (vazia) vazia.produto_id = p.id; else linhas.push({ produto_id: p.id, quantidade: '' });
      desenha();
    });
    $('#cx', m.foot).addEventListener('click', () => m.close());
    $('#ok', m.foot).addEventListener('click', async (e) => {
      const erro = (t) => { $('.form-erro', f).textContent = t; };
      const validas = linhas.filter((l) => l.produto_id || num(l.quantidade) > 0);
      if (validas.some((l) => !l.produto_id)) return erro('Escolha o produto em todas as linhas (ou remova a linha).');
      if (validas.some((l) => !(num(l.quantidade) > 0))) return erro(`Informe a quantidade usada de ${c.prodMap.get(validas.find((l) => !(num(l.quantidade) > 0)).produto_id)?.nome || 'cada produto'}.`);
      const ids = validas.map((l) => l.produto_id);
      if (new Set(ids).size !== ids.length) return erro('Há um produto repetido. Some as quantidades numa linha só.');
      const extra = Math.round(Math.max(num(f.custo_extra.value), 0) * 100) / 100;
      carregando(e.currentTarget, true);
      try {
        await api.salvarFicha(servico.id, validas.map((l) => ({ produto_id: l.produto_id, quantidade: num(l.quantidade) })), extra);
        if (f.aplicar.checked) await api.limparCustosRegistrados(servico.id);
        invalidarCustos(); await recarregarServicos();
        ok = true; toast('Custo do serviço salvo.'); m.close();
      } catch (ex) { erro(msgErro(ex)); carregando(e.currentTarget, false); }
    });
    desenha();
  });
}
