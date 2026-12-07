// Admin: orders by status (move them through preparing -> courier -> delivered), stock, fit feedback, AI agent.
import { t, L, money, sizeLabel } from '../i18n.js';
import { api, state, loadCatalog, productBySlug } from '../store.js';
import { $, $$, esc, toast, openModal } from '../ui.js';
import { orderMessage, waPhone } from '../../supabase/functions/_shared/orderMessages.js';
import { couponError } from './checkout.js';
import { renderProductsTab } from './adminProducts.js';
import { renderAgentTab } from './adminAgent.js';

const SITE = () => location.href.split('#')[0].split('?')[0].replace(/index\.html$/, '').replace(/\/$/, '');
const waLink = (o, status) => { const to = waPhone(o.phone); return to ? `https://wa.me/${to}?text=${encodeURIComponent(orderMessage({ ...o, status: status || o.status }, SITE()))}` : ''; };
function showWa(o, status) {
  const link = waLink(o, status);
  openModal(`<h2>💬 ${t('wa_preview')}</h2><p class="small muted" style="margin:0">${esc(o.full_name)} · ${esc(o.phone)}</p>
    <div class="msg bot" style="max-width:none;background:#e7f6dd;border-color:#cfe8bf">${esc(orderMessage({ ...o, status: status || o.status }, SITE()))}</div>
    ${api.mode === 'demo' ? `<p class="small muted" style="margin:0">${t('wa_demo_note')}</p>` : ''}
    ${link ? `<a class="btn" href="${esc(link)}" target="_blank" rel="noopener">${t('wa_send')}</a>` : ''}`);
}
const fmtDate = (d) => (d ? new Date(d).toLocaleString() : '—');

const ALL = ['pending_payment', 'awaiting_confirmation', 'confirmed', 'preparing', 'shipped', 'out_for_delivery', 'delivered', 'cancelled', 'returned'];

// Second step for staff: a 6-digit code sent to the admin's email (valid for one sign-in, admin access lasts 12 hours)
function adminCodeGate(app, params) {
  const email = state.user?.email || '';
  app.innerHTML = `<div class="wrap" style="max-width:480px;padding:60px 0"><div class="panel" style="display:grid;gap:12px">
    <h1 style="font-size:28px">🔐 ${t('admin_code_title')}</h1>
    <p class="small muted" style="margin:0">${t('admin_code_text', { e: esc(email) })}</p>
    <button class="btn" id="sendCode">${t('admin_code_send')}</button>
    <form id="codeF" hidden style="display:grid;gap:10px">
      <label class="field">${t('mfa_code')}<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="8" pattern="[0-9]{6,8}" required></label>
      <button class="btn">${t('mfa_verify')}</button></form>
    <p class="err" id="codeErr" role="alert" hidden></p></div></div>`;
  const err = (m) => { const e = $('#codeErr'); e.textContent = m; e.hidden = false; };
  $('#sendCode').onclick = async (ev) => {
    const b = ev.currentTarget; b.disabled = true;
    try { await api.adminSendCode(); $('#codeF').hidden = false; b.textContent = t('admin_code_resend'); toast(t('admin_code_sent')); $('#codeF input').focus(); }
    catch (e) { err(/rate|seconds|too many/i.test(String(e?.message)) ? t('RATE_LIMITED') : t('err_generic')); }
    finally { setTimeout(() => { b.disabled = false; }, 30000); }
  };
  $('#codeF').onsubmit = async (ev) => {
    ev.preventDefault();
    try { await api.adminVerifyCode(new FormData(ev.target).get('code')); renderAdmin(app, params); }
    catch (_) { err(t('mfa_wrong')); }
  };
}

