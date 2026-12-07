// Demo backend: same interface as the Supabase adapter, data kept in localStorage.
// Lets the store run anywhere (including a static preview) before Supabase is connected.
import catalog from '../data/catalog.json';
import { orderMessage, waPhone, NOTIFY_STATUSES } from '../../supabase/functions/_shared/orderMessages.js';

const KEY = 'wd-demo-db-v1';
const ADMIN = { email: 'admin@wd.demo', password: 'demo1234' };
const STATUS_FLOW = ['confirmed', 'preparing', 'shipped', 'out_for_delivery', 'delivered'];

const stockFor = (p, size, i) => {
  if (p.fit === 'onesize') return 25;
  const base = { S: 6, M: 10, L: 8, XL: 4, 'S/M': 9, 'L/XL': 7 }[size] ?? 5;
  return (p.slug.length + i) % 7 === 0 ? 2 : base;
};
const sizeCode = (s) => (s === 'One size' ? 'OS' : s);

function freshDb() {
  const stock = {};
  catalog.products.forEach((p) => p.sizes.forEach((s, i) => { stock[`${p.slug}:${sizeCode(s)}`] = stockFor(p, s, i); }));
  return {
    stock, orders: [], seq: 1001, coupons: freshCoupons(), notifications: [], products: seedProducts(), alerts: [], feedback: [], wishlist: {}, session: null,
    users: [{ id: 'u-admin', email: ADMIN.email, password: ADMIN.password, full_name: 'WD Admin', phone: '', is_admin: true, size_profile: null }],
  };
}
function freshCoupons() { return (catalog.coupons || []).map((c) => ({ ...c, uses: 0, active: true, starts_at: null, ends_at: null })); }
let db;
const load = () => {
  try { db = JSON.parse(localStorage.getItem(KEY)) || freshDb(); } catch (_) { db = freshDb(); }
  db.coupons ||= freshCoupons(); db.notifications ||= []; db.products ||= seedProducts(); db.audit ||= [];
};
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (_) {} };
load();

const normPhone = (p) => String(p || '').replace(/\D/g, '').slice(-10);
const err = (code) => { const e = new Error(code); e.code = code; throw e; };
const authCbs = new Set();
const SITE = () => location.href.split('#')[0].split('?')[0].replace(/index\.html$/, '').replace(/\/$/, '');

// same rules as coupon_check() in the database
function couponCheck(code, base, phone) {
  const c = db.coupons.find((x) => x.code === String(code || '').trim().toUpperCase());
  if (!c || !c.active) err('COUPON_INVALID');
  const now = Date.now();
  if ((c.starts_at && now < Date.parse(c.starts_at)) || (c.ends_at && now > Date.parse(c.ends_at))) err('COUPON_EXPIRED');
  if (c.max_uses && c.uses >= c.max_uses) err('COUPON_USED_UP');
  if (base < c.min_subtotal) err('COUPON_MIN:' + c.min_subtotal);
  if (c.once_per_phone && normPhone(phone).length >= 10 && db.orders.some((o) => o.coupon_code === c.code && normPhone(o.phone) === normPhone(phone) && o.status !== 'cancelled')) err('COUPON_ALREADY_USED');
  return c;
}
// demo stand-in for the audit_log triggers
function audit(action, table, row, changes) {
  db.audit.unshift({ id: Date.now() + Math.random(), at: new Date().toISOString(), actor: me()?.email || null, action, table_name: table, row_id: row, changes });
  db.audit = db.audit.slice(0, 300);
}
const couponMoney = (c, base) => (c.kind === 'percent' ? Math.round(base * c.value) / 100 : c.kind === 'fixed' ? Math.min(c.value, base) : 0);

// demo stand-in for the notify-whatsapp edge function: builds the same message and logs it
function notify(o, status) {
  const to = waPhone(o.phone);
  const body = orderMessage({ ...o, status }, SITE());
  const skip = !NOTIFY_STATUSES.includes(status) ? 'status not notified' : !o.whatsapp_opt_in ? 'opted out' : !to ? 'bad phone' : null;
  db.notifications.unshift({ id: Date.now() + Math.random(), order_id: o.id, number: o.number, to_phone: to, status: skip ? 'skipped' : 'demo', error: skip, body, created_at: new Date().toISOString() });
}
const me = () => db.users.find((u) => u.id === db.session) || null;
const pubUser = (u) => u && { id: u.id, email: u.email, full_name: u.full_name, phone: u.phone, is_admin: u.is_admin };

