// view-equipe.js — cadastro de profissionais parceiras e acessos
import { api } from './api.js';
import { state, recarregarProfs } from './state.js';
import {
  html, render, $, $$, icon, toast, msgErro, modal, confirmar, lerForm, carregando, vazio,
  telefoneBR, mascaraTelefone, soDigitos, waLink, copiar, pct, dataBR,
} from './ui.js';

const CORES = ['#8C6E63', '#B08D7E', '#C9A28F', '#9C7A8E', '#7E8C7A', '#6F7F94', '#B07A6E', '#A3875A', '#7B6A9C', '#5E8C8A'];

function statusAcesso(p) {
  if (!p.ativo) return { txt: 'Inativa', cls: 'st-cancelado' };
  if (p.user_id) return { txt: 'Acesso ativo', cls: 'st-confirmado' };
  if (p.convite_expira_em && new Date(p.convite_expira_em) > new Date()) return { txt: 'Convite pendente', cls: 'st-orcamento' };
  return { txt: 'Sem acesso', cls: 'st-agendado' };
}

let filtro = 'ativas';   // mantém o filtro escolhido enquanto o app está aberto

export default async function equipe(el) {
  await recarregarProfs();
  const todas = state.profs;
  const nAt = todas.filter((p) => p.ativo).length;
  const nIn = todas.length - nAt;
  if (filtro === 'inativas' && !nIn) filtro = 'ativas';
  const lista = todas.filter((p) => (filtro === 'todas' ? true : filtro === 'inativas' ? !p.ativo : p.ativo));
  render(el, html`
    <div class="page-head">
      <div><h1>Parceiras</h1><p class="muted">Profissionais, taxa de cada uma e acessos ao sistema.</p></div>
      <button class="btn btn-primary" id="nova">${icon('plus')} Nova parceira</button>
    </div>
    <div class="tabs tabs-inline" role="tablist" aria-label="Filtrar parceiras">
      <button role="tab" class="tab ${filtro === 'ativas' ? 'on' : ''}" data-filtro="ativas">Ativas (${nAt})</button>
      <button role="tab" class="tab ${filtro === 'inativas' ? 'on' : ''}" data-filtro="inativas" ${nIn ? '' : 'disabled'}>Inativas (${nIn})</button>
      <button role="tab" class="tab ${filtro === 'todas' ? 'on' : ''}" data-filtro="todas">Todas</button>
    </div>
    ${filtro === 'inativas' ? html`<p class="small muted">Parceiras inativas não conseguem entrar no sistema, mas o histórico delas fica guardado. Ao reativar, a mesma senha volta a funcionar.</p>` : ''}
    ${!lista.length ? html`<div class="card">${vazio('Nenhuma parceira neste filtro.')}</div>` : ''}
    <div class="cards-grid">
      ${lista.map((p) => {
        const st = statusAcesso(p);
        return html`<div class="card prof-card ${p.ativo ? '' : 'faded'}">
          <div class="prof-head">
            <span class="avatar" style="background:${p.cor}">${p.nome.charAt(0).toUpperCase()}</span>
            <div class="prof-id"><strong>${p.nome}</strong>
              <small class="muted">${p.papel === 'admin' ? 'Administradora' : `Parceira · taxa ${pct(p.taxa_percentual)}`}</small>
              <span class="badge ${st.cls}">${st.txt}</span></div>
          </div>
          ${p.especialidades ? html`<small class="muted">${p.especialidades}</small>` : ''}
          <small class="muted prof-contato">${[telefoneBR(p.telefone), p.email].filter(Boolean).join(' · ')}</small>
          <div class="orc-card-actions">
            <button class="btn btn-ghost btn-sm" data-edit="${p.id}">${icon('edit')} Editar</button>
            ${p.papel !== 'admin' && p.ativo && !p.user_id ? html`<button class="btn btn-primary btn-sm" data-conv="${p.id}">${icon('key')} ${st.txt === 'Convite pendente' ? 'Novo convite' : 'Gerar convite'}</button>` : ''}
            ${p.papel !== 'admin' && p.user_id && p.ativo ? html`<button class="btn btn-ghost btn-sm" data-reset="${p.id}">${icon('refresh')} Resetar senha</button>` : ''}
            ${!p.ativo ? html`<button class="btn btn-primary btn-sm" data-reativar="${p.id}">${icon('check')} Reativar</button>` : ''}
          </div>
        </div>`;
      })}
    </div>
    <div class="card info-card mt">
      <h3>${icon('lock')} Como funciona o acesso</h3>
      <ol class="small">
        <li>Cadastre a parceira com o e-mail dela e toque em <strong>Gerar convite</strong>.</li>
        <li>Envie a mensagem pronta pelo WhatsApp: ela contém o link do sistema e um código de uso único (válido por 7 dias).</li>
        <li>Ela abre o sistema em <strong>Primeiro acesso</strong> e cria a própria senha forte. Ninguém além dela conhece a senha.</li>
        <li>Se ela esquecer a senha, use <strong>Resetar senha</strong>: o acesso antigo é apagado e um novo convite é gerado.</li>
      </ol>
      <p class="small muted">As parceiras só veem os próprios atendimentos e o valor que vão receber. O valor cobrado da cliente, descontos e sua taxa nunca aparecem para elas.</p>
    </div>`);

  const recarregar = () => equipe(el);
  $$('[data-filtro]', el).forEach((b) => b.addEventListener('click', () => { filtro = b.dataset.filtro; recarregar(); }));
  $$('[data-reativar]', el).forEach((b) => b.addEventListener('click', async () => {
    const p = lista.find((x) => x.id === b.dataset.reativar);
    carregando(b, true);
    try {
      await api.salvarProfissional({ id: p.id, ativo: true });
      toast(p.user_id ? `${p.nome} reativada: ela já pode entrar com a mesma senha.` : `${p.nome} reativada. Gere o convite para ela criar o acesso.`);
      filtro = 'ativas'; recarregar();
    } catch (ex) { toast(msgErro(ex), 'erro'); carregando(b, false); }
  }));
  $('#nova', el).addEventListener('click', async () => { if (await abrirProf()) recarregar(); });
  $$('[data-edit]', el).forEach((b) => b.addEventListener('click', async () => {
    if (await abrirProf(lista.find((p) => p.id === b.dataset.edit))) recarregar();
  }));
  $$('[data-conv]', el).forEach((b) => b.addEventListener('click', async () => {
    const p = lista.find((x) => x.id === b.dataset.conv);
    if (!p.email && !(await confirmar('Esta parceira está sem e-mail cadastrado. Sem e-mail, qualquer e-mail poderá ser usado com o código. Continuar mesmo assim?', { ok: 'Gerar assim mesmo' }))) return;
    carregando(b, true);
    try { const cod = await api.gerarConvite(p.id); mostrarConvite(p, cod); recarregar(); }
    catch (e) { toast(msgErro(e), 'erro'); carregando(b, false); }
  }));
  $$('[data-reset]', el).forEach((b) => b.addEventListener('click', async () => {
    const p = lista.find((x) => x.id === b.dataset.reset);
    if (!(await confirmar(`Resetar o acesso de ${p.nome}? A senha atual deixa de funcionar e um novo código de convite será gerado para ela criar outra senha. O histórico de atendimentos é mantido.`, { ok: 'Resetar acesso', perigo: true }))) return;
    try { const cod = await api.resetarAcesso(p.id); mostrarConvite(p, cod); recarregar(); }
    catch (e) { toast(msgErro(e), 'erro'); }
  }));
}

