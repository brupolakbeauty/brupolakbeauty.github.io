// view-conta.js — dados de acesso e troca de senha (todas as profissionais)
import { api } from './api.js';
import { state } from './state.js';
import { html, render, $, icon, toast, msgErro, lerForm, carregando, listaRegras, senhaForte } from './ui.js';
import { APP_VERSAO } from './config.js';
import { passosInstalacao, instalado, podeInstalarDireto, instalarAgora } from './instalar.js';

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
          <li>Para usar como aplicativo, veja <strong>Usar como aplicativo</strong> nesta página.</li>
        </ul>
        <p class="small muted">Versão ${APP_VERSAO}</p>
      </section>
      <section class="card">
        <h3>${icon('download')} Usar como aplicativo</h3>
        ${instalado()
          ? html`<p class="ok-txt">✓ Você está usando o app instalado.</p><p class="small muted">Para remover, segure o ícone Bru Polak na tela de início e escolha Remover.</p>`
          : html`<p class="small muted">Instale o sistema no celular ou no computador: ele ganha um ícone próprio, abre em tela cheia e entra direto, sem precisar abrir o navegador.</p>
            ${podeInstalarDireto() ? html`<button class="btn btn-primary" id="instalar-ja">${icon('download')} Instalar agora</button>` : passosInstalacao()}`}
      </section>
    </div>`);
  $('#instalar-ja', el)?.addEventListener('click', async () => { if (await instalarAgora()) toast('App instalado!'); });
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
