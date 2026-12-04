// geo.js — CEP, geolocalização, rotas e mapas (serviços gratuitos)
import { soDigitos } from './ui.js';

export async function buscarCep(cep) {
  const d = soDigitos(cep);
  if (d.length !== 8) return null;
  const r = await fetch(`https://viacep.com.br/ws/${d}/json/`);
  if (!r.ok) return null;
  const j = await r.json();
  if (j.erro) return null;
  return { logradouro: j.logradouro, bairro: j.bairro, cidade: j.localidade, uf: j.uf };
}

let ultimaBusca = 0;
async function nominatim(params) {
  // Política de uso do OpenStreetMap: no máximo 1 requisição por segundo
  const espera = 1100 - (Date.now() - ultimaBusca);
  if (espera > 0) await new Promise((r) => setTimeout(r, espera));
  ultimaBusca = Date.now();
  const q = new URLSearchParams({ format: 'jsonv2', limit: '1', countrycodes: 'br', 'accept-language': 'pt-BR', ...params });
  const r = await fetch(`https://nominatim.openstreetmap.org/search?${q}`);
  if (!r.ok) return null;
  const j = await r.json();
  return j[0] ? { lat: parseFloat(j[0].lat), lng: parseFloat(j[0].lon), nome: j[0].display_name } : null;
}

/** Localiza um endereço (cliente). Tenta endereço completo, depois só rua/cidade, depois CEP. */
export async function geocodificar(c) {
  const rua = [c.logradouro, c.numero].filter(Boolean).join(' ').trim();
  if (rua && c.cidade) {
    const r = await nominatim({ street: rua, city: c.cidade, state: c.uf || '', country: 'Brasil' });
    if (r) return r;
  }
  const livre = [rua, c.bairro, c.cidade, c.uf].filter(Boolean).join(', ');
  if (livre) { const r = await nominatim({ q: livre }); if (r) return r; }
  if (c.logradouro && c.cidade) { const r = await nominatim({ q: `${c.logradouro}, ${c.cidade}` }); if (r) return r; }
  if (soDigitos(c.cep).length === 8) { const r = await nominatim({ postalcode: soDigitos(c.cep), country: 'Brasil' }); if (r) return r; }
  return null;
}
export async function geocodificarTexto(texto) { return texto ? nominatim({ q: texto }) : null; }

/** Rota de carro (OSRM). pontos: [{lat,lng}] — retorna distância (m), duração (s), pernas e geometria */
export async function rota(pontos) {
  const validos = pontos.filter((p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lng));
  if (validos.length < 2) return null;
  const coords = validos.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
  const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=false`);
  if (!r.ok) throw new Error('Serviço de rotas indisponível no momento.');
  const j = await r.json();
  if (j.code !== 'Ok' || !j.routes?.length) throw new Error('Não foi possível calcular a rota.');
  const rt = j.routes[0];
  return {
    distancia: rt.distance,
    duracao: rt.duration,
    pernas: rt.legs.map((l) => ({ distancia: l.distance, duracao: l.duration })),
    geometria: rt.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
  };
}

export const km = (m) => `${(m / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`;
export const minutos = (s) => {
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
};

export function linkMaps(lat, lng, endereco) {
  if (Number.isFinite(lat) && Number.isFinite(lng)) return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(endereco || '')}`;
}
export function linkWaze(lat, lng, endereco) {
  if (Number.isFinite(lat) && Number.isFinite(lng)) return `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`;
  return `https://waze.com/ul?q=${encodeURIComponent(endereco || '')}&navigate=yes`;
}
/** Rota completa no Google Maps (origem, paradas e destino) */
export function linkRotaCompleta(origem, paradas, voltar = false) {
  const p = (x) => (Number.isFinite(x.lat) ? `${x.lat},${x.lng}` : x.endereco);
  const lista = paradas.filter((x) => Number.isFinite(x.lat) || x.endereco);
  if (!lista.length) return null;
  const destino = voltar && origem ? origem : lista[lista.length - 1];
  const meio = voltar ? lista : lista.slice(0, -1);
  const q = new URLSearchParams({ api: '1', travelmode: 'driving', destination: p(destino) });
  if (origem) q.set('origin', p(origem));
  if (meio.length) q.set('waypoints', meio.slice(0, 9).map(p).join('|'));
  return `https://www.google.com/maps/dir/?${q}`;
}

export function enderecoCliente(c) {
  if (!c) return '';
  const l1 = [c.logradouro, c.numero].filter(Boolean).join(', ');
  return [l1, c.complemento, c.bairro, [c.cidade, c.uf].filter(Boolean).join(' - ')].filter(Boolean).join(' · ');
}

// ---------- Leaflet ----------
export function criarMapa(el, { lat = -25.4284, lng = -49.2733, zoom = 12 } = {}) {
  const L = window.L;
  const map = L.map(el, { zoomControl: true, attributionControl: true }).setView([lat, lng], zoom);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap',
  }).addTo(map);
  setTimeout(() => map.invalidateSize(), 120);
  return map;
}
export function marcador(lat, lng, { texto = '', cor = '#8C6E63', tipo = 'num', draggable = false } = {}) {
  const L = window.L;
  const conteudo = tipo === 'base'
    ? '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#fff" stroke-width="2"><path d="M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5"/></svg>'
    : String(texto).replace(/[^0-9A-Za-z]/g, '').slice(0, 3);
  const icon = L.divIcon({
    className: 'pin-wrap',
    html: `<div class="pin" style="background:${/^#[0-9a-f]{6}$/i.test(cor) ? cor : '#8C6E63'}"><span>${conteudo}</span></div>`,
    iconSize: [34, 42], iconAnchor: [17, 40], popupAnchor: [0, -36],
  });
  return L.marker([lat, lng], { icon, draggable });
}