function mostrarConvite(p, codigo) {
  const link = location.origin + location.pathname;
  const msg = `Olá, ${p.nome.split(' ')[0]}! ✨\nSeu acesso ao sistema da ${state.config?.nome_marca || 'Bru Polak'} está pronto.\n\n1) Abra: ${link}\n2) Toque em "Primeiro acesso"\n3) Use o e-mail ${p.email || '(o seu e-mail)'} e o código: ${codigo}\n4) Crie sua senha (mínimo 10 caracteres, com maiúscula, minúscula, número e símbolo).\n\nO código vale por 7 dias e só pode ser usado uma vez.`;
  const wa = waLink(p.telefone, msg);
  const m = modal({
    titulo: 'Convite gerado',
    largura: 'md',
    conteudo: html`
      <p>Código de primeiro acesso de <strong>${p.nome}</strong>:</p>
      <div class="code-box">${codigo}</div>
      <p class="small muted">Por segurança, este código não fica visível depois. Se perder, gere um novo convite (o anterior deixa de valer).</p>
      <label class="fld"><span>Mensagem pronta</span><textarea rows="8" readonly>${msg}</textarea></label>`,
    rodape: html`<button class="btn btn-ghost" id="cp">${icon('copy')} Copiar mensagem</button>
      ${wa ? html`<a class="btn btn-primary" href="${wa}" target="_blank" rel="noopener">${icon('whatsapp')} Enviar no WhatsApp</a>` : ''}`,
  });
  $('#cp', m.foot).addEventListener('click', () => copiar(msg));
}

