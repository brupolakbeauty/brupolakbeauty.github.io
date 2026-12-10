// ui.js — utilitários de interface (escape seguro, formatação, modais, avisos)

// ---------- HTML seguro ----------
export class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(String(s ?? ''));

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"'`]/g, (c) => ESC[c]);

function toHtml(v) {
  if (v == null || v === false || v === true) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(toHtml).join('');
  return esc(v);
}
/** Template que escapa tudo por padrão (proteção contra XSS). */
export function html(strings, ...vals) {
  let out = '';
  strings.forEach((s, i) => { out += s; if (i < vals.length) out += toHtml(vals[i]); });
  return new Raw(out);
}
export function render(el, content) { el.innerHTML = toHtml(content); return el; }
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// ---------- Formatação ----------
const fmtBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const brl = (n) => fmtBRL.format(Number(n) || 0);
export const num = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
export const pct = (n) => `${(Number(n) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

const fData = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const fHora = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const fLonga = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fCurta = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' });
const fMes = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });
const fMesCurto = new Intl.DateTimeFormat('pt-BR', { month: 'short', year: '2-digit' });

const D = (d) => (d instanceof Date ? d : new Date(d));
export const dataBR = (d) => (d ? fData.format(D(d)) : '');
export const horaBR = (d) => (d ? fHora.format(D(d)) : '');
export const dataLonga = (d) => (d ? cap(fLonga.format(D(d))) : '');
export const dataCurta = (d) => (d ? fCurta.format(D(d)).replace(/\./g, '') : '');
export const mesAno = (d) => cap(fMes.format(D(d)));
export const mesCurto = (d) => fMesCurto.format(D(d)).replace('.', '');
export const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

export const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
/** Aniversário da cliente (dia e mês, sem ano) → "10/05" */
export function aniversario(c) {
  if (!c?.aniversario_dia || !c?.aniversario_mes) return '';
  return `${String(c.aniversario_dia).padStart(2, '0')}/${String(c.aniversario_mes).padStart(2, '0')}`;
}
/** Aniversário por extenso → "10 de maio" */
export const aniversarioLongo = (c) => (c?.aniversario_dia && c?.aniversario_mes ? `${c.aniversario_dia} de ${MESES[c.aniversario_mes - 1]}` : '');
/** Maior dia possível no mês (fevereiro aceita 29) */
export const diasNoMes = (m) => (m === 2 ? 29 : [4, 6, 9, 11].includes(m) ? 30 : 31);
export function idade(dn) {
  if (!dn) return null;
  const [y, m, d] = dn.split('-').map(Number);
  const hoje = new Date();
  let i = hoje.getFullYear() - y;
  if (hoje.getMonth() + 1 < m || (hoje.getMonth() + 1 === m && hoje.getDate() < d)) i--;
  return i;
}

// datas locais <-> inputs
export const pad = (n) => String(n).padStart(2, '0');
export const toDateInput = (d) => { d = D(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const toTimeInput = (d) => { d = D(d); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const fromInputs = (dateStr, timeStr) => {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = (timeStr || '00:00').split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm, 0, 0);
};
export const inicioDia = (d) => { d = new Date(D(d)); d.setHours(0, 0, 0, 0); return d; };
export const fimDia = (d) => { d = new Date(D(d)); d.setHours(23, 59, 59, 999); return d; };
export const addDias = (d, n) => { d = new Date(D(d)); d.setDate(d.getDate() + n); return d; };
export const inicioMes = (d = new Date()) => new Date(D(d).getFullYear(), D(d).getMonth(), 1);
export const fimMes = (d = new Date()) => new Date(D(d).getFullYear(), D(d).getMonth() + 1, 0, 23, 59, 59, 999);

// telefone / whatsapp
export const soDigitos = (s) => String(s ?? '').replace(/\D/g, '');
export function telefoneBR(s) {
  let d = soDigitos(s);
  if (d.startsWith('55') && d.length > 11) d = d.slice(2);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return s || '';
}
export function waLink(tel, texto = '') {
  let d = soDigitos(tel);
  if (!d) return null;
  if (d.length <= 11) d = '55' + d;
  return `https://wa.me/${d}${texto ? `?text=${encodeURIComponent(texto)}` : ''}`;
}
export function mascaraTelefone(input) {
  input.addEventListener('input', () => {
    const d = soDigitos(input.value).slice(0, 11);
    let v = d;
    if (d.length > 2) v = `(${d.slice(0, 2)}) ${d.slice(2)}`;
    if (d.length > 7) v = `(${d.slice(0, 2)}) ${d.slice(2, d.length === 11 ? 7 : 6)}-${d.slice(d.length === 11 ? 7 : 6)}`;
    input.value = v;
  });
}

