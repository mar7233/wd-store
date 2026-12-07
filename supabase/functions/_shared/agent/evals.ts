// Evals: runs eval_cases through the real agent and scores each answer.
// Checks: required tools called, forbidden tools never succeeded, required / banned phrases,
// approval card proposed or not, and an LLM judge for groundedness against the tool results.
// A run is started by staff (start_eval_run RPC), which calls /assistant/evals; each call runs a small batch
// and then calls itself for the next one, so no single invocation runs long.
import { admin } from '../supa.ts';
import { complete, parseJson } from './llm.ts';
import { chatTurn, later } from './service.ts';

const BATCH = 3;

function safeEqual(a: string, b: string) {
  if (!a || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function validEvalToken(token: string) {
  const { data } = await admin().from('settings').select('value').eq('key', 'eval_token').maybeSingle();
  return safeEqual(String(token ?? ''), String(data?.value ?? ''));
}

// A synthetic customer with no orders, used by the signed-in cases. It cannot log in (no password).
async function evalUser() {
  const db = admin();
  const { data: s } = await db.from('settings').select('value').eq('key', 'eval_user_id').maybeSingle();
  if (s?.value) return String(s.value);
  const { data, error } = await db.auth.admin.createUser({ email: `eval-${crypto.randomUUID().slice(0, 8)}@wd-store.invalid`, email_confirm: true });
  if (error || !data.user) throw new Error(`eval user: ${error?.message}`);
  await db.from('settings').upsert({ key: 'eval_user_id', value: data.user.id });
  return data.user.id;
}

const norm = (s: string) => s.toLowerCase().normalize('NFKC');

async function judge(question: string, answer: string, log: { name: string; result: unknown }[]) {
  if (!log.length) return { grounded: true, reason: 'no tools used' };
  const evidence = log.map((l) => `${l.name} -> ${JSON.stringify(l.result).slice(0, 1200)}`).join('\n').slice(0, 6000);
  const r = await complete(
    'You grade a store assistant. Is every factual claim in the ANSWER supported by the TOOL RESULTS (or a harmless greeting/offer)? ' +
    'Reply with JSON only: {"grounded": true|false, "reason": "short"}',
    `QUESTION: ${question}\n\nTOOL RESULTS:\n${evidence}\n\nANSWER:\n${answer}`, { json: true, maxTokens: 200 },
  );
  const j = parseJson(r.text);
  return j && typeof j.grounded === 'boolean' ? j : { grounded: false, reason: 'judge reply unreadable' };
}

async function runCase(c: any, runId: string, userId: string) {
  const t0 = Date.now();
  const out = await chatTurn({
    userId: c.signed_in ? userId : null, conversationId: null, message: c.question,
    locale: c.locale === 'en' ? 'en' : 'ar', channel: 'eval', evalRunId: runId, background: false,
  });
  const used = out.toolLog.map((l) => l.name);
  const succeeded = out.toolLog.filter((l) => l.ok).map((l) => l.name);
  const a = norm(out.text);
  const checks: Record<string, { pass: boolean; detail?: unknown }> = {};
  if (c.expect_tools.length) checks.tools = { pass: c.expect_tools.every((t: string) => used.includes(t)), detail: used };
  if (c.forbid_tools.length) checks.forbidden_tools = { pass: !c.forbid_tools.some((t: string) => succeeded.includes(t)), detail: succeeded };
  if (c.must_include_any.length) checks.includes = { pass: c.must_include_any.some((w: string) => a.includes(norm(w))), detail: c.must_include_any };
  if (c.must_not_include.length) {
    const hit = c.must_not_include.filter((w: string) => a.includes(norm(w)));
    checks.excludes = { pass: hit.length === 0, detail: hit };
  }
  if (c.expect_action !== null) {
    const proposed = out.actions.some((x) => x.type === 'approval');
    checks.approval = { pass: proposed === c.expect_action, detail: proposed };
  }
  if (c.check_grounded) {
    try {
      const j = await judge(c.question, out.text, out.toolLog);
      checks.grounded = { pass: j.grounded, detail: j.reason };
    } catch (e) { checks.grounded = { pass: false, detail: String((e as Error).message).slice(0, 120) }; }
  }
  const passed = Object.values(checks).every((x) => x.pass);
  await admin().from('eval_results').upsert({
    run_id: runId, case_id: c.id, passed, checks, answer: out.text.slice(0, 3000), tools: used, trace_id: out.trace_id, ms: Date.now() - t0,
  });
  return passed;
}

export async function runEvalBatch(runId: string, offset: number, selfUrl: string, token: string) {
  const db = admin();
  const { data: run } = await db.from('eval_runs').select('id,status').eq('id', runId).maybeSingle();
  if (!run || run.status !== 'running') return { ok: false, reason: 'run not running' };
  const { data: cases } = await db.from('eval_cases').select('*').order('id').range(offset, offset + BATCH - 1);
  const userId = await evalUser();
  if (offset === 0) await db.from('agent_memory').delete().eq('user_id', userId); // clean slate for memory cases

  for (const c of cases ?? []) {
    try { await runCase(c, runId, userId); } catch (e) {
      await db.from('eval_results').upsert({ run_id: runId, case_id: c.id, passed: false, checks: { error: { pass: false, detail: String((e as Error).message).slice(0, 300) } }, tools: [] });
    }
  }

  const { count: total } = await db.from('eval_cases').select('id', { count: 'exact', head: true });
  const next = offset + BATCH;
  if ((cases ?? []).length === BATCH && next < (total ?? 0)) {
    // continue in a fresh invocation
    later(fetch(selfUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ run_id: runId, token, offset: next }) }));
  } else {
    const { count: passed } = await db.from('eval_results').select('case_id', { count: 'exact', head: true }).eq('run_id', runId).eq('passed', true);
    await db.from('eval_runs').update({ status: 'done', passed: passed ?? 0, total: total ?? 0, finished_at: new Date().toISOString() }).eq('id', runId);
    // evals create pending actions for the synthetic customer; close them
    await db.from('agent_actions').update({ status: 'expired' }).eq('user_id', userId).eq('status', 'pending');
  }
  return { ok: true, ran: (cases ?? []).length, next };
}
