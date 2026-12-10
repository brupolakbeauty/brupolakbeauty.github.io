// view-config.js — configurações do negócio (admin)
import { api } from './api.js';
import { state } from './state.js';
import { html, render, $, icon, toast, msgErro, lerForm, carregando, baixarArquivo, toDateInput, soDigitos, telefoneBR, mascaraTelefone, num } from './ui.js';
import { criarMapa, marcador, geocodificarTexto } from './geo.js';

export default async function config(el) {
  const c = await api.config();
  state.config = c;
  let lat = c.base_lat ?? -25.4284;
  let lng = c.base_lng ?? -49.2733;
  let logo = c.logo_data_url || null;

  render(el, html`
    <div class="page-head"><div><h1>Configurações</h1><p class="muted">Dados da marca, orçamento, deslocamento e backup.</p></div></div>
    <form id="f-cfg" class="form" novalidate>
      <div class="grid-2">
        <section class="card">
          <h3>Marca</h3>
          <div class="grid-form">
            <label class="fld"><span>Nome</span><input name="nome_marca" value="${c.nome_marca}"></label>
            <label class="fld"><span>Subtítulo</span><input name="subtitulo" value="${c.subtitulo}"></label>
            <label class="fld"><span>WhatsApp</span><input name="whatsapp" inputmode="tel" value="${telefoneBR(c.whatsapp)}"></label>
            <label class="fld"><span>Instagram</span><input name="instagram" value="${c.instagram || ''}"></label>
            <label class="fld span-2"><span>Cidade</span><input name="cidade" value="${c.cidade || ''}"></label>
          </div>
          <div class="logo-row">
            <div class="logo-prev" id="logo-prev">${logo ? html`<img src="${logo}" alt="Logo">` : html`<span class="brand-mark">BP</span>`}</div>
            <div>
              <label class="btn btn-ghost btn-sm file-btn">${icon('download')} Enviar logotipo<input type="file" id="logo" accept="image/png,image/jpeg,image/webp" hidden></label>
              ${logo ? html`<button type="button" class="btn btn-text btn-sm" id="rm-logo">Remover</button>` : ''}
              <p class="small muted">Usado no orçamento. PNG com fundo transparente fica melhor.</p>
            </div>
          </div>
        </section>
        <section class="card">
          <h3>Orçamento</h3>
          <div class="grid-form">
            <label class="fld"><span>Validade (dias)</span><input name="validade_orcamento_dias" type="number" min="1" max="365" value="${c.validade_orcamento_dias}"></label>
            <label class="fld"><span>Taxa padrão das parceiras (%)</span><input name="taxa_padrao" type="number" min="0" max="100" step="0.5" value="${c.taxa_padrao}"></label>
            <label class="fld span-2"><span>Chave Pix (aparece no orçamento, opcional)</span><input name="chave_pix" value="${c.chave_pix || ''}"></label>
            <label class="fld span-2"><span>Condições / observações do orçamento</span><textarea name="observacoes_orcamento" rows="4">${c.observacoes_orcamento || ''}</textarea></label>
          </div>
        </section>
      </div>
      <section class="card">
        <h3>Base e deslocamento</h3>
        <p class="small muted">A base é o ponto de partida dos roteiros e do cálculo de deslocamento (ida e volta × valor por km).</p>
        <div class="grid-form g4">
          <label class="fld span-2"><span>Endereço da base / estúdio</span><input name="endereco_base" value="${c.endereco_base || ''}" placeholder="Rua, número, bairro, cidade"></label>
          <label class="fld"><span>Valor por km (R$)</span><input name="valor_km" type="number" min="0" step="0.05" value="${c.valor_km}"></label>
          <label class="fld"><span>Deslocamento mínimo (R$)</span><input name="deslocamento_minimo" type="number" min="0" step="1" value="${c.deslocamento_minimo}"></label>
        </div>
        <div class="geo-line"><button type="button" class="btn btn-ghost btn-sm" id="loc-base">${icon('pin')} Localizar endereço</button><span class="small muted">Ou arraste o marcador no mapa.</span></div>
        <div class="mini-map" id="mapa-base"></div>
      </section>
      <section class="card">
        <h3>${icon('card')} Pagamentos com cartão</h3>
        <p class="small muted">Taxa que a maquininha desconta em cada venda. Ela entra como custo nos relatórios e no lucro líquido. Cada pagamento guarda a taxa de quando foi registrado: mudar aqui não altera os meses anteriores.</p>
        <div class="grid-form g4">
          <label class="fld"><span>Taxa no débito (%)</span><input name="taxa_cartao_debito" type="number" min="0" max="30" step="0.01" inputmode="decimal" value="${Number(c.taxa_cartao_debito) || ''}" placeholder="Ex.: 1,99"></label>
          <label class="fld"><span>Taxa no crédito (%)</span><input name="taxa_cartao_credito" type="number" min="0" max="30" step="0.01" inputmode="decimal" value="${Number(c.taxa_cartao_credito) || ''}" placeholder="Ex.: 4,98"></label>
        </div>
      </section>
      <p class="form-erro"></p>
      <div class="sticky-save"><button class="btn btn-primary" type="submit">Salvar configurações</button></div>
    </form>
    <section class="card mt">
      <h3>${icon('backup')} Backup dos dados</h3>
      <p class="small muted">Baixe uma cópia completa (clientes, agenda, serviços, parceiras e repasses). Recomendado uma vez por mês — o plano gratuito do banco não oferece download de backups.</p>
      <button class="btn btn-ghost" id="backup">${icon('download')} Baixar backup (JSON)</button>
    </section>`);

  const f = $('#f-cfg', el);
  mascaraTelefone(f.whatsapp);
  const mapa = criarMapa($('#mapa-base', el), { lat, lng, zoom: 14 });
  const pin = marcador(lat, lng, { tipo: 'base', cor: '#3A2E29', draggable: true }).addTo(mapa);
  pin.on('dragend', () => { const p = pin.getLatLng(); lat = p.lat; lng = p.lng; });
  mapa.on('click', (e) => { lat = e.latlng.lat; lng = e.latlng.lng; pin.setLatLng(e.latlng); });

  $('#loc-base', el).addEventListener('click', async (e) => {
    carregando(e.currentTarget, true, 'Localizando…');
    try {
      const r = await geocodificarTexto(f.endereco_base.value);
      if (r) { lat = r.lat; lng = r.lng; pin.setLatLng([lat, lng]); mapa.setView([lat, lng], 16); toast('Localizado. Confira o marcador.'); }
      else toast('Endereço não encontrado. Arraste o marcador até o local.', 'aviso');
    } catch { toast('Serviço de mapas indisponível.', 'erro'); }
    carregando(e.currentTarget, false);
  });

  $('#logo', el).addEventListener('change', async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try { logo = await reduzirImagem(file, 600); render($('#logo-prev', el), html`<img src="${logo}" alt="Logo">`); toast('Logo carregado. Toque em Salvar.'); }
    catch { toast('Imagem inválida.', 'erro'); }
  });
  $('#rm-logo', el)?.addEventListener('click', () => { logo = null; render($('#logo-prev', el), html`<span class="brand-mark">BP</span>`); });

  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = lerForm(f);
    const dados = {
      ...d,
      whatsapp: soDigitos(d.whatsapp) || null,
      taxa_padrao: Number(d.taxa_padrao) || 0,
      valor_km: Number(d.valor_km) || 0,
      deslocamento_minimo: Number(d.deslocamento_minimo) || 0,
      validade_orcamento_dias: parseInt(d.validade_orcamento_dias, 10) || 7,
      taxa_cartao_debito: Math.min(Math.max(num(d.taxa_cartao_debito), 0), 30),
      taxa_cartao_credito: Math.min(Math.max(num(d.taxa_cartao_credito), 0), 30),
      base_lat: lat, base_lng: lng, logo_data_url: logo,
    };
    const b = $('button[type=submit]', f); carregando(b, true, 'Salvando…');
    try { state.config = await api.salvarConfig(dados); toast('Configurações salvas.'); }
    catch (ex) { $('.form-erro', f).textContent = msgErro(ex); }
    carregando(b, false);
  });

  $('#backup', el).addEventListener('click', async (e) => {
    carregando(e.currentTarget, true, 'Gerando…');
    try { const dados = await api.exportarTudo(); baixarArquivo(`backup-bru-polak-${toDateInput(new Date())}.json`, JSON.stringify(dados, null, 2), 'application/json'); toast('Backup baixado.'); }
    catch (ex) { toast(msgErro(ex), 'erro'); }
    carregando(e.currentTarget, false);
  });

  return () => mapa.remove();
}

function reduzirImagem(file, max) {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return reject(new Error('tipo'));
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL(file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.9));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}
