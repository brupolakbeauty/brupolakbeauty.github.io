// app.js — inicialização, login, layout e navegação
import { api } from './api.js';
import { state, carregarBase } from './state.js';
import { html, render, $, $$, icon, toast, msgErro, listaRegras, senhaForte, carregando, lerForm, modal, cap } from './ui.js';

// Impede que o sistema seja exibido dentro de outro site (clickjacking)
if (window.top !== window.self) { document.documentElement.innerHTML = ''; throw new Error('frame'); }

const ROTAS_ADMIN = [
  { id: 'inicio', nome: 'Início', ico: 'home', mob: true },
  { id: 'agenda', nome: 'Agenda', ico: 'calendar', mob: true },
  { id: 'clientes', nome: 'Clientes', ico: 'users', mob: true },
  { id: 'orcamentos', nome: 'Orçamentos', ico: 'file' },
  { id: 'roteiro', nome: 'Roteiro', ico: 'route', mob: true },
  { id: 'equipe', nome: 'Parceiras', ico: 'sparkle' },
  { id: 'servicos', nome: 'Serviços', ico: 'brush' },
  { id: 'produtos', nome: 'Produtos e custos', ico: 'box' },
  { id: 'despesas', nome: 'Despesas', ico: 'receipt' },
  { id: 'repasses', nome: 'Repasses', ico: 'wallet' },
  { id: 'relatorios', nome: 'Relatórios', ico: 'chart' },
  { id: 'config', nome: 'Configurações', ico: 'settings' },
];
const ROTAS_PARCEIRA = [
  { id: 'inicio', nome: 'Início', ico: 'home', mob: true },
  { id: 'agenda', nome: 'Minha agenda', ico: 'calendar', mob: true },
  { id: 'roteiro', nome: 'Roteiro', ico: 'route', mob: true },
  { id: 'rendimentos', nome: 'Rendimentos', ico: 'wallet', mob: true },
  { id: 'conta', nome: 'Minha conta', ico: 'user', mob: true },
];
const VIEWS = {
  inicio: () => import('./view-inicio.js'),
  agenda: () => import('./view-agenda.js'),
  clientes: () => import('./view-clientes.js'),
  orcamentos: () => import('./view-orcamentos.js'),
  roteiro: () => import('./view-roteiro.js'),
  equipe: () => import('./view-equipe.js'),
  servicos: () => import('./view-servicos.js'),
  produtos: () => import('./view-produtos.js'),
  despesas: () => import('./view-despesas.js'),
  repasses: () => import('./view-repasses.js'),
  rendimentos: () => import('./view-rendimentos.js'),
  relatorios: () => import('./view-relatorios.js'),
  config: () => import('./view-config.js'),
  conta: () => import('./view-conta.js'),
};
const SO_ADMIN = new Set(['clientes', 'orcamentos', 'equipe', 'servicos', 'produtos', 'despesas', 'repasses', 'relatorios', 'config']);

const root = document.getElementById('app');
let limparView = null;

const marca = () => html`
  <div class="brand">
    <span class="brand-mark">BP</span>
    <span class="brand-txt"><strong>Bru Polak</strong><small>Maquiagem & Lash Design</small></span>
  </div>`;

