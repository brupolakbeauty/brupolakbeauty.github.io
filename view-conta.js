// view-conta.js — dados de acesso e troca de senha (todas as profissionais)
import { api } from './api.js';
import { state } from './state.js';
import { html, render, $, icon, toast, msgErro, lerForm, carregando, listaRegras, senhaForte } from './ui.js';
import { APP_VERSAO } from './config.js';

export default async function (el) {
  const p = state.perfil;
  render(el, html`
    <div class="page-head"><div><h1>Minha conta</h1><p class="muted">${p.nome} · ${p.email || ''}</p></div></div>
    <div class="grid-2">
      <section class="card">
        <h3>${icon('lock')} Alterar senha</h3>
        <form id="f-pw" class="form" novalidate autocomplete="off">
          <label class="fld"><span>Nova senha</span><input name="senha" type="password" autocomplete="new-password"></label>
          <div id="regras"></div>
          <label class="fld"><span>Repita a nova senha</span><input name="senha2" type="password" autocomplete="new-password"></label>
          <p class="form-erro"></p>
          <button class="btn btn-primary" type="submit">Salvar nova senha</button>
        </form>
      </section>
      <section class="card">
        <h3>Dicas de segurança</h3>
        <ul class="small">
          <li>Não compartilhe sua senha — cada profissional tem o próprio acesso.</li>
          <li>Em aparelhos de outras pessoas, toque em <strong>Sair</strong> ao terminar.</li>
          <li>Esqueceu a senha? Peça à administradora para resetar o seu acesso.</li>
          <li>Para usar como app: no celular, abra o menu do navegador e escolha <strong>“Adicionar à tela inicial”</strong>.</li>
        </ul>
        <p class="small muted">Versão ${APP_VERSAO}</p>
      </section>
    </div>`);
  const f = $('#f-pw', el);
  const upd = () => render($('#regras', el), listaRegras(f.senha.value, p.email || ''));
  f.senha.addEventListener('input', upd); upd();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = lerForm(f); const err = $('.form-erro', f); err.textContent = '';
    if (!senhaForte(d.senha, p.email || '')) { err.textContent = 'A senha não atende aos requisitos.'; return; }
    if (d.senha !== d.senha2) { err.textContent = 'As senhas não conferem.'; return; }
    const b = $('button[type=submit]', f); carregando(b, true, 'Salvando…');
    try { await api.alterarSenha(d.senha); toast('Senha alterada.'); f.reset(); upd(); }
    catch (ex) { err.textContent = msgErro(ex); }
    carregando(b, false);
  });
}
