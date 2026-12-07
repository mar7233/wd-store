// Admin "AI agent" tab: return/exchange approvals (human in the loop), conversation traces with their steps,
// eval runs, and re-indexing the policy knowledge base for retrieval.
import { t } from '../i18n.js';
import { api } from '../store.js';
import { $, esc, toast } from '../ui.js';

const when = (d) => (d ? new Date(d).toLocaleString() : '—');
const pill = (cls, txt) => `<span class="pill ${cls}">${esc(txt)}</span>`;
const short = (v) => {
  const s = typeof v === 'string' ? v : JSON.stringify(v, null, 1);
  return esc((s ?? '').length > 900 ? s.slice(0, 900) + '…' : s ?? '');
};

export async function renderAgentTab(body) {
  const [returns, traces, evals] = await Promise.all([api.adminReturns(), api.adminTraces(), api.adminEvals()]);
  const last = evals.runs[0];
  const open = returns.filter((r) => r.status === 'pending');

  body.innerHTML = `<div style="display:grid;gap:22px">
    <section class="panel"><h2>${t('ag_returns')} ${open.length ? pill('warn', open.length) : ''}</h2>
      ${returns.length ? `<div class="req-list">${returns.map((r) => `<div class="req-row" data-ret="${esc(r.id)}" style="flex-wrap:wrap">
        <span style="flex:1 1 260px"><b>${esc(r.orders?.number ?? '')}</b> · ${t('req_' + r.kind)} · <span class="muted small">${when(r.created_at)}</span><br>
          <span class="small">${esc(r.orders?.full_name ?? '')}</span> — <span class="small">${esc(r.reason)}</span>
          ${(r.items ?? []).length ? `<br><span class="small muted">${r.items.map(esc).join(' · ')}</span>` : ''}
          ${r.admin_note ? `<br><span class="small">${t('req_note')}: ${esc(r.admin_note)}</span>` : ''}</span>
        ${r.status === 'pending' ? `<span style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><input class="note" placeholder="${t('ag_note_ph')}" style="min-height:36px;border:1px solid var(--line);border-radius:10px;padding:0 10px">
          <button class="btn sm" data-dec="1">${t('ag_approve')}</button><button class="btn ghost sm" data-dec="0">${t('ag_decline')}</button></span>`
          : pill(r.status === 'approved' ? 'ok' : 'bad', t('req_' + r.status))}
      </div>`).join('')}</div>` : `<p class="muted small">${t('req_empty')}</p>`}
    </section>

    <section class="panel"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><h2>${t('ag_evals')}</h2>
      <span style="display:flex;gap:8px"><button class="btn soft sm" id="rf">${t('ag_refresh')}</button><button class="btn sm" id="runEv">${t('ag_run_evals')}</button></span></div>
      ${last ? `<p style="margin:0">${pill(last.status === 'done' ? (last.passed === last.total ? 'ok' : 'warn') : '', last.status)} <b>${t('ag_passed', { p: last.status === 'done' ? last.passed : evals.results.filter((x) => x.passed).length, t: last.total })}</b>
          <span class="muted small">· ${when(last.started_at)}</span></p>
        ${evals.results.length ? `<div class="scroll"><table class="tbl"><tbody>${evals.results.map((r) => `<tr>
          <td>${r.passed ? '✅' : '❌'}</td><td class="small"><b dir="ltr">${esc(r.case_id)}</b><div class="muted">${esc((r.tools ?? []).join(', '))} · ${r.ms ? Math.round(r.ms / 100) / 10 + 's' : ''}</div></td>
          <td class="small">${Object.entries(r.checks ?? {}).map(([k, v]) => `${v.pass ? '✓' : '✗'} ${esc(k)}${!v.pass && v.detail ? ` <span class="muted">(${short(v.detail)})</span>` : ''}`).join('<br>')}</td>
          <td class="small" style="max-width:380px">${esc((r.answer ?? '').slice(0, 260))}</td></tr>`).join('')}</tbody></table></div>` : ''}`
        : `<p class="muted small">${t('ag_no_data')}</p>`}
    </section>

    <section class="panel"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><h2>${t('ag_traces')}</h2>
      <button class="btn soft sm" id="reidx">${t('ag_reindex')}</button></div>
      ${traces.length ? traces.map((x) => `<details class="trace" data-trace="${esc(x.id)}"><summary>
        <span class="q">${esc((x.question ?? '').slice(0, 140))}</span>
        ${pill('', x.channel)} ${pill(x.stop_reason === 'final' || x.stop_reason === 'tool' ? '' : 'warn', x.stop_reason ?? '')}
        <span class="small muted">${x.steps} ${t('ag_steps')} · ${x.tool_calls} ${t('ag_tools')} · ${Math.round(x.duration_ms / 100) / 10}s · ${x.input_tokens + x.output_tokens} tok</span>
        ${x.reviewed ? pill(x.review_changed ? 'warn' : 'ok', x.review_changed ? t('ag_changed') : t('ag_reviewed')) : ''}
        ${x.error ? pill('bad', 'error') : ''}<span class="small muted">${when(x.created_at)}</span></summary>
        <div class="spans"><div class="span"><b>→</b> ${esc(x.answer ?? '')}</div><div class="span-list muted small">…</div></div></details>`).join('')
        : `<p class="muted small">${t('ag_no_data')}</p>`}
    </section></div>`;

  // return decisions (staff are the second human in the loop)
  body.querySelectorAll('[data-dec]').forEach((b) => (b.onclick = async () => {
    const row = b.closest('[data-ret]');
    try { await api.adminDecideReturn(row.dataset.ret, b.dataset.dec === '1', $('.note', row)?.value.trim()); toast('✓'); renderAgentTab(body); }
    catch (e) { toast(String(e.message || t('err_generic'))); }
  }));

  // load spans when a trace is opened
  body.querySelectorAll('details.trace').forEach((d) => d.addEventListener('toggle', async () => {
    const box = $('.span-list', d);
    if (!d.open || box.dataset.loaded) return;
    box.dataset.loaded = '1';
    const spans = await api.adminSpans(d.dataset.trace);
    box.outerHTML = spans.map((s) => `<div class="span ${s.ok ? '' : 'bad'}"><b>${s.seq + 1}. ${esc(s.kind)} · ${esc(s.name)}</b> <span class="muted">${s.ms}ms</span>
      ${s.input != null ? `\nin:  ${short(s.input)}` : ''}${s.output != null ? `\nout: ${short(s.output)}` : ''}</div>`).join('') || `<p class="muted small">—</p>`;
  }));

  $('#rf').onclick = () => renderAgentTab(body);
  $('#runEv').onclick = async (e) => {
    e.currentTarget.disabled = true;
    try { await api.adminStartEvals(); toast(t('ag_running')); setTimeout(() => renderAgentTab(body), 1500); }
    catch (err) { toast(/EVAL_RUNNING/.test(err.message) ? t('ag_running') : String(err.message || t('err_generic'))); e.currentTarget.disabled = false; }
  };
  $('#reidx').onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true;
    try {
      const r = await api.adminReindex();
      toast(r?.embedded != null ? t('ag_reindexed', { n: r.embedded }) + (r.failed ? ` · ✗ ${r.failed}` : '') : String(r?.reason ?? t('err_generic')));
    } catch (_) { toast(t('err_generic')); }
    b.disabled = false;
  };
}
