// Checkout: customer details, shipping zone, cash on delivery or card (Paymob), success screen.
import { t, L, money, sizeLabel, getLang } from '../i18n.js';
import { api, state, cartTotals, clearCart, variantById, subscribe, ls } from '../store.js';
import { $, esc, openModal, closeModal } from '../ui.js';

// COUPON_MIN:1500 -> translated message
export const couponError = (m) => { const [code, n] = String(m || '').split(':'); return code.startsWith('COUPON_') ? t(code, { n: n ? Math.round(+n) : '' }) : code.includes('RATE_LIMITED') ? t('RATE_LIMITED') : t('err_generic'); };

// Card payments show only when Paymob is connected (VITE_CARD_PAYMENTS=1) or in demo mode, where they are simulated
const CARD_ON = () => api.mode === 'demo' || import.meta.env.VITE_CARD_PAYMENTS === '1';

export function renderCheckout(app) {
  if (!state.cart.length) {
    app.innerHTML = `<div class="wrap" style="padding:80px 0;display:grid;gap:16px;justify-items:start"><h1>${t('checkout_title')}</h1><p class="muted">${t('cart_empty')}</p><a class="btn" href="#home">${t('nav_studio')}</a></div>`;
    return;
  }
  // orders need an account (the database refuses anonymous orders too)
  if (!state.user) {
    app.innerHTML = `<div class="wrap" style="max-width:520px;padding:80px 0;display:grid;gap:16px;justify-items:start">
      <h1>${t('checkout_title')}</h1><p>🔒 ${t('login_to_order')}</p>
      <div style="display:flex;gap:10px;flex-wrap:wrap"><a class="btn" href="#account?next=checkout">${t('login')}</a>
      <a class="btn ghost" href="#account?next=checkout&mode=up">${t('signup')}</a></div></div>`;
    return;
  }
  const saved = ls.get('wd-customer', {});
  const zones = state.catalog.zones;
  app.innerHTML = `<div class="wrap"><div class="page-head"><h1>${t('checkout_title')}</h1></div>
    <div class="co">
      <form class="panel" id="coForm" novalidate>
        <h2>${t('your_info')}</h2>
        <p class="small muted" style="margin:0">${t('welcome', { n: esc(state.user.full_name || state.user.email) })}</p>
        <div class="row2">
          <label class="field">${t('full_name')} *<input name="full_name" autocomplete="name" required value="${esc(saved.full_name || state.user?.full_name || '')}"></label>
          <label class="field">${t('phone')} *<input name="phone" type="tel" inputmode="tel" autocomplete="tel" required placeholder="01xxxxxxxxx" value="${esc(saved.phone || state.user?.phone || '')}"></label>
        </div>
        <label class="field">${t('email')} <small class="muted">${t('optional')}</small><input name="email" type="email" autocomplete="email" value="${esc(saved.email || state.user?.email || '')}"></label>
        <label class="field">${t('zone')} *<select name="zone_id" id="zone">${zones.map((z) => `<option value="${z.id}" ${z.id === saved.zone_id ? 'selected' : ''}>${esc(L(z, 'name'))} · ${money(z.fee)} · ${z.days}</option>`).join('')}</select></label>
        <div class="row2">
          <label class="field">${t('city')} *<input name="city" autocomplete="address-level2" required value="${esc(saved.address?.city || '')}"></label>
          <label class="field">${t('area')}<input name="area" value="${esc(saved.address?.area || '')}"></label>
        </div>
        <label class="field">${t('address')} *<input name="line1" autocomplete="street-address" required value="${esc(saved.address?.line1 || '')}"></label>
        <label class="field">${t('notes')}<textarea name="notes"></textarea></label>
        <label class="small" style="display:flex;gap:10px;align-items:center"><input type="checkbox" name="wa" ${saved.whatsapp_opt_in === false ? '' : 'checked'}> 💬 ${t('wa_opt')}</label>
        <label class="small" style="display:flex;gap:10px;align-items:center"><input type="checkbox" name="consent" required> ${t('consent')} <a class="link" href="#privacy" target="_blank">${t('consent_link')}</a></label>
        <h2 style="margin-top:8px">${t('payment')}</h2>
        <div class="pay">
          <label><input type="radio" name="payment" value="cod" checked> 💵 ${t('pay_cod')}</label>
          ${CARD_ON() ? `<label><input type="radio" name="payment" value="card"> 💳 ${t('pay_card')}</label>` : ''}
        </div>
        <p class="err" id="coErr" role="alert" hidden></p>
        <button class="btn block" id="placeBtn">${t('place_order')}</button>
      </form>
      <aside class="panel summary" id="summary"></aside>
    </div></div>`;

  let coupon = ls.get('wd-coupon', null);
  let couponMsg = '';
  const drawSummary = () => {
    const zone = zones.find((z) => z.id === $('#zone').value) || zones[0];
    const tot = cartTotals(zone.fee, coupon);
    $('#summary').innerHTML = `<h2>${t('cart')}</h2>
      ${tot.lines.map((l) => `<div class="line" style="grid-template-columns:56px 1fr auto"><img src="${esc(l.p.image)}" alt="" style="width:56px;height:70px"><div><div class="nm">${esc(L(l.p, 'name'))}</div><div class="muted small">${esc(sizeLabel(l.v.size))} × ${l.quantity}</div></div><b>${money(l.sum)}</b></div>`).join('')}
      <div class="sumrow"><span>${t('subtotal')}</span><span>${money(tot.subtotal)}</span></div>
      ${tot.discount ? `<div class="sumrow" style="color:var(--ok)"><span>${t('discount')}</span><span>−${money(tot.discount)}</span></div>` : ''}
      ${coupon && tot.couponOff ? `<div class="sumrow" style="color:var(--ok)"><span>${t('coupon_line', { c: esc(coupon.code) })}</span><span>−${money(tot.couponOff)}</span></div>` : ''}
      <div class="sumrow"><span>${t('shipping')}</span><span>${tot.shipping ? money(tot.shipping) : coupon && tot.couponOk && coupon.kind === 'free_shipping' ? t('coupon_free_ship') : t('free')}</span></div>
      <div class="sumrow total"><span>${t('total')}</span><span>${money(tot.total)}</span></div>
      <p class="small muted" style="margin:0">${t('expected', { d: zone.days })}</p>
      <div class="coupon">${coupon
        ? `<div class="sumrow" style="align-items:center"><span class="status-pill paid">🏷️ ${esc(coupon.code)}</span><button type="button" class="link small" id="cpRm">${t('coupon_remove')}</button></div>
           ${!tot.couponOk ? `<p class="err small">${t('COUPON_MIN', { n: Math.round(coupon.min_subtotal) })}</p>` : ''}`
        : `<form id="cpForm" style="display:flex;gap:8px"><label class="field" style="flex:1"><span class="small">${t('coupon')}</span><input name="code" placeholder="${t('coupon_ph')}" autocapitalize="characters" autocomplete="off" style="text-transform:uppercase"></label><button class="btn soft" style="align-self:end">${t('coupon_apply')}</button></form>`}
        ${couponMsg ? `<p class="small ${couponMsg.ok ? '' : 'err'}" style="margin:6px 0 0;${couponMsg.ok ? 'color:var(--ok)' : ''}" role="status">${esc(couponMsg.text)}</p>` : ''}</div>`;
    $('#cpRm')?.addEventListener('click', () => { coupon = null; couponMsg = ''; ls.set('wd-coupon', null); drawSummary(); });
    $('#cpForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = new FormData(e.target).get('code').trim(); if (!code) return;
      const base = tot.subtotal - tot.discount;
      let r; try { r = await api.quoteCoupon(code, base, $('[name=phone]').value); } catch (_) { r = { valid: false, error: '' }; }
      if (r.valid) { coupon = { code: r.code, kind: r.kind, value: +r.value, min_subtotal: +r.min_subtotal }; ls.set('wd-coupon', coupon); couponMsg = { ok: true, text: t('coupon_ok', { c: r.code }) }; }
      else couponMsg = { ok: false, text: couponError(r.error) };
      drawSummary();
    });
  };
  $('#zone').onchange = drawSummary;
  drawSummary();
  const unsub = subscribe((w) => { if (w === 'cart') state.cart.length ? drawSummary() : renderCheckout(app); });

  $('#coForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const errEl = $('#coErr'); const show = (m) => { errEl.textContent = m; errEl.hidden = false; errEl.scrollIntoView({ block: 'center' }); };
    if (!f.full_name.trim() || !f.city.trim() || !f.line1.trim() || !f.phone.trim()) return show(t('err_required'));
    const digits = f.phone.replace(/\D/g, '').replace(/^20/, '');
    if (!/^0?1\d{9}$/.test(digits)) return show(t('err_phone'));
    if (!f.consent) return show(t('err_consent'));
    errEl.hidden = true;
    const customer = { full_name: f.full_name.trim(), phone: f.phone.trim(), email: f.email.trim() || null, zone_id: f.zone_id, address: { city: f.city.trim(), area: f.area.trim(), line1: f.line1.trim() }, notes: f.notes.trim() || null, locale: getLang(), whatsapp_opt_in: !!f.wa };
    ls.set('wd-customer', { ...customer, notes: undefined });
    const btn = $('#placeBtn'); btn.disabled = true; btn.textContent = t('placing');
    try {
      const items = state.cart.map((i) => ({ variant_id: i.variant_id, quantity: i.quantity, look_id: i.look_id || null }));
      const tot = cartTotals(0, coupon);
      const order = await api.placeOrder(items, customer, f.payment, coupon && tot.couponOk ? coupon.code : null);
      clearCart(); ls.set('wd-coupon', null);
      if (f.payment === 'card') {
        const pay = await api.startCardPayment(order, customer.phone);
        if (pay.url) { location.href = pay.url; return; }
        // demo mode: simulate the gateway
        openModal(`<h2>${t('demo_pay_title')}</h2><p>${t('demo_pay_text')}</p><p><b>${esc(order.number)}</b> · ${money(order.total)}</p>
          <div class="row2"><button class="btn" data-ok="1">${t('demo_pay_ok')}</button><button class="btn ghost" data-ok="0">${t('demo_pay_fail')}</button></div>`, (box) => {
          box.addEventListener('click', async (ev) => { const b = ev.target.closest('[data-ok]'); if (!b) return; await api.demoPay(order.number, b.dataset.ok === '1'); closeModal(); success(app, order, customer.phone); });
        });
      } else success(app, order, customer.phone);
    } catch (err) {
      btn.disabled = false; btn.textContent = t('place_order');
      const m = String(err.message || err.code || '');
      if (m.includes('COUPON_')) { coupon = null; ls.set('wd-coupon', null); couponMsg = { ok: false, text: couponError(m.slice(m.indexOf('COUPON_'))) }; drawSummary(); show(couponMsg.text); }
      else if (m.includes('OUT_OF_STOCK')) { const id = m.split('OUT_OF_STOCK:')[1]?.trim(); const hit = id && variantById(id); show(t('err_stock', { x: hit ? `${L(hit.p, 'name')} (${sizeLabel(hit.v.size)})` : (id || '') })); }
      else if (m.includes('RATE_LIMITED')) show(t('RATE_LIMITED'));
      else if (m.includes('PHONE')) show(t('err_phone'));
      else if (m.includes('REQUIRED')) show(t('err_required'));
      else show(t('err_generic'));
    }
  };
  return unsub;
}

function success(app, order, phone) {
  sessionStorage.setItem('wd-last-phone', phone);
  app.innerHTML = `<div class="wrap" style="padding:70px 0;max-width:640px;display:grid;gap:18px;justify-items:start">
    <span class="seal" style="width:64px;height:64px"><svg style="width:44px;height:46px"><use href="#mk"/></svg></span>
    <h1>${t('order_ok_title')}</h1>
    <p style="font-size:18px">${t('order_ok_text', { n: `<b>${esc(order.number)}</b>` })}</p>
    <p class="muted" style="margin:0">${t('total')}: ${money(order.total)} · ${order.payment_method === 'cod' ? t('pay_cod') : t('pay_card')}</p>
    <div style="display:flex;gap:10px;flex-wrap:wrap"><a class="btn" href="#track?order=${encodeURIComponent(order.number)}">${t('track_this')}</a><a class="btn ghost" href="#home">${t('continue_shopping')}</a></div>
  </div>`;
  window.scrollTo(0, 0);
}
