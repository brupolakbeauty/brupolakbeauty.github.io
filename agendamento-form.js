// agendamento-form.js — criar/editar agendamento ou orçamento (somente admin)
import { api } from './api.js';
import { state, prof, profNome, profsAtivos, totais, servico } from './state.js';
import { carregarCustosSeguro, materialAgendamento, taxaCartao, taxaPct } from './custos.js';
import {
  html, render, raw, $, $$, icon, toast, msgErro, modal, confirmar, lerForm, carregando, debounce,
  brl, num, round2, toDateInput, toTimeInput, fromInputs, inicioDia, fimDia, telefoneBR, waLink,
  dataLonga, horaBR, STATUS, PAGTO, LOCAL,
} from './ui.js';
import { enderecoCliente, rota, km, geocodificarTexto, criarMapa, marcador } from './geo.js';

let cacheClientes = null;
async function clientes(force) {
  if (!cacheClientes || force) cacheClientes = await api.clientes();
  return cacheClientes;
}

const FORMAS = ['Pix', 'Dinheiro', 'Cartão de crédito', 'Cartão de débito', 'Transferência'];

/**
 * Abre o formulário.
 * opts: { id, data (Date), clienteId, status, onSalvo(id) }
 */
export async function abrirAgendamento(opts = {}) {
  const [lista, ag] = await Promise.all([clientes(true), opts.id ? api.agendamento(opts.id) : null]);
  const admin = state.profs.find((p) => p.papel === 'admin' && p.ativo) || profsAtivos()[0];
  const cfg = state.config || {};

  // ----- estado do formulário -----
  const ini = ag ? new Date(ag.inicio) : (opts.data || proximaHora());
  const fimIni = ag ? new Date(ag.fim) : new Date(ini.getTime() + 60 * 60000);
  let cliente = ag?.cliente || lista.find((c) => c.id === opts.clienteId) || null;
  let itens = ag ? ag.itens.slice().sort((a, b) => a.ordem - b.ordem).map((i) => ({ ...i, _manual: true })) : [];
  const deslEquipe = new Map((ag?.equipe || []).map((e) => [e.profissional_id, Number(e.repasse_deslocamento) || 0]));
  let lat = ag?.lat ?? null;
  let lng = ag?.lng ?? null;
  let fimManual = !!ag;
  let custosProntos = false;   // custo de material (produtos e fichas) carregado e definido
  if (!itens.length) itens.push(novoItem(admin));

  function novoItem(p) {
    const s = state.servicos.find((x) => x.ativo);
    return { servico_id: s?.id || '', descricao: s?.nome || '', profissional_id: p?.id, quantidade: 1, valor_unitario: Number(s?.preco) || 0, valor_repasse: 0, taxa_percentual: p?.taxa_percentual ?? 0, _manual: false };
  }

  const tituloModal = ag ? (ag.status === 'orcamento' ? 'Editar orçamento' : 'Editar agendamento') : (opts.status === 'orcamento' ? 'Novo orçamento' : 'Novo agendamento');
  const statusIni = ag?.status || opts.status || 'agendado';

  const m = modal({
    titulo: tituloModal,
    largura: 'xl',
    conteudo: html`
      <form id="f-ag" class="form ag-form" novalidate>
        <section class="ag-sec">
          <div class="cli-picker">
            <label class="fld"><span>Cliente *</span>
              <div class="picker">
                <input id="cli-busca" placeholder="Digite o nome ou telefone" autocomplete="off" value="${cliente?.nome || ''}">
                <div class="picker-list hide" id="cli-opcoes"></div>
              </div>
            </label>
            <button type="button" class="btn btn-ghost btn-sm" id="cli-nova">${icon('plus')} Nova cliente</button>
          </div>
          <div id="cli-info" class="cli-info"></div>
        </section>

        <section class="ag-sec grid-form g4">
          <label class="fld span-2"><span>Ocasião / título</span><input name="titulo" value="${ag?.titulo || ''}" placeholder="Ex.: Noiva, Formatura, Madrinhas"></label>
          <label class="fld span-2"><span>Status</span><select name="status">${Object.entries(STATUS).map(([k, v]) => html`<option value="${k}" ${k === statusIni ? 'selected' : ''}>${v.nome}</option>`)}</select></label>
          <label class="fld"><span>Data *</span><input name="data" type="date" required value="${toDateInput(ini)}"></label>
          <label class="fld"><span>Início *</span><input name="hora_ini" type="time" required value="${toTimeInput(ini)}" step="300"></label>
          <label class="fld"><span>Término *</span><input name="hora_fim" type="time" required value="${toTimeInput(fimIni)}" step="300"></label>
          <div class="fld"><span>Duração</span><output id="duracao" class="out"></output></div>
        </section>
        <div id="conflitos"></div>

        <section class="ag-sec">
          <div class="sec-head"><h4>Serviços</h4><button type="button" class="btn btn-ghost btn-sm" id="add-item">${icon('plus')} Adicionar serviço</button></div>
          <div class="itens-head"><span>Serviço</span><span>Profissional</span><span>Qtd</span><span>Valor (cliente)</span><span>Repasse</span><span></span></div>
          <div id="itens"></div>
        </section>

        <section class="ag-sec">
          <h4>Local do atendimento</h4>
          <div class="seg" role="radiogroup">
            ${Object.entries(LOCAL).map(([k, v]) => html`<label class="seg-opt"><input type="radio" name="local_tipo" value="${k}" ${(ag?.local_tipo || 'domicilio') === k ? 'checked' : ''}><span>${v}</span></label>`)}
          </div>
          <label class="fld"><span>Endereço</span><textarea name="endereco" rows="2" placeholder="Endereço do atendimento">${ag?.endereco || ''}</textarea></label>
          <div class="geo-line">
            <button type="button" class="btn btn-ghost btn-sm" id="usar-end">${icon('user')} Usar endereço da cliente</button>
            <button type="button" class="btn btn-ghost btn-sm" id="marcar-mapa">${icon('pin')} Ver / ajustar no mapa</button>
            <span class="small muted" id="geo-st"></span>
          </div>
        </section>

        <section class="ag-sec grid-2">
          <div>
            <h4>Deslocamento</h4>
            <div class="grid-form">
              <label class="fld"><span>Valor cobrado da cliente (R$)</span><input name="valor_deslocamento" type="number" min="0" step="0.01" inputmode="decimal" value="${ag?.valor_deslocamento ?? 0}"></label>
              <div class="fld"><span>&nbsp;</span><button type="button" class="btn btn-ghost" id="calc-desl">${icon('car')} Calcular pela distância</button></div>
            </div>
            <p class="small muted" id="desl-info"></p>
            <div id="desl-repasse"></div>
          </div>
          <div>
            <h4>Resumo</h4>
            <label class="fld"><span>Desconto (R$)</span><input name="desconto" type="number" min="0" step="0.01" inputmode="decimal" value="${ag?.desconto ?? 0}"></label>
            <div id="resumo" class="resumo"></div>
          </div>
        </section>

        <section class="ag-sec grid-form g3">
          <label class="fld"><span>Pagamento da cliente</span><select name="pagamento_status">${Object.entries(PAGTO).map(([k, v]) => html`<option value="${k}" ${k === (ag?.pagamento_status || 'pendente') ? 'selected' : ''}>${v}</option>`)}</select></label>
          <label class="fld"><span>Valor já recebido (R$)</span><input name="valor_recebido" type="number" min="0" step="0.01" inputmode="decimal" value="${ag?.valor_recebido ?? 0}"></label>
          <label class="fld"><span>Forma de pagamento</span><select name="forma_pagamento"><option value=""></option>${FORMAS.map((f) => html`<option ${f === ag?.forma_pagamento ? 'selected' : ''}>${f}</option>`)}</select></label>
        </section>

        <section class="ag-sec grid-2">
          <label class="fld"><span>Observações para a equipe <small class="muted">(as profissionais veem)</small></span><textarea name="obs_equipe" rows="3">${ag?.obs_equipe || ''}</textarea></label>
          <label class="fld"><span>Observações internas <small class="muted">(só você vê)</small></span><textarea name="obs_interna" rows="3">${ag?.obs_interna || ''}</textarea></label>
        </section>
        <p class="form-erro" role="alert"></p>
      </form>`,
    rodape: html`
      ${ag ? html`<button class="btn btn-text danger" id="excluir">${icon('trash')} Excluir</button>` : ''}
      <span class="grow"></span>
      <button class="btn btn-ghost" id="gerar-orc">${icon('file')} Orçamento (imagem)</button>
      <button class="btn btn-primary" id="salvar">Salvar</button>`,
  });

  const f = $('#f-ag', m.el);
  const erro = $('.form-erro', f);

  // ---------- Cliente ----------
  const busca = $('#cli-busca', m.el);
  const opcoes = $('#cli-opcoes', m.el);
  const desenhaCliente = () => {
    const box = $('#cli-info', m.el);
    if (!cliente) { box.innerHTML = ''; return; }
    const wa = waLink(cliente.telefone);
    render(box, html`
      <div class="cli-chip">
        <span class="avatar soft">${cliente.nome.charAt(0)}</span>
        <div class="grow"><strong>${cliente.nome}</strong><small class="muted">${telefoneBR(cliente.telefone) || 'sem telefone'} · ${enderecoCliente(cliente) || 'sem endereço'}</small></div>
        ${wa ? html`<a class="icon-btn" href="${wa}" target="_blank" rel="noopener" title="WhatsApp">${icon('whatsapp')}</a>` : ''}
      </div>`);
  };
  const filtrar = () => {
    const q = busca.value.trim().toLowerCase();
    const qd = q.replace(/\D/g, '');
    const res = lista.filter((c) => !q || c.nome.toLowerCase().includes(q) || (qd.length >= 3 && String(c.telefone || '').includes(qd))).slice(0, 8);
    render(opcoes, res.length
      ? res.map((c) => html`<button type="button" class="picker-opt" data-id="${c.id}"><strong>${c.nome}</strong><small>${telefoneBR(c.telefone)} ${c.bairro ? '· ' + c.bairro : ''}</small></button>`)
      : html`<div class="picker-empty">Nenhuma cliente. Use “Nova cliente”.</div>`);
    opcoes.classList.remove('hide');
  };
  busca.addEventListener('focus', () => { if (!cliente) filtrar(); });
  busca.addEventListener('input', () => { cliente = null; desenhaCliente(); filtrar(); });
  busca.addEventListener('blur', () => setTimeout(() => opcoes.classList.add('hide'), 180));
  opcoes.addEventListener('mousedown', (e) => {
    const b = e.target.closest('[data-id]'); if (!b) return;
    e.preventDefault();
    escolherCliente(lista.find((c) => c.id === b.dataset.id));
  });
  function escolherCliente(c) {
    cliente = c; busca.value = c.nome; opcoes.classList.add('hide'); desenhaCliente();
    const tipo = $('input[name=local_tipo]:checked', f).value;
    if (tipo === 'domicilio' && !f.endereco.value.trim()) usarEnderecoCliente();
  }
  $('#cli-nova', m.el).addEventListener('click', async () => {
    const { abrirCliente } = await import('./view-clientes.js');
    const c = await abrirCliente();
    if (c) { lista.push(c); escolherCliente(c); }
  });
  desenhaCliente();

  // ---------- Local ----------
  const geoSt = () => { $('#geo-st', m.el).textContent = lat != null ? '📍 Localização definida' : 'Sem localização no mapa'; };
  function usarEnderecoCliente() {
    if (!cliente) { toast('Escolha a cliente primeiro.', 'aviso'); return; }
    const e = enderecoCliente(cliente);
    if (!e) { toast('Essa cliente não tem endereço cadastrado.', 'aviso'); return; }
    f.endereco.value = [e, cliente.referencia ? `Ref.: ${cliente.referencia}` : ''].filter(Boolean).join(' — ');
    lat = cliente.lat ?? null; lng = cliente.lng ?? null; geoSt();
  }
  $('#usar-end', m.el).addEventListener('click', usarEnderecoCliente);
  $$('input[name=local_tipo]', f).forEach((r) => r.addEventListener('change', () => {
    if (r.value === 'estudio') {
      f.endereco.value = cfg.endereco_base || 'Estúdio';
      lat = cfg.base_lat ?? null; lng = cfg.base_lng ?? null;
      f.valor_deslocamento.value = 0;
      recalcular();
    } else if (r.value === 'domicilio' && cliente) usarEnderecoCliente();
    geoSt();
  }));
  f.endereco.addEventListener('change', () => { lat = null; lng = null; geoSt(); });
  $('#marcar-mapa', m.el).addEventListener('click', async () => {
    if (lat == null && f.endereco.value.trim()) {
      try { const r = await geocodificarTexto(f.endereco.value.split('—')[0]); if (r) { lat = r.lat; lng = r.lng; } } catch { /* */ }
    }
    const pos = await escolherNoMapa(lat ?? cfg.base_lat ?? -25.4284, lng ?? cfg.base_lng ?? -49.2733);
    if (pos) { lat = pos.lat; lng = pos.lng; geoSt(); }
  });
  geoSt();

  // ---------- Itens ----------
  const boxItens = $('#itens', m.el);
  const opcoesServ = () => state.servicos.filter((s) => s.ativo);
  const opcoesProf = () => profsAtivos();
  function desenhaItens() {
    render(boxItens, itens.map((it, i) => {
      const p = prof(it.profissional_id);
      const ehAdmin = p?.papel === 'admin';
      const servAtivo = opcoesServ().some((s) => s.id === it.servico_id);
      return html`
        <div class="item-row" data-i="${i}">
          <label class="fld f-serv"><span class="lbl-m">Serviço</span>
            <select data-k="servico_id">
              ${opcoesServ().map((s) => html`<option value="${s.id}" ${s.id === it.servico_id ? 'selected' : ''}>${s.nome}</option>`)}
              ${!servAtivo && it.servico_id ? html`<option value="${it.servico_id}" selected>${it.descricao}</option>` : ''}
              <option value="" ${!it.servico_id ? 'selected' : ''}>Outro (descrever)…</option>
            </select>
            ${!it.servico_id ? html`<input data-k="descricao" placeholder="Descrição do serviço" value="${it.descricao || ''}">` : ''}
          </label>
          <label class="fld f-prof"><span class="lbl-m">Profissional</span>
            <select data-k="profissional_id">${opcoesProf().map((pp) => html`<option value="${pp.id}" ${pp.id === it.profissional_id ? 'selected' : ''}>${pp.nome}</option>`)}
              ${p && !p.ativo ? html`<option value="${p.id}" selected>${p.nome} (inativa)</option>` : ''}</select>
          </label>
          <label class="fld f-qtd"><span class="lbl-m">Qtd</span><input data-k="quantidade" type="number" min="1" max="100" step="1" inputmode="numeric" value="${it.quantidade}"></label>
          <label class="fld f-val"><span class="lbl-m">Valor (cliente)</span><input data-k="valor_unitario" type="number" min="0" step="0.01" inputmode="decimal" value="${it.valor_unitario}"></label>
          <label class="fld f-rep"><span class="lbl-m">Repasse</span>
            ${ehAdmin ? html`<div class="out muted small">Fica com você</div>`
              : html`<input data-k="valor_repasse" type="number" min="0" step="0.01" inputmode="decimal" value="${it.valor_repasse}">
                <small class="muted">taxa ${Number(it.taxa_percentual)}%${it._manual ? ' · valor acordado' : ''}</small>`}
          </label>
          <button type="button" class="icon-btn f-del" data-del="${i}" aria-label="Remover serviço" ${itens.length === 1 ? 'disabled' : ''}>${icon('trash')}</button>
        </div>`;
    }));
    desenhaDeslRepasse();
    recalcular();
  }
  boxItens.addEventListener('change', (e) => {
    const row = e.target.closest('[data-i]'); if (!row) return;
    const it = itens[Number(row.dataset.i)]; const k = e.target.dataset.k;
    if (k === 'servico_id') {
      it.servico_id = e.target.value;
      const s = servico(it.servico_id);
      if (s) { it.descricao = s.nome; it.valor_unitario = Number(s.preco) || 0; } else it.descricao = '';
      it.custo_unitario = null;   // serviço trocado: vale o custo atual da ficha
      it._manual = false; atualizaRepasse(it); desenhaItens(); ajustaFim();
      return;
    }
    if (k === 'profissional_id') {
      it.profissional_id = e.target.value;
      it.taxa_percentual = prof(it.profissional_id)?.taxa_percentual ?? cfg.taxa_padrao ?? 20;
      it._manual = false; atualizaRepasse(it); desenhaItens(); verificarConflitos();
      return;
    }
  });
  boxItens.addEventListener('input', (e) => {
    const row = e.target.closest('[data-i]'); if (!row) return;
    const it = itens[Number(row.dataset.i)]; const k = e.target.dataset.k;
    if (k === 'descricao') it.descricao = e.target.value;
    if (k === 'quantidade') { it.quantidade = Math.max(1, parseInt(e.target.value, 10) || 1); atualizaRepasse(it, row); ajustaFim(); }
    if (k === 'valor_unitario') { it.valor_unitario = num(e.target.value); atualizaRepasse(it, row); }
    if (k === 'valor_repasse') { it.valor_repasse = num(e.target.value); it._manual = true; }
    recalcular();
  });
  boxItens.addEventListener('click', (e) => {
    const b = e.target.closest('[data-del]'); if (!b) return;
    itens.splice(Number(b.dataset.del), 1); desenhaItens(); ajustaFim(); verificarConflitos();
  });
  function atualizaRepasse(it, row) {
    const p = prof(it.profissional_id);
    if (p?.papel === 'admin') { it.valor_repasse = 0; it.taxa_percentual = 0; return; }
    if (it._manual) return;
    it.valor_repasse = round2(it.quantidade * it.valor_unitario * (1 - Number(it.taxa_percentual) / 100));
    const inp = row && $('[data-k=valor_repasse]', row); if (inp) inp.value = it.valor_repasse;
  }
  $('#add-item', m.el).addEventListener('click', () => {
    const ultimo = itens[itens.length - 1];
    const it = novoItem(prof(ultimo?.profissional_id) || admin);
    atualizaRepasse(it); itens.push(it); desenhaItens(); ajustaFim();
  });
  itens.forEach((it) => { if (!it._manual) atualizaRepasse(it); });

  // ---------- Deslocamento (repasse) ----------
  function equipeParceiras() {
    return [...new Set(itens.map((i) => i.profissional_id))].map(prof).filter((p) => p && p.papel !== 'admin');
  }
  function desenhaDeslRepasse() {
    const box = $('#desl-repasse', m.el);
    const ps = equipeParceiras();
    if (!ps.length) { box.innerHTML = ''; return; }
    render(box, html`<p class="small"><strong>Repasse do deslocamento para:</strong></p>
      <div class="grid-form">${ps.map((p) => html`<label class="fld"><span>${p.nome} (R$)</span>
        <input type="number" min="0" step="0.01" inputmode="decimal" data-desl="${p.id}" value="${deslEquipe.get(p.id) ?? 0}"></label>`)}</div>`);
    $$('[data-desl]', box).forEach((inp) => inp.addEventListener('input', () => { deslEquipe.set(inp.dataset.desl, num(inp.value)); recalcular(); }));
  }
  $('#calc-desl', m.el).addEventListener('click', async (e) => {
    if (lat == null) { toast('Defina a localização do atendimento no mapa primeiro.', 'aviso'); return; }
    if (!(Number(cfg.valor_km) > 0)) { toast('Defina o valor por km em Configurações.', 'aviso'); return; }
    const b = e.currentTarget; carregando(b, true, 'Calculando…');
    try {
      const r = await rota([{ lat: cfg.base_lat, lng: cfg.base_lng }, { lat, lng }]);
      const ida = r.distancia / 1000;
      let v = round2(ida * 2 * Number(cfg.valor_km));
      v = Math.max(v, Number(cfg.deslocamento_minimo) || 0);
      f.valor_deslocamento.value = v.toFixed(2);
      $('#desl-info', m.el).textContent = `${km(r.distancia)} da base (ida) · ida e volta ${km(r.distancia * 2)} × ${brl(cfg.valor_km)}/km${v === Number(cfg.deslocamento_minimo) ? ' (valor mínimo)' : ''}`;
      const ps = equipeParceiras();
      if (ps.length === 1 && !(deslEquipe.get(ps[0].id) > 0)) { deslEquipe.set(ps[0].id, v); desenhaDeslRepasse(); }
      recalcular();
    } catch (ex) { toast(msgErro(ex), 'erro'); }
    carregando(b, false);
  });

  // ---------- Totais ----------
  function montarParcial() {
    const d = lerForm(f);
    return {
      valor_deslocamento: num(d.valor_deslocamento), desconto: num(d.desconto),
      itens: itens.map((i) => ({ ...i, valor_repasse: prof(i.profissional_id)?.papel === 'admin' ? 0 : i.valor_repasse })),
      equipe: equipeParceiras().map((p) => ({ profissional_id: p.id, repasse_deslocamento: deslEquipe.get(p.id) || 0 })),
    };
  }
  function recalcular() {
    const parcial = montarParcial();
    const t = totais(parcial);
    const mat = custosProntos ? materialAgendamento(parcial) : 0;
    // taxa da maquininha: usa a já registrada (ao editar, se a forma não mudou) ou a das configurações
    const formaAtual = f.forma_pagamento.value;
    const pagto = { forma_pagamento: formaAtual, taxa_cartao: formaAtual === ag?.forma_pagamento ? ag?.taxa_cartao : null, valor_recebido: num(f.valor_recebido.value), pagamento_status: f.pagamento_status.value };
    const tx = taxaCartao(pagto, t.total, { estimar: true });
    const lucroAt = t.liquido - mat - tx;
    render($('#resumo', m.el), html`
      <div class="res-l"><span>Serviços</span><span>${brl(t.servicos)}</span></div>
      <div class="res-l"><span>Deslocamento</span><span>${brl(t.deslocamento)}</span></div>
      ${t.desconto ? html`<div class="res-l"><span>Desconto</span><span>− ${brl(t.desconto)}</span></div>` : ''}
      <div class="res-l total"><span>Total da cliente</span><span>${brl(t.total)}</span></div>
      <div class="res-l"><span>Repasses às parceiras</span><span>− ${brl(t.repasses)}</span></div>
      ${custosProntos ? html`<div class="res-l"><span>Material (estimado)</span><span>− ${brl(mat)}</span></div>` : ''}
      ${tx ? html`<div class="res-l"><span>Taxa do cartão (${String(taxaPct(pagto)).replace('.', ',')}%)</span><span>− ${brl(tx)}</span></div>` : ''}
      <div class="res-l liq"><span>${custosProntos || tx ? 'Lucro do atendimento' : 'Fica com você'}</span><span>${brl(lucroAt)}</span></div>`);
  }
  f.valor_deslocamento.addEventListener('input', recalcular);
  f.desconto.addEventListener('input', recalcular);
  ['forma_pagamento', 'pagamento_status'].forEach((n) => f[n].addEventListener('change', recalcular));
  f.valor_recebido.addEventListener('input', recalcular);

  // ---------- Horários ----------
  function duracaoItens() {
    return itens.reduce((s, i) => s + (servico(i.servico_id)?.duracao_min || 60) * (i.quantidade || 1), 0);
  }
  function ajustaFim() {
    if (fimManual) return mostraDuracao();
    const ini2 = fromInputs(f.data.value, f.hora_ini.value);
    const fim2 = new Date(ini2.getTime() + duracaoItens() * 60000);
    f.hora_fim.value = toTimeInput(fim2);
    mostraDuracao();
  }
  function mostraDuracao() {
    const ini2 = fromInputs(f.data.value, f.hora_ini.value);
    let fim2 = fromInputs(f.data.value, f.hora_fim.value);
    if (fim2 <= ini2) fim2 = new Date(fim2.getTime() + 86400000);
    const min = Math.round((fim2 - ini2) / 60000);
    $('#duracao', m.el).textContent = `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`;
  }
  f.hora_ini.addEventListener('change', () => { ajustaFim(); verificarConflitos(); });
  f.data.addEventListener('change', () => { mostraDuracao(); verificarConflitos(); });
  f.hora_fim.addEventListener('change', () => { fimManual = true; mostraDuracao(); verificarConflitos(); });

  // ---------- Conflitos ----------
  const cacheDia = new Map();
  const verificarConflitos = debounce(async () => {
    const box = $('#conflitos', m.el);
    if (!f.data.value || !f.hora_ini.value) return;
    const ini2 = fromInputs(f.data.value, f.hora_ini.value);
    let fim2 = fromInputs(f.data.value, f.hora_fim.value);
    if (fim2 <= ini2) fim2 = new Date(fim2.getTime() + 86400000);
    try {
      if (!cacheDia.has(f.data.value)) cacheDia.set(f.data.value, await api.agendamentos(inicioDia(ini2), fimDia(fim2)));
      const meus = new Set(itens.map((i) => i.profissional_id));
      const conf = cacheDia.get(f.data.value).filter((a) => a.id !== ag?.id && !['cancelado', 'orcamento'].includes(a.status)
        && new Date(a.inicio) < fim2 && new Date(a.fim) > ini2
        && (a.itens || []).some((i) => meus.has(i.profissional_id)));
      render(box, conf.length ? html`<div class="alert alert-warn">${icon('clock')} <div><strong>Atenção: horário ocupado</strong>
        ${conf.map((a) => html`<div class="small">${horaBR(a.inicio)}–${horaBR(a.fim)} · ${a.cliente?.nome || ''} · ${[...new Set(a.itens.filter((i) => meus.has(i.profissional_id)).map((i) => profNome(i.profissional_id)))].join(', ')}</div>`)}</div></div>` : '');
    } catch { /* silencioso */ }
  }, 400);

  // ---------- Salvar ----------
  function payload() {
    const d = lerForm(f);
    if (!cliente) throw new Error('Escolha a cliente.');
    if (!d.data || !d.hora_ini || !d.hora_fim) throw new Error('Informe data e horários.');
    if (!itens.length) throw new Error('Adicione pelo menos um serviço.');
    for (const i of itens) {
      if (!i.profissional_id) throw new Error('Escolha a profissional de cada serviço.');
      if (!i.servico_id && !String(i.descricao || '').trim()) throw new Error('Descreva o serviço “Outro”.');
    }
    const ini2 = fromInputs(d.data, d.hora_ini);
    let fim2 = fromInputs(d.data, d.hora_fim);
    if (fim2 <= ini2) fim2 = new Date(fim2.getTime() + 86400000);
    const parcial = montarParcial();
    return {
      id: ag?.id || null,
      cliente_id: cliente.id,
      titulo: d.titulo,
      inicio: ini2.toISOString(),
      fim: fim2.toISOString(),
      local_tipo: d.local_tipo,
      endereco: d.endereco,
      lat, lng,
      valor_deslocamento: parcial.valor_deslocamento,
      desconto: parcial.desconto,
      status: d.status,
      pagamento_status: d.pagamento_status,
      valor_recebido: num(d.valor_recebido),
      forma_pagamento: d.forma_pagamento,
      obs_interna: d.obs_interna,
      obs_equipe: d.obs_equipe,
      itens: itens.map((i) => ({
        servico_id: i.servico_id || null,
        descricao: i.servico_id ? (servico(i.servico_id)?.nome || i.descricao) : i.descricao,
        profissional_id: i.profissional_id,
        quantidade: i.quantidade,
        valor_unitario: round2(i.valor_unitario),
        taxa_percentual: Number(i.taxa_percentual) || 0,
        valor_repasse: round2(i.valor_repasse),
      })),
      equipe: parcial.equipe,
    };
  }
  let salvoId = ag?.id || null;
  async function salvar(btn, fechar = true) {
    erro.textContent = '';
    let p;
    try { p = payload(); } catch (ex) { erro.textContent = ex.message; erro.scrollIntoView({ block: 'center', behavior: 'smooth' }); return null; }
    carregando(btn, true, 'Salvando…');
    try {
      salvoId = await api.salvarAgendamento(p);
      toast(p.status === 'orcamento' ? 'Orçamento salvo.' : 'Agendamento salvo.');
      opts.onSalvo && opts.onSalvo(salvoId);
      if (fechar) m.close();
      return salvoId;
    } catch (ex) { erro.textContent = msgErro(ex); return null; }
    finally { carregando(btn, false); }
  }
  $('#salvar', m.foot).addEventListener('click', (e) => salvar(e.currentTarget));
  $('#gerar-orc', m.foot).addEventListener('click', async (e) => {
    const id = await salvar(e.currentTarget, false);
    if (!id) return;
    const { gerarOrcamento } = await import('./orcamento-img.js');
    gerarOrcamento(await api.agendamento(id));
  });
  $('#excluir', m.foot)?.addEventListener('click', async () => {
    const pagos = (ag.equipe || []).filter((e) => e.repasse_pago);
    const recebido = Number(ag.valor_recebido) || 0;
    const avisos = [];
    if (recebido > 0 || ag.pagamento_status === 'pago') avisos.push(`o pagamento da cliente${recebido ? ` (${brl(recebido)})` : ''}`);
    if (pagos.length) avisos.push(`${pagos.length > 1 ? 'os repasses já pagos' : 'o repasse já pago'} à parceira${pagos.some((e) => e.comprovante_path) ? ', com o comprovante' : ''}`);
    const txt = avisos.length
      ? `Este atendimento tem ${avisos.join(' e ')}. Excluir apaga esses registros dos relatórios. Se ele só não aconteceu, prefira mudar o status para “Cancelado”. Excluir mesmo assim?`
      : 'Excluir este registro? Os repasses ligados a ele também serão apagados.';
    if (!(await confirmar(txt, { ok: 'Excluir', perigo: true }))) return;
    try { await api.excluirAgendamento(ag.id); toast('Excluído.'); opts.onSalvo && opts.onSalvo(null); m.close(); }
    catch (ex) { toast(msgErro(ex), 'erro'); }
  });

  desenhaItens();
  carregarCustosSeguro().then((c) => {
    if (!c) return;
    custosProntos = c.fichas.length > 0 || state.servicos.some((x) => Number(x.custo_extra) > 0);
    if (custosProntos && document.body.contains(m.el)) recalcular();
  });
  mostraDuracao();
  if (!ag) ajustaFim();
  verificarConflitos();
  if (!ag && cliente) escolherCliente(cliente);
  return m;
}