function abrirProf(p = null) {
  return new Promise((resolve) => {
    let ok = false;
    const ehAdmin = p?.papel === 'admin';
    const usadas = new Set(state.profs.map((x) => x.cor));
    const corIni = p?.cor || CORES.find((c) => !usadas.has(c)) || CORES[0];
    const m = modal({
      titulo: p ? `Editar ${ehAdmin ? 'administradora' : 'parceira'}` : 'Nova parceira',
      largura: 'md',
      conteudo: html`
        <form class="form" id="f-prof" novalidate>
          <div class="grid-form">
            <label class="fld span-2"><span>Nome *</span><input name="nome" required value="${p?.nome || ''}"></label>
            <label class="fld"><span>E-mail (login) ${ehAdmin ? '' : '*'}</span><input name="email" type="email" value="${p?.email || ''}" ${p?.user_id ? 'readonly' : ''}></label>
            <label class="fld"><span>Telefone / WhatsApp</span><input name="telefone" inputmode="tel" value="${telefoneBR(p?.telefone) || ''}"></label>
            <label class="fld span-2"><span>Especialidades</span><input name="especialidades" value="${p?.especialidades || ''}" placeholder="Ex.: Maquiagem, penteado"></label>
            ${ehAdmin ? '' : html`<label class="fld"><span>Taxa da Bruna por serviço (%)</span><input name="taxa_percentual" type="number" min="0" max="100" step="0.5" value="${p?.taxa_percentual ?? state.config?.taxa_padrao ?? 20}"></label>`}
            <label class="fld"><span>Chave Pix (para repasses)</span><input name="chave_pix" value="${p?.chave_pix || ''}"></label>
            <div class="fld span-2"><span>Cor na agenda</span><div class="swatches">${CORES.map((c) => html`<label class="sw"><input type="radio" name="cor" value="${c}" ${c === corIni ? 'checked' : ''}><i style="background:${c}"></i></label>`)}</div></div>
            <label class="fld span-2"><span>Observações</span><textarea name="observacoes" rows="2">${p?.observacoes || ''}</textarea></label>
            ${ehAdmin ? '' : html`<label class="check span-2"><input type="checkbox" name="ativo" ${p?.ativo === false ? '' : 'checked'}> Ativa (desmarque para bloquear o acesso)</label>`}
          </div>
          ${p?.user_id ? html`<p class="small muted">O e-mail não pode ser alterado depois que o acesso foi criado. Para trocar, use “Resetar senha”.</p>` : ''}
          <p class="form-erro"></p>
        </form>`,
      rodape: html`${p && !ehAdmin ? html`<button class="btn btn-text danger" id="del">${icon('trash')} Excluir</button>` : ''}<span class="grow"></span>
        <button class="btn btn-ghost" id="cx">Cancelar</button><button class="btn btn-primary" id="ok">Salvar</button>`,
      onClose: () => resolve(ok),
    });
    const f = $('#f-prof', m.el);
    mascaraTelefone(f.telefone);
    $('#cx', m.foot).addEventListener('click', () => m.close());
    $('#ok', m.foot).addEventListener('click', async (e) => {
      const d = lerForm(f);
      const err = $('.form-erro', f);
      if (!d.nome) { err.textContent = 'Informe o nome.'; return; }
      if (!ehAdmin && !d.email) { err.textContent = 'Informe o e-mail que ela usará para entrar.'; return; }
      if (d.email && !/^\S+@\S+\.\S+$/.test(d.email)) { err.textContent = 'E-mail inválido.'; return; }
      const dup = d.email && state.profs.find((x) => x.id !== p?.id && (x.email || '').toLowerCase() === d.email.toLowerCase());
      if (dup) {
        err.textContent = dup.ativo
          ? `Já existe uma profissional com este e-mail: ${dup.nome}.`
          : `Este e-mail é de ${dup.nome}, que está inativa. Em vez de cadastrar de novo, abra o filtro “Inativas” e toque em Reativar.`;
        return;
      }
      const dados = { ...d, email: d.email ? d.email.toLowerCase() : null, telefone: soDigitos(d.telefone) || null };
      if (ehAdmin) delete dados.ativo; else dados.taxa_percentual = Number(d.taxa_percentual) || 0;
      if (p?.user_id) delete dados.email;
      if (p) dados.id = p.id;
      carregando(e.currentTarget, true, 'Salvando…');
      try {
        await api.salvarProfissional(dados); ok = true;
        toast(p?.ativo && dados.ativo === false ? `${d.nome} desativada: o acesso dela foi bloqueado. Ela aparece no filtro “Inativas”.` : 'Salvo.', 'ok', 5000);
        m.close();
      }
      catch (ex) { err.textContent = msgErro(ex); carregando(e.currentTarget, false); }
    });
    $('#del', m.foot)?.addEventListener('click', async () => {
      if (!(await confirmar(`Excluir ${p.nome}? O cadastro${p.user_id ? ' e o login dela' : ''} serão apagados, e o e-mail fica livre para um novo cadastro. Se ela tiver atendimentos, a exclusão não é permitida. Nesse caso, desmarque “Ativa” para bloquear o acesso e manter o histórico.`, { ok: 'Excluir', perigo: true }))) return;
      try { await api.excluirProfissional(p.id); ok = true; toast(`${p.nome} excluída.`); m.close(); }
      catch (ex) {
        const fk = ex?.code === '23503' || /foreign key/i.test(ex?.message || '');
        toast(fk ? `${p.nome} tem atendimentos registrados e por isso não pode ser excluída. Para bloquear o acesso e manter o histórico, desmarque “Ativa”.` : msgErro(ex), 'erro', 7000);
      }
    });
  });
}
