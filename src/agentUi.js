// Renders what the WD agent returns next to its reply: product/look/order cards, "Add to bag" buttons,
// policy source chips, a sign-in button, and approval cards (human in the loop) for order actions.
import { t, L, money, sizeLabel, getLang } from './i18n.js';
import { api, LOOKS, productBySlug, addToCart } from './store.js';
import { esc, ICON } from './ui.js';

const mini = (href, inner, img) => `<a class="mini" href="${href}">${img ? `<img src="${esc(img)}" alt="">` : ''}<span${img ? '' : ' style="padding:14px 8px"'}>${inner}</span></a>`;

// opts.studio: in the studio chat, look actions are applied to the figure instead of shown as cards
export function renderAgentExtras(log, actions = [], opts = {}) {
  const cards = [], chips = [], blocks = [];
  const seen = new Set();
  const once = (k) => (seen.has(k) ? false : (seen.add(k), true));
  for (const a of actions) {
    if (a.type === 'product' && once('p' + a.slug)) {
      const p = productBySlug(a.slug);
      if (p) cards.push(mini(`#p-${p.slug}`, `${esc(L(p, 'name'))}<br>${money(p.price)}`, p.image));
    }
    if (a.type === 'look' && !opts.studio && once('l' + a.id)) {
      const l = LOOKS.find((x) => x.id === a.id);
      if (l) cards.push(mini(`#home?look=${l.id}`, `${esc(L(l.name))}<br>${t('open_in_studio')}`, `assets/looks/${l.id}-s.webp`));
    }
    if (a.type === 'order' && once('o' + a.number)) cards.push(mini(`#track?order=${encodeURIComponent(a.number)}`, `${ICON.truck}<br><b>${esc(a.number)}</b><br>${t('track_this')}`));
    if (a.type === 'goto' && a.route && !opts.studio && once('g' + a.route)) cards.push(mini(`#${esc(a.route)}`, `→ ${esc(a.route)}`));
    if (a.type === 'citation' && once('c' + a.doc_id)) chips.push(`<span class="src-chip" title="${t('ag_source')}">§ ${esc(a.title)}</span>`);
    if (a.type === 'signin' && once('signin')) blocks.push(`<a class="btn sm ag-btn" href="#account">${t('ag_signin')}</a>`);
    if (a.type === 'cart' && once(`k${a.slug}${a.size}`)) {
      blocks.push(`<div class="ag-card"><div><b>${esc(getLang() === 'ar' ? a.name_ar : a.name_en)}</b> · ${esc(sizeLabel(a.size))} · ${money(a.price)}</div>
        <button class="btn sm" data-cart="${esc(a.slug)}" data-size="${esc(a.size)}">${t('ag_add')}</button></div>`);
    }
    if (a.type === 'approval' && once('a' + a.id)) {
      blocks.push(`<div class="ag-card ag-approval" data-action="${esc(a.id)}" data-kind="${esc(a.kind)}" data-number="${esc(a.number)}">
        <div class="ag-tag">${t('ag_needs_ok')}</div>
        <div>${esc(getLang() === 'ar' ? a.summary_ar : a.summary_en)}</div>
        <div class="ag-row"><button class="btn sm" data-ok>${t('ag_confirm')}</button><button class="btn ghost sm" data-no>${t('ag_reject')}</button></div>
        <div class="ag-result small" aria-live="polite"></div></div>`);
    }
  }
  const add = (cls, html) => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; log.appendChild(d); return d; };
  if (chips.length) add('src-chips', chips.join(''));
  if (cards.length) add('msg-cards', cards.join(''));
  for (const b of blocks) wire(add('ag-wrap', b));
  log.scrollTop = log.scrollHeight;
}

function wire(el) {
  const cart = el.querySelector('[data-cart]');
  if (cart) cart.onclick = () => {
    const p = productBySlug(cart.dataset.cart);
    const v = p?.variants.find((x) => x.size === cart.dataset.size);
    if (!v) return;
    if (!addToCart(v.id, 1)) return;
    cart.textContent = t('ag_added'); cart.disabled = true;
  };
  const card = el.querySelector('.ag-approval');
  if (!card) return;
  const out = card.querySelector('.ag-result');
  const lock = () => card.querySelectorAll('button').forEach((b) => (b.disabled = true));
  card.querySelector('[data-ok]').onclick = async () => {
    lock(); out.textContent = t('ag_working');
    try {
      const r = await api.approveAction(card.dataset.action);
      if (r?.ok) {
        out.textContent = card.dataset.kind === 'cancel_order' ? t('ag_done_cancel', { n: r.number ?? card.dataset.number }) : t('ag_done_return');
        card.classList.add('done');
      } else {
        out.textContent = t('ag_err_' + r?.error) !== 'ag_err_' + r?.error ? t('ag_err_' + r.error) : t('ag_err');
        card.classList.add('failed');
      }
    } catch (e) {
      const code = String(e?.message ?? '').match(/ACTION_\w+|NOT_FOUND/)?.[0];
      out.textContent = code && t('ag_err_' + code) !== 'ag_err_' + code ? t('ag_err_' + code) : t('ag_err');
      card.classList.add('failed');
    }
  };
  card.querySelector('[data-no]').onclick = async () => {
    lock();
    try { await api.rejectAction(card.dataset.action); } catch (_) { /* nothing was changed either way */ }
    out.textContent = t('ag_rejected');
  };
}
