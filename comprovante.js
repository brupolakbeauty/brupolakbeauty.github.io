// comprovante.js — anexar e visualizar comprovantes de repasse (imagens)
import { api } from './api.js';
import { html, render, $, icon, toast, modal, msgErro, baixarArquivo } from './ui.js';

/** Abre o seletor de arquivos do aparelho (galeria/câmera no celular) */
export function escolherImagem() {
  return new Promise((resolve) => {
    const i = document.createElement('input');
    i.type = 'file';
    i.accept = 'image/*';
    i.style.display = 'none';
    i.addEventListener('change', () => { resolve(i.files[0] || null); i.remove(); });
    i.addEventListener('cancel', () => { resolve(null); i.remove(); });
    document.body.appendChild(i);
    i.click();
  });
}

/** Reduz a imagem (máx. 1600px, JPEG) para economizar espaço e dados móveis */
export function comprimirImagem(file, max = 1600, qualidade = 0.82) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type)) return reject(new Error('Escolha um arquivo de imagem (foto ou print do comprovante).'));
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('Não foi possível ler a imagem.'))), 'image/jpeg', qualidade);
    };
    img.onerror = () => reject(new Error('Não foi possível abrir esta imagem. Tente um print (PNG/JPG).'));
    img.src = URL.createObjectURL(file);
  });
}

/** Mostra o comprovante. opts.onSubstituir / opts.onRemover aparecem só para a admin. */
export async function verComprovante(path, { titulo = 'Comprovante', onSubstituir, onRemover } = {}) {
  const m = modal({
    titulo,
    largura: 'md',
    conteudo: html`<div class="comp-view"><div class="loading-view"><span class="spinner"></span></div></div>`,
  });
  let url;
  try { url = await api.urlComprovante(path); }
  catch (e) { render(m.body, html`<p class="form-erro">${msgErro(e)}</p>`); return; }
  render(m.body, html`
    <div class="comp-view"><img src="${url}" alt="Comprovante de pagamento"></div>
    <div class="orc-actions">
      <button class="btn btn-ghost btn-sm" id="c-baixar">${icon('download')} Baixar</button>
      ${onSubstituir ? html`<button class="btn btn-ghost btn-sm" id="c-subst">${icon('refresh')} Substituir</button>` : ''}
      ${onRemover ? html`<button class="btn btn-text btn-sm danger" id="c-rem">${icon('trash')} Remover</button>` : ''}
    </div>`);
  $('#c-baixar', m.body).addEventListener('click', async () => {
    try { const r = await fetch(url); baixarArquivo(path.split('/').pop(), await r.blob()); }
    catch { toast('Não foi possível baixar.', 'erro'); }
  });
  $('#c-subst', m.body)?.addEventListener('click', async () => { m.close(); await onSubstituir(); });
  $('#c-rem', m.body)?.addEventListener('click', async () => { m.close(); await onRemover(); });
}
