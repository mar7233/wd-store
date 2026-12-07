// Run: deno run --node-modules-dir=none --allow-env --allow-read --allow-net --allow-import --no-check supabase/functions/tests/agent_test.ts
// Offline tests: scripted Gemini replies + a fake Supabase REST API.
Deno.env.set('GEMINI_API_KEY', 'test'); Deno.env.set('SUPABASE_URL', 'http://db.local');
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'srk'); Deno.env.set('SUPABASE_ANON_KEY', 'anon');
const F = new URL('../_shared/agent', import.meta.url).href;
const { runAgent, LIMITS } = await import(`${F}/agent.ts`);
const { mcpHttp } = await import(`${F}/mcp.ts`);

let script: any[] = []; const db: string[] = []; let reviewReply = '{"grounded":true,"problems":[],"revised":""}';
const reply = (parts: any[]) => new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } }));
globalThis.fetch = (async (url: string, init: any) => {
  const u = String(url);
  if (u.includes(':embedContent')) return new Response(JSON.stringify({ embedding: { values: Array(768).fill(0.1) } }));
  if (u.includes(':generateContent')) {
    const body = JSON.parse(init.body);
    if (!body.tools) return reply([{ text: reviewReply }]);                 // review / complete()
    if (body.toolConfig) return reply([{ text: 'final without tools' }]);
    return reply(script.length ? script.shift() : [{ text: 'done' }]);
  }
  db.push(`${init?.method ?? 'GET'} ${u.replace('http://db.local', '')}`);
  if (u.includes('/rpc/kb_text_search') || u.includes('/rpc/match_kb'))
    return new Response(JSON.stringify([{ doc_id: 'returns-exchanges', title: 'Returns', content: 'Within 14 days.', score: 0.9 }]));
  if (u.includes('/agent_traces') || u.includes('/agent_spans')) return new Response('', { status: 201 });
  return new Response('[]');
}) as any;

const call = (name: string, args: any = {}) => [{ functionCall: { name, args } }];
const base = { locale: 'en' as const, channel: 'web' as const, conversationId: null };
let pass = 0, fail = 0;
const check = (name: string, cond: boolean, info?: unknown) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}`, cond ? '' : JSON.stringify(info)); };

// 1. visitor asks to cancel -> guard blocks, sign-in button, no approval card
script = [call('cancel_order', { number: 'WD-1001' }), [{ text: 'Please sign in first.' }]];
let o = await runAgent({ history: [], message: 'cancel WD-1001', ctx: { ...base, userId: null } });
check('guest cancel blocked by guard', o.toolLog[0].result.error === 'SIGN_IN_REQUIRED');
check('sign-in button shown', o.actions.some((a: any) => a.type === 'signin'));
check('no approval card for guest', !o.actions.some((a: any) => a.type === 'approval'));
check('guard span traced', JSON.stringify(o.trace).includes('sign_in_required'));
check('no DB write for guest action', !db.some((d) => d.includes('agent_actions')));

// 2. RAG: policy question -> search_policy, citation chip, review ran
script = [call('search_policy', { query: 'return window' }), [{ text: 'You have 14 days.' }]];
o = await runAgent({ history: [], message: 'how many days to return?', ctx: { ...base, userId: null } });
check('retrieval used vector + fts', db.some((d) => d.includes('match_kb')) && db.some((d) => d.includes('kb_text_search')));
check('citation chip', o.actions.some((a: any) => a.type === 'citation' && a.doc_id === 'returns-exchanges'));
check('review step ran', o.reviewed && !o.reviewChanged);

// 3. review rewrites an ungrounded answer
reviewReply = '{"grounded":false,"problems":["30 days not supported"],"revised":"You can return within 14 days of delivery."}';
script = [call('search_policy', { query: 'returns' }), [{ text: 'You have 30 days.' }]];
o = await runAgent({ history: [], message: 'returns?', ctx: { ...base, userId: null } });
check('review replaced ungrounded answer', o.reviewChanged && o.text.includes('14'), o.text);
reviewReply = '{"grounded":true,"problems":[],"revised":""}';

// 4. loop limit: model keeps calling tools forever
script = Array.from({ length: 20 }, () => call('search_policy', { query: 'x' }));
o = await runAgent({ history: [], message: 'loop', ctx: { ...base, userId: null } });
check('stops at max steps', o.stopReason === 'max_steps' && o.steps === LIMITS.maxSteps, o.stopReason);
check('final answer forced without tools', o.text === 'final without tools', o.text);

// 5. tool-call limit: many calls in one step
script = [Array.from({ length: 12 }, () => ({ functionCall: { name: 'search_policy', args: { query: 'x' } } })), [{ text: 'ok' }]];
o = await runAgent({ history: [], message: 'many', ctx: { ...base, userId: null } });
check('tool calls capped', o.toolCalls === LIMITS.maxToolCalls && o.stopReason === 'max_tool_calls', [o.toolCalls, o.stopReason]);

// 6. unknown / hallucinated tool
script = [call('delete_all_orders'), [{ text: 'cannot' }]];
o = await runAgent({ history: [], message: 'x', ctx: { ...base, userId: null } });
check('unknown tool rejected', o.toolLog[0].result.error === 'UNKNOWN_TOOL');

// 7. signed-in customer, order not hers -> ORDER_NOT_FOUND, no approval
script = [call('cancel_order', { number: 'WD-9999' }), [{ text: 'not found' }]];
db.length = 0;
o = await runAgent({ history: [], message: 'cancel WD-9999', ctx: { ...base, userId: '11111111-1111-1111-1111-111111111111' } });
check('other order not found', o.toolLog[0].result.error === 'ORDER_NOT_FOUND');
check('order lookup filtered by user id', db.some((d) => d.includes('user_id=eq.11111111-1111-1111-1111-111111111111')), db);

// 8. MCP
const H = { 'Content-Type': 'application/json' };
const rpc = async (body: any, user: string | null = null) => {
  const r = await mcpHttp(new Request('http://x/assistant/mcp', { method: 'POST', body: JSON.stringify(body) }), user, H);
  return { status: r.status, body: r.status === 202 ? null : await r.json() };
};
let r = await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
check('mcp initialize', r.body.result.protocolVersion === '2025-06-18' && r.body.result.capabilities.tools);
r = await rpc({ jsonrpc: '2.0', method: 'notifications/initialized' });
check('mcp notification -> 202', r.status === 202);
const guestTools = (await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).body.result.tools.map((t: any) => t.name);
const userTools = (await rpc({ jsonrpc: '2.0', id: 3, method: 'tools/list' }, 'u1')).body.result.tools.map((t: any) => t.name);
check('mcp tools/list', guestTools.includes('search_policy') && userTools.includes('list_my_orders') && !userTools.includes('track_order'), [guestTools, userTools]);
r = await rpc({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'list_my_orders', arguments: {} } });
check('mcp user tool without token -> isError', r.body.result.isError && r.body.result.structuredContent.result.error === 'SIGN_IN_REQUIRED');
r = await rpc({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'search_policy', arguments: { query: 'returns' } } });
check('mcp public tool works', !r.body.result.isError && r.body.result.structuredContent.result.passages.length === 1);
r = await rpc({ jsonrpc: '2.0', id: 6, method: 'nope' });
check('mcp unknown method', r.body.error.code === -32601);
r = await rpc([{ jsonrpc: '2.0', id: 7, method: 'ping' }, { jsonrpc: '2.0', id: 8, method: 'ping' }]);
check('mcp batch', Array.isArray(r.body) && r.body.length === 2);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) Deno.exit(1);