// ---------------- Login ----------------
function telaLogin(aba = 'entrar') {
  render(root, html`
    <div class="auth">
      <section class="auth-art" aria-hidden="true">
        <div class="auth-art-inner">
          <span class="auth-mono">BP</span>
          <h1>Bru Polak</h1>
          <p class="auth-sub">Maquiagem &amp; Lash Design</p>
          <p class="auth-quote">Especialista em realçar a sua beleza ✨</p>
        </div>
      </section>
      <section class="auth-panel">
        <div class="auth-card">
          <div class="auth-mobile-brand">${marca()}</div>
          <div class="tabs" role="tablist">
            <button role="tab" class="tab ${aba === 'entrar' ? 'on' : ''}" data-aba="entrar">Entrar</button>
            <button role="tab" class="tab ${aba === 'primeiro' ? 'on' : ''}" data-aba="primeiro">Primeiro acesso</button>
          </div>
          <form id="f-entrar" class="${aba === 'entrar' ? '' : 'hide'}" autocomplete="on" novalidate>
            <label class="fld"><span>E-mail</span><input name="email" type="email" autocomplete="username" required inputmode="email"></label>
            <label class="fld"><span>Senha</span>
              <div class="pw"><input name="senha" type="password" autocomplete="current-password" required>
              <button type="button" class="pw-eye" aria-label="Mostrar senha">${icon('lock')}</button></div></label>
            <p class="form-erro" role="alert"></p>
            <button class="btn btn-primary btn-block" type="submit">Entrar</button>
            <p class="muted small center">Esqueceu a senha? Peça para a administradora resetar o seu acesso.</p>
          </form>
          <form id="f-primeiro" class="${aba === 'primeiro' ? '' : 'hide'}" autocomplete="off" novalidate>
            <p class="muted small">Use o código de convite que você recebeu da administradora para criar a sua senha.</p>
            <label class="fld"><span>E-mail</span><input name="email" type="email" autocomplete="username" required inputmode="email"></label>
            <label class="fld"><span>Código de convite</span><input name="codigo" required placeholder="XXXXX-XXXXX" autocapitalize="characters" maxlength="11" class="mono"></label>
            <label class="fld"><span>Crie uma senha</span>
              <div class="pw"><input name="senha" type="password" autocomplete="new-password" required>
              <button type="button" class="pw-eye" aria-label="Mostrar senha">${icon('lock')}</button></div></label>
            <div class="pw-box"></div>
            <label class="fld"><span>Repita a senha</span><input name="senha2" type="password" autocomplete="new-password" required></label>
            <p class="form-erro" role="alert"></p>
            <button class="btn btn-primary btn-block" type="submit">Criar acesso</button>
          </form>
        </div>
        <p class="auth-foot">Acesso restrito à equipe Bru Polak</p>
      </section>
    </div>`);

  $$('.tab', root).forEach((t) => t.addEventListener('click', () => telaLogin(t.dataset.aba)));
  sugerirInstalacao();
  $$('.pw-eye', root).forEach((b) => b.addEventListener('click', () => {
    const i = b.previousElementSibling; i.type = i.type === 'password' ? 'text' : 'password';
  }));

  const fE = $('#f-entrar');
  fE.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = lerForm(fE); const err = $('.form-erro', fE); err.textContent = '';
    if (!d.email || !d.senha) { err.textContent = 'Informe e-mail e senha.'; return; }
    const b = $('button[type=submit]', fE); carregando(b, true, 'Entrando…');
    try { await api.entrar(d.email, d.senha); await iniciarSessao(); }
    catch (ex) { err.textContent = msgErro(ex); carregando(b, false); }
  });

  const fP = $('#f-primeiro');
  const box = $('.pw-box', fP);
  const atualiza = () => render(box, listaRegras(fP.senha.value, fP.email.value));
  fP.senha.addEventListener('input', atualiza); fP.email.addEventListener('input', atualiza); atualiza();
  fP.codigo.addEventListener('input', () => {
    const v = fP.codigo.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
    fP.codigo.value = v.length > 5 ? `${v.slice(0, 5)}-${v.slice(5)}` : v;
  });
  fP.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = lerForm(fP); const err = $('.form-erro', fP); err.textContent = '';
    if (!/^\S+@\S+\.\S+$/.test(d.email)) { err.textContent = 'Informe um e-mail válido.'; return; }
    if (d.codigo.replace(/[^A-Z0-9]/gi, '').length !== 10) { err.textContent = 'O código de convite tem 10 caracteres.'; return; }
    if (!senhaForte(d.senha, d.email)) { err.textContent = 'A senha ainda não atende a todos os requisitos.'; return; }
    if (d.senha !== d.senha2) { err.textContent = 'As senhas não conferem.'; return; }
    const b = $('button[type=submit]', fP); carregando(b, true, 'Criando acesso…');
    try {
      const r = await api.primeiroAcesso(d.email.toLowerCase(), d.codigo, d.senha);
      if (r.pendenteConfirmacao) {
        render(fP, html`<div class="center"><h3>Quase lá! ✨</h3>
          <p>Enviamos um link de confirmação para <strong>${d.email}</strong>. Abra o e-mail, toque no link e depois volte aqui para entrar com a sua senha.</p>
          <button type="button" class="btn btn-primary btn-block" id="ir-entrar">Ir para Entrar</button></div>`);
        $('#ir-entrar').addEventListener('click', () => telaLogin('entrar'));
        return;
      }
      toast('Acesso criado. Bem-vinda!'); await iniciarSessao();
    }
    catch (ex) { err.textContent = msgErro(ex); carregando(b, false); }
  });
}

