// Account: sign in / sign up, my orders (with fit feedback on delivered pieces), saved size, wishlist,
// and what the WD assistant remembers / is waiting for her approval / return requests.
import { t, L, money, sizeLabel } from '../i18n.js';
import { api, state, refreshUser, productById, ls } from '../store.js';
import { $, $$, esc, toast, productCard } from '../ui.js';
import { timelineHtml } from './track.js';
import { savedBody } from './sizeAdvisor.js';
import { renderAgentExtras } from '../agentUi.js';

const authMsg = (e) => { const m = String(e.message || '') + ' ' + String(e.code || ''); if (/email_send_rate|security purposes/i.test(m)) return t('auth_wait'); if (/rate|too many/i.test(m)) return t('RATE_LIMITED'); if (/UNCONFIRMED/.test(m)) return t('auth_unconfirmed'); return /FAILED|Invalid login/i.test(m) ? t('auth_err') : /EXISTS|registered/i.test(m) ? t('have_account') + ' ✓' : /INVALID|Password|email/i.test(m) ? t('err_required') : t('err_generic'); };

export function renderAccount(app, params) {
  if (!state.user) return renderAuth(app, params);
  let tab = params.tab || 'orders';
  const draw = async () => {
    app.innerHTML = `<div class="wrap" style="max-width:960px">
      <div class="page-head"><div><h1>${t('welcome', { n: esc(state.user.full_name || state.user.email.split('@')[0]) })}</h1><p>${esc(state.user.email)}</p></div>
        <div style="display:flex;gap:8px">${state.user.is_admin ? `<a class="btn soft" href="#admin">${t('nav_admin')}</a>` : ''}<button class="btn ghost" id="out">${t('logout')}</button></div></div>
      <div class="tabs" role="tablist">${[['orders', 'my_orders'], ['wish', 'my_wishlist'], ['size', 'saved_size'], ['assistant', 'acc_assistant'], ['security', 'security']].map(([k, l]) => `<button role="tab" data-tab="${k}" aria-selected="${tab === k}">${t(l)}</button>`).join('')}</div>
      <div id="tabBody"><p class="muted">…</p></div></div>`;
    $('#out').onclick = async () => { await api.signOut(); await refreshUser(); renderAccount(app, {}); };
    $$('.tabs button', app).forEach((b) => (b.onclick = () => { tab = b.dataset.tab; draw(); }));
    const body = $('#tabBody');
    if (tab === 'orders') {
      const orders = await api.myOrders();
      body.innerHTML = orders.length ? `<div style="display:grid;gap:16px">${orders.map((o) => `<div class="order-card">
        <header><div><b>${esc(o.number)}</b> <span class="muted small">· ${new Date(o.created_at).toLocaleDateString()}</span></div><span class="status-pill ${o.status}">${t('st_' + o.status)}</span></header>
        <details><summary class="small link" style="cursor:pointer">${t('track_title')}</summary>${timelineHtml(o)}</details>
        ${o.items.map((i) => `<div class="sumrow small" style="align-items:center;gap:10px;flex-wrap:wrap"><span>${esc(L(i, 'name'))} · ${esc(sizeLabel(i.size))} × ${i.quantity}</span>
          ${o.status === 'delivered' ? `<span class="chips" data-item="${esc(i.id)}"><span class="muted">${t('fit_q')}</span>${['small', 'right', 'large'].map((r) => `<button class="chip" style="min-height:32px" data-fit="${r}">${t('fit_' + r)}</button>`).join('')}</span>` : ''}</div>`).join('')}
        <div class="sumrow"><span>${o.payment_method === 'cod' ? t('pay_cod') : t('pay_card')} · ${t('pay_' + (o.payment_status || 'unpaid'))}</span><b>${money(o.total)}</b></div></div>`).join('')}</div>`
        : `<p class="muted">${t('no_orders')}</p><a class="btn" href="#home">${t('nav_studio')}</a>`;
      body.onclick = async (e) => {
        const b = e.target.closest('[data-fit]'); if (!b) return;
        const wrap = b.closest('[data-item]');
        try { await api.fitFeedback(wrap.dataset.item, b.dataset.fit); $$('.chip', wrap).forEach((c) => c.setAttribute('aria-pressed', String(c === b))); toast(t('fit_thanks')); } catch (_) { toast(t('err_generic')); }
      };
    }
    if (tab === 'wish') {
      const items = state.wishlist.map(productById).filter(Boolean);
      body.innerHTML = items.length ? `<div class="grid">${items.map(productCard).join('')}</div>` : `<p class="muted">—</p><a class="btn" href="#shop">${t('nav_shop')}</a>`;
    }
    if (tab === 'security') {
      body.innerHTML = `<div style="display:grid;gap:18px;max-width:560px">
        ${state.user.is_admin ? `<div class="panel"><h2>🔐 ${t('mfa_title')}</h2><p class="small muted" style="margin:0">${t('admin_code_note')}</p></div>` : ''}
        <div class="panel"><h2>${t('delete_account')}</h2><p class="small muted" style="margin:0">${t('delete_account_note')}</p>
          <button class="btn ghost" id="delAcc" style="color:var(--bad);box-shadow:inset 0 0 0 1px var(--bad)">${t('delete_account')}</button></div>
        <a class="link small" href="#privacy">${t('footer_privacy')}</a></div>`;
      $('#delAcc').addEventListener('click', async (e) => {
        const b = e.currentTarget;
        if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = t('sure'); return; }
        try { await api.deleteAccount(); await refreshUser(); toast(t('deleted_account')); location.hash = '#home'; } catch (_) { toast(t('err_generic')); }
      });
    }

    if (tab === 'assistant') {
      const [mem, acts, reqs] = await Promise.all([api.myMemory(), api.myAgentActions(), api.myReturns()]);
      const pending = acts.filter((a) => a.status === 'pending' && new Date(a.expires_at) > new Date());
      const reqPill = (s) => `<span class="pill ${s === 'approved' ? 'ok' : s === 'rejected' ? 'bad' : 'warn'}">${t('req_' + s)}</span>`;
      body.innerHTML = `<div style="display:grid;gap:18px;max-width:640px">
        ${pending.length ? `<div class="panel"><h2>${t('ag_needs_ok')}</h2><div id="pend" style="display:grid;gap:8px"></div></div>` : ''}
        <div class="panel"><h2>${t('mem_title')}</h2>
          ${mem.length ? `<div class="mem-list">${mem.map((m) => `<div class="mem-row"><span><span class="muted small">${t('mem_' + m.key)}</span><br>${esc(m.value)}</span>
            <button class="btn ghost sm" data-forget="${esc(m.key)}">${t('mem_forget')}</button></div>`).join('')}</div>` : `<p class="muted small" style="margin:0">${t('mem_empty')}</p>`}</div>
        <div class="panel"><h2>${t('req_title')}</h2>
          ${reqs.length ? `<div class="req-list">${reqs.map((r) => `<div class="req-row"><span><b>${esc(r.orders?.number ?? '')}</b> · ${t('req_' + r.kind)}<br>
            <span class="small muted">${esc(r.reason)}</span>${r.admin_note ? `<br><span class="small">${t('req_note')}: ${esc(r.admin_note)}</span>` : ''}</span>${reqPill(r.status)}</div>`).join('')}</div>`
            : `<p class="muted small" style="margin:0">${t('req_empty')}</p>`}</div></div>`;
      if (pending.length) renderAgentExtras($('#pend'), pending.map((a) => ({ type: 'approval', id: a.id, kind: a.kind, number: '', summary_ar: a.summary_ar, summary_en: a.summary_en })));
      body.onclick = async (e) => {
        const f = e.target.closest('[data-forget]'); if (!f) return;
        try { await api.forgetMemory(f.dataset.forget); f.closest('.mem-row').remove(); } catch (_) { toast(t('err_generic')); }
      };
    }

    if (tab === 'size') {
      const b = await savedBody();
      body.innerHTML = `<div class="panel" style="max-width:520px">${b.height ? `<p style="margin:0">${t('height')}: <b>${esc(b.height)}</b> · ${t('weight')}: <b>${esc(b.weight)}</b>${b.bust ? ` · ${t('bust')}: <b>${esc(b.bust)}</b>` : ''}${b.waist ? ` · ${t('waist')}: <b>${esc(b.waist)}</b>` : ''}${b.hips ? ` · ${t('hips')}: <b>${esc(b.hips)}</b>` : ''}</p>
        <p class="muted small" style="margin:0">${t('pref')}: ${t('pref_' + (['snug', 'regular', 'loose'].includes(b.pref) ? b.pref : 'regular'))}${b.usual ? ` · ${t('usual')}: ${esc(b.usual)}` : ''}</p>
        <button class="btn ghost" id="clr">${t('remove')}</button>` : `<p class="muted" style="margin:0">${t('sa_intro')}</p><a class="btn" href="#shop">${t('nav_shop')}</a>`}</div>`;
      $('#clr')?.addEventListener('click', async () => { ls.set('wd-size', {}); await api.saveProfile({ size_profile: null }); draw(); });
    }
  };
  const askCode = (factorId) => {
    app.innerHTML = `<div class="wrap" style="max-width:480px;padding-top:40px"><form class="panel" id="cf2">
      <h1 style="font-size:28px">🔐 ${t('mfa_title')}</h1><p class="small muted" style="margin:0">${t('mfa_scan')}</p>
      <label class="field">${t('mfa_code')}<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required autofocus></label>
      <p class="err" id="cErr" hidden></p><button class="btn block">${t('mfa_verify')}</button></form></div>`;
    $('#cf2').onsubmit = async (e) => {
      e.preventDefault();
      try { await api.mfaVerify(factorId, new FormData(e.target).get('code')); await refreshUser(); renderAccount(app, params); }
      catch (_) { const er = $('#cErr'); er.textContent = t('mfa_wrong'); er.hidden = false; }
    };
  };
  draw();
}