/** "2× Maquiagem, Brow lamination" (agrupa serviços repetidos) */
export function resumoItens(itens = []) {
  const m = new Map();
  itens.forEach((i) => m.set(i.descricao, (m.get(i.descricao) || 0) + (Number(i.quantidade) || 1)));
  return [...m].map(([d, q]) => (q > 1 ? `${q}× ${d}` : d)).join(', ');
}
/** Mistura uma cor com branco (fundo suave dos eventos) */
export function tint(hex, k = 0.8) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return '#F3EAE4';
  const n = parseInt(m[1], 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * k));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
}

export const STATUS = {
  orcamento: { nome: 'Orçamento', cls: 'st-orcamento' },
  agendado: { nome: 'Agendado', cls: 'st-agendado' },
  confirmado: { nome: 'Confirmado', cls: 'st-confirmado' },
  concluido: { nome: 'Concluído', cls: 'st-concluido' },
  cancelado: { nome: 'Cancelado', cls: 'st-cancelado' },
};
export const statusBadge = (s) => html`<span class="badge ${STATUS[s]?.cls || ''}">${STATUS[s]?.nome || s}</span>`;
export const LOCAL = { domicilio: 'A domicílio', estudio: 'No estúdio', outro: 'Outro local' };
export const PAGTO = { pendente: 'Pendente', sinal: 'Sinal pago', pago: 'Pago' };

// ---------- Ícones (SVG inline, traço) ----------
const P = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>',
  calendar: '<rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><circle cx="17" cy="9" r="2.6"/><path d="M16.5 14.6c2.4.2 4.2 1.9 4.9 4.6"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4.2 4.1-6.5 8-6.5s7 2.3 8 6.5"/>',
  map: '<path d="M9 4 3 6.5v13.5L9 17.5l6 2.5 6-2.5V4l-6 2.5z"/><path d="M9 4v13.5M15 6.5V20"/>',
  route: '<circle cx="6" cy="19" r="2.2"/><circle cx="18" cy="5" r="2.2"/><path d="M8.2 19H16a3.5 3.5 0 0 0 0-7H8a3.5 3.5 0 0 1 0-7h7.8"/>',
  sparkle: '<path d="M12 3c.6 4.2 1.8 5.4 6 6-4.2.6-5.4 1.8-6 6-.6-4.2-1.8-5.4-6-6 4.2-.6 5.4-1.8 6-6z"/><path d="M19 15c.3 1.8.8 2.3 2.5 2.5-1.7.3-2.2.8-2.5 2.5-.3-1.7-.8-2.2-2.5-2.5 1.7-.2 2.2-.7 2.5-2.5z"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 9.5h19M6 15h4"/>',
  receipt: '<path d="M6 3h12v18l-2-1.4-2 1.4-2-1.4-2 1.4-2-1.4L6 21z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  wallet: '<rect x="3" y="6" width="18" height="14" rx="2.5"/><path d="M3 10h18M16 15h2"/><path d="M6 6V5a2 2 0 0 1 2-2h9"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  phone: '<path d="M5 3h3.5l2 5-2.5 1.5a11 11 0 0 0 6.5 6.5L16 13.5l5 2V19a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z"/>',
  whatsapp: '<path d="M3.5 20.5 5 16a8.5 8.5 0 1 1 3.3 3.2z"/><path d="M9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.6-2-1-1 1a4.5 4.5 0 0 1-2.4-2.4l1-1-1-2z"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m10.8 12.2 8.7-8.7M16 7l2.5 2.5M14 9l2 2"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  cake: '<path d="M4 21h16v-7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2z"/><path d="M4 16c2 1.5 4 1.5 5.3 0 1.4 1.5 4 1.5 5.4 0 1.3 1.5 3.3 1.5 5.3 0M12 12V8M12 5.5c.8-.8.8-1.7 0-2.5-.8.8-.8 1.7 0 2.5z"/>',
  car: '<path d="M5 16V11l2-5h10l2 5v5M3 16h18v3h-3v-1H6v1H3z"/><circle cx="7.5" cy="13.5" r="1"/><circle cx="16.5" cy="13.5" r="1"/>',
  box: '<path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="m3.5 7.5 8.5 4.5 8.5-4.5M12 12v9"/>',
  brush: '<path d="M20 4 10.5 13.5M14 4l6 6"/><path d="M9.5 14.5c-2 0-3.5 1.5-3.5 3.5 0 1-1 2-2 2 1.5 1 3 1 4.5 1 2.5 0 4-1.5 4-4z"/>',
  backup: '<ellipse cx="12" cy="5.5" rx="8" ry="2.5"/><path d="M4 5.5v13c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5v-13M4 12c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.6-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5L20 16M20 20v-4h-4"/>',
  chevL: '<path d="m15 18-6-6 6-6"/>',
  chevR: '<path d="m9 18 6-6-6-6"/>',
  arrowLeft: '<path d="M15 5l-7 7 7 7"/>',
  waze: '<path d="M19.5 11.5a7.5 7.5 0 0 0-15 0c0 1.5-1 2.5-2 3 1 1.5 3 2 4.5 2 1 1.5 3 2.5 5.5 2.5 4.1 0 7-3.4 7-7.5z"/><circle cx="9.5" cy="10.5" r=".8"/><circle cx="14.5" cy="10.5" r=".8"/><path d="M9.5 13.5c1.2 1 3.8 1 5 0"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
};
export const icon = (name, cls = '') =>
  raw(`<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`);

