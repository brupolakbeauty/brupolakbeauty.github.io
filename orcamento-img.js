// orcamento-img.js — gera o orçamento como imagem com a identidade visual da marca
import { state, profNome, totais } from './state.js';
import { html, render, $, icon, toast, modal, brl, dataBR, dataLonga, horaBR, telefoneBR, waLink, baixarArquivo, copiar, addDias, LOCAL } from './ui.js';
import { resumoTexto } from './agendamento-form.js';

function montarHTML(a) {
  const cfg = state.config || {};
  const t = totais(a);
  const emissao = new Date();
  const validade = addDias(emissao, Number(cfg.validade_orcamento_dias) || 7);
  const equipe = [...new Set((a.itens || []).map((i) => profNome(i.profissional_id)))];
  const num = String(a.id || '').slice(0, 6).toUpperCase();
  const logo = cfg.logo_data_url && /^data:image\/(png|jpe?g|webp);base64,/.test(cfg.logo_data_url) ? cfg.logo_data_url : null;
  const ig = cfg.instagram || '';
  const wa = telefoneBR(cfg.whatsapp);
  const tituloDoc = a.status === 'orcamento' ? 'Orçamento' : 'Resumo do atendimento';
  const nomeMarca = cfg.nome_marca || 'Bru Polak';
  const iniciais = nomeMarca.split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase();

  return html`
  <div class="orc">
    <div class="orc-deco orc-deco-1"></div><div class="orc-deco orc-deco-2"></div>
    <header class="orc-head">
      ${logo ? html`<img class="orc-logo" src="${logo}" alt="">` : html`<div class="orc-mono">${iniciais}</div>`}
      <div class="orc-brand">${nomeMarca}</div>
      <div class="orc-sub">${cfg.subtitulo || 'Maquiagem & Lash Design'}</div>
    </header>
    <div class="orc-rule"><span>✦</span></div>
    <div class="orc-title-row">
      <h1 class="orc-title">${tituloDoc}</h1>
      <div class="orc-meta">
        <div>Nº ${num}</div>
        <div>Emitido em ${dataBR(emissao)}</div>
        ${a.status === 'orcamento' ? html`<div>Válido até ${dataBR(validade)}</div>` : ''}
      </div>
    </div>

    <section class="orc-info">
      <div class="orc-field orc-wide"><small>Cliente</small><strong>${a.cliente?.nome || ''}</strong></div>
      ${a.titulo ? html`<div class="orc-field orc-wide"><small>Ocasião</small><strong>${a.titulo}</strong></div>` : ''}
      <div class="orc-field"><small>Data</small><strong>${dataLonga(a.inicio)}</strong></div>
      <div class="orc-field"><small>Horário</small><strong>${horaBR(a.inicio)} às ${horaBR(a.fim)}</strong></div>
      <div class="orc-field orc-wide"><small>Local</small><strong>${LOCAL[a.local_tipo] || ''}</strong>
        ${a.local_tipo !== 'estudio' && a.endereco ? html`<span>${a.endereco}</span>` : ''}</div>
    </section>

    <section class="orc-itens">
      <div class="orc-th"><span>Serviço</span><span>Valor</span></div>
      ${(a.itens || []).map((i) => html`
        <div class="orc-item">
          <div class="orc-item-l">
            <div class="orc-item-nome">${i.descricao}</div>
            <div class="orc-item-prof">com ${profNome(i.profissional_id)}${i.quantidade > 1 ? html` · ${i.quantidade} × ${brl(i.valor_unitario)}` : ''}</div>
          </div>
          <div class="orc-item-v">${brl(i.valor_unitario * i.quantidade)}</div>
        </div>`)}
      <div class="orc-sum">
        <div><span>Subtotal dos serviços</span><span>${brl(t.servicos)}</span></div>
        <div><span>Deslocamento</span><span>${t.deslocamento ? brl(t.deslocamento) : 'Sem custo'}</span></div>
        ${t.desconto ? html`<div class="orc-desc"><span>Desconto</span><span>− ${brl(t.desconto)}</span></div>` : ''}
      </div>
    </section>

    <div class="orc-total"><span>Total</span><strong>${brl(t.total)}</strong></div>

    <section class="orc-notes">
      <div><small>${equipe.length > 1 ? 'Profissionais' : 'Profissional'}</small><p>${equipe.join(' · ')}</p></div>
      ${cfg.observacoes_orcamento ? html`<div><small>Condições</small><p>${cfg.observacoes_orcamento}</p></div>` : ''}
      ${cfg.chave_pix ? html`<div><small>Pagamento via Pix</small><p>${cfg.chave_pix}</p></div>` : ''}
    </section>

    <footer class="orc-foot">
      ${ig ? html`<span>${ig}</span>` : ''}${ig && wa ? html`<i>✦</i>` : ''}${wa ? html`<span>WhatsApp ${wa}</span>` : ''}
      ${cfg.cidade ? html`<i>✦</i><span>${cfg.cidade}</span>` : ''}
    </footer>
  </div>`;
}