// Demo catalogue rows live in the local db so the admin can add, edit, hide and delete pieces.
function seedProducts() {
  return catalog.products.map((p, i) => ({
  slug: p.slug, cat: p.cat, sort: i, name_ar: p.name.ar, name_en: p.name.en, desc_ar: p.desc.ar, desc_en: p.desc.en,
  color_ar: p.color.ar, color_en: p.color.en, hex: p.color.hex, price: p.price, fit: p.fit,
  sizes: p.sizes.map(sizeCode), image: `assets/products/${p.slug}.webp`, active: true,
  }));
}
const toPublic = (p) => ({
  id: p.slug, slug: p.slug, cat: p.cat, sort: p.sort, active: p.active,
  name_ar: p.name_ar, name_en: p.name_en, desc_ar: p.desc_ar, desc_en: p.desc_en,
  color_ar: p.color_ar, color_en: p.color_en, hex: p.hex, price: p.price, fit: p.fit, fit_bias: biasFor(p.slug), image: p.image,
  variants: p.sizes.map((s, j) => ({ id: `${p.slug}:${s}`, size: s, stock: db.stock[`${p.slug}:${s}`] ?? 0, sort: j })),
});
function products(all = false) {
  return db.products.filter((p) => all || p.active).sort((a, b) => a.sort - b.sort).map(toPublic);
}
function biasFor(slug) {
  const f = db.feedback.filter((x) => x.slug === slug);
  if (!f.length) return 0;
  const v = (f.filter((x) => x.result === 'small').length - f.filter((x) => x.result === 'large').length) / f.length * 0.5;
  return Math.max(-0.5, Math.min(0.5, Math.round(v * 100) / 100));
}
const productBySlug = (slug) => db.products.find((p) => p.slug === slug);

function publicOrder(o) {
  const zone = catalog.shipping.zones.find((z) => z.id === o.zone_id);
  return {
    number: o.number, status: o.status, payment_method: o.payment_method, payment_status: o.payment_status, total: o.total,
    carrier: o.carrier, tracking_number: o.tracking_number, created_at: o.created_at, zone_days: zone?.days,
    items: o.items.map((i) => ({ name_ar: i.name_ar, name_en: i.name_en, size: i.size, quantity: i.quantity })),
    events: o.events,
  };
}

