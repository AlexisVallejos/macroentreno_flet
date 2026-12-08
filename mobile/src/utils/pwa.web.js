/**
 * Convierte la web en una app instalable (PWA): manifiesto, íconos y metadatos de iOS, y registra
 * el service worker que muestra las notificaciones. Se hace al abrir la app porque la exportación
 * web de Expo genera un index.html sin estas etiquetas.
 */
export function setupPwa() {
  if (typeof document === 'undefined') return;
  const add = (tag, attrs) => {
    const selector = `${tag}[${attrs.rel ? 'rel' : 'name'}="${attrs.rel ?? attrs.name}"]`;
    if (document.head.querySelector(selector)) return;
    const el = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    document.head.appendChild(el);
  };
  add('link', { rel: 'manifest', href: '/manifest.webmanifest' });
  add('link', { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' });
  add('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' });
  add('meta', { name: 'mobile-web-app-capable', content: 'yes' });
  add('meta', { name: 'apple-mobile-web-app-title', content: 'MacroEntreno' });
  add('meta', { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' });
  add('meta', { name: 'theme-color', content: '#000000' });
  if ('serviceWorker' in navigator && window.location.protocol === 'https:') {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
}
