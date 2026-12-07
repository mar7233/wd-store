// Home: Mariam's studio (dress her, mix pieces, ask her, buy) + the runway ring.
import { t, L, money, sizeLabel, getLang } from '../i18n.js';
import { state, LOOKS, MIX, productBySlug, soldPieces, addToCart, cartTotals, subscribe, setQty, variantById } from '../store.js';
import { $, $$, esc, toast, reduceMotion } from '../ui.js';
import { askWd, assistantMode, connectHost } from '../assistant.js';
import { renderAgentExtras } from '../agentUi.js';
import { openSizeAdvisor, savedBody } from './sizeAdvisor.js';
import { go } from '../router.js';

const CHIPS = [['all', 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'], ['uni', 'M3 9l9-5 9 5-9 5zM7 11v5c3 2 7 2 10 0v-5'], ['out', 'M12 3a6 6 0 0 1 6 6c0 5-6 12-6 12S6 14 6 9a6 6 0 0 1 6-6z'], ['winter', 'M12 2v20M4 6l16 12M20 6 4 18'], ['classic', 'M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z'], ['summer', 'M12 4V2M12 22v-2M4 12H2M22 12h-2M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z']];
const REG = { top: [0.16, 0.59], bot: [0.435, 0.992] };
const MIXNAMES = { mix_np: { ar: 'نيفي × بليسيه', en: 'Navy × Pleats' }, mix_cm: { ar: 'كريمي × ماكسي', en: 'Cream × Maxi' } };
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const img = (k) => `assets/looks/${k}.webp`;

// mix keys reuse the base look's data with the swapped piece
function lookData(key) {
  const l = LOOKS.find((x) => x.id === key);
  if (l) return l;
  const base = LOOKS.find((x) => x.id === 'navy');
  const cream = LOOKS.find((x) => x.id === 'cream');
  if (key === 'mix_np') return { ...base, id: key, name: MIXNAMES.mix_np, pieces: [base.pieces[0], base.pieces[1], ['black-pleated-skirt', 48, 70], base.pieces[3]] };
  return { ...cream, id: key, name: MIXNAMES.mix_cm, pieces: [cream.pieces[0], cream.pieces[1], ['navy-maxi-skirt', 48, 72], cream.pieces[3]] };
}

export function renderHome(app, params) {
  const off = [];
  const on = (el, ev, fn, opt) => { el.addEventListener(ev, fn, opt); off.push(() => el.removeEventListener(ev, fn, opt)); };
  app.innerHTML = `
  <section class="studio" id="studio" aria-label="${t('studio_title')}">
    <div class="scene" aria-hidden="true"><div class="bg"><div class="win"></div><div class="rail"><i style="left:12%;--c:#3a2b26"></i><i style="left:42%;--c:#b7c0c6"></i><i style="left:70%;--c:#e8dcc4"></i></div></div><div class="vig"></div></div>
    <div class="stage">
      <div class="glass st-tabs" role="tablist"><span class="st-ind"></span>
        <button role="tab" data-tab="looks" aria-selected="true">${t('looks')}</button>
        <button role="tab" data-tab="mix" aria-selected="false">${t('mix')}</button>
        <button role="tab" data-tab="ask" aria-selected="false">${t('ask')}</button></div>
      <div class="glass st-cart"><p class="ptitle">${t('studio_cart')} <small id="stCartN"></small></p><div class="lines" id="stLines"></div>
        <div class="tot"><span>${t('total')}</span><b id="stTot"></b></div><button class="go" id="stGo">${t('checkout')}</button></div>
      <div class="st-clip"><div class="st-model full" id="model"><div class="st-shadow"></div><div class="st-inner"><div class="st-breath">
        <div class="st-figs" id="figs"></div><video class="st-video" id="mv" muted loop playsinline preload="none"></video><div class="st-scan" id="scan"></div><div class="st-hot" id="hot"></div></div></div></div></div>
      <div class="glass st-ctrl">
        <button id="undo" disabled><svg class="i" viewBox="0 0 24 24"><path d="M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3"/></svg>${t('undo')}</button>
        <button id="redo" disabled><svg class="i" viewBox="0 0 24 24"><path d="m15 14 5-5-5-5M20 9H9a5 5 0 0 0 0 10h3"/></svg>${t('redo')}</button>
        <button id="frame" class="frame"><svg class="i" viewBox="0 0 24 24"><path d="M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4"/></svg><span id="frameL">${t('frame_full')}</span></button>
        <button id="motion" hidden><svg class="i" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg><span id="motionL">${t('motion')}</span></button>
        <button id="rand"><svg class="i" viewBox="0 0 24 24"><path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3M18 3v4h-4M6 21v-4h4"/></svg>${t('pick_for_me')}</button>
      </div>
      <div class="glass st-panel">
        <div class="view" data-view="looks" aria-hidden="false">
          <h3>${t('looks')} <small>${t('look_count', { n: LOOKS.length })}</small></h3>
          <div class="st-chips" id="chips">${CHIPS.map(([k, d]) => `<button class="st-chip" data-c="${k}" aria-pressed="${k === 'all'}"><span><svg class="i" viewBox="0 0 24 24"><path d="${d}"/></svg></span>${t('cat_' + k)}</button>`).join('')}</div>
          <div class="st-grid" id="grid">${LOOKS.map((l) => `<button class="card" data-k="${l.id}" aria-label="${esc(L(l.name))}"><span class="im" style="background-image:url(assets/looks/${l.id}-s.webp)"></span><span class="nm">${esc(L(l.name))}</span></button>`).join('')}</div>
          <div class="st-pieces" id="pieces"></div>
          <button class="st-buy" id="buyLook"></button>
        </div>
        <div class="view" data-view="mix" aria-hidden="true">
          <h3>${t('mix')}</h3>
          <div class="mixrow"><span>${t('top')}</span><div class="mixopts" id="mixTop"></div></div>
          <div class="mixrow"><span>${t('bottom')}</span><div class="mixopts" id="mixBot"></div></div>
          <div class="mixnote">${t('mix_note')}</div>
        </div>
        <div class="view" data-view="ask" aria-hidden="true">
          <h3>${t('ask')} <span class="mode" id="mode"></span></h3>
          <div class="log" id="slog" aria-live="polite"></div>
          <div class="sugg" id="ssugg">${['chat_s1', 'chat_s2', 'chat_s4'].map((k) => `<button type="button">${t(k)}</button>`).join('')}</div>
          <form class="cform" id="sform"><input id="sq" autocomplete="off" placeholder="${t('chat_ph')}" aria-label="${t('chat_ph')}"><button aria-label="send">↑</button></form>
        </div>
      </div>
    </div>
  </section>
  <section class="runway" id="looks" aria-label="${t('runway_title')}">
    <div class="rw-grid">
      <div class="rw-left">
        <div class="rw-head"><h2>${t('runway_title')}</h2><p>${t('runway_sub')}</p></div>
        <div class="rw-stage" id="rwStage" tabindex="0" role="region" aria-roledescription="carousel" aria-label="${t('runway_title')}"><div id="rwBodies"></div><span class="rw-sweep"></span></div>
        <div class="rw-ctrl" id="rwCtrl">
          <button class="ricon" id="rwPrev" aria-label="${t('prev')}"><svg viewBox="0 0 26 14"><path d="M25 7H1M7 1L1 7l6 6"/></svg></button>
          <div class="ticks" id="ticks"></div>
          <button class="ricon auto" id="rwAuto" aria-label="${t('autoplay')}" aria-pressed="false"><svg class="pl" viewBox="0 0 24 24"><path d="M7 4.5v15l12.5-7.5z"/></svg><svg class="pa" viewBox="0 0 24 24"><path d="M6.5 4.5h3.5v15H6.5zM14 4.5h3.5v15H14z"/></svg></button>
          <button class="ricon" id="rwNext" aria-label="${t('next')}"><svg viewBox="0 0 26 14"><path d="M1 7h24M19 1l6 6-6 6"/></svg></button>
        </div>
      </div>
      <aside class="rw-panel"><div class="rw-ph"><h3>${t('in_this_look')}</h3><span class="muted small" id="rwCount"></span></div>
        <ul class="rw-items" id="rwItems"></ul>
        <div class="rw-bundle"><p id="rwHint"></p><button class="btn block" id="rwAll"></button><button class="btn ghost block" id="rwOpen">${t('open_in_studio')}</button></div></aside>
    </div>
  </section>`;

  const studio = $('#studio'), stage = $('.stage', studio), model = $('#model'), figs = $('#figs'), scan = $('#scan');

  /* ---------- layout ---------- */
  const fit = () => {
    const mob = innerWidth < 900;
    studio.classList.toggle('mob', mob);
    if (!mob) stage.style.setProperty('--s', Math.min(studio.clientWidth / 1600, studio.clientHeight / 900));
    moveInd();
  };
  on(window, 'resize', fit);

  /* ---------- state + history ---------- */
  let S = { key: params.look && LOOKS.some((l) => l.id === params.look) ? params.look : 'navy' };
  let hist = [S], hp = 0, frame = 'full', vid = false, tok = 0, openPiece = null;
  const preload = {};
  const pre = (k) => (preload[k] ||= Object.assign(new Image(), { src: img(k) }));
  LOOKS.forEach((l) => pre(l.id));

  function paint(key, reg, instant) {
    const my = ++tok; const im = pre(key);
    const run = () => {
      if (my !== tok) return;
      const old = $$('.fig', figs); old.slice(0, -1).forEach((o) => o.remove()); const prev = old[old.length - 1];
      const f = document.createElement('div'); f.className = 'fig'; f.style.backgroundImage = `url(${img(key)})`; figs.appendChild(f);
      if (instant || reduceMotion || !prev) { prev && prev.remove(); return; }
      const [a, b] = reg || [0, 1], dur = reg ? 720 : 1050, t0 = performance.now(); scan.style.opacity = 1;
      const step = (now) => {
        if (my !== tok) { scan.style.opacity = 0; return; }
        const x = Math.min(1, (now - t0) / dur), y = (a + (b - a) * ease(x)) * 100;
        f.style.clipPath = `inset(0 0 ${100 - y}% 0)`; prev.style.clipPath = `inset(${y}% 0 0 0)`; scan.style.top = y + '%'; scan.style.opacity = x > 0.92 ? (1 - x) / 0.08 : 1;
        if (x < 1) requestAnimationFrame(step); else { prev.remove(); f.style.clipPath = ''; scan.style.opacity = 0; }
      };
      requestAnimationFrame(step);
    };
    (im.decode ? im.decode() : Promise.resolve()).then(run, run);
  }
  function apply(s, reg, instant) {
    const changed = s.key !== S.key; S = s;
    if (changed || instant) paint(s.key, reg, instant);
    const l = lookData(s.key);
    $$('.card', studio).forEach((c) => c.classList.toggle('on', c.dataset.k === s.key));
    $('#motion').hidden = !l.video; if (vid) setVid(!!l.video);
    $('#undo').disabled = hp <= 0; $('#redo').disabled = hp >= hist.length - 1;
    openPiece = null; buying = false; renderPieces(); renderHot(); renderMix();
  }
  const commit = (s, reg) => { if (s.key === S.key) return; hist = hist.slice(0, hp + 1); hist.push(s); hp = hist.length - 1; apply(s, reg); };
  const pick = (key, reg) => commit({ key }, reg);
  on($('#undo'), 'click', () => { if (hp > 0) apply(hist[--hp]); });
  on($('#redo'), 'click', () => { if (hp < hist.length - 1) apply(hist[++hp]); });

  /* ---------- framing + motion (framing is clipped inside .st-clip, controls stay clickable) ---------- */
  const FR = ['full', 'mid', 'portrait'];
  on($('#frame'), 'click', () => { frame = FR[(FR.indexOf(frame) + 1) % 3]; model.classList.remove(...FR); model.classList.add(frame); $('#frameL').textContent = t('frame_' + frame); });
  function setVid(onv) {
    const l = lookData(S.key), v = $('#mv'); vid = onv && !!l.video;
    model.classList.toggle('vid', vid); $('#motionL').textContent = vid ? t('drawing') : t('motion');
    if (vid) { const src = `assets/${l.video}`; if (!v.src.endsWith(src)) v.src = src; v.play().catch(() => {}); } else v.pause();
  }
  on($('#motion'), 'click', () => setVid(!vid));

  /* ---------- pieces list (buy from the studio) ---------- */
  const group = (p) => ({ hijabs: 'hijab', tops: 'top', skirts: 'bottom', pants: 'bottom', dresses: 'full', outerwear: 'full', accessories: 'acc' }[p.cat] || 'acc');
  function renderHot() {
    const l = lookData(S.key);
    $('#hot').innerHTML = l.pieces.map(([slug, x, y]) => {
      const p = typeof slug === 'string' ? productBySlug(slug) : null;
      const name = p ? L(p, 'name') : L(slug);
      return `<button class="hs" style="left:${x}%;top:${y}%" ${p ? `data-slug="${esc(p.slug)}"` : ''} aria-label="${esc(name)}"><span class="tip"><b>${esc(name)}</b>${p ? ' · ' + money(p.price) : ''}</span></button>`;
    }).join('');
  }
  on($('#hot'), 'click', (e) => { const h = e.target.closest('.hs[data-slug]'); if (h) { setTab('looks'); openPiece = h.dataset.slug; renderPieces(); } });
  function renderPieces() {
    const l = lookData(S.key);
    $('#pieces').innerHTML = l.pieces.map(([slug]) => {
      const p = typeof slug === 'string' ? productBySlug(slug) : null;
      if (!p) return `<div class="pc styling"><span class="sw" style="background:#eee"></span><span>${esc(L(slug))}<small>${t('not_sold')}</small></span><span></span></div>`;
      const open = openPiece === p.slug;
      return `<div class="pc"><span class="sw" style="background:${p.hex}"></span><span><a href="#p-${p.slug}">${esc(L(p, 'name'))}</a><small>${t('g_' + group(p))} · ${money(p.price)}</small></span>
        <button class="add" data-open="${p.slug}" aria-expanded="${open}" aria-label="${t('add_to_cart')}">${open ? '×' : inBag(p) ? '✓' : '+'}</button>
        ${open ? `<div class="szs">${p.variants.map((v) => `<button data-v="${esc(v.id)}" ${v.stock === 0 ? 'disabled' : ''}>${esc(sizeLabel(v.size))}</button>`).join('')}<button data-sa="${p.slug}">📏 ${t('size_advisor')}</button></div>` : ''}</div>`;
    }).join('');
    const sold = soldPieces(l);
    const rate = Math.round((state.catalog.settings.bundle_discount || 0) * 100);
    const sum = sold.reduce((a, x) => a + x.price, 0);
    $('#buyLook').innerHTML = sold.length >= 2 ? `${t('buy_look')} · <s style="opacity:.55">${money(sum)}</s> ${money(Math.round(sum * (1 - rate / 100)))}` : t('buy_look');
    $('#buyLook').title = sold.length >= 2 ? t('bundle_hint', { p: rate }) : '';
    $('#buyLook').hidden = !sold.length;
  }
  on($('#pieces'), 'click', (e) => {
    const o = e.target.closest('[data-open]'); if (o) { openPiece = openPiece === o.dataset.open ? null : o.dataset.open; renderPieces(); return; }
    const v = e.target.closest('[data-v]'); if (v) { addToCart(v.dataset.v, 1, curLookId()) ? toast(t('added')) : toast(t('out_of_stock')); openPiece = null; if (buying) continueLook(); else renderPieces(); return; }
    const sa = e.target.closest('[data-sa]'); if (sa) { const p = productBySlug(sa.dataset.sa); openSizeAdvisor(p, (vid2) => { addToCart(vid2, 1, curLookId()); toast(t('added')); openPiece = null; if (buying) continueLook(); else renderPieces(); }); }
  });
  // "buy the look": one-size pieces go straight in; sized pieces use her saved usual size when it is in stock,
  // otherwise each remaining piece opens its size row in turn, with a hint naming the piece.
  let buying = false;
  const curLookId = () => (LOOKS.some((x) => x.id === S.key) ? S.key : null);
  // variant ids differ between demo ("slug:size") and live (uuid), so resolve the product through the catalogue
  const inBag = (p) => state.cart.some((c) => variantById(c.variant_id)?.p.slug === p.slug && (c.look_id || null) === curLookId());
  async function continueLook() {
    const missing = soldPieces(lookData(S.key)).filter((p) => !inBag(p));
    let added = 0;
    if (!buying) {
      const usual = (await savedBody().catch(() => ({})))?.usual;
      for (const p of missing) {
        const v = p.variants.length === 1 ? p.variants[0] : usual && p.variants.find((x) => x.size === usual && x.stock > 0);
        if (v && addToCart(v.id, 1, curLookId())) added++;
      }
    }
    const next = soldPieces(lookData(S.key)).find((p) => !inBag(p) && p.variants.length > 1);
    openPiece = next ? next.slug : null; buying = !!next;
    if (next) toast(`${added ? t('added') + ' · ' : ''}${t('choose_size')}: ${L(next, 'name')}`);
    else if (added || !missing.length) toast(t('added'));
    renderPieces();
    if (next) $(`#pieces [data-open="${next.slug}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  on($('#buyLook'), 'click', () => { buying = false; continueLook(); });
  /* ---------- studio cart ---------- */
  function renderCart() {
    const tot = cartTotals();
    $('#stCartN').textContent = tot.lines.length ? t('pieces', { n: tot.lines.reduce((s, l) => s + l.quantity, 0) }) : '';
    $('#stLines').innerHTML = tot.lines.length ? tot.lines.map((l, i) => `<div class="st-line"><img src="${esc(l.p.image)}" alt=""><span>${esc(L(l.p, 'name'))}<small>${esc(sizeLabel(l.v.size))} · ${l.quantity} × ${money(l.p.price)}</small></span><button data-rm="${i}" aria-label="${t('remove')}">×</button></div>`).join('') : `<p class="empty">${t('cart_empty')}</p>`;
    $('#stTot').textContent = money(tot.subtotal - tot.discount);
    $('#stGo').disabled = !tot.lines.length;
  }
  on($('#stLines'), 'click', (e) => { const r = e.target.closest('[data-rm]'); if (r) setQty(+r.dataset.rm, 0); });
  on($('#stGo'), 'click', () => go('checkout'));
  off.push(subscribe((w) => { if (w === 'cart' || w === 'catalog') { renderCart(); renderPieces(); } }));

  /* ---------- looks grid + chips + randomize ---------- */
  on($('#chips'), 'click', (e) => {
    const c = e.target.closest('.st-chip'); if (!c) return; const cat = c.dataset.c;
    $$('.st-chip', studio).forEach((x) => x.setAttribute('aria-pressed', String(x === c)));
    let n = 0;
    $$('.card', studio).forEach((card) => {
      const ok = cat === 'all' || lookData(card.dataset.k).cats.includes(cat);
      if (!ok) { card.classList.add('out'); setTimeout(() => card.classList.contains('out') && card.classList.add('gone'), 300); }
      else { const d = n++ * 45; card.classList.remove('gone'); card.classList.add('out'); setTimeout(() => card.classList.remove('out'), 20 + d); }
    });
  });
  on($('#grid'), 'click', (e) => { const c = e.target.closest('.card'); if (c && c.dataset.k !== S.key) pick(c.dataset.k); });
  on($('#rand'), 'click', () => {
    const cards = $$('.card:not(.gone)', studio); if (!cards.length) return;
    const others = LOOKS.filter((l) => l.id !== S.key); const target = others[Math.floor(Math.random() * others.length)].id;
    let i = 0, d = 50, cur = 0;
    const tick = () => { cards.forEach((c) => c.classList.remove('roul')); if (i >= 12) { pick(target); return; } cards[cur++ % cards.length].classList.add('roul'); i++; d += 8; setTimeout(tick, reduceMotion ? 0 : d); };
    tick();
  });

  /* ---------- mix & match ---------- */
  const curMix = () => { const e = Object.entries(MIX.keys).find(([, v]) => v === S.key); return e ? e[0].split('|') : null; };
  function renderMix() {
    const m = curMix();
    $('#mixTop').innerHTML = MIX.tops.map(([k, slug]) => `<button class="mo" data-t="${k}" aria-pressed="${!!m && m[0] === k}"><img src="assets/products/${slug}.webp" alt=""><b>${esc(L(productBySlug(slug) || { name_ar: slug, name_en: slug }, 'name'))}</b></button>`).join('');
    $('#mixBot').innerHTML = MIX.bottoms.map(([k, slug]) => `<button class="mo" data-b="${k}" aria-pressed="${!!m && m[1] === k}"><img src="assets/products/${slug}.webp" alt=""><b>${esc(L(productBySlug(slug) || { name_ar: slug, name_en: slug }, 'name'))}</b></button>`).join('');
  }
  on($('.st-panel', studio), 'click', (e) => {
    const o = e.target.closest('.mo'); if (!o) return;
    const m = curMix() || [null, null]; const tp = o.dataset.t || m[0] || 'navy', bt = o.dataset.b || m[1] || 'maxi';
    const key = MIX.keys[tp + '|' + bt];
    const reg = !curMix() ? null : tp !== m[0] && bt === m[1] ? REG.top : bt !== m[1] && tp === m[0] ? REG.bot : null;
    pick(key, reg);
  });

  /* ---------- tabs ---------- */
  function moveInd() { const b = $('.st-tabs [aria-selected=true]', studio); const ind = $('.st-ind', studio); if (b && ind) { ind.style.left = b.offsetLeft + 'px'; ind.style.width = b.offsetWidth + 'px'; } }
  function setTab(tab) {
    $$('.st-tabs button', studio).forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    $$('.view', studio).forEach((v) => v.setAttribute('aria-hidden', String(v.dataset.view !== tab))); moveInd();
    if (tab === 'ask') connectHost().then(() => { $('#mode').textContent = assistantMode() === 'live' ? t('chat_live') : t('chat_offline'); });
  }
  on($('.st-tabs', studio), 'click', (e) => { const b = e.target.closest('button'); if (b) setTab(b.dataset.tab); });

  /* ---------- studio chat ---------- */
  const slog = $('#slog'), hist2 = [];
  const bubble = (c, txt) => { const d = document.createElement('div'); d.className = 'msg ' + c; d.textContent = txt; slog.appendChild(d); slog.scrollTop = slog.scrollHeight; return d; };
  bubble('bot', t('chat_hello'));
  let busy = false;
  async function sask(q) {
    if (busy) return; busy = true; bubble('me', q); hist2.push({ role: 'user', content: q }); const b = bubble('bot', '…');
    const r = await askWd(hist2, (txt) => { b.textContent = txt; }, 'studio');
    b.textContent = r.text || b.textContent; hist2.push({ role: 'assistant', content: b.textContent });
    (r.actions || []).forEach((a) => { if (a.type === 'look' && LOOKS.some((l) => l.id === a.id)) pick(a.id); if (a.type === 'goto') go(a.route); });
    renderAgentExtras(slog, r.actions, { studio: true });
    busy = false;
  }
  on($('#ssugg'), 'click', (e) => { const b = e.target.closest('button'); if (b) sask(b.textContent); });
  on($('#sform'), 'submit', (e) => { e.preventDefault(); const v = $('#sq').value.trim(); if (v) { $('#sq').value = ''; sask(v); } });

  /* ---------- parallax ---------- */
  on(window, 'pointermove', (e) => {
    if (reduceMotion) return; const x = e.clientX / innerWidth - 0.5, y = e.clientY / innerHeight - 0.5;
    const bg = $('.bg', studio); bg.style.setProperty('--bx', -x * 22 + 'px'); bg.style.setProperty('--by', -y * 12 + 'px');
    $('.st-inner', studio).style.setProperty('--mx', x * 10 + 'px');
  }, { passive: true });

  /* ---------- runway ring ---------- */
  const N = LOOKS.length, BN = N < 8 ? N * 2 : N, stg = $('#rwStage');
  let W = 0, H = 0, mh = 520, idx = 0, target = 0, cur = reduceMotion ? 0 : -1.15, vel = 0, raf = 0, visible = false, dragging = false, playing = false, engaged = false, hoverP = false, timer = 0;
  $('#rwBodies').innerHTML = Array.from({ length: BN }, (_, a) => { const l = LOOKS[a % N]; return `<div class="rb2"><span class="sh"></span><div class="f"><img src="${img(l.id)}" alt="" draggable="false" loading="lazy"><button data-go="${a}" tabindex="-1" aria-label="${esc(L(l.name))}"></button></div></div>`; }).join('');
  const bodies = $$('.rb2', stg);
  $('#ticks').innerHTML = LOOKS.map((l, i) => `<button class="tick" data-t="${i}" aria-label="${esc(L(l.name))}"><span class="bar"></span><span class="lb">${String(i + 1).padStart(2, '0')}<span>&nbsp;&nbsp;${esc(l.name.en)}</span></span></button>`).join('');
  const measure = () => { const r = stg.getBoundingClientRect(); W = r.width; H = r.height; mh = Math.max(200, Math.round((H - 34 - 18) / 1.08)); stg.style.setProperty('--mh', mh + 'px'); render(); };
  function render() {
    const step = (2 * Math.PI) / BN, cx = 0.5 * W, mobile = W < 700, R = (mobile ? 0.72 : 0.62) * W, Pp = (mobile ? 1.9 : 1.65) * W, floor = H - 34, hor = 0.36 * H;
    bodies.forEach((b, a) => {
      let ph = ((a - cur) * step) % (2 * Math.PI); if (ph > Math.PI) ph -= 2 * Math.PI; if (ph <= -Math.PI) ph += 2 * Math.PI;
      const z = R * (1 - Math.cos(ph)), ps = Pp / (Pp + z), sl = Math.abs(ph) / step, sc = ps * (1 + 0.08 * Math.max(0, Math.min(1, 1 - sl))), x = cx + R * Math.sin(ph) * ps * (getLang() === 'ar' ? -1 : 1), feet = hor + (floor - hor) * ps;
      let op = Math.max(0, Math.min(1, (Math.cos(ph) + 0.55) / 0.3)); const bl = sl <= 1 ? 1.8 * sl : Math.min(1.8 + (sl - 1) * 2, 6.5); const w = mh * 0.6 * sc; if (x + w / 2 < -4 || x - w / 2 > W + 4) op = 0;
      b.style.transform = `translate3d(${x}px,${-(H - feet)}px,0) translateX(-50%) scale(${sc})`; b.style.opacity = op.toFixed(3); b.style.zIndex = Math.round(sc * 1000);
      b.style.visibility = op < 0.01 ? 'hidden' : 'visible'; b.style.pointerEvents = op < 0.5 ? 'none' : 'auto'; const bb = Math.round(bl * 10) / 10; b.style.filter = bb > 0.05 ? `blur(${bb}px)` : '';
    });
  }
  function loop() {
    let last = performance.now(); cancelAnimationFrame(raf);
    const f = (now) => {
      const dt = Math.min(0.034, (now - last) / 1000) || 1 / 60; last = now; const K = 95, C = 2 * Math.sqrt(K);
      if (reduceMotion && !dragging) { cur = target; vel = 0; } else for (let i = 0; i < 3; i++) { const h = dt / 3, acc = -K * (cur - target) - C * vel; vel += acc * h; cur += vel * h; }
      render(); if (!dragging && Math.abs(cur - target) < 0.0005 && Math.abs(vel) < 0.0005) { cur = target; vel = 0; render(); return; }
      if (visible) raf = requestAnimationFrame(f);
    };
    raf = requestAnimationFrame(f);
  }
  const mod = (n, m) => ((n % m) + m) % m;
  function renderRw() {
    const l = LOOKS[idx]; const sold = soldPieces(l);
    $('#rwCount').textContent = t('pieces', { n: sold.length });
    $('#rwItems').innerHTML = sold.map((p, i) => `<li class="ri" style="--i:${i + 1}"><img src="${esc(p.image)}" alt=""><div><a href="#p-${p.slug}">${esc(L(p, 'name'))}</a><small>${money(p.price)}</small></div><a class="btn soft" style="min-height:40px;padding:0 14px" href="#p-${p.slug}">${t('view_piece')}</a></li>`).join('');
    const sum = sold.reduce((s, p) => s + p.price, 0), rate = state.catalog.settings.bundle_discount || 0;
    $('#rwHint').textContent = sold.length >= 2 ? t('bundle_hint', { p: Math.round(rate * 100) }) : '';
    $('#rwAll').innerHTML = sold.length >= 2 ? `${t('buy_look')} · <s style="opacity:.6">${money(sum)}</s> ${money(Math.round(sum * (1 - rate)))}` : t('buy_look');
  }
  function setIdx(i, silent) {
    idx = mod(i, N); $$('.tick', stg.parentElement).forEach((tk, j) => { tk.setAttribute('aria-current', String(j === idx)); tk.classList.toggle('past', j < idx); });
    renderRw(); if (!silent && !reduceMotion) { stg.classList.remove('sweep'); void stg.offsetWidth; stg.classList.add('sweep'); } restartBar();
  }
  const moveTo = (T) => { target = T; setIdx(Math.round(T)); loop(); };
  const next = () => moveTo(Math.round(target) + 1), prev = () => moveTo(Math.round(target) - 1);
  on($('#rwNext'), 'click', next); on($('#rwPrev'), 'click', prev);
  on($('#ticks'), 'click', (e) => { const tk = e.target.closest('.tick'); if (!tk) return; let d = mod(+tk.dataset.t - idx, N); if (d > N / 2) d -= N; moveTo(Math.round(target) + d); });
  const toStudio = () => { pick(LOOKS[idx].id); setTab('looks'); (studio.classList.contains('mob') ? $('.st-clip', studio) : studio).scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' }); };
  on($('#rwOpen'), 'click', toStudio);
  on($('#rwAll'), 'click', () => { engage(); pick(LOOKS[idx].id); setTab('looks'); studio.scrollIntoView({ behavior: 'smooth' }); setTimeout(() => $('#buyLook').click(), 400); });
  on(stg, 'keydown', (e) => { if (e.key === 'ArrowRight') { e.preventDefault(); getLang() === 'ar' ? prev() : next(); } if (e.key === 'ArrowLeft') { e.preventDefault(); getLang() === 'ar' ? next() : prev(); } });
  let sx = 0, sy = 0, st0 = 0, samples = [], pid = null, maybe = false, sup = 0;
  const dir = () => (getLang() === 'ar' ? -1 : 1);
  on(stg, 'pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button) return; sx = e.clientX; sy = e.clientY; st0 = target; samples = [{ x: sx, t: performance.now() }]; pid = e.pointerId; maybe = true; });
  on(stg, 'pointermove', (e) => {
    if (!maybe || e.pointerId !== pid) return; const dx = e.clientX - sx, dy = e.clientY - sy;
    if (!dragging) { if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { maybe = false; return; } if (Math.abs(dx) > 8 && Math.abs(dx) > 1.2 * Math.abs(dy)) { dragging = true; stg.classList.add('drag'); stg.setPointerCapture(pid); } else return; }
    samples.push({ x: e.clientX, t: performance.now() }); samples = samples.slice(-6); target = st0 - (dir() * dx) / Math.max(120, 0.3 * W); loop();
  });
  const up = () => {
    if (!maybe) return; maybe = false; if (!dragging) return; dragging = false; stg.classList.remove('drag');
    const a = samples[0], b = samples[samples.length - 1], vx = (-dir() * (b.x - a.x)) / Math.max(1, b.t - a.t), from = Math.round(st0);
    let i = Math.round(target + (vx * 160) / Math.max(120, 0.3 * W)); if (i === from && Math.abs(vx) > 0.3) i = from + (vx > 0 ? 1 : -1);
    i = Math.max(from - 2, Math.min(from + 2, i)); engage(); moveTo(i); sup = performance.now();
  };
  on(stg, 'pointerup', up); on(stg, 'pointercancel', up);
  on(stg, 'click', (e) => { if (performance.now() - sup < 80) return; const g = e.target.closest('[data-go]'); if (!g) return; let k = mod(+g.dataset.go - Math.round(target), BN); if (k > BN / 2) k -= BN; if (k === 0) toStudio(); else moveTo(Math.round(target) + k); });
  function restartBar() {
    const ticks = $$('.tick', stg.parentElement); ticks.forEach((tk) => tk.classList.remove('run')); void document.body.offsetWidth; ticks[idx]?.classList.add('run');
    clearTimeout(timer); if (playing) timer = setTimeout(() => { if (playing && visible && !dragging && !hoverP && !engaged && !document.hidden) next(); else restartBar(); }, 5000);
  }
  function play(v) { playing = v; $('#rwCtrl').classList.toggle('playing', v); $('#rwAuto').setAttribute('aria-pressed', String(v)); restartBar(); }
  function engage() { engaged = true; play(false); }
  on($('#rwAuto'), 'click', () => { if (!playing) engaged = false; play(!playing); });
  on($('.rw-panel'), 'pointerenter', (e) => { if (e.pointerType === 'mouse') hoverP = true; });
  on($('.rw-panel'), 'pointerleave', () => { hoverP = false; restartBar(); });
  const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) { measure(); loop(); } }); io.observe(stg);
  const ro = new ResizeObserver(measure); ro.observe(stg);

  /* ---------- init ---------- */
  fit(); apply(S, null, true); renderCart(); setIdx(0, true); measure(); if (!reduceMotion) play(true);
  requestAnimationFrame(() => { fit(); moveInd(); });
  if (params.scroll === 'looks') setTimeout(() => $('#looks').scrollIntoView(), 50);

  return () => { off.forEach((f) => f()); io.disconnect(); ro.disconnect(); cancelAnimationFrame(raf); clearTimeout(timer); tok++; };
}
