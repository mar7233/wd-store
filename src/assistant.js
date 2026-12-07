// WD assistant client. Live mode: the WD agent edge function (tools, memory, approvals, review on the server).
// Demo mode: the same tools run in the browser, using Claude through the page host when available,
// otherwise simple keyword replies.
import { api, state, LOOKS, productBySlug, soldPieces } from './store.js';
import { TOOLS, systemPrompt } from '../supabase/functions/_shared/assistantSpec.js';
import { recommendSize } from '../supabase/functions/_shared/sizeAdvisor.js';
import { getLang, L } from './i18n.js';

let sample = null;
let sampleTried = false;
export async function connectHost() {
  if (sampleTried) return !!sample;
  sampleTried = true;
  try { if (window.claude && window.claude.use) sample = await window.claude.use('sample'); } catch (_) { sample = null; }
  return !!sample;
}
export const assistantMode = () => (api.mode === 'live' ? 'live' : sample ? 'live' : 'offline');

async function runTool(name, input, actions) {
  switch (name) {
    case 'track_order': {
      const o = await api.trackOrder(input.number || '', input.phone || '');
      if (!o) return { found: false };
      actions.push({ type: 'order', number: o.number });
      return { found: true, ...o };
    }
    case 'search_products': {
      const words = String(input.query || '').toLowerCase().split(/\s+/).filter(Boolean);
      const res = state.catalog.products.filter((p) =>
        (!input.category || p.cat === input.category) && (!input.max_price || p.price <= input.max_price) &&
        (!words.length || words.some((w) => [p.name_ar, p.name_en, p.color_ar, p.color_en, p.cat].join(' ').toLowerCase().includes(w))));
      res.slice(0, 4).forEach((p) => actions.push({ type: 'product', slug: p.slug }));
      return res.slice(0, 8).map((p) => ({ slug: p.slug, name_ar: p.name_ar, name_en: p.name_en, price: p.price, color: p.color_en, category: p.cat, in_stock: p.variants.filter((v) => v.stock > 0).map((v) => v.size) }));
    }
    case 'size_advice': {
      const p = productBySlug(input.slug); if (!p) return { error: 'unknown product' };
      actions.push({ type: 'product', slug: p.slug });
      try { return recommendSize({ fit: p.fit, fit_bias: p.fit_bias, category: p.cat, sizes: p.variants.map((v) => v.size) }, input); } catch (e) { return { error: e.message }; }
    }
    case 'show_look': {
      const l = LOOKS.find((x) => x.id === input.look); if (!l) return { error: 'unknown look' };
      actions.push({ type: 'look', id: l.id });
      return { id: l.id, name: l.name.en, why: l.why.en, pieces: soldPieces(l).map((p) => ({ slug: p.slug, name: p.name_en, price: p.price })) };
    }
  }
  return { error: 'unknown tool' };
}

// keyword fallback when no model is reachable
function offline(q) {
  const actions = [];
  const s = q.toLowerCase();
  const num = q.match(/WD-?\d{3,}/i);
  if (num || /طلب|اوردر|أوردر|order|track|شحن/.test(s)) return { text: getLang() === 'ar' ? 'أدخلي رقم الطلب ورقم الهاتف في صفحة "تتبّعي طلبك" لتري جميع المراحل.' : 'Enter your order number and phone on the "Track order" page to see every stage.', actions: [{ type: 'goto', route: 'track' }] };
  const map = [[/دنيم|denim|جينز/, 'denim'], [/مقلم|مقلّم|stripe|صيف|summer/, 'stripe'], [/ترنش|trench/, 'trench'], [/فحمي|charcoal|بالطو|معطف|coat/, 'char'], [/حزام|belt|camel|بني بليسيه/, 'camel'], [/جامع|campus|نيفي|navy|شتا|شتاء|winter/, 'navy'], [/مريح|cozy|هودي|hoodie|كاكاو/, 'cocoa'], [/كافيه|cafe|بيج|beige|كيمونو/, 'beige'], [/بليسيه|pleat|كريمي|cream|كلاسيك/, 'cream'], [/ستريت|street|كاب|cap|عباي|abaya/, 'grey']];
  const hit = map.find(([r]) => r.test(s));
  if (hit) { const l = LOOKS.find((x) => x.id === hit[1]); actions.push({ type: 'look', id: l.id }); return { text: `${L(l.name)}: ${L(l.why)}`, actions }; }
  if (/مقاس|size/.test(s)) return { text: getLang() === 'ar' ? 'افتحي أي قطعة واضغطي على "مساعد المقاس"، ثم أدخلي طولك ووزنك.' : 'Open any piece and tap "Size advisor", then enter your height and weight.', actions };
  return { text: getLang() === 'ar' ? 'يمكنني تنسيق إطلالة لكِ (للجامعة أو الخروج أو الشتاء أو الصيف)، أو مساعدتك في اختيار المقاس، أو نقلك إلى صفحة تتبّع الطلب.' : 'I can style a look (campus, going out, winter, summer), help with sizing, or take you to order tracking.', actions };
}

// Live mode keeps the conversation on the server (memory, compaction, tracing); the browser only keeps its id.
// key separates the floating chat from the studio chat.
const convKey = (key) => `wd-conv-${key}`;
function convId(key) { try { return sessionStorage.getItem(convKey(key)); } catch (_) { return null; } }
function setConvId(key, id) { try { if (id) sessionStorage.setItem(convKey(key), id); } catch (_) { /* private mode */ } }

export async function askWd(history, onText, key = 'fab') {
  const locale = getLang();
  if (api.mode === 'live') {
    const message = history[history.length - 1].content;
    try {
      const r = await api.assistant(message, convId(key), locale);
      setConvId(key, r?.conversation_id);
      return r;
    } catch (_) { return offline(message); }
  }
  await connectHost();
  if (!sample) { await new Promise((r) => setTimeout(r, 350)); return offline(history[history.length - 1].content); }
  const actions = [];
  const msgs = history.slice(-10);
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  const input = msgs.map((m, i) => (i === 0 ? { role: 'user', content: systemPrompt(locale) + '\n\n---\nCustomer: ' + m.content } : m));
  try {
    const r = await sample(input, {
      cache: false, modelTier: 'quick', onText: ({ text }) => onText && onText(text),
      tools: TOOLS.map((tl) => ({ name: tl.name, description: tl.description, inputSchema: tl.input_schema, execute: (inp) => runTool(tl.name, inp || {}, actions) })),
    });
    return { text: r.text, actions };
  } catch (e) {
    if (e && e.code === 'not_granted') sample = null;
    return offline(history[history.length - 1].content);
  }
}