// ---------------- Sessão ----------------
async function iniciarSessao() {
  state.sessao = await api.sessao();
  if (!state.sessao) return telaLogin();
  try {
    state.perfil = await api.meuPerfil();
  } catch (e) { state.perfil = null; }
  if (!state.perfil) {
    const sit = await api.situacaoAcesso().catch(() => null);
    const MSG = {
      inativo: ['Acesso desativado', 'Seu acesso foi desativado pela administradora. Se for um engano, fale com ela: ao reativar, a mesma senha volta a funcionar.'],
      sem_cadastro: ['Cadastro não encontrado', 'Este login não está mais ligado a nenhuma profissional (o cadastro pode ter sido excluído). Peça à administradora para cadastrar você e gerar um novo convite.'],
    };
    const [tit, txt] = MSG[sit] || ['Acesso não liberado', 'Seu login não está vinculado a uma profissional ativa. Fale com a administradora.'];
    render(root, html`<div class="auth"><section class="auth-panel"><div class="auth-card center">
      ${marca()}<h2 class="mt">${tit}</h2>
      <p class="muted">${txt}</p>
      <button class="btn btn-primary" id="sair">Sair</button></div></section></div>`);
    $('#sair').addEventListener('click', async () => { await api.sair(); telaLogin(); });
    return;
  }
  state.admin = state.perfil.papel === 'admin';
  try { await carregarBase(); } catch (e) { toast(msgErro(e), 'erro'); }
  montarLayout();
  navegar();
}

function rotas() { return state.admin ? ROTAS_ADMIN : ROTAS_PARCEIRA; }

/** Convite discreto para instalar como app no celular (iPhone/Android) */
function sugerirInstalacao() {
  setTimeout(() => import('./instalar.js').then((m) => m.mostrarBannerInstalacao()).catch(() => {}), 1500);
}

function montarLayout() {
  const rs = rotas();
  const mob = rs.filter((r) => r.mob);
  const inicial = (state.perfil.nome || '?').trim().charAt(0).toUpperCase();
  render(root, html`
    <div class="shell">
      <aside class="sidebar">
        ${marca()}
        <nav class="side-nav">
          ${rs.map((r) => html`<a href="#/${r.id}" data-rota="${r.id}">${icon(r.ico)}<span>${r.nome}</span></a>`)}
          ${state.admin ? html`<a href="#/conta" data-rota="conta">${icon('user')}<span>Minha conta</span></a>` : ''}
        </nav>
        <div class="side-user">
          <span class="avatar" style="background:${state.perfil.cor}">${inicial}</span>
          <div><strong>${state.perfil.nome}</strong><small>${state.admin ? 'Administradora' : 'Parceira'}</small></div>
          <button class="icon-btn" id="btn-sair" title="Sair" aria-label="Sair">${icon('logout')}</button>
        </div>
      </aside>
      <div class="main-col">
        <header class="topbar">
          <span class="brand-mark sm">BP</span>
          <h1 id="titulo-pagina">Bru Polak</h1>
          <button class="icon-btn" id="btn-sair-m" aria-label="Sair">${icon('logout')}</button>
        </header>
        <main id="view" tabindex="-1"></main>
      </div>
      <nav class="bottom-nav">
        ${mob.map((r) => html`<a href="#/${r.id}" data-rota="${r.id}">${icon(r.ico)}<span>${cap(r.nome.replace('Minha ', ''))}</span></a>`)}
        ${state.admin ? html`<button id="btn-mais" data-rota="mais">${icon('menu')}<span>Mais</span></button>` : ''}
      </nav>
    </div>`);
  sugerirInstalacao();
  const sair = async () => { await api.sair(); state.sessao = null; location.hash = ''; telaLogin(); };
  $('#btn-sair').addEventListener('click', sair);
  $('#btn-sair-m').addEventListener('click', sair);
  $('#btn-mais')?.addEventListener('click', () => {
    const extras = [...rs.filter((r) => !r.mob), { id: 'conta', nome: 'Minha conta', ico: 'user' }];
    const m = modal({
      titulo: 'Menu',
      largura: 'sm',
      conteudo: html`<nav class="sheet-nav">${extras.map((r) => html`<a href="#/${r.id}">${icon(r.ico)}<span>${r.nome}</span></a>`)}</nav>`,
    });
    $$('a', m.body).forEach((a) => a.addEventListener('click', () => m.close()));
  });
}

