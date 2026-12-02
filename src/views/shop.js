// Shop: every piece sold on its own, with category / colour / price filters, sort and search.
import { t, L } from '../i18n.js';
import { state, CATEGORIES, subscribe } from '../store.js';
import { $, $$, esc, productCard } from '../ui.js';

const PRICE = [['all', 0, Infinity], ['u500', 0, 500], ['500-1500', 500, 1500], ['o1500', 1500, Infinity]];
const priceLabel = (k) => ({ all: t('all'), u500: '< 500', '500-1500': '500 – 1500', o1500: '> 1500' }[k]);

export function renderShop(app, params) {
  const f = { cat: params.cat || 'all', color: 'all', price: 'all', sort: 'new', q: params.q || '' };
  const colors = [...new Map(state.catalog.products.map((p) => [p.hex, p])).values()];
  app.innerHTML = `<div class="wrap">
    <div class="page-head"><div><h1>${t('shop_title')}</h1><p>${t('shop_sub')}</p></div>
      <label class="field" style="min-width:min(320px,100%)"><input id="q" type="search" placeholder="${t('search')}" aria-label="${t('search')}" value="${esc(f.q)}"></label></div>
    <div class="shop">
      <aside class="filters">
        <div><h3>${t('all_products')}</h3><div class="chips" id="fCat">${[['all', t('all')], ...Object.entries(CATEGORIES).map(([k, v]) => [k, L(v)])].map(([k, l]) => `<button class="chip" data-v="${k}" aria-pressed="${f.cat === k}">${esc(l)}</button>`).join('')}</div></div>
        <div><h3>${t('color')}</h3><div class="chips" id="fColor"><button class="chip" data-v="all" aria-pressed="true">${t('all')}</button>${colors.map((p) => `<button class="chip" data-v="${p.hex}" aria-pressed="false" title="${esc(L(p, 'color'))}" aria-label="${esc(L(p, 'color'))}"><span class="dot" style="background:${p.hex}"></span></button>`).join('')}</div></div>
        <div><h3>${t('price')}</h3><div class="chips" id="fPrice">${PRICE.map(([k]) => `<button class="chip" data-v="${k}" aria-pressed="${k === 'all'}">${priceLabel(k)}</button>`).join('')}</div></div>
      </aside>
      <section>
        <div class="shop-bar"><span class="muted" id="count"></span>
          <select id="sort" aria-label="${t('sort')}"><option value="new">${t('sort_new')}</option><option value="low">${t('sort_low')}</option><option value="high">${t('sort_high')}</option></select></div>
        <div class="grid" id="grid"></div>
      </section>
    </div></div>`;

  const draw = () => {
    const [, lo, hi] = PRICE.find((x) => x[0] === f.price);
    const words = f.q.toLowerCase().split(/\s+/).filter(Boolean);
    let list = state.catalog.products.filter((p) => (f.cat === 'all' || p.cat === f.cat) && (f.color === 'all' || p.hex === f.color) && p.price >= lo && p.price < hi &&
      (!words.length || words.every((w) => [p.name_ar, p.name_en, p.color_ar, p.color_en, p.desc_ar, p.desc_en].join(' ').toLowerCase().includes(w))));
    if (f.sort === 'low') list = [...list].sort((a, b) => a.price - b.price);
    if (f.sort === 'high') list = [...list].sort((a, b) => b.price - a.price);
    $('#count').textContent = t('results', { n: list.length });
    $('#grid').innerHTML = list.length ? list.map(productCard).join('') : `<p class="muted">${t('no_results')}</p>`;
  };
  const chipGroup = (id, key) => $(id).addEventListener('click', (e) => {
    const c = e.target.closest('.chip'); if (!c) return; f[key] = c.dataset.v;
    $$('.chip', $(id)).forEach((x) => x.setAttribute('aria-pressed', String(x === c))); draw();
  });
  chipGroup('#fCat', 'cat'); chipGroup('#fColor', 'color'); chipGroup('#fPrice', 'price');
  $('#sort').onchange = (e) => { f.sort = e.target.value; draw(); };
  $('#q').oninput = (e) => { f.q = e.target.value; draw(); };
  draw();
  return subscribe((w) => { if (w === 'catalog' || w === 'user') draw(); });
}