function renderAuth(app, params) {
  let mode = params.mode === 'up' ? 'up' : 'in';
  const draw = () => {
    app.innerHTML = `<div class="wrap" style="max-width:480px;padding-top:40px">
      <form class="panel" id="af" novalidate>
        <h1 style="font-size:32px">${mode === 'in' ? t('login') : t('signup')}</h1>
        ${mode === 'up' ? `<label class="field">${t('full_name')}<input name="full_name" autocomplete="name" required></label><label class="field">${t('phone')}<input name="phone" type="tel" autocomplete="tel"></label>` : ''}
        <label class="field">${t('email')}<input name="email" type="email" autocomplete="email" required></label>
        <label class="field">${t('password')}<input name="password" type="password" autocomplete="${mode === 'in' ? 'current-password' : 'new-password'}" minlength="6" required></label>
        ${mode === 'up' ? `<label class="small" style="display:flex;gap:10px;align-items:center"><input type="checkbox" name="consent"> ${t('consent')} <a class="link" href="#privacy" target="_blank">${t('consent_link')}</a></label>` : ''}
        <p class="err" id="aerr" role="alert" hidden></p>
        <button class="btn block">${mode === 'in' ? t('login') : t('signup')}</button>
        <button type="button" class="link small" id="sw" style="justify-self:center">${mode === 'in' ? t('no_account') : t('have_account')}</button>
        ${api.adminHint ? `<p class="small muted" style="margin:0;text-align:center">${t('demo_admin', { e: api.adminHint.email, p: api.adminHint.password })}</p>` : ''}
      </form></div>`;
    $('#sw').onclick = () => { mode = mode === 'in' ? 'up' : 'in'; draw(); };
    $('#af').onsubmit = async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target)); const er = $('#aerr');
      if (!f.email || !f.password || (mode === 'up' && !f.full_name)) { er.textContent = t('err_required'); er.hidden = false; return; }
      if (mode === 'up' && !f.consent) { er.textContent = t('err_consent'); er.hidden = false; return; }
      if (mode === 'up' && (f.password.length < 8 || !/[A-Za-z]/.test(f.password) || !/\d/.test(f.password))) { er.textContent = t('pw_rule'); er.hidden = false; return; }
      delete f.consent;
      try {
        const r = mode === 'in' ? await api.signIn(f) : await api.signUp(f);
        if (mode === 'up' && api.mode === 'live' && (!r?.user || r.needsConfirm)) { er.textContent = t('auth_check_email'); er.hidden = false; return; }
        // two-step sign-in: ask for the authenticator code when the account has a verified factor
        if (mode === 'in' && api.mfaSupported) {
          const st = await api.mfaStatus().catch(() => null);
          if (st && st.next === 'aal2' && st.current !== 'aal2' && st.factors.length) { askCode(st.factors[0].id); return; }
        }
        await refreshUser();
        // carry the size details saved on this device into the account
        const local = ls.get('wd-size', {}); if (local.height) { try { const p = await api.getProfile(); if (!p?.size_profile) await api.saveProfile({ size_profile: local }); } catch (_) {} }
        if (params.next === 'checkout') { location.hash = '#checkout'; return; }
        renderAccount(app, params);
      } catch (err) { er.textContent = authMsg(err); er.hidden = false; }
    };
  };
  const askCode = (factorId) => {
    app.innerHTML = `<div class="wrap" style="max-width:480px;padding-top:40px"><form class="panel" id="cf2">
      <h1 style="font-size:28px">🔐 ${t('mfa_title')}</h1><p class="small muted" style="margin:0">${t('mfa_scan')}</p>
      <label class="field">${t('mfa_code')}<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required autofocus></label>
      <p class="err" id="cErr" hidden></p><button class="btn block">${t('mfa_verify')}</button></form></div>`;
    $('#cf2').onsubmit = async (e) => {
      e.preventDefault();
      try { await api.mfaVerify(factorId, new FormData(e.target).get('code')); await refreshUser(); renderAccount(app, params); }
      catch (_) { const er = $('#cErr'); er.textContent = t('mfa_wrong'); er.hidden = false; }
    };
  };
  draw();
}