async function renderizar(a) {
  const palco = document.createElement('div');
  palco.className = 'orc-stage';
  render(palco, montarHTML(a));
  document.body.appendChild(palco);
  try {
    await document.fonts.ready;
    await Promise.all([...palco.querySelectorAll('img')].map((img) => (img.complete ? null : new Promise((r) => { img.onload = r; img.onerror = r; }))));
    const canvas = await window.html2canvas(palco.firstElementChild, {
      scale: 2, backgroundColor: '#F7F1EB', useCORS: false, logging: false,
      windowWidth: 1080,
    });
    return await new Promise((r) => canvas.toBlob(r, 'image/png'));
  } finally {
    palco.remove();
  }
}

export async function gerarOrcamento(a) {
  const m = modal({
    titulo: a.status === 'orcamento' ? 'Orçamento' : 'Resumo para a cliente',
    largura: 'lg',
    conteudo: html`<div class="orc-preview"><div class="loading-view"><span class="spinner"></span><p class="muted">Gerando imagem…</p></div></div>`,
  });
  let blob;
  try { blob = await renderizar(a); } catch (e) {
    console.error(e);
    render(m.body, html`<p class="form-erro">Não foi possível gerar a imagem neste aparelho.</p>`);
    return;
  }
  const url = URL.createObjectURL(blob);
  const nomeArq = `orcamento-${(a.cliente?.nome || 'cliente').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-')}-${dataBR(a.inicio).replace(/\//g, '-')}.png`;
  const arquivo = new File([blob], nomeArq, { type: 'image/png' });
  const podeCompartilhar = !!(navigator.canShare && navigator.canShare({ files: [arquivo] }));
  const texto = resumoTexto(a);
  const wa = waLink(a.cliente?.telefone, texto);

  render(m.body, html`
    <div class="orc-preview"><img src="${url}" alt="Pré-visualização do orçamento"></div>
    <div class="orc-actions">
      ${podeCompartilhar ? html`<button class="btn btn-primary" id="o-share">${icon('share')} Compartilhar imagem</button>` : ''}
      <button class="btn ${podeCompartilhar ? 'btn-ghost' : 'btn-primary'}" id="o-down">${icon('download')} Baixar imagem</button>
      ${wa ? html`<a class="btn btn-ghost" href="${wa}" target="_blank" rel="noopener">${icon('whatsapp')} Enviar texto no WhatsApp</a>` : ''}
      <button class="btn btn-ghost" id="o-copy">${icon('copy')} Copiar texto</button>
    </div>
    <p class="small muted center">Dica: no celular, “Compartilhar imagem” envia direto para o WhatsApp da cliente.</p>`);
  const close0 = m.close;
  m.close = (...x) => { URL.revokeObjectURL(url); close0(...x); };
  $('#o-share', m.body)?.addEventListener('click', async () => {
    try { await navigator.share({ files: [arquivo], title: 'Orçamento', text: `Orçamento ${state.config?.nome_marca || ''}` }); }
    catch (e) { if (e?.name !== 'AbortError') toast('Não foi possível compartilhar.', 'erro'); }
  });
  $('#o-down', m.body).addEventListener('click', () => baixarArquivo(nomeArq, blob));
  $('#o-copy', m.body).addEventListener('click', () => copiar(texto));
}