export async function renderAdmin(app, params) {
  if (await api.adminNeedsMfa()) return adminCodeGate(app, params);
  if (!(await api.isAdmin())) {
    app.innerHTML = `<div class="wrap" style="padding:80px 0;display:grid;gap:14px;justify-items:start"><h1>${t('admin_title')}</h1><p>${t('not_admin')}</p><a class="btn" href="#account">${t('login')}</a></div>`;
    return;
  }
  let tab = params.tab || 'orders', filter = '';
  const draw = async () => {
    app.innerHTML = `<div class="wrap"><div class="page-head"><h1>${t('admin_title')}</h1></div>
      <div class="tabs" role="tablist">${[['orders', 'orders'], ['products', 'products_tab'], ['coupons', 'coupons'], ['whatsapp', 'whatsapp'], ['stock', 'stock'], ['feedback', 'feedback'], ['agent', 'agent_tab'], ['audit', 'audit']].map(([k, l]) => `<button role="tab" data-tab="${k}" aria-selected="${tab === k}">${t(l)}</button>`).join('')}</div>
      <div id="ab"><p class="muted">…</p></div></div>`;
    $$('.tabs button', app).forEach((b) => (b.onclick = () => { tab = b.dataset.tab; draw(); }));
    const body = $('#ab');

    if (tab === 'orders') {
      const orders = await api.adminOrders(filter || null);
      body.innerHTML = `<div class="chips" id="sf" style="margin-bottom:16px"><button class="chip" data-s="" aria-pressed="${!filter}">${t('all')}</button>${ALL.map((s) => `<button class="chip" data-s="${s}" aria-pressed="${filter === s}">${t('st_' + s)}</button>`).join('')}</div>
        ${orders.length ? `<div style="display:grid;gap:14px">${orders.map((o) => `<div class="order-card" data-id="${esc(o.id)}">
          <header><div><b>${esc(o.number)}</b> <span class="muted small">· ${new Date(o.created_at).toLocaleString()}</span><div class="small">${esc(o.full_name)} · <a href="tel:${esc(o.phone)}">${esc(o.phone)}</a> · ${esc([o.address?.city, o.address?.area, o.address?.line1].filter(Boolean).join('، '))}</div></div>
            <div style="display:flex;gap:6px;flex-wrap:wrap"><span class="status-pill ${o.status}">${t('st_' + o.status)}</span><span class="status-pill ${o.payment_status}">${o.payment_method === 'cod' ? t('pay_cod') : t('pay_card')} · ${t('pay_' + o.payment_status)}</span><b>${money(o.total)}</b></div></header>
          ${o.coupon_code ? `<div class="small">🏷️ ${esc(o.coupon_code)} · −${money(o.coupon_discount)}</div>` : ''}
          <div class="small">${(o.items || []).map((i) => `${esc(L(i, 'name'))} (${esc(sizeLabel(i.size))}) × ${i.quantity}`).join(' · ')}</div>
          ${['cancelled', 'returned'].includes(o.status) ? '' : `<form class="row2 set" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr));align-items:end">
            <label class="field">${t('set_status')}<select name="status">${ALL.filter((s) => s !== 'pending_payment').map((s) => `<option value="${s}" ${s === o.status ? 'selected' : ''}>${t('st_' + s)}</option>`).join('')}</select></label>
            <label class="field">${t('courier')}<input name="carrier" value="${esc(o.carrier || '')}" placeholder="Bosta / Aramex"></label>
            <label class="field">${t('tracking_no')}<input name="tracking" value="${esc(o.tracking_number || '')}"></label>
            <label class="field">${t('note')}<input name="note"></label>
            <button class="btn">${t('save')}</button></form>`}
          ${o.status === 'awaiting_confirmation' ? `<div class="small" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${t('confirm_hint')}
            <button type="button" class="btn sm" data-confirm="${esc(o.id)}">✓ ${t('confirm_order')}</button></div>` : ''}
          <div><button type="button" class="link small" data-wa="${esc(o.id)}">💬 ${t('wa_send')}${o.whatsapp_opt_in === false ? ' (✕)' : ''}</button></div>
        </div>`).join('')}</div>` : `<p class="muted">${t('no_orders')}</p>`}`;
      $('#sf').onclick = (e) => { const c = e.target.closest('[data-s]'); if (c) { filter = c.dataset.s; draw(); } };
      $$('form.set', body).forEach((fm) => (fm.onsubmit = async (e) => {
        e.preventDefault(); const f = Object.fromEntries(new FormData(fm)); const id = fm.closest('[data-id]').dataset.id;
        try {
          await api.adminSetStatus(id, f.status, f.note || null, f.carrier || null, f.tracking || null); toast('✓'); await draw();
          const o = orders.find((x) => x.id === id);
          if (o && o.whatsapp_opt_in !== false) showWa({ ...o, carrier: f.carrier || o.carrier, tracking_number: f.tracking || o.tracking_number }, f.status);
        } catch (err) { toast(String(err.message || t('err_generic'))); }
      }));
      body.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-wa]'); if (b) showWa(orders.find((x) => x.id === b.dataset.wa));
        // one-click confirmation of a cash-on-delivery order after calling the customer
        const c = e.target.closest('[data-confirm]');
        if (c) {
          c.disabled = true;
          try {
            await api.adminSetStatus(c.dataset.confirm, 'confirmed', null, null, null); toast('✓'); await draw();
            const o = orders.find((x) => x.id === c.dataset.confirm);
            if (o && o.whatsapp_opt_in !== false) showWa(o, 'confirmed');
          } catch (err) { c.disabled = false; toast(String(err.message || t('err_generic'))); }
        }
      });
    }

    if (tab === 'products') await renderProductsTab(body);
    if (tab === 'agent') await renderAgentTab(body);

    if (tab === 'audit') {
      const rows = await api.adminAudit();
      const fmtChange = (c) => Object.entries(c || {}).map(([k, v]) => `${esc(k)}: ${v && typeof v === 'object' && 'to' in v ? `${esc(JSON.stringify(v.from ?? '—'))} → ${esc(JSON.stringify(v.to))}` : esc(JSON.stringify(v))}`).join('<br>');
      body.innerHTML = rows.length ? `<div class="scroll"><table class="tbl"><thead><tr><th>${t('when')}</th><th>${t('actor')}</th><th>${t('what')}</th></tr></thead><tbody>
        ${rows.map((r) => `<tr><td class="small" style="white-space:nowrap">${fmtDate(r.at)}</td><td class="small">${esc(r.actor || r.actor_role || 'system')}${r.ip ? `<div class="muted">${esc(r.ip)}</div>` : ''}</td>
          <td class="small"><b>${esc(r.action)} · ${esc(r.table_name)}</b> <span class="muted" dir="ltr">${esc(r.row_id || '')}</span><div class="muted" style="max-width:640px;overflow-wrap:anywhere">${fmtChange(r.changes)}</div></td></tr>`).join('')}</tbody></table></div>` : `<p class="muted">—</p>`;
    }

    if (tab === 'coupons') {
      const list = await api.adminCoupons();
      const kindTxt = (c) => (c.kind === 'percent' ? `${+c.value}%` : c.kind === 'fixed' ? money(c.value) : t('kind_free_shipping'));
      body.innerHTML = `<form class="panel" id="cf" style="margin-bottom:20px">
          <h2>${t('add_coupon')}</h2>
          <div class="row2" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">
            <label class="field">${t('coupon')}<input name="code" required placeholder="RAMADAN15" style="text-transform:uppercase"></label>
            <label class="field">${t('kind')}<select name="kind"><option value="percent">${t('kind_percent')}</option><option value="fixed">${t('kind_fixed')}</option><option value="free_shipping">${t('kind_free_shipping')}</option></select></label>
            <label class="field">${t('value')}<input name="value" type="number" min="0" step="1" value="10"></label>
            <label class="field">${t('min_order')}<input name="min_subtotal" type="number" min="0" value="0"></label>
            <label class="field">${t('max_uses')} <small class="muted">${t('optional')}</small><input name="max_uses" type="number" min="1"></label>
            <label class="field">${t('starts')} <small class="muted">${t('optional')}</small><input name="starts_at" type="datetime-local"></label>
            <label class="field">${t('ends')} <small class="muted">${t('optional')}</small><input name="ends_at" type="datetime-local"></label>
            <label class="field">${t('note')}<input name="note"></label>
          </div>
          <div style="display:flex;gap:18px;flex-wrap:wrap" class="small"><label><input type="checkbox" name="once_per_phone" checked> ${t('once_phone')}</label><label><input type="checkbox" name="active" checked> ${t('active')}</label></div>
          <p class="err" id="cfErr" hidden></p>
          <button class="btn">${t('save')}</button></form>
        <div class="scroll"><table class="tbl"><thead><tr><th>${t('coupon')}</th><th>${t('kind')}</th><th>${t('min_order')}</th><th class="num">${t('uses')}</th><th>${t('ends')}</th><th>${t('active')}</th><th></th></tr></thead><tbody>
        ${list.map((c) => `<tr><td><b>${esc(c.code)}</b><div class="muted small">${esc(c.note || '')}</div></td><td>${kindTxt(c)}${c.once_per_phone ? `<div class="muted small">${t('once_phone')}</div>` : ''}</td><td>${money(c.min_subtotal)}</td>
          <td class="num">${c.uses}${c.max_uses ? ' / ' + c.max_uses : ''}</td><td class="small">${fmtDate(c.ends_at)}</td>
          <td><input type="checkbox" data-act="${esc(c.code)}" ${c.active ? 'checked' : ''} aria-label="${t('active')}"></td><td><button class="link small" data-edit="${esc(c.code)}">✎</button></td></tr>`).join('')}
        </tbody></table></div>`;
      const fm = $('#cf');
      const toLocal = (d) => (d ? new Date(d).toISOString().slice(0, 16) : '');
      body.addEventListener('click', (e) => {
        const ed = e.target.closest('[data-edit]'); if (!ed) return;
        const c = list.find((x) => x.code === ed.dataset.edit);
        ['code', 'kind', 'value', 'min_subtotal', 'max_uses', 'note'].forEach((k) => (fm.elements[k].value = c[k] ?? ''));
        fm.elements.starts_at.value = toLocal(c.starts_at); fm.elements.ends_at.value = toLocal(c.ends_at);
        fm.elements.once_per_phone.checked = c.once_per_phone; fm.elements.active.checked = c.active; fm.scrollIntoView({ behavior: 'smooth' });
      });
      body.addEventListener('change', async (e) => {
        const a = e.target.closest('[data-act]'); if (!a) return;
        const c = list.find((x) => x.code === a.dataset.act);
        try { await api.adminSaveCoupon({ ...c, active: a.checked }); toast('✓'); } catch (err) { toast(couponError(err.message)); }
      });
      fm.onsubmit = async (e) => {
        e.preventDefault(); const f = Object.fromEntries(new FormData(fm));
        const iso = (v) => (v ? new Date(v).toISOString() : null);
        try {
          await api.adminSaveCoupon({ ...f, once_per_phone: !!f.once_per_phone, active: !!f.active, starts_at: iso(f.starts_at), ends_at: iso(f.ends_at) });
          toast('✓'); draw();
        } catch (err) { const el = $('#cfErr'); el.textContent = couponError(err.message); el.hidden = false; }
      };
    }

    if (tab === 'whatsapp') {
      const list = await api.adminNotifications();
      const cls = { sent: 'paid', failed: 'failed', skipped: '', demo: 'pending_payment' };
      body.innerHTML = `${api.mode === 'demo' ? `<p class="small muted">${t('wa_demo_note')}</p>` : ''}
        ${list.length ? `<div style="display:grid;gap:12px">${list.map((n) => `<div class="order-card">
          <header><div><b>${esc(n.number || '')}</b> <span class="muted small">· ${fmtDate(n.created_at)} · ${esc(n.to_phone || '—')}</span></div><span class="status-pill ${cls[n.status] || ''}">${t('n_' + n.status)}${n.error ? ' · ' + esc(n.error) : ''}</span></header>
          ${n.body ? `<div class="msg bot" style="max-width:none;background:#e7f6dd;border-color:#cfe8bf">${esc(n.body)}</div>` : ''}
          ${n.status !== 'sent' && n.to_phone && n.body ? `<a class="link small" target="_blank" rel="noopener" href="https://wa.me/${esc(n.to_phone)}?text=${encodeURIComponent(n.body)}">💬 ${t('wa_send')}</a>` : ''}
        </div>`).join('')}</div>` : `<p class="muted">—</p>`}`;
    }

    if (tab === 'stock') {
      await loadCatalog();
      body.innerHTML = `<div class="scroll"><table class="tbl"><thead><tr><th></th><th>${t('all_products')}</th><th class="num">${t('total')}</th><th>${t('stock')}</th></tr></thead><tbody>
        ${state.catalog.products.map((p) => `<tr><td><img src="${esc(p.image)}" alt="" style="width:40px;height:50px;object-fit:cover;border-radius:6px"></td><td>${esc(L(p, 'name'))}<div class="muted small">${esc(p.slug)}</div></td><td class="num">${money(p.price)}</td>
          <td><div style="display:flex;gap:8px;flex-wrap:wrap">${p.variants.map((v) => `<label class="small" style="display:grid;gap:2px">${esc(sizeLabel(v.size))}<input type="number" min="0" value="${v.stock}" data-v="${esc(v.id)}" style="width:68px;${v.stock === 0 ? 'border-color:var(--bad)' : v.stock <= 2 ? 'border-color:var(--warn)' : ''}"></label>`).join('')}</div></td></tr>`).join('')}
        </tbody></table></div>`;
      body.onchange = async (e) => { const i = e.target.closest('[data-v]'); if (!i) return; try { await api.adminSetStock(i.dataset.v, +i.value); await loadCatalog(); toast('✓'); } catch (_) { toast(t('err_generic')); } };
    }

    if (tab === 'feedback') {
      const rows = await api.adminFeedback();
      body.innerHTML = rows.length ? `<table class="tbl"><thead><tr><th>${t('all_products')}</th><th class="num">${t('fit_small')}</th><th class="num">${t('fit_right')}</th><th class="num">${t('fit_large')}</th></tr></thead><tbody>
        ${rows.map((r) => { const p = productBySlug(r.slug); return `<tr><td>${esc(p ? L(p, 'name') : r.slug)}</td><td class="num">${r.small}</td><td class="num">${r.right}</td><td class="num">${r.large}</td></tr>`; }).join('')}</tbody></table>
        <p class="small muted">${t('fit_thanks')}</p>` : `<p class="muted">—</p>`;
    }
  };
  draw();
}