// ---------- Avisos (toast) ----------
export function toast(msg, tipo = 'ok', ms = 3200) {
  let box = $('#toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.setAttribute('role', 'status'); document.body.appendChild(box); }
  const t = document.createElement('div');
  t.className = `toast toast-${tipo}`;
  t.textContent = msg;
  box.appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, ms);
}

// ---------- Modal ----------
let modalStack = [];
export function modal({ titulo, conteudo, rodape, largura = 'md', onClose } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  render(wrap, html`
    <div class="modal modal-${largura}" role="dialog" aria-modal="true" aria-label="${titulo || ''}">
      <header class="modal-head">
        <h2>${titulo || ''}</h2>
        <button type="button" class="icon-btn" data-close aria-label="Fechar">${icon('x')}</button>
      </header>
      <div class="modal-body"></div>
      <footer class="modal-foot"></footer>
    </div>`);
  const body = $('.modal-body', wrap);
  const foot = $('.modal-foot', wrap);
  if (conteudo instanceof Node) body.appendChild(conteudo); else render(body, conteudo);
  if (rodape) { if (rodape instanceof Node) foot.appendChild(rodape); else render(foot, rodape); } else foot.remove();
  document.body.appendChild(wrap);
  document.body.classList.add('no-scroll');
  requestAnimationFrame(() => wrap.classList.add('show'));
  let fechado = false;
  const close = (v) => {
    if (fechado) return; fechado = true;
    wrap.classList.remove('show');
    modalStack = modalStack.filter((m) => m !== api);
    setTimeout(() => { wrap.remove(); if (!modalStack.length) document.body.classList.remove('no-scroll'); }, 180);
    onClose && onClose(v);
  };
  wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close(); });
  $('[data-close]', wrap).addEventListener('click', () => close());
  const api = { el: wrap, body, foot, close };
  modalStack.push(api);
  setTimeout(() => { const f = $('input:not([type=hidden]):not([readonly]),select,textarea', body); if (f && window.innerWidth > 700) f.focus(); }, 50);
  return api;
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && modalStack.length) modalStack[modalStack.length - 1].close(); });

export function confirmar(mensagem, { titulo = 'Confirmar', ok = 'Confirmar', perigo = false } = {}) {
  return new Promise((resolve) => {
    let resp = false;
    const m = modal({
      titulo,
      largura: 'sm',
      conteudo: html`<p class="confirm-msg">${mensagem}</p>`,
      rodape: html`<button class="btn btn-ghost" data-r="0">Cancelar</button>
                   <button class="btn ${perigo ? 'btn-danger' : 'btn-primary'}" data-r="1">${ok}</button>`,
      onClose: () => resolve(resp),
    });
    $$('[data-r]', m.foot).forEach((b) => b.addEventListener('click', () => { resp = b.dataset.r === '1'; m.close(); }));
  });
}

// ---------- Formulários ----------
export function lerForm(form) {
  const o = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled) continue;
    if (el.type === 'checkbox') o[el.name] = el.checked;
    else if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; }
    else o[el.name] = el.value.trim();
  }
  return o;
}
export function carregando(btn, on = true, texto) {
  if (!btn) return;
  if (on) { btn.dataset.txt = btn.innerHTML; btn.disabled = true; btn.classList.add('loading'); if (texto) btn.textContent = texto; }
  else { btn.disabled = false; btn.classList.remove('loading'); if (btn.dataset.txt) btn.innerHTML = btn.dataset.txt; }
}
export const debounce = (fn, ms = 300) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

export function vazio(texto, acao = '') {
  return html`<div class="empty">${icon('sparkle', 'empty-ico')}<p>${texto}</p>${acao}</div>`;
}

