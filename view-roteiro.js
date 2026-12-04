// view-roteiro.js — roteiro do dia no mapa (rota de carro entre os atendimentos)
import { api } from './api.js';
import { state, profsDoAgendamento, profCor, profsAtivos } from './state.js';
import { html, render, $, icon, toast, horaBR, dataLonga, toDateInput, inicioDia, fimDia, addDias, telefoneBR, waLink, vazio, LOCAL, resumoItens } from './ui.js';
import { criarMapa, marcador, rota, km, minutos, linkMaps, linkWaze, linkRotaCompleta, geocodificarTexto } from './geo.js';

export default async function (el) {
  const cfg = state.config || {};
  const base = state.admin && Number.isFinite(cfg.base_lat) ? { lat: cfg.base_lat, lng: cfg.base_lng, endereco: cfg.endereco_base || 'Base' } : null;
  let dia = new Date();
  let profSel = state.admin ? (state.perfil.id) : null;
  let voltar = !!base;
  let mapa = null;
  let camada = null;
  let minhaPos = null;

  render(el, html`
    <div class="page-head"><div><h1>Roteiro do dia</h1><p class="muted">Ordem dos atendimentos, distâncias e tempo de deslocamento.</p></div></div>
    <div class="toolbar">
      <div class="day-nav">
        <button class="icon-btn" id="ant" aria-label="Dia anterior">${icon('arrowLeft')}</button>
        <input type="date" id="dia" value="${toDateInput(dia)}">
        <button class="icon-btn flip" id="prox" aria-label="Próximo dia">${icon('arrowLeft')}</button>
        <button class="btn btn-ghost btn-sm" id="hoje">Hoje</button>
      </div>
      ${state.admin ? html`<select id="prof" class="sel">
        ${profsAtivos().map((p) => html`<option value="${p.id}" ${p.id === profSel ? 'selected' : ''}>${p.nome}</option>`)}
        <option value="">Todas as profissionais</option></select>` : html`<button class="btn btn-ghost btn-sm" id="minha-pos">${icon('pin')} Partir da minha localização</button>`}
      ${base ? html`<label class="check"><input type="checkbox" id="voltar" checked> Voltar para a base</label>` : ''}
    </div>
    <div class="roteiro">
      <div class="card rot-lista" id="lista"></div>
      <div class="card rot-mapa"><div id="mapa" class="map-full"></div><div id="rot-resumo" class="rot-resumo"></div></div>
    </div>`);

  mapa = criarMapa($('#mapa', el), base || { lat: -25.4284, lng: -49.2733, zoom: 12 });

  async function carregar() {
    $('#dia', el).value = toDateInput(dia);
    render($('#lista', el), html`<div class="loading-view"><span class="spinner"></span></div>`);
    let ags;
    if (state.admin) {
      ags = (await api.agendamentos(inicioDia(dia), fimDia(dia)))
        .filter((a) => !['cancelado', 'orcamento'].includes(a.status))
        .filter((a) => !profSel || profsDoAgendamento(a).includes(profSel));
    } else {
      ags = (await api.minhaAgenda(inicioDia(dia), fimDia(dia))).filter((a) => a.status !== 'cancelado');
    }
    ags.sort((a, b) => new Date(a.inicio) - new Date(b.inicio));

    // localiza endereços sem coordenadas (temporário, só para o mapa)
    for (const a of ags) {
      if (!Number.isFinite(a.lat) && a.endereco && a.local_tipo !== 'estudio') {
        try { const r = await geocodificarTexto(a.endereco.split('—')[0]); if (r) { a.lat = r.lat; a.lng = r.lng; a._aprox = true; } } catch { /* */ }
      }
      if (a.local_tipo === 'estudio' && base) { a.lat = base.lat; a.lng = base.lng; }
    }
    const paradas = ags.filter((a) => Number.isFinite(a.lat));
    const origem = base || minhaPos;

    // mapa
    if (camada) camada.remove();
    camada = window.L.layerGroup().addTo(mapa);
    const pts = [];
    if (origem) { marcador(origem.lat, origem.lng, { tipo: 'base', cor: '#3A2E29' }).addTo(camada).bindPopup(base ? 'Base' : 'Você'); pts.push([origem.lat, origem.lng]); }
    paradas.forEach((a, i) => {
      const cor = state.admin ? profCor(profSel || profsDoAgendamento(a)[0]) : (state.perfil.cor || '#8C6E63');
      marcador(a.lat, a.lng, { texto: String(i + 1), cor }).addTo(camada)
        .bindPopup(`<strong>${i + 1}. ${horaBR(a.inicio)}</strong><br>${(a.cliente?.nome || '').replace(/[<>&"]/g, '')}`);
      pts.push([a.lat, a.lng]);
    });
    if (pts.length) mapa.fitBounds(pts, { padding: [40, 40], maxZoom: 15 });

    // rota
    let r = null;
    const seq = [...(origem ? [origem] : []), ...paradas, ...(origem && voltar && base ? [origem] : [])];
    if (seq.length >= 2) {
      try {
        r = await rota(seq);
        window.L.polyline(r.geometria, { color: '#8C6E63', weight: 5, opacity: 0.85 }).addTo(camada);
      } catch (e) { toast(e.message, 'aviso'); }
    }

    // lista
    const offset = origem ? 1 : 0;
    render($('#lista', el), ags.length ? html`
      <p class="muted small">${dataLonga(dia)}</p>
      ${origem ? html`<div class="stop stop-base">${icon('home')} <span>${base ? 'Saída da base' : 'Sua localização'}${base?.endereco ? html`<br><small class="muted">${base.endereco}</small>` : ''}</span></div>` : ''}
      ${ags.map((a) => {
        const idx = paradas.indexOf(a);
        const perna = r && idx >= 0 && idx + offset - 1 >= 0 ? r.pernas[idx + offset - 1] : null;
        const ant = idx > 0 ? paradas[idx - 1] : null;
        const folga = ant ? (new Date(a.inicio) - new Date(ant.fim)) / 1000 : null;
        const apertado = perna && folga != null && perna.duracao > folga;
        const wa = state.admin ? waLink(a.cliente?.telefone) : null;
        return html`
          ${perna ? html`<div class="leg ${apertado ? 'leg-warn' : ''}">${icon('car')} ${km(perna.distancia)} · ${minutos(perna.duracao)}
            ${apertado ? html`<strong> · tempo apertado (${folga > 0 ? minutos(folga) : 'sem intervalo'})</strong>` : ''}</div>` : ''}
          <div class="stop">
            <span class="stop-n" style="background:${state.admin ? profCor(profSel || profsDoAgendamento(a)[0]) : state.perfil.cor}">${idx >= 0 ? idx + 1 : '–'}</span>
            <div class="grow">
              <strong>${horaBR(a.inicio)}–${horaBR(a.fim)} · ${a.cliente?.nome}</strong>
              <small class="muted">${resumoItens(a.itens)}</small>
              <small>${a.local_tipo === 'estudio' ? LOCAL.estudio : (a.endereco || 'Endereço não informado')}${a._aprox ? ' (posição aproximada)' : ''}</small>
              <div class="stop-actions">
                ${a.local_tipo !== 'estudio' && (a.endereco || Number.isFinite(a.lat)) ? html`
                  <a class="btn btn-ghost btn-xs" href="${linkMaps(a.lat, a.lng, a.endereco)}" target="_blank" rel="noopener">${icon('map')} Maps</a>
                  <a class="btn btn-ghost btn-xs" href="${linkWaze(a.lat, a.lng, a.endereco)}" target="_blank" rel="noopener">${icon('waze')} Waze</a>` : ''}
                ${wa ? html`<a class="btn btn-ghost btn-xs" href="${wa}" target="_blank" rel="noopener">${icon('whatsapp')} ${telefoneBR(a.cliente.telefone)}</a>` : ''}
              </div>
            </div>
          </div>`;
      })}
      ${r && origem && voltar && base ? html`<div class="leg">${icon('car')} Volta: ${km(r.pernas[r.pernas.length - 1].distancia)} · ${minutos(r.pernas[r.pernas.length - 1].duracao)}</div>` : ''}
    ` : vazio('Nenhum atendimento neste dia.'));

    const linkCompleto = linkRotaCompleta(origem, paradas.filter((a) => a.local_tipo !== 'estudio' || !base), voltar && !!base);
    render($('#rot-resumo', el), r ? html`
      <div><small>Distância total</small><strong>${km(r.distancia)}</strong></div>
      <div><small>Tempo dirigindo</small><strong>${minutos(r.duracao)}</strong></div>
      ${linkCompleto ? html`<a class="btn btn-primary btn-sm" href="${linkCompleto}" target="_blank" rel="noopener">${icon('route')} Abrir rota no Google Maps</a>` : ''}`
      : (paradas.length ? html`${linkCompleto ? html`<a class="btn btn-primary btn-sm" href="${linkCompleto}" target="_blank" rel="noopener">${icon('route')} Abrir no Google Maps</a>` : ''}` : ''));
    setTimeout(() => mapa.invalidateSize(), 100);
  }

  $('#dia', el).addEventListener('change', (e) => { if (e.target.value) { const [y, m, d] = e.target.value.split('-').map(Number); dia = new Date(y, m - 1, d); carregar(); } });
  $('#ant', el).addEventListener('click', () => { dia = addDias(dia, -1); carregar(); });
  $('#prox', el).addEventListener('click', () => { dia = addDias(dia, 1); carregar(); });
  $('#hoje', el).addEventListener('click', () => { dia = new Date(); carregar(); });
  $('#prof', el)?.addEventListener('change', (e) => { profSel = e.target.value || null; carregar(); });
  $('#voltar', el)?.addEventListener('change', (e) => { voltar = e.target.checked; carregar(); });
  $('#minha-pos', el)?.addEventListener('click', () => {
    if (!navigator.geolocation) return toast('Localização indisponível neste aparelho.', 'aviso');
    navigator.geolocation.getCurrentPosition(
      (p) => { minhaPos = { lat: p.coords.latitude, lng: p.coords.longitude }; carregar(); },
      () => toast('Não foi possível obter sua localização.', 'aviso'), { enableHighAccuracy: true, timeout: 10000 });
  });

  await carregar();
  return () => mapa?.remove();
}
