// Hash router: #home, #shop?cat=tops, #p-<slug>, #checkout, #track?order=WD-1001, #account, #admin
const routes = {};
let cleanup = null;
let current = null;

export const route = (name, render) => { routes[name] = render; };
export const go = (hash) => { const h = '#' + String(hash).replace(/^#/, ''); if (location.hash === h) render(); else location.hash = h; };
export const currentRoute = () => current;

export function parse() {
  const raw = decodeURIComponent(location.hash.slice(1)) || 'home';
  const [path, qs] = raw.split('?');
  const params = Object.fromEntries(new URLSearchParams(qs || ''));
  if (path.startsWith('p-')) return { name: 'product', params: { ...params, slug: path.slice(2) } };
  if (path === 'looks') return { name: 'home', params: { ...params, scroll: 'looks' } };
  return { name: routes[path] ? path : 'home', params };
}

export function render() {
  const { name, params } = parse();
  const app = document.getElementById('app');
  if (cleanup) { try { cleanup(); } catch (_) {} cleanup = null; }
  current = name;
  document.body.dataset.route = name;
  const r = routes[name](app, params);
  cleanup = typeof r === 'function' ? r : null;
  if (params.scroll !== 'looks') window.scrollTo(0, 0);
  window.dispatchEvent(new CustomEvent('wd:route', { detail: { name, params } }));
}

export function startRouter() { window.addEventListener('hashchange', render); render(); }
