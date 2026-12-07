// view-clientes.js — cadastro e histórico de clientes
import { api } from './api.js';
import { state, totais, profNome } from './state.js';
import {
  html, render, $, $$, icon, toast, msgErro, modal, confirmar, lerForm, carregando, debounce, vazio,
  telefoneBR, waLink, mascaraTelefone, aniversario, aniversarioLongo, diasNoMes, MESES, cap, dataBR, horaBR, brl, statusBadge, soDigitos,
} from './ui.js';
import { buscarCep, geocodificar, criarMapa, marcador, enderecoCliente, linkMaps } from './geo.js';

const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');

export default async function (el, params) {
  if (params[0]) return detalhe(el, params[0]);
  return lista(el);
}

// ---------------- Lista ----------------
async function lista(el) {
  let clientes = await api.clientes();
  let filtro = '';
  let soAniv = false;
  const mesAtual = new Date().getMonth() + 1;

  render(el, html`
    <div class="page-head">
      <div><h1>Clientes</h1><p class="muted" id="cli-count"></p></div>
      <button class="btn btn-primary" id="nova">${icon('plus')} Nova cliente</button>
    </div>
    <div class="toolbar">
      <label class="search">${icon('search')}<input type="search" id="busca" placeholder="Buscar por nome, telefone ou bairro" autocomplete="off"></label>
      <button class="chip" id="aniv">${icon('cake')} Aniversariantes do mês</button>
    </div>
    <div id="lista" class="cards-grid"></div>`);

  const desenha = () => {
    const f = filtro.toLowerCase();
    const fd = soDigitos(filtro);
    let l = clientes.filter((c) => !f
      || c.nome.toLowerCase().includes(f)
      || (fd.length >= 3 && soDigitos(c.telefone).includes(fd))
      || (c.bairro || '').toLowerCase().includes(f));
    if (soAniv) l = l.filter((c) => c.aniversario_mes === mesAtual).sort((a, b) => a.aniversario_dia - b.aniversario_dia);
    $('#cli-count').textContent = `${clientes.length} cadastrada${clientes.length === 1 ? '' : 's'}`;
    if (!l.length) {
      render($('#lista'), vazio(clientes.length ? 'Nenhuma cliente encontrada.' : 'Nenhuma cliente cadastrada ainda.'));
      return;
    }
    render($('#lista'), l.map((c) => {
      const anivMes = c.aniversario_mes === mesAtual;
      return html`
        <a class="card card-link cli-card" href="#/clientes/${c.id}">
          <div class="cli-top">
            <span class="avatar soft">${c.nome.charAt(0).toUpperCase()}</span>
            <div class="grow"><strong>${c.nome}</strong>
              <small class="muted">${telefoneBR(c.telefone) || 'sem telefone'}</small></div>
            ${anivMes ? html`<span class="badge st-aniv" title="Aniversário">${icon('cake')} ${aniversario(c)}</span>` : ''}
          </div>
          <small class="muted">${icon('pin')} ${[c.bairro, c.cidade].filter(Boolean).join(' · ') || 'Endereço não informado'}</small>
        </a>`;
    }));
  };
  desenha();
  $('#busca').addEventListener('input', debounce((e) => { filtro = e.target.value.trim(); desenha(); }, 150));
  $('#aniv').addEventListener('click', (e) => { soAniv = !soAniv; e.currentTarget.classList.toggle('on', soAniv); desenha(); });
  $('#nova').addEventListener('click', async () => {
    const c = await abrirCliente();
    if (c) location.hash = `#/clientes/${c.id}`;
  });
}

