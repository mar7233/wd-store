// Order tracking: order number + phone -> status timeline (preparing, handed to courier, delivered).
import { t, L, money, sizeLabel } from '../i18n.js';
import { api } from '../store.js';
import { $, esc } from '../ui.js';

const FLOW = ['confirmed', 'preparing', 'shipped', 'out_for_delivery', 'delivered'];
const fmt = (d) => new Date(d).toLocaleString(document.documentElement.lang === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });

export function timelineHtml(o) {
  const closed = ['cancelled', 'returned'].includes(o.status);
  // card orders start awaiting payment, cash-on-delivery orders start awaiting the store's confirmation
  const awaiting = o.status === 'awaiting_confirmation' || (o.events || []).some((e) => e.status === 'awaiting_confirmation');
  const flow = o.status === 'pending_payment' ? ['pending_payment', ...FLOW] : awaiting ? ['awaiting_confirmation', ...FLOW] : FLOW;
  const reached = flow.indexOf(o.status);
  const at = (s) => (o.events || []).filter((e) => e.status === s).pop();
  let steps = flow.map((s, i) => ({ s, cls: closed ? (at(s) ? 'done' : '') : i < reached ? 'done' : i === reached ? (s === 'delivered' ? 'done' : 'now') : '', ev: at(s) }));
  if (closed) steps = steps.filter((x) => x.ev).concat({ s: o.status, cls: 'now', ev: at(o.status) });
  return `<ol class="timeline">${steps.map((x) => `<li class="${x.cls}"><span class="pt">${x.cls === 'done' ? '✓' : ''}</span><div><b>${t('st_' + x.s)}</b>${x.ev ? `<small>${fmt(x.ev.at)}${x.ev.note ? ' · ' + esc(x.ev.note) : ''}</small>` : ''}</div></li>`).join('')}</ol>`;
}

export function renderTrack(app, params) {
  const fromUrl = new URLSearchParams(location.search).get('order');
  const number = params.order || fromUrl || '';
  app.innerHTML = `<div class="wrap" style="max-width:860px">
    <div class="page-head"><div><h1>${t('track_title')}</h1><p>${t('track_sub')}</p></div></div>
    <form class="panel track-form" id="tf">
      <label class="field">${t('order_number')}<input name="number" required placeholder="WD-1001" value="${esc(number)}" autocapitalize="characters"></label>
      <label class="field">${t('phone')}<input name="phone" type="tel" inputmode="tel" required placeholder="01xxxxxxxxx" value="${esc(sessionStorage.getItem('wd-last-phone') || '')}"></label>
      <button class="btn">${t('track_go')}</button>
    </form>
    <div id="tout" style="margin-top:24px" aria-live="polite"></div>
    <div class="size-help" style="margin-top:28px"><span>${t('agent_hint')}</span><button class="btn soft" id="askAgent" style="min-height:40px">${t('ask')}</button></div>
  </div>`;
  const out = $('#tout');
  const run = async (n, ph) => {
    out.innerHTML = '<p class="muted">…</p>';
    let o = null; let limited = false;
    try { o = await api.trackOrder(n, ph); } catch (e) { limited = String(e.message).includes('RATE_LIMITED'); }
    if (!o) { out.innerHTML = `<p class="err">${t(limited ? 'RATE_LIMITED' : 'track_none')}</p>`; return; }
    sessionStorage.setItem('wd-last-phone', ph);
    const payCls = o.payment_status === 'paid' ? 'paid' : o.payment_status === 'failed' ? 'failed' : '';
    out.innerHTML = `<div class="order-card">
      <header><div><b style="font-size:20px">${esc(o.number)}</b><div class="muted small">${fmt(o.created_at)}</div></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap"><span class="status-pill ${o.status}">${t('st_' + o.status)}</span><span class="status-pill ${payCls}">${o.payment_method === 'cod' ? t('pay_cod') : t('pay_card')} · ${t('pay_' + (o.payment_status || 'unpaid'))}</span></div></header>
      ${timelineHtml(o)}
      ${o.carrier || o.tracking_number ? `<p style="margin:0">${o.carrier ? `${t('courier')}: <b>${esc(o.carrier)}</b>` : ''} ${o.tracking_number ? ` · ${t('tracking_no')}: <b>${esc(o.tracking_number)}</b>` : ''}</p>` : ''}
      ${o.zone_days && !['delivered', 'cancelled', 'returned'].includes(o.status) ? `<p class="muted small" style="margin:0">${t('expected', { d: o.zone_days })}</p>` : ''}
      <ul class="small" style="margin:0;padding-inline-start:18px">${(o.items || []).map((i) => `<li>${esc(L(i, 'name'))} · ${esc(sizeLabel(i.size))} × ${i.quantity}</li>`).join('')}</ul>
      <div class="sumrow total"><span>${t('total')}</span><span>${money(o.total)}</span></div>
    </div>`;
  };
  $('#tf').onsubmit = (e) => { e.preventDefault(); const f = new FormData(e.target); run(f.get('number').trim(), f.get('phone').trim()); };
  $('#askAgent').onclick = () => window.wdOpenChat && window.wdOpenChat();
  if (number && sessionStorage.getItem('wd-last-phone')) run(number, sessionStorage.getItem('wd-last-phone'));
}
