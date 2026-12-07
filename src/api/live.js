// Supabase backend adapter. Same interface as demo.js.
import { createClient } from '@supabase/supabase-js';

export function createLive(url, anonKey) {
  const sb = createClient(url, anonKey);
  const fail = (error) => { if (error) { const e = new Error(error.message); e.code = error.code || error.message; throw e; } };
  const authCbs = new Set();
  sb.auth.onAuthStateChange((_e, session) => {
    const u = session?.user;
    authCbs.forEach((f) => f(u ? { id: u.id, email: u.email } : null));
  });

  const mapProduct = (r) => ({
    id: r.id, slug: r.slug, cat: r.category_id, sort: r.sort, active: r.is_active,
    name_ar: r.name_ar, name_en: r.name_en, desc_ar: r.desc_ar, desc_en: r.desc_en,
    color_ar: r.color_ar, color_en: r.color_en, hex: r.color_hex, price: Number(r.price), fit: r.fit,
    fit_bias: Number(r.fit_bias || 0), image: (r.image_url || '').replace(/^\/(?=assets)/, ''),
    variants: r.product_variants.sort((a, b) => a.sort - b.sort).map((v) => ({ id: v.id, size: v.size, stock: v.stock, sort: v.sort })),
  });

  return {
    mode: 'live',
    sb,
    async getCatalog() {
      const [p, z, s] = await Promise.all([
        sb.from('products').select('*, product_variants(id,size,stock,sort)').eq('is_active', true).order('sort'),
        sb.from('shipping_zones').select('*').order('sort'),
        sb.from('settings').select('*'),
      ]);
      fail(p.error); fail(z.error);
      const settings = Object.fromEntries((s.data || []).map((r) => [r.key, Number(r.value)]));
      return {
        products: p.data.map(mapProduct),
        zones: z.data.map((r) => ({ ...r, fee: Number(r.fee) })),
        settings: { free_shipping_over: settings.free_shipping_over ?? 2500, bundle_discount: settings.bundle_discount ?? 0.1 },
      };
    },
    async getUser() {
      const { data } = await sb.auth.getUser();
      if (!data.user) return null;
      const { data: p } = await sb.from('profiles').select('*').eq('id', data.user.id).single();
      return { id: data.user.id, email: data.user.email, full_name: p?.full_name, phone: p?.phone, is_admin: !!p?.is_admin };
    },
    onAuth(cb) { authCbs.add(cb); },
    async signUp({ email, password, full_name, phone }) {
      const { data, error } = await sb.auth.signUp({ email, password, options: { data: { full_name, phone }, emailRedirectTo: location.origin + location.pathname + '#account' } });
      fail(error);
      return { user: data.user, needsConfirm: !data.session };
    },
    async signIn({ email, password }) {
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) {
        // tell an unconfirmed email apart from a wrong password
        const unconfirmed = error.code === 'email_not_confirmed' || /not confirmed/i.test(error.message || '');
        const e = new Error(unconfirmed ? 'EMAIL_UNCONFIRMED' : 'AUTH_FAILED'); e.code = e.message; throw e;
      }
      return { user: data.user };
    },
    async signOut() {
      await sb.auth.signOut();
      try { sessionStorage.removeItem('wd-conv-fab'); sessionStorage.removeItem('wd-conv-studio'); } catch (_) { /* private mode */ }
    },
    async getProfile() {
      const { data: u } = await sb.auth.getUser(); if (!u.user) return null;
      const { data } = await sb.from('profiles').select('full_name,phone,size_profile').eq('id', u.user.id).single();
      return data;
    },
    async saveProfile(patch) {
      const { data: u } = await sb.auth.getUser(); if (!u.user) return;
      const allowed = Object.fromEntries(Object.entries(patch).filter(([k]) => ['full_name', 'phone', 'size_profile', 'locale'].includes(k)));
      fail((await sb.from('profiles').update(allowed).eq('id', u.user.id)).error);
    },

    async placeOrder(items, customer, payment, coupon) {
      const { data, error } = await sb.rpc('place_order', { p_items: items, p_customer: customer, p_payment: payment, p_coupon: coupon || null });
      fail(error);
      return data;
    },
    async startCardPayment(order, phone) {
      const { data, error } = await sb.functions.invoke('paymob-intention', { body: { order_id: order.id, phone } });
      fail(error); if (!data?.url) throw new Error('PAYMOB_ERROR');
      return { url: data.url };
    },
    async trackOrder(number, phone) {
      const { data, error } = await sb.rpc('track_order', { p_number: number, p_phone: phone });
      fail(error); return data;
    },
    async myOrders() {
      const { data, error } = await sb.from('orders')
        .select('id,number,status,payment_method,payment_status,total,carrier,tracking_number,created_at,order_items(id,name_ar,name_en,size,quantity,product_id),order_events(status,note,created_at)')
        .order('created_at', { ascending: false });
      fail(error);
      return data.map((o) => ({ ...o, items: o.order_items, events: o.order_events.map((e) => ({ ...e, at: e.created_at })) }));
    },

    async getWishlist() {
      const { data: u } = await sb.auth.getUser(); if (!u.user) return null;
      const { data } = await sb.from('wishlist').select('product_id');
      return (data || []).map((r) => r.product_id);
    },
    async toggleWishlist(productId) {
      const { data: u } = await sb.auth.getUser(); if (!u.user) return null;
      const { data: has } = await sb.from('wishlist').select('product_id').eq('product_id', productId).maybeSingle();
      if (has) await sb.from('wishlist').delete().eq('product_id', productId);
      else await sb.from('wishlist').insert({ user_id: u.user.id, product_id: productId });
      return this.getWishlist();
    },
    async stockAlert(variantId, email) {
      const { error } = await sb.from('stock_alerts').insert({ variant_id: variantId, email });
      if (error && !/duplicate/.test(error.message)) fail(error);
    },
    async fitFeedback(itemId, result) { fail((await sb.rpc('submit_fit_feedback', { p_item: itemId, p_result: result })).error); },

    // is_admin() in the database also requires a two-step (aal2) session when require_admin_mfa is on
    async isAdmin() { const { data } = await sb.rpc('is_admin'); return !!data; },
    async adminNeedsMfa() { const u = await this.getUser(); return !!u?.is_admin && !(await this.isAdmin()); },
    async adminAudit() {
      const { data, error } = await sb.from('audit_log').select('*').order('id', { ascending: false }).limit(150);
      fail(error); return data;
    },

    // ---------- two-step sign-in (TOTP) ----------
    // Staff second step: a one-time code sent to the admin's email. Verifying it creates a session whose
    // amr includes "otp"; is_admin() in the database accepts that for 12 hours.
    async adminSendCode() {
      const u = await this.getUser(); if (!u?.email) throw new Error('NOT_SIGNED_IN');
      fail((await sb.auth.signInWithOtp({ email: u.email, options: { shouldCreateUser: false } })).error);
    },
    async adminVerifyCode(code) {
      const u = await this.getUser();
      fail((await sb.auth.verifyOtp({ email: u.email, token: String(code).trim(), type: 'email' })).error);
    },
    mfaSupported: true,
    async mfaStatus() {
      const { data, error } = await sb.auth.mfa.listFactors(); fail(error);
      const aal = (await sb.auth.mfa.getAuthenticatorAssuranceLevel()).data;
      return { factors: data.totp.filter((f) => f.status === 'verified'), current: aal?.currentLevel, next: aal?.nextLevel };
    },
    async mfaEnroll() {
      // drop half-finished enrolments first
      const { data: l } = await sb.auth.mfa.listFactors();
      for (const f of (l?.all || []).filter((x) => x.status !== 'verified')) await sb.auth.mfa.unenroll({ factorId: f.id });
      const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'WD ' + new Date().toISOString().slice(0, 10) });
      fail(error); return { id: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
    },
    async mfaVerify(factorId, code) {
      const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: String(code).trim() }); fail(error);
    },
    async mfaUnenroll(factorId) { fail((await sb.auth.mfa.unenroll({ factorId })).error); },
    async deleteAccount() { fail((await sb.rpc('delete_my_account')).error); await sb.auth.signOut(); },
    async adminOrders(status) {
      let q = sb.from('orders').select('*, order_items(*), order_events(status,note,created_at)').order('created_at', { ascending: false }).limit(200);
      if (status) q = q.eq('status', status);
      const { data, error } = await q; fail(error);
      return data.map((o) => ({ ...o, items: o.order_items, events: o.order_events.map((e) => ({ ...e, at: e.created_at })), pieces: o.order_items.reduce((s, i) => s + i.quantity, 0) }));
    },
    async adminSetStatus(id, status, note, carrier, tracking) {
      fail((await sb.rpc('admin_set_status', { p_order: id, p_status: status, p_note: note || null, p_carrier: carrier || null, p_tracking: tracking || null })).error);
    },
    async adminSetStock(variantId, stock) { fail((await sb.from('product_variants').update({ stock: Math.max(0, stock | 0) }).eq('id', variantId)).error); },
    async adminFeedback() {
      const { data, error } = await sb.from('fit_feedback').select('result, order_items(products(slug))'); fail(error);
      const by = {};
      data.forEach((f) => { const slug = f.order_items?.products?.slug; if (!slug) return; const r = (by[slug] ||= { small: 0, right: 0, large: 0 }); r[f.result]++; });
      return Object.entries(by).map(([slug, r]) => ({ slug, ...r }));
    },
    async assistant(message, conversationId, locale) {
      const { data, error } = await sb.functions.invoke('assistant', { body: { message, conversation_id: conversationId, locale } });
      fail(error); return data;
    },
    // ---------- agent: approvals, memory, requests ----------
    async approveAction(id) { const { data, error } = await sb.rpc('approve_agent_action', { p_id: id }); fail(error); return data; },
    async rejectAction(id) { fail((await sb.rpc('reject_agent_action', { p_id: id })).error); },
    async myMemory() { const { data, error } = await sb.from('agent_memory').select('key,value,updated_at').order('key'); fail(error); return data; },
    async forgetMemory(key) { fail((await sb.from('agent_memory').delete().eq('key', key)).error); },
    async myAgentActions() {
      const { data, error } = await sb.from('agent_actions').select('id,kind,status,summary_ar,summary_en,created_at,expires_at,result')
        .order('created_at', { ascending: false }).limit(20);
      fail(error); return data;
    },
    async myReturns() {
      const { data, error } = await sb.from('return_requests').select('id,kind,reason,status,admin_note,created_at,orders(number)')
        .order('created_at', { ascending: false }).limit(20);
      fail(error); return data;
    },
    async adminReturns() {
      const { data, error } = await sb.from('return_requests').select('id,kind,reason,items,status,admin_note,created_at,orders(number,full_name,total)')
        .order('created_at', { ascending: false }).limit(50);
      fail(error); return data;
    },
    async adminDecideReturn(id, approve, note) { fail((await sb.rpc('admin_decide_return', { p_id: id, p_approve: approve, p_note: note || null })).error); },
    async adminTraces() {
      const { data, error } = await sb.from('agent_traces')
        .select('id,channel,model,question,answer,stop_reason,steps,tool_calls,reviewed,review_changed,input_tokens,output_tokens,duration_ms,error,created_at')
        .is('eval_run_id', null).order('created_at', { ascending: false }).limit(40);
      fail(error); return data;
    },
    async adminSpans(traceId) {
      const { data, error } = await sb.from('agent_spans').select('seq,kind,name,input,output,ok,ms').eq('trace_id', traceId).order('seq');
      fail(error); return data;
    },
    async adminEvals() {
      const { data: runs, error } = await sb.from('eval_runs').select('*').order('started_at', { ascending: false }).limit(5);
      fail(error);
      const last = runs?.[0];
      const { data: results } = last ? await sb.from('eval_results').select('case_id,passed,checks,answer,tools,ms').eq('run_id', last.id).order('case_id') : { data: [] };
      return { runs: runs ?? [], results: results ?? [] };
    },
    async adminStartEvals() { const { data, error } = await sb.rpc('start_eval_run'); fail(error); return data; },
    async adminReindex() {
      const { data, error } = await sb.functions.invoke('assistant/reindex', { body: {} });
      fail(error); return data;
    },
    async quoteCoupon(code, base, phone) {
      const { data, error } = await sb.rpc('coupon_quote', { p_code: code, p_base: base, p_phone: phone || null });
      fail(error); return data;
    },
    async adminCoupons() {
      const { data, error } = await sb.from('coupons').select('*').order('created_at', { ascending: false });
      fail(error); return data;
    },
    async adminSaveCoupon(c) {
      const row = {
        code: String(c.code || '').trim().toUpperCase(), kind: c.kind, value: +c.value || 0, min_subtotal: +c.min_subtotal || 0,
        max_uses: c.max_uses ? +c.max_uses : null, once_per_phone: !!c.once_per_phone, active: c.active !== false,
        starts_at: c.starts_at || null, ends_at: c.ends_at || null, note: c.note || null,
      };
      fail((await sb.from('coupons').upsert(row, { onConflict: 'code' })).error);
    },
    async adminNotifications() {
      const { data, error } = await sb.from('notifications').select('*, orders(number)').order('created_at', { ascending: false }).limit(100);
      fail(error); return data.map((n) => ({ ...n, number: n.orders?.number }));
    },
    async adminProducts() {
      const { data, error } = await sb.from('products').select('*, product_variants(id,size,stock,sort)').order('sort');
      fail(error); return data.map(mapProduct);
    },
    async adminSaveProduct(p) {
      const { data, error } = await sb.rpc('admin_save_product', { p }); fail(error); return data;
    },
    async adminDeleteProduct(id) {
      const { data, error } = await sb.rpc('admin_delete_product', { p_id: id }); fail(error); return data;
    },
    // blob is already re-encoded as WebP by the admin page (strips metadata, fixes size)
    async uploadProductImage(blob, slug) {
      const path = `${slug}-${Date.now()}.webp`;
      fail((await sb.storage.from('products').upload(path, blob, { contentType: 'image/webp', upsert: false, cacheControl: '31536000' })).error);
      return sb.storage.from('products').getPublicUrl(path).data.publicUrl;
    },
    statusFlow: ['confirmed', 'preparing', 'shipped', 'out_for_delivery', 'delivered'],
  };
}