async function navegar() {
  if (!state.perfil) return;
  const [rota, ...params] = (location.hash.replace(/^#\/?/, '') || 'inicio').split('/');
  let id = VIEWS[rota] ? rota : 'inicio';
  if (!state.admin && SO_ADMIN.has(id)) id = 'inicio';
  if (state.admin && id === 'rendimentos') id = 'repasses';
  $$('[data-rota]').forEach((a) => a.classList.toggle('on', a.dataset.rota === id || (a.dataset.rota === 'mais' && !rotas().find((r) => r.id === id)?.mob)));
  const info = [...rotas(), { id: 'conta', nome: 'Minha conta' }].find((r) => r.id === id);
  $('#titulo-pagina').textContent = info?.nome || 'Bru Polak';
  document.title = `${info?.nome || 'Início'} · Bru Polak`;
  if (typeof limparView === 'function') { try { limparView(); } catch { /* */ } }
  limparView = null;
  const el = $('#view');
  render(el, html`<div class="loading-view"><span class="spinner"></span></div>`);
  try {
    const mod = await VIEWS[id]();
    el.innerHTML = '';
    limparView = await mod.default(el, params.map(decodeURIComponent));
  } catch (e) {
    console.error(e);
    if (/JWT|session|token/i.test(String(e?.message))) { await api.sair(); return telaLogin(); }
    render(el, html`<div class="card"><h2>Não foi possível carregar</h2><p class="muted">${msgErro(e)}</p>
      <button class="btn btn-primary" id="tentar">Tentar novamente</button></div>`);
    $('#tentar').addEventListener('click', navegar);
  }
  el.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', navegar);

// ---------------- Início ----------------
async function boot() {
  if (!api.configurado()) {
    render(root, html`<div class="auth"><section class="auth-panel"><div class="auth-card">${marca()}
      <h2 class="mt">Sistema em configuração</h2><p class="muted">O banco de dados ainda não foi conectado.</p></div></section></div>`);
    return;
  }
  api.init();
  api.aoMudarSessao((ev) => {
    if (ev === 'SIGNED_OUT' && state.perfil) { state.perfil = null; telaLogin(); }
  });
  try { await iniciarSessao(); } catch (e) { console.error(e); telaLogin(); }
}

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === '127.0.0.1')) {
  const tinhaVersao = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
    // procura atualização ao voltar para o app e a cada 30 minutos
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
  }).catch(() => {});
  // Versão nova publicada: recarrega sozinho (ou avisa, se houver uma janela aberta para não perder o que foi digitado)
  let atualizando = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!tinhaVersao || atualizando) return;
    atualizando = true;
    if (!document.querySelector('.modal-wrap')) { location.reload(); return; }
    const b = document.createElement('div');
    b.className = 'update-bar';
    b.innerHTML = '<span>Nova versão do sistema disponível.</span> <button class="btn btn-primary btn-sm" type="button">Atualizar</button>';
    b.querySelector('button').addEventListener('click', () => location.reload());
    document.body.appendChild(b);
  });
}
boot();