// ---------------- Detalhe ----------------
async function detalhe(el, id) {
  const [c, hist] = await Promise.all([api.cliente(id), api.historicoCliente(id)]);
  const validos = hist.filter((a) => !['cancelado', 'orcamento'].includes(a.status));
  const gasto = validos.reduce((s, a) => s + totais(a).total, 0);
  const ultimo = validos.find((a) => new Date(a.inicio) <= new Date());
  const tel = telefoneBR(c.telefone);
  const wa = waLink(c.telefone, `Olá, ${c.nome.split(' ')[0]}! Tudo bem?`);

  render(el, html`
    <a class="back" href="#/clientes">${icon('arrowLeft')} Clientes</a>
    <div class="page-head">
      <div><h1>${c.nome}</h1>
        <p class="muted">${tel || 'Sem telefone'}${c.instagram ? html` · ${c.instagram}` : ''}</p></div>
      <div class="actions">
        ${wa ? html`<a class="btn btn-ghost" href="${wa}" target="_blank" rel="noopener">${icon('whatsapp')} WhatsApp</a>` : ''}
        <button class="btn btn-ghost" id="editar">${icon('edit')} Editar</button>
        <button class="btn btn-primary" id="agendar">${icon('plus')} Agendar</button>
      </div>
    </div>
    <div class="stats">
      <div class="stat"><small>Atendimentos</small><strong>${validos.length}</strong></div>
      <div class="stat"><small>Total gasto</small><strong>${brl(gasto)}</strong></div>
      <div class="stat"><small>Ticket médio</small><strong>${brl(validos.length ? gasto / validos.length : 0)}</strong></div>
      <div class="stat"><small>Último atendimento</small><strong>${ultimo ? dataBR(ultimo.inicio) : '—'}</strong></div>
    </div>
    <div class="grid-2">
      <section class="card">
        <h3>Dados</h3>
        <dl class="dl">
          <dt>Aniversário</dt><dd>${aniversarioLongo(c) || '—'}</dd>
          <dt>E-mail</dt><dd>${c.email || '—'}</dd>
          <dt>Endereço</dt><dd>${enderecoCliente(c) || '—'}${c.cep ? html`<br><span class="muted">CEP ${c.cep}</span>` : ''}</dd>
          <dt>Referência</dt><dd>${c.referencia || '—'}</dd>
          <dt>Observações</dt><dd class="pre">${c.observacoes || '—'}</dd>
        </dl>
        ${Number.isFinite(c.lat) ? html`<div class="mini-map" id="mapa-cli"></div>
          <a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="${linkMaps(c.lat, c.lng)}">${icon('map')} Abrir no Google Maps</a>` : ''}
        <div class="danger-zone"><button class="btn btn-text danger" id="excluir">${icon('trash')} Excluir cliente</button></div>
      </section>
      <section class="card">
        <h3>Histórico</h3>
        ${hist.length ? html`<ul class="hist">${hist.map((a) => html`
          <li><button class="hist-item" data-ag="${a.id}">
            <div><strong>${dataBR(a.inicio)}</strong> <span class="muted">${horaBR(a.inicio)}</span><br>
            <small class="muted">${(a.itens || []).map((i) => `${i.quantidade > 1 ? i.quantidade + '× ' : ''}${i.descricao} (${profNome(i.profissional_id)})`).join(', ') || a.titulo || ''}</small></div>
            <div class="right">${statusBadge(a.status)}<br><strong>${brl(totais(a).total)}</strong></div>
          </button></li>`)}</ul>` : vazio('Nenhum atendimento ainda.')}
      </section>
    </div>`);

  let mapa = null;
  if (Number.isFinite(c.lat)) {
    mapa = criarMapa($('#mapa-cli'), { lat: c.lat, lng: c.lng, zoom: 15 });
    marcador(c.lat, c.lng, { texto: c.nome.charAt(0) }).addTo(mapa);
  }
  const recarregar = () => detalhe(el, id);
  $('#editar').addEventListener('click', async () => { if (await abrirCliente(c)) { mapa?.remove(); recarregar(); } });
  $('#agendar').addEventListener('click', async () => {
    const { abrirAgendamento } = await import('./agendamento-form.js');
    abrirAgendamento({ clienteId: c.id, onSalvo: () => { mapa?.remove(); recarregar(); } });
  });
  $$('[data-ag]', el).forEach((b) => b.addEventListener('click', async () => {
    const { abrirAgendamento } = await import('./agendamento-form.js');
    abrirAgendamento({ id: b.dataset.ag, onSalvo: () => { mapa?.remove(); recarregar(); } });
  }));
  $('#excluir').addEventListener('click', async () => {
    if (!(await confirmar(`Excluir ${c.nome}? Esta ação não pode ser desfeita.`, { ok: 'Excluir', perigo: true }))) return;
    try { await api.excluirCliente(c.id); toast('Cliente excluída.'); location.hash = '#/clientes'; }
    catch (e) { toast(msgErro(e), 'erro', 5000); }
  });
  return () => mapa?.remove();
}

