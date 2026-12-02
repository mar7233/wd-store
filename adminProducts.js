// Admin: add, edit, hide and delete pieces (sizes, stock and image included).
import { t, L, money, sizeLabel } from '../i18n.js';
import { api, CATEGORIES, loadCatalog } from '../store.js';
import { $, $$, esc, toast } from '../ui.js';

const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'S/M', 'L/XL', 'OS'];
const FITS = ['oversized', 'relaxed', 'fitted', 'skirt', 'pants', 'onesize'];
const IMG_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_RAW = 8 * 1024 * 1024;

const errText = (e) => { const m = String(e?.message || e || ''); const k = m.match(/PRODUCT_[A-Z_]+|FORBIDDEN|NOT_FOUND/)?.[0]; return k && t(k) !== k ? t(k) : t('err_generic'); };
const slugify = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

// Re-encode the upload as a 600x750 WebP: fixes the size, drops metadata (EXIF/GPS) and anything hidden in the file.
async function toProductWebp(file) {
  if (!IMG_TYPES.includes(file.type) || file.size > MAX_RAW) throw new Error('IMG');
  const bmp = await createImageBitmap(file).catch(() => { throw new Error('IMG'); });
  const W = 600, H = 750, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); g.fillStyle = '#f1ebe3'; g.fillRect(0, 0, W, H);
  const s = Math.max(W / bmp.width, H / bmp.height); const w = bmp.width * s, h = bmp.height * s;
  g.drawImage(bmp, (W - w) / 2, (H - h) / 2, w, h);
  return await new Promise((res) => c.toBlob(res, 'image/webp', 0.86));
}

