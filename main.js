// App shell: header, footer, cart drawer, Mariam chat panel, router boot.
import './styles/main.css';
import './styles/studio.css';
import markPath from './data/mark-path.txt?raw';
import { t, L, money, sizeLabel, getLang, setLang, applyDir, onLang } from './i18n.js';
import { api, state, subscribe, cartCount, cartTotals, setQty, loadCatalog, refreshUser, LOOKS, productBySlug, toggleWish } from './store.js';
import { $, $$, esc, ICON, toast, closeModal } from './ui.js';
import { askWd, assistantMode, connectHost } from './assistant.js';
import { route, go, render, startRouter, currentRoute } from './router.js';
import { renderHome } from './views/home.js';
import { renderShop } from './views/shop.js';
import { renderProduct } from './views/product.js';
import { renderCheckout } from './views/checkout.js';
import { renderTrack } from './views/track.js';
import { renderAccount } from './views/account.js';
import { renderAdmin } from './views/admin.js';
import { renderPrivacy } from './views/privacy.js';

$('#mkPath').setAttribute('d', markPath.trim());
applyDir();

// Wordmark: WD read left to right, the accent strokes complete ود read right to left
const logo = () => `<a class="logo" href="#home" aria-label="ود · WD"><span class="seal"><svg><use href="#mk"/></svg></span><svg class="wm" aria-hidden="true"><use href="#wm"/></svg></a>`;
const INSTAGRAM = import.meta.env.VITE_INSTAGRAM || 'wd.official.eg';

