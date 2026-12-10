// view-despesas.js — gastos do mês e compras de equipamento (admin)
import { api } from './api.js';
import { html, render, $, $$, icon, toast, msgErro, modal, confirmar, lerForm, carregando, brl, vazio, num, toDateInput, csv, baixarArquivo, cap } from './ui.js';
import {
  CAT_GASTO, CAT_EQUIP, dataLocal, valorMensal, mesesDa, valorNoPeriodo, parcelaNoMes, carregarDespesas, invalidarDespesas,
} from './despesas.js';

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const mesAno = (y, m) => `${cap(MESES[m])} de ${y}`;
const mesCurto = (k) => `${MESES[k % 12].slice(0, 3)}/${Math.floor(k / 12)}`;
const diaMes = (s) => { const d = dataLocal(s); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`; };
const dataBR = (s) => { const d = dataLocal(s); return `${diaMes(s)}/${d.getFullYear()}`; };
let mesSel = null;   // mantém o mês escolhido enquanto o app está aberto

export default async function despesas(el, params = []) {
  const aba = params[0] === 'equipamentos' ? 'equipamentos' : 'gastos';
  if (!mesSel) { const h = new Date(); mesSel = { y: h.getFullYear(), m: h.getMonth() }; }
  const lista = await carregarDespesas(true);
  const { y, m } = mesSel;
  const ini = new Date(y, m, 1); const fim = new Date(y, m + 1, 0);
  const k = y * 12 + m;

  const gastosMes = lista.filter((d) => d.tipo === 'gasto' && valorNoPeriodo(d, ini, fim) > 0)
    .sort((a, b) => (a.recorrente - b.recorrente) || a.data.localeCompare(b.data));
  const equips = lista.filter((d) => d.tipo === 'equipamento');
  const totG = gastosMes.reduce((s, d) => s + valorNoPeriodo(d, ini, fim), 0);
  const totE = equips.reduce((s, d) => s + valorNoPeriodo(d, ini, fim), 0);

  const linhaGasto = (d) => html`<button class="list-row desp-row" data-id="${d.id}">
    <span class="grow"><strong>${d.descricao}</strong>
      <small class="muted">${[d.categoria, d.recorrente ? `desde ${mesCurto(mesesDa(d)[0])}${d.ate ? ` até ${mesCurto(mesesDa(d)[1])}` : ''}` : `dia ${diaMes(d.data)}`].filter(Boolean).join(' · ')}</small>
      ${d.recorrente ? html`<span class="badge st-confirmado">todo mês</span>` : ''}</span>
    <strong class="money desp-valor">${brl(d.valor)}</strong></button>`;
  const linhaEquip = (d) => {
    const p = parcelaNoMes(d, y, m);
    const [m0, m1] = mesesDa(d);
    const sit = p.estado === 'ativo' ? html`<span class="badge st-agendado">parcela ${p.n} de ${p.de}</span>`
      : p.estado === 'quitado' ? html`<span class="badge st-concluido">já pago (até ${mesCurto(m1)})</span>`
        : html`<span class="badge st-orcamento">começa em ${mesCurto(m0)}</span>`;
    return html`<button class="list-row desp-row ${p.estado === 'ativo' ? '' : 'faded'}" data-id="${d.id}">
      <span class="grow"><strong>${d.descricao}</strong>
        <small class="muted">${[d.categoria, `comprado em ${dataBR(d.data)}`, `${brl(d.valor)} em ${d.meses} ${d.meses > 1 ? 'meses' : 'mês'}`].filter(Boolean).join(' · ')}</small>
        ${sit}</span>
      <span class="desp-mensal"><strong class="money">${brl(valorMensal(d))}</strong><small class="muted">por mês</small></span></button>`;
  };

  render(el, html`
    <div class="page-head">
      <div><h1>Despesas</h1><p class="muted">Gastos do mês e compras de equipamento. Entram no lucro líquido dos relatórios.</p></div>
      <div class="actions acoes-2">
        <button class="btn btn-ghost" id="novo-equip">${icon('plus')} <span><span class="dsk">Novo </span>equipamento</span></button>
        <button class="btn btn-primary" id="novo-gasto">${icon('plus')} <span><span class="dsk">Novo </span>gasto</span></button>
      </div>
    </div>
    <div class="mes-nav" role="group" aria-label="Mês">
      <button class="icon-btn" id="mes-ant" aria-label="Mês anterior">${icon('chevL')}</button>
      <strong>${mesAno(y, m)}</strong>
      <button class="icon-btn" id="mes-prox" aria-label="Próximo mês">${icon('chevR')}</button>
    </div>
    <div class="stats stats-3">
      <div class="stat"><small>Gastos do mês</small><strong>${brl(totG)}</strong></div>
      <div class="stat"><small>Equipamentos (parcelas)</small><strong>${brl(totE)}</strong></div>
      <div class="stat accent"><small>Total de despesas</small><strong>${brl(totG + totE)}</strong></div>
    </div>
    <div class="tabs tabs-inline" role="tablist">
      <a role="tab" class="tab ${aba === 'gastos' ? 'on' : ''}" href="#/despesas">Gastos do mês</a>
      <a role="tab" class="tab ${aba === 'equipamentos' ? 'on' : ''}" href="#/despesas/equipamentos">Equipamentos</a></div>
    ${aba === 'gastos'
      ? (gastosMes.length ? html`<div class="card list-card">${gastosMes.map(linhaGasto)}</div>`
        : html`<div class="card">${vazio(`Nenhum gasto em ${MESES[m]}.`, html`<button class="btn btn-primary btn-sm" id="novo-gasto2">${icon('plus')} Lançar gasto</button>`)}</div>`)
      : (equips.length ? html`<div class="card list-card">${equips.map(linhaEquip)}</div>
          <p class="small muted">O valor de cada equipamento é dividido pelos meses que ele deve durar. Assim o mês da compra não fica com o custo todo.</p>`
        : html`<div class="card">${vazio('Nenhuma compra de equipamento registrada.', html`<button class="btn btn-primary btn-sm" id="novo-equip2">${icon('plus')} Registrar compra</button>`)}</div>`)}
    <div class="info-card mt small">
      <strong>${icon('sparkle')} Onde lançar cada coisa</strong>
      <ul>
        <li><strong>Gastos do mês:</strong> combustível, anúncios, cursos, celular, MEI. Os que se repetem podem ser marcados como “todo mês”.</li>
        <li><strong>Equipamentos:</strong> mala, ring light, cadeira, kit de pincéis. O valor é dividido em meses.</li>
        <li><strong>Produtos (base, rímel, lápis…):</strong> ficam em <a href="#/produtos">Produtos e custos</a>, porque o custo vai por serviço. Não lance o mesmo item nos dois lugares.</li>
      </ul>
      ${lista.length ? html`<button class="btn btn-text btn-sm" id="exp">${icon('download')} Exportar despesas (CSV)</button>` : ''}
    </div>`);

  const recarregar = () => despesas(el, params);
  const mudarMes = (delta) => { const d = new Date(y, m + delta, 1); mesSel = { y: d.getFullYear(), m: d.getMonth() }; recarregar(); };
  $('#mes-ant', el).addEventListener('click', () => mudarMes(-1));
  $('#mes-prox', el).addEventListener('click', () => mudarMes(1));
  const dataPadrao = () => { const h = new Date(); return h.getFullYear() === y && h.getMonth() === m ? toDateInput(h) : toDateInput(ini); };
  const abrir = async (d, tipo) => { if (await editarDespesa(d, tipo || d.tipo, dataPadrao())) recarregar(); };
  ['#novo-gasto', '#novo-gasto2'].forEach((s) => $(s, el)?.addEventListener('click', () => abrir(null, 'gasto')));
  ['#novo-equip', '#novo-equip2'].forEach((s) => $(s, el)?.addEventListener('click', () => abrir(null, 'equipamento')));
  $$('[data-id]', el).forEach((b) => b.addEventListener('click', () => abrir(lista.find((d) => d.id === b.dataset.id))));
  $('#exp', el)?.addEventListener('click', () => {
    const linhas = [['Tipo', 'Descrição', 'Categoria', 'Data', 'Valor (R$)', 'Todo mês', 'Até', 'Dividido em (meses)', 'Valor por mês (R$)', 'Observações']];
    lista.slice().sort((a, b) => a.data.localeCompare(b.data)).forEach((d) => linhas.push([
      d.tipo === 'equipamento' ? 'Equipamento' : 'Gasto', d.descricao, d.categoria || '', dataBR(d.data), Number(d.valor).toFixed(2).replace('.', ','),
      d.recorrente ? 'sim' : '', d.ate ? mesCurto(mesesDa(d)[1]) : '', d.tipo === 'equipamento' ? d.meses : '',
      d.tipo === 'gasto' && !d.recorrente ? '' : valorMensal(d).toFixed(2).replace('.', ','), d.observacoes || '']));
    baixarArquivo(`despesas-bru-polak-${toDateInput(new Date())}.csv`, csv(linhas), 'text/csv;charset=utf-8');
  });
}

/** Cadastro/edição de gasto ou equipamento. Resolve true se salvou ou excluiu. */
export function editarDespesa(d, tipo, dataPadrao) {
  const equip = tipo === 'equipamento';
  return new Promise((resolve) => {
    let ok = false;
    const ateVal = d?.ate ? String(d.ate).slice(0, 7) : '';
    const m = modal({
      titulo: d ? (equip ? 'Editar equipamento' : 'Editar gasto') : (equip ? 'Compra de equipamento' : 'Novo gasto'),
      largura: 'sm',
      conteudo: html`<form class="form" id="f-desp" novalidate>
        <label class="fld"><span>Descrição *</span><input name="descricao" required maxlength="120" value="${d?.descricao || ''}" placeholder="${equip ? 'Ex.: Mala de transporte' : 'Ex.: Combustível da semana'}"></label>
        <label class="fld"><span>Categoria</span><input name="categoria" maxlength="40" list="cats-desp" value="${d?.categoria || ''}" placeholder="Escolha ou escreva">
          <datalist id="cats-desp">${(equip ? CAT_EQUIP : CAT_GASTO).map((c) => html`<option value="${c}">`)}</datalist></label>
        <div class="grid-form">
          <label class="fld"><span>${equip ? 'Valor pago (R$) *' : 'Valor (R$) *'}</span><input name="valor" type="number" min="0.01" step="0.01" inputmode="decimal" required value="${d?.valor ?? ''}" placeholder="0,00"></label>
          <label class="fld"><span>${equip ? 'Data da compra *' : 'Data *'}</span><input name="data" type="date" required value="${d?.data || dataPadrao}"></label>
        </div>
        ${equip ? html`
          <label class="fld"><span>Dividir em quantos meses? *</span><input name="meses" type="number" min="1" max="120" step="1" inputmode="numeric" required value="${d?.meses || 12}">
            <small class="muted">Quanto tempo deve durar. Ex.: kit de pincéis 24 meses, mala ou ring light 36.</small></label>
          <div class="resumo"><div class="res-l liq"><span>Entra nas despesas</span><span id="prev-equip">—</span></div></div>`
        : html`
          <label class="check"><input type="checkbox" name="recorrente" ${d?.recorrente ? 'checked' : ''}> Repete todo mês (ex.: celular, internet, MEI)</label>
          <label class="fld ${d?.recorrente ? '' : 'hide'}" id="fld-ate"><span>Até qual mês? (opcional)</span><input name="ate" type="month" value="${ateVal}">
            <small class="muted">Deixe em branco enquanto o gasto continuar. Para encerrar, informe o último mês.</small></label>`}
        <label class="fld"><span>Observações</span><input name="observacoes" maxlength="500" value="${d?.observacoes || ''}"></label>
        <p class="form-erro"></p></form>`,
      rodape: html`${d ? html`<button class="btn btn-text danger" id="del" aria-label="Excluir">${icon('trash')}</button>` : ''}<span class="grow"></span>
        <button class="btn btn-ghost" id="cx">Cancelar</button><button class="btn btn-primary" id="ok">Salvar</button>`,
      onClose: () => resolve(ok),
    });
    const f = $('#f-desp', m.el);
    const prev = () => {
      const alvo = $('#prev-equip', m.el); if (!alvo) return;
      const v = num(f.valor.value); const n = parseInt(f.meses.value, 10);
      if (!(v > 0) || !(n >= 1) || !f.data.value) { alvo.textContent = '—'; return; }
      const k0 = dataLocal(f.data.value); const i0 = k0.getFullYear() * 12 + k0.getMonth();
      alvo.textContent = n === 1 ? `${brl(v)} em ${mesCurto(i0)}` : `${brl(v / n)} por mês, de ${mesCurto(i0)} a ${mesCurto(i0 + n - 1)}`;
    };
    if (equip) { f.addEventListener('input', prev); prev(); }
    else f.recorrente.addEventListener('change', () => $('#fld-ate', m.el).classList.toggle('hide', !f.recorrente.checked));
    $('#cx', m.foot).addEventListener('click', () => m.close());
    $('#ok', m.foot).addEventListener('click', async (e) => {
      const v = lerForm(f);
      const erro = (t) => { $('.form-erro', f).textContent = t; };
      if (!v.descricao) return erro('Informe a descrição.');
      if (!(num(v.valor) > 0)) return erro('Informe o valor (maior que zero).');
      if (!v.data) return erro('Informe a data.');
      const dados = { tipo, descricao: v.descricao, categoria: v.categoria || null, valor: Math.round(num(v.valor) * 100) / 100, data: v.data, observacoes: v.observacoes || null };
      if (equip) {
        const n = parseInt(v.meses, 10);
        if (!(n >= 1 && n <= 120)) return erro('Informe em quantos meses dividir (de 1 a 120).');
        Object.assign(dados, { meses: n, recorrente: false, ate: null });
      } else {
        dados.meses = 1; dados.recorrente = !!v.recorrente; dados.ate = dados.recorrente && v.ate ? `${v.ate}-01` : null;
        if (dados.ate && dados.ate < `${v.data.slice(0, 7)}-01`) return erro('O mês final não pode ser antes do mês da data.');
      }
      if (d) dados.id = d.id;
      carregando(e.currentTarget, true);
      try { await api.salvarDespesa(dados); invalidarDespesas(); ok = true; toast(equip ? 'Equipamento salvo.' : 'Gasto salvo.'); m.close(); }
      catch (ex) { erro(msgErro(ex)); carregando(e.currentTarget, false); }
    });
    $('#del', m.foot)?.addEventListener('click', async () => {
      const aviso = d.recorrente ? ' Ele sai de todos os meses. Para só encerrar, informe o mês final.' : d.tipo === 'equipamento' ? ' Todas as parcelas saem dos relatórios.' : '';
      if (!(await confirmar(`Excluir “${d.descricao}”?${aviso}`, { ok: 'Excluir', perigo: true }))) return;
      try { await api.excluirDespesa(d.id); invalidarDespesas(); ok = true; toast('Excluído.'); m.close(); }
      catch (ex) { toast(msgErro(ex), 'erro'); }
    });
  });
}
