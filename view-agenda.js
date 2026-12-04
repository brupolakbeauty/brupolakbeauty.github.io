// view-agenda.js — calendário compartilhado (admin vê tudo; parceira vê só os seus)
import { api } from './api.js';
import { state, profNome, profCor, profsDoAgendamento, totais } from './state.js';
import { html, render, $, $$, icon, modal, brl, horaBR, dataLonga, telefoneBR, waLink, statusBadge, LOCAL, toast, msgErro, resumoItens, tint } from './ui.js';
import { linkMaps, linkWaze } from './geo.js';

export default async function (el) {
  const mobile = window.matchMedia('(max-width: 760px)').matches;
  const ocultos = new Set();
  let verOrc = true;
  let verCanc = false;

  render(el, html`
    <div class="page-head">
      <div><h1>${state.admin ? 'Agenda' : 'Minha agenda'}</h1>
        <p class="muted">${state.admin ? 'Toque em um horário para agendar.' : 'Seus atendimentos e valores a receber.'}</p></div>
      ${state.admin ? html`<div class="actions">
        <button class="btn btn-ghost" id="novo-orc">${icon('file')} Orçamento</button>
        <button class="btn btn-primary" id="novo">${icon('plus')} Agendar</button></div>` : ''}
    </div>
    ${state.admin ? html`<div class="toolbar chips" id="filtros">
      ${state.profs.filter((p) => p.ativo).map((p) => html`<button class="chip on" data-prof="${p.id}"><i class="dot" style="background:${p.cor}"></i>${p.nome.split(' ')[0]}</button>`)}
      <span class="sep"></span>
      <button class="chip on" id="f-orc">Orçamentos</button>
      <button class="chip" id="f-canc">Cancelados</button>
    </div>` : ''}
    <div class="card cal-card"><div id="cal"></div></div>`);

  const FC = window.FullCalendar;
  const cal = new FC.Calendar($('#cal', el), {
    locale: 'pt-br',
    timeZone: 'local',
    initialView: mobile ? 'listWeek' : 'timeGridWeek',
    headerToolbar: mobile
      ? { left: 'prev,next', center: 'title', right: 'today' }
      : { left: 'prev,next today', center: 'title', right: 'dayGridMonth,timeGridWeek,timeGridDay,listWeek' },
    footerToolbar: mobile ? { center: 'dayGridMonth,timeGridDay,listWeek' } : false,
    buttonText: { today: 'Hoje', month: 'Mês', week: 'Semana', day: 'Dia', list: 'Lista' },
    slotMinTime: '06:00:00',
    slotMaxTime: '23:30:00',
    scrollTime: '08:00:00',
    allDaySlot: false,
    nowIndicator: true,
    height: 'auto',
    dayMaxEvents: 3,
    noEventsContent: 'Nenhum atendimento neste período',
    eventTimeFormat: { hour: '2-digit', minute: '2-digit' },
    selectable: state.admin && !mobile,
    selectMirror: true,
    events: async (info, ok, falha) => {
      try {
        if (state.admin) {
          const ags = await api.agendamentos(info.start, info.end);
          ok(ags.filter(filtroAdmin).map(eventoAdmin));
        } else {
          const ags = await api.minhaAgenda(info.start, info.end);
          ok(ags.filter((a) => verCanc || a.status !== 'cancelado').map(eventoParceira));
        }
      } catch (e) { toast(msgErro(e), 'erro'); falha(e); }
    },
    dateClick: (info) => {
      if (!state.admin) return;
      const d = new Date(info.date);
      if (info.allDay || info.view.type === 'dayGridMonth') d.setHours(9, 0, 0, 0);
      abrirNovo({ data: d });
    },
    select: (info) => {
      if (!state.admin || info.view.type === 'dayGridMonth') return;
      abrirNovo({ data: info.start });
      cal.unselect();
    },
    eventClick: (info) => {
      info.jsEvent.preventDefault();
      const a = info.event.extendedProps.ag;
      if (state.admin) abrirExistente(a.id);
      else detalheParceira(a);
    },
    eventContent: (arg) => {
      const a = arg.event.extendedProps.ag;
      const lista = arg.view.type.startsWith('list');
      const servicos = resumoItens(a.itens);
      const n = document.createElement('div');
      n.className = 'ev';
      render(n, html`
        ${!lista ? html`<span class="ev-time">${arg.timeText}</span>` : ''}
        <span class="ev-title">${a.cliente?.nome || 'Cliente'}${a.titulo ? html` · ${a.titulo}` : ''}</span>
        ${lista || arg.view.type !== 'dayGridMonth' ? html`<span class="ev-sub">${servicos}${state.admin ? '' : html` · ${brl(a.repasse_total)}`}</span>` : ''}
        ${a.status === 'orcamento' ? html`<span class="ev-tag">orçamento</span>` : ''}`);
      return { domNodes: [n] };
    },
  });
  cal.render();

  function filtroAdmin(a) {
    if (a.status === 'orcamento' && !verOrc) return false;
    if (a.status === 'cancelado' && !verCanc) return false;
    const ps = profsDoAgendamento(a);
    return !ps.length || ps.some((p) => !ocultos.has(p));
  }
  function eventoAdmin(a) {
    const ps = profsDoAgendamento(a);
    const cor = ps.length === 1 ? profCor(ps[0]) : (ps.length ? profCor(ps.find((p) => profNome(p) !== state.perfil.nome) || ps[0]) : '#8C6E63');
    return {
      id: a.id, start: a.inicio, end: a.fim, title: a.cliente?.nome || '',
      backgroundColor: tint(cor, 0.8), borderColor: cor, textColor: '#3A2E29',
      classNames: [`ev-${a.status}`], extendedProps: { ag: a },
    };
  }
  function eventoParceira(a) {
    const cor = state.perfil.cor || '#8C6E63';
    return { id: a.id, start: a.inicio, end: a.fim, title: a.cliente?.nome || '', backgroundColor: tint(cor, 0.8), borderColor: cor, textColor: '#3A2E29', classNames: [`ev-${a.status}`], extendedProps: { ag: a } };
  }

  async function abrirNovo(o = {}) {
    const { abrirAgendamento } = await import('./agendamento-form.js');
    abrirAgendamento({ ...o, onSalvo: () => cal.refetchEvents() });
  }
  async function abrirExistente(id) {
    const { abrirAgendamento } = await import('./agendamento-form.js');
    abrirAgendamento({ id, onSalvo: () => cal.refetchEvents() });
  }

  if (state.admin) {
    $('#novo', el).addEventListener('click', () => abrirNovo());
    $('#novo-orc', el).addEventListener('click', () => abrirNovo({ status: 'orcamento' }));
    $$('[data-prof]', el).forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.prof;
      if (ocultos.has(id)) ocultos.delete(id); else ocultos.add(id);
      b.classList.toggle('on', !ocultos.has(id));
      cal.refetchEvents();
    }));
    $('#f-orc', el).addEventListener('click', (e) => { verOrc = !verOrc; e.currentTarget.classList.toggle('on', verOrc); cal.refetchEvents(); });
    $('#f-canc', el).addEventListener('click', (e) => { verCanc = !verCanc; e.currentTarget.classList.toggle('on', verCanc); cal.refetchEvents(); });
  }

  return () => cal.destroy();
}

