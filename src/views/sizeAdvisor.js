// Size advisor modal: body data in, size for this product's style out.
import { recommendSize, BODY_CHART, SIZE_ORDER } from '../../supabase/functions/_shared/sizeAdvisor.js';
import { t, L, sizeLabel } from '../i18n.js';
import { api, state, ls } from '../store.js';
import { openModal, closeModal, esc, $, $$, toast } from '../ui.js';

const sel = (name, opts, cur) => `<select name="${name}">${opts.map(([v, l]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${l}</option>`).join('')}</select>`;

export async function savedBody() {
  if (state.user) { const p = await api.getProfile(); if (p?.size_profile) return p.size_profile; }
  return ls.get('wd-size', {});
}

export function chartTable() {
  return `<table class="chart"><thead><tr><th>${t('size')}</th><th>${t('bust')}</th><th>${t('waist')}</th><th>${t('hips')}</th></tr></thead><tbody>
    ${SIZE_ORDER.map((s) => `<tr><td><b>${s}</b></td><td>${BODY_CHART[s].bust.join('–')}</td><td>${BODY_CHART[s].waist.join('–')}</td><td>${BODY_CHART[s].hips.join('–')}</td></tr>`).join('')}</tbody></table>`;
}

export async function openSizeAdvisor(p, onPick) {
  const b = await savedBody();
  openModal(`
    <h2>${t('sa_title')}</h2>
    <p class="muted" style="margin:0">${esc(L(p, 'name'))} · ${t('fit_label_' + p.fit)}</p>
    <p style="margin:0">${t('sa_intro')}</p>
    <form id="saForm" class="grid" style="grid-template-columns:1fr 1fr;gap:12px" novalidate>
      <label class="field">${t('height')}<input name="height" type="number" inputmode="numeric" min="130" max="210" required value="${esc(b.height ?? '')}"></label>
      <label class="field">${t('weight')}<input name="weight" type="number" inputmode="numeric" min="35" max="180" required value="${esc(b.weight ?? '')}"></label>
      <label class="field">${t('bust')} <small class="muted">${t('optional')}</small><input name="bust" type="number" inputmode="numeric" value="${esc(b.bust ?? '')}"></label>
      <label class="field">${t('waist')} <small class="muted">${t('optional')}</small><input name="waist" type="number" inputmode="numeric" value="${esc(b.waist ?? '')}"></label>
      <label class="field">${t('hips')} <small class="muted">${t('optional')}</small><input name="hips" type="number" inputmode="numeric" value="${esc(b.hips ?? '')}"></label>
      <label class="field">${t('shape')}${sel('shape', [['balanced', t('shape_balanced')], ['pear', t('shape_pear')], ['top', t('shape_top')], ['straight', t('shape_straight')]], b.shape || 'balanced')}</label>
      <label class="field">${t('pref')}${sel('pref', [['regular', t('pref_regular')], ['snug', t('pref_snug')], ['loose', t('pref_loose')]], b.pref || 'regular')}</label>
      <label class="field">${t('usual')}${sel('usual', [['', t('usual_none')], ...SIZE_ORDER.map((s) => [s, s])], b.usual || '')}</label>
      <p class="err" id="saErr" hidden style="grid-column:1/-1"></p>
      <button class="btn" style="grid-column:1/-1">${t('sa_go')}</button>
    </form>
    <div id="saOut"></div>
    <details class="acc"><summary>${t('size_chart')}</summary>${chartTable()}</details>`, (box) => {
    $('#saForm', box).addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      const body = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== '').map(([k, v]) => [k, isNaN(+v) ? v : +v]));
      const errEl = $('#saErr', box);
      let r;
      try { r = recommendSize({ fit: p.fit, fit_bias: p.fit_bias, category: p.cat, sizes: p.variants.map((v) => v.size) }, body); }
      catch (_) { errEl.textContent = t('err_required'); errEl.hidden = false; return; }
      errEl.hidden = true;
      const v = p.variants.find((x) => x.size === r.size);
      const altV = r.alt && p.variants.find((x) => x.size === r.alt);
      const out = $('#saOut', box);
      out.innerHTML = `<div class="result">
        <span class="muted">${t('sa_result')}</span>
        <div class="big">${esc(sizeLabel(r.size))}${altV ? ` <small class="muted" style="font-size:18px">/ ${esc(r.alt)}</small>` : ''}</div>
        <div class="muted small">${t('sa_confidence')} ${Math.round(r.confidence * 100)}%</div>
        <div class="conf"><i style="width:${Math.round(r.confidence * 100)}%"></i></div>
        <ul>${r.reasons.map((x) => `<li>${esc(t('r_' + x.k, { v: x.v }))}</li>`).join('')}${r.notes.map((x) => `<li>${esc(t('n_' + x.k, { v: x.v }))}</li>`).join('')}</ul>
        ${r.est && !r.measured ? `<p class="small muted" style="margin:0">${t('sa_est', { b: r.est.bust, w: r.est.waist, h: r.est.hips })}</p>` : ''}
        ${v && v.stock === 0 ? `<p class="stock-note out" style="margin:0">${t('out_of_stock')}</p>` : ''}
        <label class="small" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="saSave" checked> ${t('sa_save')}</label>
        <button class="btn" id="saUse" ${!v || v.stock === 0 ? 'disabled' : ''}>${t('sa_use')} (${esc(sizeLabel(r.size))})</button>
      </div>`;
      $('#saUse', out).onclick = async () => {
        if ($('#saSave', out).checked) {
          ls.set('wd-size', body);
          if (state.user) { try { await api.saveProfile({ size_profile: body }); } catch (_) {} }
        }
        closeModal(); onPick && onPick(v.id);
      };
      out.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  });
}