// ---------------- Formulário ----------------
export function abrirCliente(cli = null) {
  return new Promise((resolve) => {
    const c = cli || {};
    let salvo = null;
    let lat = Number.isFinite(c.lat) ? c.lat : null;
    let lng = Number.isFinite(c.lng) ? c.lng : null;
    let mapa = null;
    let pin = null;

    const m = modal({
      titulo: cli ? 'Editar cliente' : 'Nova cliente',
      largura: 'lg',
      conteudo: html`
        <form id="f-cli" class="form" novalidate>
          <div class="grid-form">
            <label class="fld span-2"><span>Nome completo *</span><input name="nome" required value="${c.nome || ''}" autocomplete="off"></label>
            <label class="fld"><span>Telefone / WhatsApp</span><input name="telefone" inputmode="tel" value="${telefoneBR(c.telefone) || ''}" placeholder="(41) 99999-9999"></label>
            <div class="fld"><span id="lbl-aniv">Aniversário</span>
              <div class="aniv-sel" role="group" aria-labelledby="lbl-aniv">
                <select name="aniversario_dia" aria-label="Dia do aniversário"><option value="">Dia</option>${Array.from({ length: 31 }, (_, i) => i + 1).map((d) => html`<option value="${d}" ${c.aniversario_dia === d ? 'selected' : ''}>${d}</option>`)}</select>
                <select name="aniversario_mes" aria-label="Mês do aniversário"><option value="">Mês</option>${MESES.map((nm, i) => html`<option value="${i + 1}" ${c.aniversario_mes === i + 1 ? 'selected' : ''}>${nm.charAt(0).toUpperCase() + nm.slice(1)}</option>`)}</select>
              </div></div>
            <label class="fld"><span>E-mail</span><input name="email" type="email" value="${c.email || ''}"></label>
            <label class="fld"><span>Instagram</span><input name="instagram" value="${c.instagram || ''}" placeholder="@cliente"></label>
          </div>
          <h4 class="sec">Endereço</h4>
          <div class="grid-form">
            <label class="fld"><span>CEP</span><input name="cep" inputmode="numeric" value="${c.cep || ''}" placeholder="00000-000" maxlength="9"></label>
            <label class="fld span-2"><span>Rua / Avenida</span><input name="logradouro" value="${c.logradouro || ''}"></label>
            <label class="fld"><span>Número</span><input name="numero" value="${c.numero || ''}"></label>
            <label class="fld"><span>Complemento</span><input name="complemento" value="${c.complemento || ''}" placeholder="Apto, bloco…"></label>
            <label class="fld"><span>Bairro</span><input name="bairro" value="${c.bairro || ''}"></label>
            <label class="fld"><span>Cidade</span><input name="cidade" value="${c.cidade || ''}"></label>
            <label class="fld"><span>UF</span><select name="uf"><option value=""></option>${UFS.map((u) => html`<option ${u === (c.uf || '') ? 'selected' : ''}>${u}</option>`)}</select></label>
            <label class="fld span-2"><span>Ponto de referência</span><input name="referencia" value="${c.referencia || ''}" placeholder="Portaria, cor do portão…"></label>
          </div>
          <div class="geo-line">
            <button type="button" class="btn btn-ghost btn-sm" id="localizar">${icon('pin')} Localizar no mapa</button>
            <span class="muted small" id="geo-status">${lat != null ? 'Localização definida — arraste o marcador para ajustar.' : 'Sem localização no mapa.'}</span>
          </div>
          <div class="mini-map ${lat != null ? '' : 'hide'}" id="cli-mapa"></div>
          <label class="fld"><span>Observações (alergias, preferências, tom de pele…)</span><textarea name="observacoes" rows="3">${c.observacoes || ''}</textarea></label>
          <p class="form-erro" role="alert"></p>
        </form>`,
      rodape: html`<button class="btn btn-ghost" data-close>Cancelar</button><button class="btn btn-primary" id="salvar-cli">Salvar</button>`,
      onClose: () => { mapa?.remove(); resolve(salvo); },
    });
    const f = $('#f-cli', m.el);
    $('[data-close]', m.foot).addEventListener('click', () => m.close());
    mascaraTelefone(f.telefone);

    const mostrarMapa = () => {
      const box = $('#cli-mapa', m.el);
      box.classList.remove('hide');
      if (!mapa) mapa = criarMapa(box, { lat, lng, zoom: 16 });
      else { mapa.setView([lat, lng], 16); mapa.invalidateSize(); }
      if (pin) pin.setLatLng([lat, lng]);
      else {
        pin = marcador(lat, lng, { texto: '★', draggable: true }).addTo(mapa);
        pin.on('dragend', () => { const p = pin.getLatLng(); lat = p.lat; lng = p.lng; $('#geo-status', m.el).textContent = 'Posição ajustada manualmente.'; });
      }
      mapa.off('click').on('click', (e) => { lat = e.latlng.lat; lng = e.latlng.lng; pin.setLatLng(e.latlng); });
    };
    if (lat != null) setTimeout(mostrarMapa, 200);

    f.cep.addEventListener('input', async () => {
      const d = soDigitos(f.cep.value).slice(0, 8);
      f.cep.value = d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
      if (d.length === 8) {
        try {
          const r = await buscarCep(d);
          if (r) {
            if (r.logradouro) f.logradouro.value = r.logradouro;
            if (r.bairro) f.bairro.value = r.bairro;
            f.cidade.value = r.cidade || f.cidade.value;
            f.uf.value = r.uf || f.uf.value;
            f.numero.focus();
          } else toast('CEP não encontrado.', 'aviso');
        } catch { /* sem internet */ }
      }
    });

    $('#localizar', m.el).addEventListener('click', async (e) => {
      const b = e.currentTarget; carregando(b, true, 'Localizando…');
      try {
        const r = await geocodificar(lerForm(f));
        if (r) { lat = r.lat; lng = r.lng; $('#geo-status', m.el).textContent = 'Localizado! Confira e arraste o marcador se precisar.'; mostrarMapa(); }
        else {
          $('#geo-status', m.el).textContent = 'Endereço não encontrado. Toque no mapa para marcar o local.';
          if (lat == null) { lat = state.config?.base_lat ?? -25.4284; lng = state.config?.base_lng ?? -49.2733; }
          mostrarMapa();
        }
      } catch { toast('Serviço de mapas indisponível agora.', 'erro'); }
      carregando(b, false);
    });

    $('#salvar-cli', m.foot).addEventListener('click', async (e) => {
      const d = lerForm(f);
      const err = $('.form-erro', f);
      if (!d.nome) { err.textContent = 'Informe o nome da cliente.'; f.nome.focus(); return; }
      // aniversário: dia e mês juntos (sem ano)
      d.aniversario_dia = d.aniversario_dia ? Number(d.aniversario_dia) : null;
      d.aniversario_mes = d.aniversario_mes ? Number(d.aniversario_mes) : null;
      if (!d.aniversario_dia !== !d.aniversario_mes) { err.textContent = 'Informe o dia e o mês do aniversário (ou deixe os dois em branco).'; (d.aniversario_dia ? f.aniversario_mes : f.aniversario_dia).focus(); return; }
      if (d.aniversario_dia > diasNoMes(d.aniversario_mes)) { err.textContent = `${cap(MESES[d.aniversario_mes - 1])} não tem dia ${d.aniversario_dia}.`; f.aniversario_dia.focus(); return; }
      // data de nascimento antiga (com ano): continua guardada se bate com o aniversário; se mudou, deixa de valer
      if (c.data_nascimento) {
        const [, mm, dd] = c.data_nascimento.split('-').map(Number);
        if (mm !== d.aniversario_mes || dd !== d.aniversario_dia) d.data_nascimento = null;
      }
      d.telefone = soDigitos(d.telefone) || null;
      d.lat = lat; d.lng = lng;
      if (cli?.id) d.id = cli.id;
      const b = e.currentTarget; carregando(b, true, 'Salvando…');
      try {
        // localiza automaticamente se tem endereço e ainda não tem ponto no mapa
        if (d.lat == null && d.logradouro && d.cidade) {
          try { const r = await geocodificar(d); if (r) { d.lat = r.lat; d.lng = r.lng; } } catch { /* segue sem */ }
        }
        salvo = await api.salvarCliente(d);
        toast('Cliente salva.');
        m.close();
      } catch (ex) { err.textContent = msgErro(ex); carregando(b, false); }
    });
  });
}
