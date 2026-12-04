// instalar.js — instalação como app (iPhone/iPad e Android)
import { html, render, icon } from './ui.js';

export const ehIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const ehAndroid = () => /Android/i.test(navigator.userAgent);
export const instalado = () => window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
const navegadorInterno = () => /FBAN|FBAV|Instagram|Line\/|WhatsApp|GSA\//i.test(navigator.userAgent);

// Android/Chrome: guarda o convite de instalação do navegador
let convite = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); convite = e; document.dispatchEvent(new Event('pode-instalar')); });
window.addEventListener('appinstalled', () => { convite = null; document.querySelector('.install-banner')?.remove(); });

const icoCompartilhar = html`<svg class="ico ios-share" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-label="Compartilhar"><path d="M12 15V3M8 7l4-4 4 4"/><path d="M6 11H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-1"/></svg>`;
const icoAdicionar = html`<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8M8 12h8"/></svg>`;

/** Versão do Safari (iOS 26 mudou o lugar do botão Compartilhar) */
const versaoSafari = () => Number((navigator.userAgent.match(/Version\/(\d+)/) || [])[1] || 0);
const chromeIOS = () => /CriOS|FxiOS|EdgiOS/.test(navigator.userAgent);

/** Passo a passo (usado no banner, em Minha conta e no guia) */
export function passosInstalacao() {
  if (ehIOS()) {
    const ipad = /iPad/.test(navigator.userAgent) || navigator.maxTouchPoints > 1 && navigator.platform === 'MacIntel';
    const fim = html`<li>Deixe <strong>Abrir como App Web</strong> ligado (se aparecer) e toque em <strong>Adicionar</strong>. Pronto: o ícone <strong>Bru Polak</strong> fica junto dos seus apps.</li>`;
    if (navegadorInterno()) {
      return html`<ol class="install-steps">
        <li>Este link abriu dentro de outro app. Toque em <strong>⋯</strong> ou no ícone de bússola e escolha <strong>Abrir no Safari</strong>.</li>
        <li>No Safari, siga os passos de instalação que vão aparecer.</li></ol>`;
    }
    if (chromeIOS()) {
      return html`<ol class="install-steps">
        <li>Toque em ${icoCompartilhar} <strong>Compartilhar</strong>, ao lado do endereço do site.</li>
        <li>Toque em ${icoAdicionar} <strong>Adicionar à Tela de Início</strong>.</li>${fim}</ol>`;
    }
    if (versaoSafari() >= 26) {
      return html`<ol class="install-steps">
        <li>Toque nos <strong>três pontinhos ⋯</strong> ao lado do endereço do site e depois em ${icoCompartilhar} <strong>Compartilhar</strong>.</li>
        <li>Role a lista e toque em ${icoAdicionar} <strong>Adicionar à Tela de Início</strong>.</li>${fim}</ol>`;
    }
    return html`<ol class="install-steps">
      <li>Toque em ${icoCompartilhar} <strong>Compartilhar</strong> ${ipad ? 'no alto da tela' : 'na barra de baixo do Safari'}.</li>
      <li>Role a lista e toque em ${icoAdicionar} <strong>Adicionar à Tela de Início</strong>.</li>${fim}</ol>`;
  }
  if (ehAndroid()) {
    return html`<ol class="install-steps">
      <li>No Chrome, toque em <strong>⋮</strong> (canto de cima).</li>
      <li>Escolha <strong>Instalar app</strong> ou <strong>Adicionar à tela inicial</strong>.</li>
      <li>Confirme. O ícone <strong>Bru Polak</strong> fica junto dos seus apps.</li></ol>`;
  }
  return html`<ol class="install-steps">
    <li>No Chrome ou Edge, clique no ícone de instalar ${icoAdicionar} na barra de endereço.</li>
    <li>Confirme em <strong>Instalar</strong>. O sistema abre em janela própria, como um programa.</li></ol>`;
}

/** Botão nativo de instalar (Android/computador), quando o navegador oferece */
export async function instalarAgora() {
  if (!convite) return false;
  convite.prompt();
  const r = await convite.userChoice.catch(() => null);
  convite = null;
  return r?.outcome === 'accepted';
}
export const podeInstalarDireto = () => !!convite;

/** Banner discreto no celular, só quando ainda não foi instalado */
export function mostrarBannerInstalacao() {
  if (instalado() || document.querySelector('.install-banner')) return;
  if (!ehIOS() && !ehAndroid()) return;
  try { const ate = Number(localStorage.getItem('instalar-dispensado') || 0); if (Date.now() < ate) return; } catch { /* */ }
  const el = document.createElement('div');
  el.className = 'install-banner';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Instalar o app');
  const desenhar = () => render(el, html`
    <div class="install-card">
      <img src="icon-192.png" alt="" class="install-ico">
      <div class="grow">
        <strong>Instale o app Bru Polak</strong>
        <small class="muted">Ícone próprio na tela, abre em tela cheia.</small>
        ${convite ? '' : html`<button type="button" class="btn btn-ghost btn-xs install-ver">Como instalar</button><div class="install-how hide">${passosInstalacao()}</div>`}
      </div>
      <button class="icon-btn install-x" aria-label="Agora não">${icon('x')}</button>
    </div>
    ${convite ? html`<button class="btn btn-primary btn-block install-go">Instalar app</button>` : ''}
    `);
  desenhar();
  document.addEventListener('pode-instalar', desenhar);
  el.addEventListener('click', async (e) => {
    if (e.target.closest('.install-x')) {
      try { localStorage.setItem('instalar-dispensado', String(Date.now() + 14 * 864e5)); } catch { /* */ }
      el.remove();
    }
    if (e.target.closest('.install-ver')) { el.querySelector('.install-how').classList.remove('hide'); e.target.closest('.install-ver').remove(); }
    if (e.target.closest('.install-go') && (await instalarAgora())) el.remove();
  });
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
}
