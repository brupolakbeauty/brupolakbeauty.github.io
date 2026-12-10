// relatorio-inativas.js — clientes sem atendimento recente + envio de mensagens
import { api } from './api.js';
import { state, totais } from './state.js';
import {
  html, render, $, $$, icon, toast, msgErro, brl, dataBR, telefoneBR, waLink, vazio, resumoItens, csv, baixarArquivo,
  toDateInput, inicioDia, fimDia, debounce,
} from './ui.js';
import { preencher, gerenciarModelos, filaEnvio } from './mensagens.js';

const DIA = 86400000;
const distKm = (a, b) => {
  const R = 6371, r = (x) => (x * Math.PI) / 180;
  const dLa = r(b.lat - a.lat), dLo = r(b.lng - a.lng);
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const haQuanto = (d) => {
  if (!d) return '';
  const n = Math.floor((Date.now() - new Date(d).getTime()) / DIA);
  return n <= 0 ? 'hoje' : n === 1 ? 'ontem' : `há ${n} dias`;
};

export default async function inativas(el) {
  const filtros = { servico: '', dias: 60, nunca: false, agendadas: true, contato: true, raio: '' };
  try { Object.assign(filtros, JSON.parse(localStorage.getItem('filtros-inativas') || '{}')); } catch { /* */ }
  let modelos = [];
  let modeloId = '';
  let lista = [];
  const sel = new Set();

  render(el, html`<div class="loading-view"><span class="spinner"></span></div>`);
  const [clientes, hist, envios, mods] = await Promise.all([api.clientes(), api.historicoAtendimentos(), api.ultimosEnvios(), api.modelosMensagem()]);
  modelos = mods.filter((x) => x.ativo);
  modeloId = modelos[0]?.id || '';

  // ---- consolida o histórico por cliente
  const agora = new Date();
  const info = new Map(clientes.map((c) => [c.id, { c, n: 0, total: 0, ultimo: null, ultimoItens: [], porServico: new Map(), futuro: null }]));
  for (const a of hist) {
    const x = info.get(a.cliente_id); if (!x) continue;
    const t = new Date(a.inicio);
    if (t > agora) { if (!x.futuro || t < x.futuro) x.futuro = t; continue; }
    x.n++; x.total += totais(a).total;
    if (!x.ultimo || t > x.ultimo) { x.ultimo = t; x.ultimoItens = a.itens || []; }
    for (const i of a.itens || []) {
      const k = i.servico_id || `desc:${i.descricao}`;
      const p = x.porServico.get(k);
      if (!p || t > p.data) x.porServico.set(k, { data: t, descricao: i.descricao });
    }
  }

  render(el, html`
    <section class="card">
      <h3>${icon('users')} Clientes sem atendimento recente</h3>
      <p class="small muted">Encontre quem não volta há algum tempo e mande uma mensagem pelo WhatsApp com um modelo pronto.</p>
      <div class="grid-form g4 filtros-in">
        <label class="fld"><span>Serviço</span>
          <select id="f-serv"><option value="">Qualquer serviço</option>${state.servicos.map((s) => html`<option value="${s.id}" ${s.id === filtros.servico ? 'selected' : ''}>${s.nome}</option>`)}</select></label>
        <label class="fld"><span>Sem atendimento há mais de</span>
          <div class="in-dias"><input id="f-dias" type="number" min="1" max="3650" step="1" inputmode="numeric" value="${filtros.dias}"><span>dias</span></div></label>
        <div class="fld span-2"><span>Atalhos</span><div class="chips-dias">${[30, 45, 60, 90, 180].map((d) => html`<button class="chip ${Number(filtros.dias) === d ? 'on' : ''}" data-dias="${d}">${d} dias</button>`)}</div></div>
        <label class="fld"><span>Perto dos atendimentos de</span>
          <select id="f-raio"><option value="">Qualquer lugar</option>${[2, 3, 5, 10].map((k) => html`<option value="${k}" ${String(filtros.raio) === String(k) ? 'selected' : ''}>hoje, até ${k} km</option>`)}</select></label>
        <div class="fld span-3 checks-in">
          <label class="check"><input type="checkbox" id="f-nunca" ${filtros.nunca ? 'checked' : ''}> Incluir quem nunca fez${filtros.servico ? ' esse serviço' : ' atendimento'}</label>
          <label class="check"><input type="checkbox" id="f-agend" ${filtros.agendadas ? 'checked' : ''}> Ocultar quem já tem horário marcado</label>
          <label class="check"><input type="checkbox" id="f-cont" ${filtros.contato ? 'checked' : ''}> Ocultar quem recebeu mensagem nos últimos 7 dias</label>
        </div>
      </div>
    </section>
    <section class="card">
      <div class="sec-head">
        <h3 id="in-total"></h3>
        <div class="actions"><button class="btn btn-ghost btn-sm" id="in-csv">${icon('download')} Planilha</button></div>
      </div>
      <div class="envio-bar">
        <label class="fld"><span>Modelo de mensagem</span>
          <div class="envio-modelo"><select id="in-modelo">${modelos.map((x) => html`<option value="${x.id}">${x.nome}</option>`)}</select>
          <button class="btn btn-ghost btn-sm" id="in-modelos">${icon('edit')} Modelos</button></div></label>
        <div class="fld"><span>Prévia</span><div class="wa-bubble" id="in-prev"></div></div>
        <div class="envio-acoes">
          <label class="check"><input type="checkbox" id="in-todas"> Selecionar todas</label>
          <button class="btn btn-primary" id="in-enviar" disabled>${icon('whatsapp')} Enviar para selecionadas</button>
        </div>
      </div>
      <div id="in-lista"></div>
    </section>`);

  const salvarFiltros = () => { try { localStorage.setItem('filtros-inativas', JSON.stringify(filtros)); } catch { /* */ } };
  const modeloAtual = () => modelos.find((x) => x.id === modeloId);

  function contexto(x) {
    const serv = filtros.servico ? state.servicos.find((s) => s.id === filtros.servico)?.nome : (x.ultimoItens[0]?.descricao || '');
    return { nome: x.c.nome, servico: serv, dias: x.dias ?? null, bairro: x.c.bairro };
  }

  function calcular() {
    const lim = Math.max(1, parseInt(filtros.dias, 10) || 60);
    let pontos = [];
    if (filtros.raio) {
      const ini = inicioDia(agora), fim = fimDia(agora);
      pontos = hist.filter((a) => new Date(a.inicio) >= ini && new Date(a.inicio) <= fim && Number.isFinite(a.lat)).map((a) => ({ lat: a.lat, lng: a.lng }));
    }
    const out = [];
    for (const x of info.values()) {
      const ref = filtros.servico ? x.porServico.get(filtros.servico)?.data : x.ultimo;
      x.dias = ref ? Math.floor((agora - ref) / DIA) : null;
      x.ref = ref;
      if (ref ? x.dias <= lim : !filtros.nunca) continue;
      if (filtros.agendadas && x.futuro) continue;
      const env = envios.get(x.c.id);
      x.envio = env;
      if (filtros.contato && env && agora - new Date(env.enviado_em) < 7 * DIA) continue;
      if (filtros.raio) {
        if (!Number.isFinite(x.c.lat) || !pontos.length) continue;
        x.dist = Math.min(...pontos.map((p) => distKm(p, x.c)));
        if (x.dist > Number(filtros.raio)) continue;
      } else x.dist = null;
      out.push(x);
    }
    out.sort((a, b) => (b.dias ?? -1) - (a.dias ?? -1));
    return out;
  }

  function desenhar() {
    lista = calcular();
    for (const id of [...sel]) if (!lista.some((x) => x.c.id === id)) sel.delete(id);
    const serv = filtros.servico ? state.servicos.find((s) => s.id === filtros.servico)?.nome : null;
    $('#in-total', el).textContent = `${lista.length} cliente${lista.length === 1 ? '' : 's'} sem ${serv ? serv.toLowerCase() : 'atendimento'} há mais de ${filtros.dias} dias`;
    render($('#in-lista', el), lista.length ? html`
      <div class="table-wrap"><table class="tbl tbl-cards tbl-in">
        <thead><tr><th class="c"></th><th>Cliente</th><th>Último ${serv ? 'deste serviço' : 'atendimento'}</th><th class="r">Histórico</th><th>Último contato</th><th></th></tr></thead>
        <tbody>${lista.map((x) => {
          const wa = waLink(x.c.telefone);
          return html`<tr>
            <td class="c sel-td" data-label="Selecionar"><label class="sel-lbl"><input type="checkbox" class="big-check" data-sel="${x.c.id}" ${sel.has(x.c.id) ? 'checked' : ''} ${wa ? '' : 'disabled'} aria-label="Selecionar ${x.c.nome}"></label></td>
            <td data-label="Cliente"><span class="cell"><a href="#/clientes/${x.c.id}" class="in-nome">${x.c.nome}</a>
              <small class="muted">${telefoneBR(x.c.telefone) || 'sem telefone'}${x.c.bairro ? ` · ${x.c.bairro}` : ''}${x.dist != null ? ` · ${x.dist.toFixed(1).replace('.', ',')} km` : ''}</small></span></td>
            <td data-label="${serv ? 'Último deste serviço' : 'Último atendimento'}"><span class="cell">${x.ref
              ? html`<strong class="${x.dias > 2 * filtros.dias ? 'warn-txt' : ''}">há ${x.dias} dias</strong><small class="muted">${dataBR(x.ref)}${serv ? '' : ` · ${resumoItens(x.ultimoItens)}`}</small>`
              : html`<strong class="muted">nunca${serv ? ' fez' : ' atendida'}</strong><small class="muted">cadastrada em ${dataBR(x.c.created_at)}</small>`}</span></td>
            <td data-label="Histórico" class="r"><span class="cell"><span>${x.n} atend.</span><small class="muted">${brl(x.total)}</small></span></td>
            <td data-label="Último contato"><span class="cell">${x.envio ? html`<span>${haQuanto(x.envio.enviado_em)}</span><small class="muted">${x.envio.modelo_nome || 'mensagem'}</small>` : html`<span class="muted">—</span>`}</span></td>
            <td class="r" data-label="WhatsApp">${wa ? html`<button class="btn btn-ghost btn-xs" data-wa="${x.c.id}">${icon('whatsapp')} Enviar</button>` : ''}</td>
          </tr>`;
        })}</tbody></table></div>` : vazio('Nenhuma cliente nesse filtro. Experimente diminuir os dias ou trocar o serviço.'));
    $$('[data-sel]', el).forEach((c) => c.addEventListener('change', () => { if (c.checked) sel.add(c.dataset.sel); else sel.delete(c.dataset.sel); atualizarEnvio(); }));
    $$('[data-wa]', el).forEach((b) => b.addEventListener('click', () => enviar([b.dataset.wa])));
    $('#in-todas', el).checked = lista.length > 0 && lista.filter((x) => waLink(x.c.telefone)).every((x) => sel.has(x.c.id));
    atualizarEnvio();
  }

  function atualizarEnvio() {
    const b = $('#in-enviar', el);
    const mod = modeloAtual();
    b.disabled = !sel.size || !mod;
    render(b, html`${icon('whatsapp')} ${sel.size ? `Enviar para ${sel.size} selecionada${sel.size === 1 ? '' : 's'}` : 'Selecione clientes para enviar'}`);
    const exemplo = lista.find((x) => sel.has(x.c.id)) || lista[0];
    $('#in-prev', el).textContent = mod ? preencher(mod.texto, exemplo ? contexto(exemplo) : { nome: 'Mariana', servico: 'Lash lifting', dias: 62, bairro: 'Batel' }) : 'Cadastre um modelo em “Modelos”.';
  }

  function enviar(ids) {
    const mod = modeloAtual();
    if (!mod) { toast('Escolha um modelo de mensagem.', 'aviso'); return; }
    const itens = ids.map((id) => lista.find((x) => x.c.id === id)).filter((x) => x && waLink(x.c.telefone)).map((x) => ({ cliente: x.c, contexto: contexto(x) }));
    if (!itens.length) return;
    filaEnvio(itens, mod, {
      aoEnviar: (id, nome) => { envios.set(id, { cliente_id: id, modelo_nome: nome, enviado_em: new Date().toISOString() }); sel.delete(id); },
      aoFechar: () => desenhar(), // atualiza "último contato" e a seleção
    });
  }

  // ---- eventos dos filtros
  const aplicar = () => { salvarFiltros(); desenhar(); };
  $('#f-serv', el).addEventListener('change', (e) => {
    filtros.servico = e.target.value; aplicar();
    $('#f-nunca', el).parentElement.lastChild.textContent = ` Incluir quem nunca fez${filtros.servico ? ' esse serviço' : ' atendimento'}`;
  });
  $('#f-dias', el).addEventListener('input', debounce((e) => {
    const v = parseInt(e.target.value, 10); if (!(v > 0)) return;
    filtros.dias = v; $$('[data-dias]', el).forEach((c) => c.classList.toggle('on', Number(c.dataset.dias) === v)); aplicar();
  }, 350));
  $$('[data-dias]', el).forEach((c) => c.addEventListener('click', () => {
    filtros.dias = Number(c.dataset.dias); $('#f-dias', el).value = filtros.dias;
    $$('[data-dias]', el).forEach((x) => x.classList.toggle('on', x === c)); aplicar();
  }));
  $('#f-raio', el).addEventListener('change', (e) => { filtros.raio = e.target.value; aplicar(); });
  $('#f-nunca', el).addEventListener('change', (e) => { filtros.nunca = e.target.checked; aplicar(); });
  $('#f-agend', el).addEventListener('change', (e) => { filtros.agendadas = e.target.checked; aplicar(); });
  $('#f-cont', el).addEventListener('change', (e) => { filtros.contato = e.target.checked; aplicar(); });
  $('#in-modelo', el).addEventListener('change', (e) => { modeloId = e.target.value; atualizarEnvio(); });
  $('#in-todas', el).addEventListener('change', (e) => {
    lista.forEach((x) => { if (waLink(x.c.telefone)) { if (e.target.checked) sel.add(x.c.id); else sel.delete(x.c.id); } });
    desenhar();
  });
  $('#in-enviar', el).addEventListener('click', () => enviar([...sel]));
  $('#in-modelos', el).addEventListener('click', async () => {
    if (!(await gerenciarModelos())) return;
    try {
      modelos = (await api.modelosMensagem()).filter((x) => x.ativo);
      if (!modelos.some((x) => x.id === modeloId)) modeloId = modelos[0]?.id || '';
      render($('#in-modelo', el), html`${modelos.map((x) => html`<option value="${x.id}" ${x.id === modeloId ? 'selected' : ''}>${x.nome}</option>`)}`);
      atualizarEnvio();
    } catch (e) { toast(msgErro(e), 'erro'); }
  });
  $('#in-csv', el).addEventListener('click', () => {
    const linhas = [['Cliente', 'Telefone', 'Bairro', 'Último atendimento', 'Dias sem atendimento', 'Atendimentos', 'Total gasto (R$)', 'Último contato', 'Modelo']];
    lista.forEach((x) => linhas.push([x.c.nome, telefoneBR(x.c.telefone), x.c.bairro || '', x.ref ? dataBR(x.ref) : 'nunca', x.dias ?? '', x.n,
      x.total.toFixed(2).replace('.', ','), x.envio ? dataBR(x.envio.enviado_em) : '', x.envio?.modelo_nome || '']));
    baixarArquivo(`clientes-sem-atendimento-${toDateInput(new Date())}.csv`, csv(linhas), 'text/csv;charset=utf-8');
  });

  desenhar();
}
