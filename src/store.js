// App state: catalog, cart, user, wishlist. Tiny pub/sub so views re-render on change.
import { demo } from './api/demo.js';
import { createLive } from './api/live.js';
import looksData from './data/catalog.json';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const api = url && key ? createLive(url, key) : demo;
export const WHATSAPP = import.meta.env.VITE_WHATSAPP || '';

export const state = { catalog: null, user: null, wishlist: [], cart: [] };
const subs = new Set();
export const subscribe = (f) => (subs.add(f), () => subs.delete(f));
export const emit = (what) => subs.forEach((f) => f(what));

const ls = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} },
};
export { ls };

// ---------- catalog helpers ----------
export const LOOKS = looksData.looks;
export const MIX = looksData.mix;
export const CATEGORIES = looksData.categories;
export const productBySlug = (slug) => state.catalog?.products.find((p) => p.slug === slug);
export const productById = (id) => state.catalog?.products.find((p) => p.id === id);
export const variantById = (id) => {
  for (const p of state.catalog?.products || []) { const v = p.variants.find((x) => x.id === id); if (v) return { p, v }; }
  return null;
};
export const looksFor = (slug) => LOOKS.filter((l) => l.pieces.some((x) => x[0] === slug));
export const soldPieces = (look) => look.pieces.filter((x) => typeof x[0] === 'string').map((x) => productBySlug(x[0])).filter(Boolean);
export const totalStock = (p) => p.variants.reduce((s, v) => s + v.stock, 0);

// ---------- cart ----------
state.cart = ls.get('wd-cart', []).filter((i) => i && i.variant_id && i.quantity > 0);
const saveCart = () => { ls.set('wd-cart', state.cart); emit('cart'); };
export function addToCart(variantId, qty = 1, lookId = null) {
  const hit = variantById(variantId); if (!hit) return false;
  const line = state.cart.find((i) => i.variant_id === variantId && (i.look_id || null) === (lookId || null));
  const inCart = state.cart.filter((i) => i.variant_id === variantId).reduce((s, i) => s + i.quantity, 0);
  if (inCart + qty > hit.v.stock) return false;
  if (line) line.quantity = Math.min(10, line.quantity + qty);
  else state.cart.push({ variant_id: variantId, quantity: qty, look_id: lookId });
  saveCart(); return true;
}
export function setQty(index, qty) {
  const line = state.cart[index]; if (!line) return;
  const hit = variantById(line.variant_id);
  if (qty <= 0) state.cart.splice(index, 1);
  else line.quantity = Math.min(10, Math.min(qty, hit?.v.stock ?? qty));
  saveCart();
}
export const clearCart = () => { state.cart = []; saveCart(); };
export const cartCount = () => state.cart.reduce((s, i) => s + i.quantity, 0);

// Mirrors the database rule: a look's sold pieces all in the bag, tagged with that look -> discount on them.
// coupon: {code, kind, value, min_subtotal} from api.quoteCoupon (the database re-checks it on order)
export function cartTotals(zoneFee = null, coupon = null) {
  const rate = state.catalog?.settings.bundle_discount ?? 0.1;
  const freeOver = state.catalog?.settings.free_shipping_over ?? 2500;
  const lines = state.cart.map((i) => { const hit = variantById(i.variant_id); return hit && { ...i, p: hit.p, v: hit.v, sum: hit.p.price * i.quantity }; }).filter(Boolean);
  const subtotal = lines.reduce((s, l) => s + l.sum, 0);
  let discount = 0;
  const byLook = {};
  lines.filter((l) => l.look_id).forEach((l) => (byLook[l.look_id] ||= []).push(l));
  for (const [lookId, ls2] of Object.entries(byLook)) {
    const look = LOOKS.find((x) => x.id === lookId); if (!look) continue;
    const need = look.pieces.filter((x) => typeof x[0] === 'string').map((x) => x[0]);
    const have = new Set(ls2.map((l) => l.p.slug));
    if (need.length >= 2 && need.every((s) => have.has(s))) discount += ls2.reduce((s, l) => s + Math.round(l.sum * rate * 100) / 100, 0);
  }
  const base = subtotal - discount;
  const couponOk = coupon && base >= (coupon.min_subtotal || 0);
  const couponOff = !couponOk ? 0 : coupon.kind === 'percent' ? Math.round(base * coupon.value) / 100 : coupon.kind === 'fixed' ? Math.min(coupon.value, base) : 0;
  const shipping = zoneFee === null ? null : base >= freeOver || (couponOk && coupon.kind === 'free_shipping') ? 0 : zoneFee;
  return { lines, subtotal, discount, couponOff, couponOk: !!couponOk, shipping, total: base - couponOff + (shipping || 0), freeOver, rate };
}

// ---------- user + wishlist ----------
export async function refreshUser() {
  state.user = await api.getUser();
  state.wishlist = state.user ? (await api.getWishlist()) || [] : ls.get('wd-wish', []);
  emit('user');
}
export async function toggleWish(productId) {
  if (state.user) state.wishlist = (await api.toggleWishlist(productId)) || [];
  else {
    const i = state.wishlist.indexOf(productId);
    i >= 0 ? state.wishlist.splice(i, 1) : state.wishlist.push(productId);
    ls.set('wd-wish', state.wishlist);
  }
  emit('wish');
}

export async function loadCatalog() {
  state.catalog = await api.getCatalog();
  // drop cart lines whose variant no longer exists
  state.cart = state.cart.filter((i) => variantById(i.variant_id));
  emit('catalog');
}