function proximaHora() {
  const d = new Date(); d.setMinutes(0, 0, 0); d.setHours(d.getHours() + 1); return d;
}

/** Modal com mapa para escolher/ajustar um ponto */
export function escolherNoMapa(lat, lng) {
  return new Promise((resolve) => {
    let pos = { lat, lng }; let ok = false; let mapa;
    const m = modal({
      titulo: 'Local do atendimento',
      largura: 'lg',
      conteudo: html`<p class="small muted">Arraste o marcador ou toque no mapa para ajustar o local exato.</p><div class="map-lg" id="mapa-escolha"></div>`,
      rodape: html`<button class="btn btn-ghost" id="cx">Cancelar</button><button class="btn btn-primary" id="okm">Usar este local</button>`,
      onClose: () => { mapa?.remove(); resolve(ok ? pos : null); },
    });
    setTimeout(() => {
      mapa = criarMapa($('#mapa-escolha', m.el), { lat, lng, zoom: 16 });
      const pin = marcador(lat, lng, { texto: '★', draggable: true }).addTo(mapa);
      pin.on('dragend', () => { pos = pin.getLatLng(); });
      mapa.on('click', (e) => { pos = e.latlng; pin.setLatLng(e.latlng); });
    }, 150);
    $('#cx', m.foot).addEventListener('click', () => m.close());
    $('#okm', m.foot).addEventListener('click', () => { ok = true; pos = { lat: pos.lat, lng: pos.lng }; m.close(); });
  });
}

/** Detalhe somente leitura (usado na agenda quando a admin quer só ver) */
export function resumoTexto(a) {
  const t = totais(a);
  const linhas = [
    `*${state.config?.nome_marca || 'Bru Polak'}* — ${a.status === 'orcamento' ? 'Orçamento' : 'Agendamento'}`,
    `Cliente: ${a.cliente?.nome || ''}`,
    a.titulo ? `Ocasião: ${a.titulo}` : null,
    `Data: ${dataLonga(a.inicio)}`,
    `Horário: ${horaBR(a.inicio)} às ${horaBR(a.fim)}`,
    `Local: ${LOCAL[a.local_tipo] || ''}${a.endereco ? ' — ' + a.endereco : ''}`,
    '',
    ...(a.itens || []).map((i) => `• ${i.quantidade > 1 ? i.quantidade + '× ' : ''}${i.descricao} (${profNome(i.profissional_id)}): ${brl(i.valor_unitario * i.quantidade)}`),
    t.deslocamento ? `• Deslocamento: ${brl(t.deslocamento)}` : null,
    t.desconto ? `• Desconto: − ${brl(t.desconto)}` : null,
    `*Total: ${brl(t.total)}*`,
  ];
  return linhas.filter((l) => l !== null).join('\n');
}
