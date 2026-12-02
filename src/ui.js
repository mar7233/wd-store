// Small DOM helpers shared by the views.
import { t, money, L, sizeLabel } from './i18n.js';
import { state, totalStock } from './store.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

export function toast(msg) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('on');
  clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('on'), 2200);
}

export const ICON = {
  bag: '<svg class="i" viewBox="0 0 24 26"><path d="M4 8h16l1 16H3L4 8zM8 8V6a4 4 0 0 1 8 0v2"/></svg>',
  heart: '<svg class="i" viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
  user: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
  menu: '<svg class="i" viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  close: '<svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  truck: '<svg class="i" viewBox="0 0 24 24"><path d="M3 6h11v10H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/></svg>',
  ruler: '<svg class="i" viewBox="0 0 24 24"><path d="M3 17 17 3l4 4L7 21zM7 13l2 2M10 10l2 2M13 7l2 2"/></svg>',
};

export function productCard(p) {
  const st = totalStock(p);
  const low = p.variants.some((v) => v.stock > 0 && v.stock <= 2);
  const fav = state.wishlist.includes(p.id);
  return `<article class="pcard">
    <button class="heart" data-wish="${esc(p.id)}" aria-pressed="${fav}" aria-label="${esc(t('wishlist'))}">${ICON.heart}</button>
    <a href="#p-${esc(p.slug)}" class="ph" aria-label="${esc(L(p, 'name'))}"><img src="${esc(p.image)}" alt="${esc(L(p, 'name'))}" loading="lazy">
      ${st === 0 ? `<span class="tag out">${t('out_of_stock')}</span>` : low ? `<span class="tag low">${t('low_stock', { n: Math.min(...p.variants.filter((v) => v.stock > 0).map((v) => v.stock)) })}</span>` : ''}</a>
    <a href="#p-${esc(p.slug)}" class="nm" style="text-decoration:none">${esc(L(p, 'name'))}</a>
    <span class="pr"><span class="dot" style="background:${esc(p.hex)}"></span>${money(p.price)}</span>
  </article>`;
}

export function sizeButtons(p, selected) {
  return `<div class="sizes" role="group" aria-label="${t('size')}">${p.variants.map((v) => `<button class="sz${v.stock === 0 ? ' out' : v.stock <= 2 ? ' low' : ''}" data-size="${esc(v.id)}" aria-pressed="${v.id === selected}" ${v.stock === 0 ? 'data-out="1"' : ''}>${esc(sizeLabel(v.size))}</button>`).join('')}</div>`;
}

// ---------- modal ----------
export function openModal(html, onMount) {
  const m = $('#modal');
  m.innerHTML = `<div class="scrim" data-close></div><div class="box" role="dialog" aria-modal="true"><button class="x" data-close aria-label="close">×</button>${html}</div>`;
  m.classList.add('open'); m.setAttribute('aria-hidden', 'false');
  m.onclick = (e) => { if (e.target.closest('[data-close]')) closeModal(); };
  onMount && onMount($('.box', m));
  setTimeout(() => $('.box input, .box button:not(.x)', m)?.focus(), 30);
}
export function closeModal() { const m = $('#modal'); m.classList.remove('open'); m.setAttribute('aria-hidden', 'true'); m.innerHTML = ''; }
addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeModal(); } });

export const statusLabel = (s) => t('st_' + s);