export async function renderProductsTab(body) {
  const list = await api.adminProducts();
  let editing = null; let imgBlob = null; let imgPreview = '';

  const formHtml = (p) => {
    const sizes = Object.fromEntries((p?.variants || []).map((v) => [v.size, v.stock]));
    return `<form class="panel" id="pf" novalidate>
      <div class="sumrow" style="align-items:center"><h2>${p ? `${t('edit')}: ${esc(L(p, 'name'))}` : t('add_product')}</h2>${p ? `<button type="button" class="link small" id="pfNew">+ ${t('add_product')}</button>` : ''}</div>
      <div class="row2" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">
        <label class="field">${t('name_ar')} *<input name="name_ar" required maxlength="80" value="${esc(p?.name_ar || '')}"></label>
        <label class="field">${t('name_en')} *<input name="name_en" required maxlength="80" value="${esc(p?.name_en || '')}"></label>
        <label class="field">${t('slug')} *<input name="slug" required pattern="[a-z0-9-]{3,60}" value="${esc(p?.slug || '')}" ${p ? 'readonly' : ''} dir="ltr"></label>
        <label class="field">${t('category')}<select name="category_id">${Object.entries(CATEGORIES).map(([k, v]) => `<option value="${k}" ${p?.cat === k ? 'selected' : ''}>${esc(L(v))}</option>`).join('')}</select></label>
        <label class="field">${t('price')} (${t('currency')}) *<input name="price" type="number" min="0" max="100000" step="1" required value="${p?.price ?? ''}"></label>
        <label class="field">${t('fit')}<select name="fit">${FITS.map((f) => `<option value="${f}" ${p?.fit === f ? 'selected' : ''}>${t('fit_label_' + f)}</option>`).join('')}</select></label>
        <label class="field">${t('color_ar')}<input name="color_ar" maxlength="40" value="${esc(p?.color_ar || '')}"></label>
        <label class="field">${t('color_en')}<input name="color_en" maxlength="40" value="${esc(p?.color_en || '')}"></label>
        <label class="field">${t('color')}<input name="color_hex" type="color" value="${esc(p?.hex || '#191514')}" style="padding:4px;height:48px"></label>
      </div>
      <label class="field">${t('desc_ar')}<textarea name="desc_ar" maxlength="600">${esc(p?.desc_ar || '')}</textarea></label>
      <label class="field">${t('desc_en')}<textarea name="desc_en" maxlength="600">${esc(p?.desc_en || '')}</textarea></label>
      <div><b class="small">${t('sizes_stock')}</b>
        <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:8px">${SIZES.map((sz) => `<label class="small" style="display:grid;gap:4px;justify-items:center;border:1px solid var(--line);border-radius:12px;padding:8px;background:#fff">
          <span><input type="checkbox" name="sz" value="${sz}" ${sz in sizes ? 'checked' : ''}> ${esc(sizeLabel(sz))}</span>
          <input type="number" min="0" max="10000" data-stock="${sz}" value="${sizes[sz] ?? 0}" style="width:70px;min-height:34px;border:1px solid var(--line);border-radius:8px;padding:0 6px"></label>`).join('')}</div></div>
      <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap">
        <img id="pfImg" src="${esc(imgPreview || p?.image || 'assets/wd-mark.svg')}" alt="" style="width:96px;height:120px;object-fit:cover;border-radius:10px;background:var(--paper2)">
        <label class="field" style="flex:1;min-width:220px">${t('image')} <small class="muted">JPG / PNG / WebP · ≤ 8MB</small><input type="file" name="img" accept="image/jpeg,image/png,image/webp"></label>
        <label class="small"><input type="checkbox" name="is_active" ${p?.active === false ? '' : 'checked'}> ${t('visible')}</label>
      </div>
      <p class="err" id="pfErr" role="alert" hidden></p>
      <div style="display:flex;gap:10px"><button class="btn" id="pfSave">${t('save')}</button>${p ? `<button type="button" class="btn ghost" id="pfCancel">${t('cancel')}</button>` : ''}</div>
    </form>`;
  };

  const draw = () => {
    body.innerHTML = `${formHtml(editing)}
      <div class="scroll" style="margin-top:20px"><table class="tbl"><thead><tr><th></th><th>${t('all_products')}</th><th>${t('category')}</th><th class="num">${t('price')}</th><th>${t('stock')}</th><th></th></tr></thead><tbody>
      ${list.map((p) => `<tr style="${p.active === false ? 'opacity:.55' : ''}"><td><img src="${esc(p.image)}" alt="" style="width:44px;height:55px;object-fit:cover;border-radius:6px"></td>
        <td><b>${esc(L(p, 'name'))}</b><div class="muted small" dir="ltr">${esc(p.slug)}</div>${p.active === false ? `<span class="status-pill">${t('hidden')}</span>` : ''}</td>
        <td class="small">${esc(L(CATEGORIES[p.cat] || { ar: p.cat, en: p.cat }))}</td><td class="num">${money(p.price)}</td>
        <td class="small">${p.variants.map((v) => `${esc(sizeLabel(v.size))}: ${v.stock}`).join(' · ')}</td>
        <td style="white-space:nowrap"><button class="link small" data-edit="${esc(p.id)}">${t('edit')}</button> · <button class="link small" data-del="${esc(p.id)}" style="color:var(--bad)">${t('del')}</button></td></tr>`).join('')}
      </tbody></table></div>`;

    const f = $('#pf', body);
    f.elements.name_en.addEventListener('input', (e) => { if (!editing && !f.elements.slug.dataset.touched) f.elements.slug.value = slugify(e.target.value); });
    f.elements.slug.addEventListener('input', () => { f.elements.slug.dataset.touched = '1'; });
    f.elements.img.addEventListener('change', async (e) => {
      const file = e.target.files[0]; if (!file) return;
      try { imgBlob = await toProductWebp(file); imgPreview = URL.createObjectURL(imgBlob); $('#pfImg', body).src = imgPreview; }
      catch (_) { imgBlob = null; e.target.value = ''; toast(t('img_err')); }
    });
    $('#pfNew', body)?.addEventListener('click', () => { editing = null; imgBlob = null; imgPreview = ''; draw(); });
    $('#pfCancel', body)?.addEventListener('click', () => { editing = null; imgBlob = null; imgPreview = ''; draw(); });
    f.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(f); const errEl = $('#pfErr', body);
      const sizes = fd.getAll('sz').map((sz) => ({ size: sz, stock: Math.max(0, parseInt($(`[data-stock="${CSS.escape(sz)}"]`, f).value, 10) || 0) }));
      const payload = {
        id: editing?.id || null, slug: String(fd.get('slug')).trim().toLowerCase(), category_id: fd.get('category_id'),
        name_ar: fd.get('name_ar'), name_en: fd.get('name_en'), desc_ar: fd.get('desc_ar'), desc_en: fd.get('desc_en'),
        color_ar: fd.get('color_ar'), color_en: fd.get('color_en'), color_hex: fd.get('color_hex'),
        price: Number(fd.get('price')), fit: fd.get('fit'), is_active: !!fd.get('is_active'), sizes,
      };
      const btn = $('#pfSave', body); btn.disabled = true;
      try {
        if (imgBlob) payload.image_url = await api.uploadProductImage(imgBlob, payload.slug);
        await api.adminSaveProduct(payload);
        toast(t('saved')); editing = null; imgBlob = null; imgPreview = '';
        list.splice(0, list.length, ...(await api.adminProducts())); await loadCatalog(); draw();
      } catch (err) { errEl.textContent = errText(err); errEl.hidden = false; btn.disabled = false; }
    };
  };

  body.onclick = async (e) => {
    const ed = e.target.closest('[data-edit]');
    if (ed) { editing = list.find((p) => p.id === ed.dataset.edit); imgBlob = null; imgPreview = ''; draw(); $('#pf', body).scrollIntoView({ behavior: 'smooth' }); return; }
    const del = e.target.closest('[data-del]');
    if (del) {
      if (!del.dataset.armed) { del.dataset.armed = '1'; del.textContent = t('sure'); setTimeout(() => { if (del.isConnected) { delete del.dataset.armed; del.textContent = t('del'); } }, 4000); return; }
      try {
        const r = await api.adminDeleteProduct(del.dataset.del);
        toast(r === 'hidden' ? t('hidden_ok') : t('deleted_ok'));
        list.splice(0, list.length, ...(await api.adminProducts())); await loadCatalog(); draw();
      } catch (err) { toast(errText(err)); }
    }
  };
  draw();
}