/** Mensagens de erro amigáveis */
export function msgErro(e) {
  const m = String(e?.message || e?.error_description || e || '');
  const code = e?.code || '';
  if (/Invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos.';
  if (/Database error saving new user|convite_invalido/i.test(m)) return 'Código de convite inválido ou expirado, ou e-mail diferente do cadastrado pela administradora.';
  if (/already registered|already been registered|user_already_exists/i.test(m)) return 'Este e-mail já possui acesso. Use a opção "Entrar".';
  if (/weak|password should|Password is known/i.test(m)) return 'Senha fraca: use no mínimo 10 caracteres com letra maiúscula, minúscula, número e símbolo.';
  if (/Email not confirmed/i.test(m)) return 'Confirme seu e-mail: abra o link que enviamos para você e depois entre novamente.';
  if (/not authorized|email_address_not_authorized|sending confirmation/i.test(m)) return 'Não foi possível enviar o e-mail de confirmação para este endereço. Avise a administradora.';
  if (/rate limit|too many|security purposes/i.test(m)) return 'Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.';
  if (/precisa_existir_admin/.test(m)) return 'O sistema precisa ter pelo menos uma administradora ativa.';
  if (/nao_pode_resetar_proprio_acesso/.test(m)) return 'Você não pode resetar o seu próprio acesso. Use "Alterar senha".';
  if (/convite_nao_gerado/.test(m)) return 'Não foi possível gerar o convite (profissional inativa ou já com acesso).';
  if (/email_com_acesso/.test(m)) return 'O e-mail não pode ser trocado enquanto ela tem acesso. Use “Resetar senha” primeiro.';
  if (/profissionais_email_uk/.test(m)) return 'Já existe uma profissional com este e-mail (veja também as inativas).';
  if (/sem_permissao|sem_acesso|row-level security|permission denied|42501/.test(m + code)) return 'Você não tem permissão para esta ação.';
  if (code === '23503' || /foreign key/i.test(m)) return 'Não é possível excluir: existem agendamentos ligados a este cadastro.';
  if (code === '23505' || /duplicate key/i.test(m)) return 'Já existe um cadastro com esses dados (ex.: e-mail repetido).';
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Sem conexão com a internet. Verifique e tente novamente.';
  if (/JWT expired|session/i.test(m)) return 'Sua sessão expirou. Entre novamente.';
  return m || 'Ocorreu um erro inesperado.';
}

/** Regras de senha forte (as mesmas configuradas no servidor) */
const COMUNS = ['1234567890', 'senha12345', 'password12', 'qwertyuiop', 'brupolak', 'maquiagem', 'abcdefghij'];
export function regrasSenha(senha, email = '') {
  const s = senha || '';
  const local = (email.split('@')[0] || '').toLowerCase();
  return [
    { ok: s.length >= 10, txt: 'Mínimo de 10 caracteres' },
    { ok: /[a-z]/.test(s), txt: 'Uma letra minúscula' },
    { ok: /[A-Z]/.test(s), txt: 'Uma letra maiúscula' },
    { ok: /\d/.test(s), txt: 'Um número' },
    { ok: /[^A-Za-z0-9]/.test(s), txt: 'Um símbolo (ex.: ! @ # $ %)' },
    { ok: s.length > 0 && !COMUNS.some((c) => s.toLowerCase().includes(c)) && !(local.length >= 4 && s.toLowerCase().includes(local)), txt: 'Não usar senhas óbvias nem o seu e-mail' },
  ];
}
export const senhaForte = (s, email) => regrasSenha(s, email).every((r) => r.ok);
export function listaRegras(senha, email) {
  return html`<ul class="pw-rules">${regrasSenha(senha, email).map((r) => html`<li class="${r.ok ? 'ok' : ''}">${icon(r.ok ? 'check' : 'x')} ${r.txt}</li>`)}</ul>`;
}

export async function baixarArquivo(nome, conteudo, tipo = 'text/plain') {
  const blob = conteudo instanceof Blob ? conteudo : new Blob([conteudo], { type: tipo });
  // No iPhone/iPad (principalmente no app instalado) o download direto não funciona bem:
  // usa a folha de compartilhar, que permite salvar em Arquivos/Fotos ou enviar.
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios && navigator.canShare) {
    const arq = new File([blob], nome, { type: blob.type || tipo });
    if (navigator.canShare({ files: [arq] })) {
      try { await navigator.share({ files: [arq], title: nome }); return; }
      catch (e) { if (e?.name === 'AbortError') return; }
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
export function csv(linhas) {
  const q = (v) => {
    const s = String(v ?? '');
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + linhas.map((l) => l.map(q).join(';')).join('\n');
}
export async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); toast('Copiado!'); }
  catch { toast('Não foi possível copiar automaticamente.', 'erro'); }
}