/* ---------- header / footer ---------- */
let isAdmin = false;
function renderHeader() {
  const r = currentRoute();
  const nav = [['home', 'nav_studio'], ['looks', 'nav_looks'], ['shop', 'nav_shop'], ['track', 'nav_track']];
  if (isAdmin) nav.push(['admin', 'nav_admin']);
  $('#siteHeader').innerHTML = `<div class="wrap hdr">
    <button class="icon-btn menu-btn" id="menuBtn" aria-label="menu" aria-expanded="false">${ICON.menu}</button>
    ${logo()}
    <nav class="nav" id="nav">${nav.map(([h, k]) => `<a href="#${h}" ${r === h && !(h === 'home' && location.hash === '#looks') ? 'aria-current="page"' : ''}>${t(k)}</a>`).join('')}</nav>
    <div class="hdr-tools">
      <button class="lang" id="langBtn">${t('lang_switch')}</button>
      <a class="icon-btn" href="#account?tab=wish" aria-label="${t('wishlist')}">${ICON.heart}${state.wishlist.length ? `<span class="badge">${state.wishlist.length}</span>` : ''}</a>
      <a class="icon-btn" href="#account" aria-label="${t('nav_account')}">${ICON.user}</a>
      <button class="icon-btn" id="cartBtn" aria-label="${t('cart')}">${ICON.bag}${cartCount() ? `<span class="badge">${cartCount()}</span>` : ''}</button>
    </div></div>`;
  $('#langBtn').onclick = () => setLang(getLang() === 'ar' ? 'en' : 'ar');
  $('#cartBtn').onclick = openCart;
  $('#menuBtn').onclick = () => { const n = $('#nav'); const o = n.classList.toggle('open'); $('#menuBtn').setAttribute('aria-expanded', String(o)); };
  $$('#nav a').forEach((a) => a.addEventListener('click', () => $('#nav').classList.remove('open')));
}
function renderFooter() {
  const wa = import.meta.env.VITE_WHATSAPP;
  $('#siteFooter').innerHTML = `<div class="wrap"><div class="foot">
    <div>${logo()}<p style="max-width:36ch;margin-top:14px">${t('brand_tag')}</p><p class="small" style="color:#9c9084">${t('sample_note')}</p></div>
    <div><h4>${t('footer_help')}</h4><a href="#track">${t('nav_track')}</a><a href="#shop">${t('nav_shop')}</a><a href="#account">${t('nav_account')}</a><a href="#privacy">${t('footer_privacy')}</a></div>
    <div><h4>${t('footer_contact')}</h4><a href="https://www.instagram.com/${esc(INSTAGRAM)}" target="_blank" rel="noopener">Instagram · @${esc(INSTAGRAM)}</a>${wa ? `<a href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}<a href="#home" data-chat>${t('ask')}</a></div>
  </div><div class="foot-base"><span>© ${new Date().getFullYear()} ود · WD — ${t('rights')}</span><span>${t('delivery_text')}</span></div></div>`;
  $('[data-chat]', $('#siteFooter')).onclick = (e) => { e.preventDefault(); openChat(); };
}

/* ---------- cart drawer ---------- */
function openCart() { renderCart(); const d = $('#drawer'); d.classList.add('open'); d.setAttribute('aria-hidden', 'false'); setTimeout(() => $('.sheet .x', d)?.focus(), 50); }
function closeCart() { const d = $('#drawer'); d.classList.remove('open'); d.setAttribute('aria-hidden', 'true'); }
function renderCart() {
  const d = $('#drawer'); const tot = cartTotals();
  const left = tot.freeOver - (tot.subtotal - tot.discount);
  d.innerHTML = `<div class="scrim" data-close></div><aside class="sheet" role="dialog" aria-modal="true" aria-label="${t('cart')}">
    <div class="sheet-head"><h2>${t('cart')} <small class="muted">(${cartCount()})</small></h2><button class="icon-btn x" data-close aria-label="close">${ICON.close}</button></div>
    <div class="sheet-body">${tot.lines.length ? tot.lines.map((l, i) => `<div class="line">
      <img src="${esc(l.p.image)}" alt="">
      <div><a class="nm" href="#p-${l.p.slug}" data-close style="text-decoration:none">${esc(L(l.p, 'name'))}</a>
        <div class="muted small">${esc(sizeLabel(l.v.size))} · ${money(l.p.price)}${l.look_id ? ` · ${esc(L(LOOKS.find((x) => x.id === l.look_id)?.name || {}))}` : ''}</div>
        <div class="qty"><button data-q="${i}" data-d="-1" aria-label="-">−</button><span>${l.quantity}</span><button data-q="${i}" data-d="1" aria-label="+">+</button></div></div>
      <div style="display:grid;justify-items:end;gap:6px"><b>${money(l.sum)}</b><button class="link small" data-rm="${i}">${t('remove')}</button></div></div>`).join('')
      : `<p class="muted" style="padding:30px 0">${t('cart_empty')}</p>`}</div>
    ${tot.lines.length ? `<div class="sheet-foot">
      <div class="small">${left > 0 ? t('free_ship_left', { n: Math.ceil(left) }) : t('free_ship_ok')}</div>
      <div class="progress"><i style="width:${Math.min(100, ((tot.subtotal - tot.discount) / tot.freeOver) * 100)}%"></i></div>
      <div class="sumrow"><span>${t('subtotal')}</span><span>${money(tot.subtotal)}</span></div>
      ${tot.discount ? `<div class="sumrow" style="color:var(--ok)"><span>${t('discount')}</span><span>−${money(tot.discount)}</span></div>` : ''}
      <div class="sumrow total"><span>${t('total')}</span><span>${money(tot.subtotal - tot.discount)}</span></div>
      <button class="btn block" id="goCheckout">${t('checkout')}</button>
      <button class="btn ghost block" data-close>${t('continue_shopping')}</button></div>` : ''}
  </aside>`;
  d.onclick = (e) => {
    if (e.target.closest('[data-close]')) return closeCart();
    const q = e.target.closest('[data-q]'); if (q) { const i = +q.dataset.q; setQty(i, state.cart[i].quantity + +q.dataset.d); return; }
    const r = e.target.closest('[data-rm]'); if (r) setQty(+r.dataset.rm, 0);
  };
  const g = $('#goCheckout', d); if (g) g.onclick = () => { closeCart(); go('checkout'); };
}
addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeCart(); closeChat(); } });

/* ---------- chat panel ---------- */
const chatHist = [];
let chatBusy = false;
function buildChat() {
  const p = $('#chatPanel');
  p.innerHTML = `<div class="chat-head"><span class="seal"><svg><use href="#mk"/></svg></span><b>${t('ask')}</b><span class="mode" id="cmode"></span><button class="icon-btn" id="cclose" aria-label="close">${ICON.close}</button></div>
    <div class="log" id="clog" aria-live="polite"></div>
    <div class="sugg" id="csugg">${['chat_s1', 'chat_s2', 'chat_s3', 'chat_s4'].map((k) => `<button type="button">${t(k)}</button>`).join('')}</div>
    <form class="cform" id="cform"><input id="cq" autocomplete="off" placeholder="${t('chat_ph')}" aria-label="${t('chat_ph')}"><button aria-label="send">↑</button></form>`;
  const log = $('#clog');
  const replay = chatHist.length ? chatHist : [{ role: 'assistant', content: t('chat_hello') }];
  replay.forEach((m) => bubble(m.role === 'user' ? 'me' : 'bot', m.content));
  $('#cclose').onclick = closeChat;
  $('#csugg').onclick = (e) => { const b = e.target.closest('button'); if (b) ask(b.textContent); };
  $('#cform').onsubmit = (e) => { e.preventDefault(); const v = $('#cq').value.trim(); if (v) { $('#cq').value = ''; ask(v); } };
  log.onclick = (e) => { if (e.target.closest('a')) closeChat(); };
}
function bubble(c, txt) { const log = $('#clog'); const d = document.createElement('div'); d.className = 'msg ' + c; d.textContent = txt; log.appendChild(d); log.scrollTop = log.scrollHeight; return d; }
async function ask(q) {
  if (chatBusy) return; chatBusy = true;
  bubble('me', q); chatHist.push({ role: 'user', content: q });
  const b = bubble('bot', '…');
  const r = await askWd(chatHist, (txt) => { b.textContent = txt; });
  b.textContent = r.text || b.textContent; chatHist.push({ role: 'assistant', content: b.textContent });
  const log = $('#clog');
  const cards = [];
  (r.actions || []).forEach((a) => {
    if (a.type === 'product') { const p = productBySlug(a.slug); if (p && !cards.some((c) => c.k === p.slug)) cards.push({ k: p.slug, html: `<a class="mini" href="#p-${p.slug}"><img src="${esc(p.image)}" alt=""><span>${esc(L(p, 'name'))}<br>${money(p.price)}</span></a>` }); }
    if (a.type === 'look') { const l = LOOKS.find((x) => x.id === a.id); if (l) cards.push({ k: 'l' + l.id, html: `<a class="mini" href="#home?look=${l.id}"><img src="assets/looks/${l.id}-s.webp" alt=""><span>${esc(L(l.name))}<br>${t('open_in_studio')}</span></a>` }); }
    if (a.type === 'order') cards.push({ k: 'o' + a.number, html: `<a class="mini" href="#track?order=${encodeURIComponent(a.number)}"><span style="padding:14px 8px">${ICON.truck}<br><b>${esc(a.number)}</b><br>${t('track_this')}</span></a>` });
    if (a.type === 'goto' && a.route) cards.push({ k: 'g' + a.route, html: `<a class="mini" href="#${esc(a.route)}"><span style="padding:14px 8px">→ ${esc(a.route)}</span></a>` });
  });
  if (cards.length) { const row = document.createElement('div'); row.className = 'msg-cards'; row.innerHTML = cards.map((c) => c.html).join(''); log.appendChild(row); log.scrollTop = log.scrollHeight; }
  chatBusy = false;
}
export function openChat(prefill) {
  const p = $('#chatPanel'); if (!p.innerHTML) buildChat();
  p.classList.add('open'); p.setAttribute('aria-hidden', 'false');
  connectHost().then(() => { const m = $('#cmode'); if (m) m.textContent = assistantMode() === 'live' ? t('chat_live') : t('chat_offline'); });
  setTimeout(() => $('#cq')?.focus(), 60);
  if (prefill) ask(prefill);
}
function closeChat() { const p = $('#chatPanel'); p.classList.remove('open'); p.setAttribute('aria-hidden', 'true'); }
$('#chatFab').onclick = () => ($('#chatPanel').classList.contains('open') ? closeChat() : openChat());
window.wdOpenChat = openChat;

/* ---------- wishlist hearts (shared across views) ---------- */
document.addEventListener('click', async (e) => {
  const h = e.target.closest('[data-wish]'); if (!h) return;
  e.preventDefault(); await toggleWish(h.dataset.wish);
  h.setAttribute('aria-pressed', String(state.wishlist.includes(h.dataset.wish)));
});

/* ---------- boot ---------- */
route('home', renderHome); route('shop', renderShop); route('product', renderProduct); route('checkout', renderCheckout);
route('track', renderTrack); route('privacy', renderPrivacy); route('account', renderAccount); route('admin', renderAdmin);

function chrome() { renderHeader(); renderFooter(); $('#chatFab').setAttribute('aria-label', t('ask')); }
subscribe((w) => {
  if (w === 'cart' || w === 'wish') { renderHeader(); if ($('#drawer').classList.contains('open')) renderCart(); }
  if (w === 'user') { api.isAdmin().then((a) => { isAdmin = a; renderHeader(); }); }
});
window.addEventListener('wd:route', () => { renderHeader(); closeModal(); });
onLang(() => {
  chrome(); closeModal();
  const p = $('#chatPanel'); const open = p.classList.contains('open'); p.innerHTML = ''; if (open) openChat();
  if ($('#drawer').classList.contains('open')) renderCart();
  render();
});
api.onAuth(() => refreshUser());

(async function boot() {
  if (api.mode === 'demo') { const bar = $('#demoBar'); bar.textContent = t('demo_banner'); bar.hidden = false; const setH = () => document.documentElement.style.setProperty('--demo', bar.offsetHeight + 'px'); setH(); addEventListener('resize', setH); onLang(() => { bar.textContent = t('demo_banner'); }); }
  $('#app').innerHTML = '<div class="wrap" style="padding:80px 0" aria-busy="true"></div>';
  try { await loadCatalog(); } catch (e) { $('#app').innerHTML = `<div class="wrap" style="padding:80px 0"><p class="err">${t('err_generic')}</p></div>`; console.error(e); return; }
  await refreshUser();
  isAdmin = await api.isAdmin();
  chrome();
  startRouter();
})();