/** Detalhe do atendimento para a parceira (sem valores da cliente) */
export function detalheParceira(a) {
  const tel = telefoneBR(a.cliente?.telefone);
  const wa = waLink(a.cliente?.telefone);
  const domic = a.local_tipo !== 'estudio';
  modal({
    titulo: 'Atendimento',
    largura: 'md',
    conteudo: html`
      <div class="det">
        <div class="det-top">
          <div><h3>${a.cliente?.nome || ''}</h3>${a.titulo ? html`<p class="muted">${a.titulo}</p>` : ''}</div>
          ${statusBadge(a.status)}
        </div>
        <p class="det-line">${icon('calendar')} <span>${dataLonga(a.inicio)}</span></p>
        <p class="det-line">${icon('clock')} <span>${horaBR(a.inicio)} às ${horaBR(a.fim)}</span></p>
        <p class="det-line">${icon('pin')} <span>${LOCAL[a.local_tipo] || ''}${a.endereco ? html`<br><span class="muted">${a.endereco}</span>` : ''}</span></p>
        ${a.cliente?.referencia ? html`<p class="det-line small muted">Referência: ${a.cliente.referencia}</p>` : ''}
        <div class="det-actions">
          ${wa ? html`<a class="btn btn-ghost btn-sm" href="${wa}" target="_blank" rel="noopener">${icon('whatsapp')} WhatsApp</a>` : ''}
          ${tel ? html`<a class="btn btn-ghost btn-sm" href="tel:${a.cliente.telefone}">${icon('phone')} Ligar</a>` : ''}
          ${domic && (a.endereco || a.lat) ? html`
            <a class="btn btn-ghost btn-sm" href="${linkMaps(a.lat, a.lng, a.endereco)}" target="_blank" rel="noopener">${icon('map')} Maps</a>
            <a class="btn btn-ghost btn-sm" href="${linkWaze(a.lat, a.lng, a.endereco)}" target="_blank" rel="noopener">${icon('waze')} Waze</a>` : ''}
        </div>
        <h4 class="sec">Seus serviços</h4>
        <div class="rep-list">
          ${(a.itens || []).map((i) => html`<div class="res-l"><span>${i.quantidade > 1 ? `${i.quantidade}× ` : ''}${i.descricao}</span><span>${brl(i.valor_repasse)}</span></div>`)}
          ${Number(a.repasse_deslocamento) ? html`<div class="res-l"><span>Deslocamento</span><span>${brl(a.repasse_deslocamento)}</span></div>` : ''}
          <div class="res-l total"><span>Você recebe</span><span>${brl(a.repasse_total)}</span></div>
          <p class="small ${a.repasse_pago ? 'ok-txt' : 'muted'}">${a.repasse_pago ? `✓ Pago${a.repasse_pago_em ? ' em ' + a.repasse_pago_em.split('-').reverse().join('/') : ''}` : 'Pagamento pendente'}</p>
        </div>
        ${a.equipe?.length ? html`<p class="small"><strong>Equipe:</strong> ${a.equipe.join(', ')}</p>` : ''}
        ${a.obs_equipe ? html`<div class="alert"><strong>Observações</strong><p class="pre">${a.obs_equipe}</p></div>` : ''}
      </div>`,
  });
}