export const demo = {
  mode: 'demo',
  adminHint: ADMIN,
  async getCatalog() {
    load();
    return {
      products: products(),
      zones: catalog.shipping.zones.map((z) => ({ id: z.id, name_ar: z.ar, name_en: z.en, fee: z.fee, days: z.days })),
      settings: { free_shipping_over: catalog.shipping.freeOver, bundle_discount: catalog.bundleDiscount },
    };
  },

  // ---------- auth ----------
  async getUser() { return pubUser(me()); },
  onAuth(cb) { authCbs.add(cb); },
  async signUp({ email, password, full_name, phone }) {
    email = String(email).trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || String(password).length < 6) err('AUTH_INVALID');
    if (db.users.some((u) => u.email === email)) err('AUTH_EXISTS');
    const u = { id: 'u-' + Math.random().toString(36).slice(2, 10), email, password, full_name, phone, is_admin: false, size_profile: null };
    db.users.push(u); db.session = u.id; save(); authCbs.forEach((f) => f(pubUser(u)));
    return { user: pubUser(u) };
  },
  async signIn({ email, password }) {
    const u = db.users.find((x) => x.email === String(email).trim().toLowerCase() && x.password === password);
    if (!u) err('AUTH_FAILED');
    db.session = u.id; save(); authCbs.forEach((f) => f(pubUser(u)));
    return { user: pubUser(u) };
  },
  async signOut() { db.session = null; save(); authCbs.forEach((f) => f(null)); },
  async getProfile() { const u = me(); return u && { full_name: u.full_name, phone: u.phone, size_profile: u.size_profile }; },
  async saveProfile(patch) { const u = me(); if (!u) return; Object.assign(u, patch); save(); },

  // ---------- orders ----------
  async placeOrder(items, customer, payment, coupon) {
    load();
    if (!items.length) err('EMPTY_CART');
    if (!customer.full_name?.trim() || !customer.address?.line1?.trim()) err('REQUIRED');
    if (normPhone(customer.phone).length < 10) err('PHONE_INVALID');
    const zone = catalog.shipping.zones.find((z) => z.id === customer.zone_id) || err('ZONE_INVALID');
    for (const it of items) if ((db.stock[it.variant_id] ?? 0) < it.quantity) err('OUT_OF_STOCK:' + it.variant_id);
    const lines = items.map((it) => {
      const [slug, size] = it.variant_id.split(':');
      const p = productBySlug(slug); if (!p || !p.active) err('ITEM_UNAVAILABLE');
      db.stock[it.variant_id] -= it.quantity;
      return { id: 'i-' + Math.random().toString(36).slice(2, 9), slug, name_ar: p.name_ar, name_en: p.name_en, size, unit_price: p.price, quantity: it.quantity, look_id: it.look_id || null, line_discount: 0 };
    });
    // full-look discount, same rule as the database function
    const byLook = {};
    lines.filter((l) => l.look_id).forEach((l) => { (byLook[l.look_id] ||= new Set()).add(l.slug); });
    for (const [lookId, slugs] of Object.entries(byLook)) {
      const look = catalog.looks.find((x) => x.id === lookId);
      const sold = look ? look.pieces.filter((p) => typeof p[0] === 'string').map((p) => p[0]) : [];
      if (sold.length >= 2 && sold.every((s) => slugs.has(s))) {
        lines.filter((l) => l.look_id === lookId).forEach((l) => { l.line_discount = Math.round(l.unit_price * l.quantity * catalog.bundleDiscount * 100) / 100; });
      }
    }
    const subtotal = lines.reduce((s, l) => s + l.unit_price * l.quantity, 0);
    const discount = lines.reduce((s, l) => s + l.line_discount, 0);
    const c = coupon && String(coupon).trim() ? couponCheck(coupon, subtotal - discount, customer.phone) : null;
    const coupon_discount = c ? couponMoney(c, subtotal - discount) : 0;
    if (c) c.uses++;
    const shipping_fee = subtotal - discount >= catalog.shipping.freeOver || c?.kind === 'free_shipping' ? 0 : zone.fee;
    const status = payment === 'cod' ? 'awaiting_confirmation' : 'pending_payment';
    const o = {
      id: 'o-' + db.seq, number: 'WD-' + db.seq++, user_id: db.session, ...customer, payment_method: payment, payment_status: 'unpaid', status,
      subtotal, discount: discount + coupon_discount, coupon_code: c?.code || null, coupon_discount, shipping_fee, total: subtotal - discount - coupon_discount + shipping_fee,
      locale: customer.locale === 'en' ? 'en' : 'ar', whatsapp_opt_in: customer.whatsapp_opt_in !== false, carrier: null, tracking_number: null,
      created_at: new Date().toISOString(), items: lines,
      events: [{ status, note: null, at: new Date().toISOString() }],
    };
    db.orders.unshift(o); notify(o, status); save();
    return { id: o.id, number: o.number, total: o.total, status, payment_method: payment };
  },
  async startCardPayment() { return { demo: true }; },
  async demoPay(number, ok) {
    const o = db.orders.find((x) => x.number === number); if (!o || o.payment_status === 'paid') return;
    if (ok) { o.payment_status = 'paid'; o.status = 'confirmed'; o.events.push({ status: 'confirmed', note: null, at: new Date().toISOString() }); notify(o, 'confirmed'); }
    else o.payment_status = 'failed';
    save();
  },
  async trackOrder(number, phone) {
    load();
    const o = db.orders.find((x) => x.number.toUpperCase() === String(number).trim().toUpperCase() && normPhone(x.phone) === normPhone(phone));
    return o ? publicOrder(o) : null;
  },
  async myOrders() {
    load();
    return db.orders.filter((o) => o.user_id && o.user_id === db.session).map((o) => ({ ...publicOrder(o), id: o.id, items: o.items }));
  },

  // ---------- wishlist / alerts / feedback ----------
  async getWishlist() { const u = me(); return u ? db.wishlist[u.id] || [] : null; },
  async toggleWishlist(productId) {
    const u = me(); if (!u) return null;
    const l = (db.wishlist[u.id] ||= []); const i = l.indexOf(productId);
    i >= 0 ? l.splice(i, 1) : l.push(productId); save(); return l;
  },
  async stockAlert(variantId, email) {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) err('EMAIL_INVALID');
    db.alerts.push({ variantId, email, at: new Date().toISOString() }); save();
  },
  async fitFeedback(itemId, result) {
    const o = db.orders.find((x) => x.user_id === db.session && x.items.some((i) => i.id === itemId));
    if (!o || o.status !== 'delivered') err('NOT_ALLOWED');
    const item = o.items.find((i) => i.id === itemId);
    db.feedback = db.feedback.filter((f) => f.itemId !== itemId);
    db.feedback.push({ itemId, slug: item.slug, result, at: new Date().toISOString() }); save();
  },

  // ---------- admin ----------
  async isAdmin() { return !!me()?.is_admin; },
  async adminOrders(status) {
    if (!me()?.is_admin) err('FORBIDDEN');
    load();
    return db.orders.filter((o) => !status || o.status === status).map((o) => ({
      id: o.id, number: o.number, created_at: o.created_at, full_name: o.full_name, phone: o.phone, status: o.status,
      payment_method: o.payment_method, payment_status: o.payment_status, total: o.total, carrier: o.carrier, tracking_number: o.tracking_number,
      zone_id: o.zone_id, address: o.address, coupon_code: o.coupon_code, coupon_discount: o.coupon_discount, locale: o.locale, whatsapp_opt_in: o.whatsapp_opt_in, items: o.items, events: o.events, pieces: o.items.reduce((s, i) => s + i.quantity, 0),
    }));
  },
  async adminSetStatus(id, status, note, carrier, tracking) {
    if (!me()?.is_admin) err('FORBIDDEN');
    const o = db.orders.find((x) => x.id === id); if (!o) err('NOT_FOUND');
    if (['cancelled', 'returned'].includes(o.status)) err('ORDER_CLOSED');
    o.status = status; if (carrier) o.carrier = carrier; if (tracking) o.tracking_number = tracking;
    if (status === 'delivered' && o.payment_method === 'cod') o.payment_status = 'paid';
    if (['cancelled', 'returned'].includes(status)) {
      o.items.forEach((i) => { db.stock[`${i.slug}:${i.size}`] += i.quantity; });
      const c = db.coupons.find((x) => x.code === o.coupon_code); if (c) c.uses = Math.max(0, c.uses - 1);
    }
    audit('UPDATE', 'orders', o.number, { status: { to: status }, ...(carrier ? { carrier: { to: carrier } } : {}), ...(tracking ? { tracking_number: { to: tracking } } : {}) });
    o.events.push({ status, note: note || null, at: new Date().toISOString() }); notify(o, status); save();
    return db.notifications[0];
  },
  async adminSetStock(variantId, stock) { if (!me()?.is_admin) err('FORBIDDEN'); audit('UPDATE', 'product_variants', variantId, { stock: { from: db.stock[variantId], to: Math.max(0, stock | 0) } }); db.stock[variantId] = Math.max(0, stock | 0); save(); },
  async adminFeedback() {
    if (!me()?.is_admin) err('FORBIDDEN');
    const by = {};
    db.feedback.forEach((f) => { const r = (by[f.slug] ||= { small: 0, right: 0, large: 0 }); r[f.result]++; });
    return Object.entries(by).map(([slug, r]) => ({ slug, ...r }));
  },
  async quoteCoupon(code, base, phone) {
    load();
    try { const c = couponCheck(code, base, phone); return { valid: true, code: c.code, kind: c.kind, value: c.value, min_subtotal: c.min_subtotal, discount: couponMoney(c, base) }; }
    catch (e) { return { valid: false, error: e.message }; }
  },
  async adminCoupons() { if (!me()?.is_admin) err('FORBIDDEN'); load(); return db.coupons; },
  async adminSaveCoupon(c) {
    if (!me()?.is_admin) err('FORBIDDEN');
    const code = String(c.code || '').trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,24}$/.test(code)) err('COUPON_CODE_FORMAT');
    if (c.kind === 'percent' && (c.value <= 0 || c.value > 90)) err('COUPON_VALUE');
    const row = db.coupons.find((x) => x.code === code);
    const data = { code, kind: c.kind, value: +c.value || 0, min_subtotal: +c.min_subtotal || 0, max_uses: c.max_uses ? +c.max_uses : null, once_per_phone: !!c.once_per_phone, active: c.active !== false, starts_at: c.starts_at || null, ends_at: c.ends_at || null, note: c.note || null };
    audit(row ? 'UPDATE' : 'INSERT', 'coupons', code, data);
    if (row) Object.assign(row, data); else db.coupons.unshift({ ...data, uses: 0 });
    save();
  },
  async adminNotifications() { if (!me()?.is_admin) err('FORBIDDEN'); load(); return db.notifications.slice(0, 100); },
  // ---------- product admin (same rules as admin_save_product / admin_delete_product) ----------
  async adminProducts() { if (!me()?.is_admin) err('FORBIDDEN'); load(); return products(true); },
  async adminSaveProduct(p) {
    if (!me()?.is_admin) err('FORBIDDEN'); load();
    const slug = String(p.slug || '').trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{2,59}$/.test(slug)) err('PRODUCT_SLUG');
    if (!String(p.name_ar || '').trim() || !String(p.name_en || '').trim()) err('PRODUCT_NAME');
    if (!(+p.price >= 0 && +p.price <= 100000)) err('PRODUCT_PRICE');
    if (!catalog.categories[p.category_id]) err('PRODUCT_CATEGORY');
    if (!/^#[0-9a-fA-F]{6}$/.test(p.color_hex || '')) err('PRODUCT_COLOR');
    const ALLOWED = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'S/M', 'L/XL', 'OS'];
    if (!p.sizes?.length || p.sizes.some((x) => !ALLOWED.includes(x.size) || !(x.stock >= 0 && x.stock <= 10000))) err('PRODUCT_SIZES');
    let row = p.id ? db.products.find((x) => x.slug === p.id) : null;
    if (p.id && !row) err('NOT_FOUND');
    if (!row && db.products.some((x) => x.slug === slug)) err('PRODUCT_SLUG_TAKEN');
    if (!row) { row = { slug, sort: Math.max(0, ...db.products.map((x) => x.sort)) + 1, active: true }; db.products.push(row); }
    Object.assign(row, {
      cat: p.category_id, name_ar: p.name_ar.trim(), name_en: p.name_en.trim(), desc_ar: p.desc_ar || '', desc_en: p.desc_en || '',
      color_ar: p.color_ar || '', color_en: p.color_en || '', hex: p.color_hex, price: +p.price, fit: p.fit,
      sizes: p.sizes.map((x) => x.size), active: p.is_active !== false, image: p.image_url || row.image || 'assets/wd-mark.svg',
    });
    p.sizes.forEach((x) => { db.stock[`${row.slug}:${x.size}`] = x.stock | 0; });
    audit(p.id ? 'UPDATE' : 'INSERT', 'products', row.slug, { price: { to: row.price }, is_active: { to: row.active }, sizes: { to: row.sizes } });
    save(); return row.slug;
  },
  async adminDeleteProduct(id) {
    if (!me()?.is_admin) err('FORBIDDEN'); load();
    const row = db.products.find((x) => x.slug === id); if (!row) err('NOT_FOUND');
    if (db.orders.some((o) => o.items.some((i) => i.slug === id))) { row.active = false; audit('UPDATE', 'products', id, { is_active: { from: true, to: false } }); save(); return 'hidden'; }
    db.products = db.products.filter((x) => x !== row); audit('DELETE', 'products', id, {}); save(); return 'deleted';
  },
  // demo: keep the (already resized) image as a data URL
  async uploadProductImage(blob) {
    return await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
  },
  async adminAudit() { if (!me()?.is_admin) err('FORBIDDEN'); load(); return db.audit; },
  async adminNeedsMfa() { return false; },
  async adminSendCode() {},
  async adminVerifyCode() {},
  mfaSupported: false,
  async deleteAccount() {
    const u = me(); if (!u) err('NOT_SIGNED_IN');
    db.orders.filter((o) => o.user_id === u.id).forEach((o) => Object.assign(o, { full_name: 'Deleted customer', phone: '0000000000', email: null, address: { city: o.address?.city }, notes: null, user_id: null }));
    db.users = db.users.filter((x) => x.id !== u.id); delete db.wishlist[u.id]; db.session = null; save(); authCbs.forEach((f) => f(null));
  },
  statusFlow: STATUS_FLOW,
  // agent features need the live backend; demo mode shows empty panels
  async approveAction() { throw new Error('LIVE_ONLY'); },
  async rejectAction() {},
  async myMemory() { return []; },
  async forgetMemory() {},
  async myAgentActions() { return []; },
  async myReturns() { return []; },
  async adminReturns() { return []; },
  async adminDecideReturn() {},
  async adminTraces() { return []; },
  async adminSpans() { return []; },
  async adminEvals() { return { runs: [], results: [] }; },
  async adminStartEvals() { throw new Error('LIVE_ONLY'); },
  async adminReindex() { return { ok: false, reason: 'LIVE_ONLY' }; },
};
