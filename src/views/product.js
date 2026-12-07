// Product page: gallery, sizes with stock, size advisor, add to bag, looks it appears in, complete the look.
import { t, L, money, sizeLabel } from '../i18n.js';
import { api, state, looksFor, soldPieces, addToCart, productBySlug, subscribe, CATEGORIES, variantById } from '../store.js';
import { $, $$, esc, toast, productCard, sizeButtons, ICON } from '../ui.js';
import { openSizeAdvisor, chartTable } from './sizeAdvisor.js';

export function renderProduct(app, params) {
  const p = productBySlug(params.slug);
  if (!p) { app.innerHTML = `<div class="wrap" style="padding:80px 0"><p>${t('no_results')}</p><a class="btn" href="#shop">${t('nav_shop')}</a></div>`; return; }
  document.title = `${L(p, 'name')} · WD`;
  const looks = looksFor(p.slug);
  let sel = p.variants.length === 1 ? p.variants[0].id : null;

  const draw = () => {
    const fresh = productBySlug(p.slug);
    const v = fresh.variants.find((x) => x.id === sel);
    const others = [...new Set(looks.flatMap((l) => soldPieces(l)).filter((x) => x.slug !== p.slug))].slice(0, 4);
    app.innerHTML = `<div class="wrap">
      <nav class="small muted" style="padding-top:20px"><a href="#shop">${t('nav_shop')}</a> / <a href="#shop?cat=${p.cat}">${esc(L(CATEGORIES[p.cat]))}</a></nav>
      <div class="pdp">
        <div class="gallery">
          <div class="g"><img src="${esc(p.image)}" alt="${esc(L(p, 'name'))}"></div>
          ${looks[0] ? `<div class="g"><img src="assets/looks/${looks[0].id}-s.webp" alt="" style="object-position:50% 10%"></div>` : ''}
          ${looks[0] ? `<div class="g full"><img src="assets/looks/${looks[0].id}.webp" alt="${esc(L(looks[0].name))}" loading="lazy"></div>` : ''}
        </div>
        <div class="buy">
          <div><h1>${esc(L(fresh, 'name'))}</h1><p class="price" style="margin:10px 0 0">${money(fresh.price)}</p></div>
          <div class="meta"><span><span class="dot" style="background:${fresh.hex}"></span> ${esc(L(fresh, 'color'))}</span><span>${t('fit_label_' + fresh.fit)}</span></div>
          <div><div class="sumrow" style="margin-bottom:10px"><b>${fresh.variants.length === 1 ? t('one_size') : t('choose_size')}</b>${fresh.variants.length > 1 ? `<button class="link small" id="chartBtn">${t('size_chart')}</button>` : ''}</div>
            ${sizeButtons(fresh, sel)}
            <p class="stock-note ${v ? (v.stock === 0 ? 'out' : v.stock <= 2 ? 'low' : '') : ''}" id="stockNote">${v ? (v.stock === 0 ? t('out_of_stock') : v.stock <= 2 ? t('low_stock', { n: v.stock }) : t('in_stock')) : ''}</p></div>
          ${fresh.variants.length > 1 ? `<div class="size-help"><span>${ICON.ruler} ${t('size_help')}</span><button class="btn soft" id="saBtn" style="min-height:40px">${t('size_advisor')}</button></div>` : ''}
          ${v && v.stock === 0
            ? `<form id="notify" class="row2" style="align-items:end"><label class="field">${t('email')}<input name="email" type="email" required value="${esc(state.user?.email || '')}"></label><button class="btn ghost">${t('notify_me')}</button></form>`
            : `<div style="display:flex;gap:10px"><button class="btn" style="flex:1" id="add" ${!v ? 'aria-disabled="true"' : ''}>${ICON.bag} ${t('add_to_cart')}</button>
               <button class="icon-btn" data-wish="${esc(p.id)}" aria-pressed="${state.wishlist.includes(p.id)}" aria-label="${t('wishlist')}" style="border:1px solid var(--line);width:48px;height:48px">${ICON.heart}</button></div>`}
          <p class="small muted" style="margin:0">${t('sample_note')}</p>
          <details class="acc" open><summary>${t('description')}</summary><p>${esc(L(fresh, 'desc'))}</p></details>
          ${fresh.variants.length > 1 ? `<details class="acc"><summary>${t('size_chart')}</summary>${chartTable()}</details>` : ''}
          <details class="acc"><summary>${t('delivery_returns')}</summary><p>${t('delivery_text')}</p></details>
          ${looks.length ? `<div><h3 style="font-size:16px;margin-bottom:10px">${t('in_looks')}</h3><div class="look-strip">${looks.map((l) => `<a href="#home?look=${l.id}"><img src="assets/looks/${l.id}-s.webp" alt="">${esc(L(l.name))}</a>`).join('')}</div></div>` : ''}
        </div>
      </div>
      ${others.length ? `<section style="margin-top:60px"><h2 style="font-size:28px;margin-bottom:18px">${t('complete_look')}</h2><div class="grid">${others.map(productCard).join('')}</div></section>` : ''}
    </div>`;

    $$('.sz', app).forEach((b) => b.addEventListener('click', () => { sel = b.dataset.size; draw(); }));
    $('#saBtn')?.addEventListener('click', () => openSizeAdvisor(fresh, (id) => { sel = id; draw(); toast(t('choose_size') + ': ' + sizeLabel(variantById(id)?.v.size ?? '')); }));
    $('#chartBtn')?.addEventListener('click', () => { const d = $$('details.acc', app)[1]; d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
    $('#add')?.addEventListener('click', () => {
      if (!sel) { toast(t('choose_size')); $('.sizes', app).animate([{ transform: 'translateX(0)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(0)' }], 300); return; }
      addToCart(sel, 1) ? toast(t('added')) : toast(t('out_of_stock'));
    });
    $('#notify')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await api.stockAlert(sel, new FormData(e.target).get('email')); toast(t('notify_ok')); } catch (_) { toast(t('err_generic')); }
    });
  };
  draw();
  return subscribe((w) => { if (w === 'catalog') draw(); });
}
