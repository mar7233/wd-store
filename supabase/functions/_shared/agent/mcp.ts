// MCP server: exposes the WD agent tools over the Model Context Protocol (JSON-RPC 2.0, Streamable HTTP, JSON responses).
// Any MCP client (Claude Desktop, IDE agents, other AI apps) can connect to  <functions-url>/assistant/mcp .
// Auth: send "Authorization: Bearer <customer access token>" to use her own orders/memory/actions;
// without it only the public tools work. Actions still only prepare requests the customer confirms on the site.
import { runTool, TOOLS, toolSpecs, type ToolCtx } from './tools.ts';
import { Tracer } from './tracer.ts';

const SUPPORTED = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const SERVER = { name: 'wd-store', title: 'WD store assistant tools', version: '1.0.0' };

const ok = (id: unknown, result: unknown) => ({ jsonrpc: '2.0', id, result });
const err = (id: unknown, code: number, message: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

async function handle(msg: any, userId: string | null): Promise<any | null> {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return err(msg?.id, -32600, 'Invalid Request');
  const isNotification = msg.id === undefined;
  switch (msg.method) {
    case 'initialize': {
      const asked = msg.params?.protocolVersion;
      return ok(msg.id, {
        protocolVersion: SUPPORTED.includes(asked) ? asked : SUPPORTED[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER,
        instructions: 'Tools of the WD modest-fashion store (Egypt). Policy answers must come from search_policy. ' +
          'cancel_order and request_return only prepare a request that the signed-in customer confirms on the WD website.',
      });
    }
    case 'ping':
      return ok(msg.id, {});
    case 'tools/list': {
      const specs = toolSpecs({ userId, channel: 'mcp' });
      return ok(msg.id, {
        tools: specs.map((t) => {
          const meta = TOOLS.find((x) => x.name === t.name)!;
          return {
            name: t.name, description: t.description + (meta.access === 'user' ? ' (requires the customer\'s bearer token)' : ''),
            inputSchema: t.input_schema,
            annotations: { readOnlyHint: meta.kind === 'read', destructiveHint: false, openWorldHint: false },
          };
        }),
      });
    }
    case 'tools/call': {
      const name = msg.params?.name;
      if (!TOOLS.some((t) => t.name === name)) return err(msg.id, -32602, `Unknown tool: ${name}`);
      const tracer = new Tracer();
      const ctx: ToolCtx = { locale: 'en', channel: 'mcp', userId, conversationId: null, ui: [], tracer, proposals: 0 };
      const result: any = await runTool(name, msg.params?.arguments ?? {}, ctx);
      tracer.provider = 'mcp';
      await tracer.flush({
        user_id: userId, channel: 'mcp', question: `tools/call ${name}`, answer: JSON.stringify(result).slice(0, 2000),
        stop_reason: 'tool', steps: 0, tool_calls: 1, reviewed: false, review_changed: false,
      });
      const payload = { result, ui: ctx.ui };
      return ok(msg.id, {
        content: [{ type: 'text', text: JSON.stringify(payload) }],
        structuredContent: payload,
        isError: !!result?.error,
      });
    }
    default:
      return isNotification ? null : err(msg.id, -32601, `Method not found: ${msg.method}`);
  }
}

// HTTP entry: a single JSON-RPC message or a batch. Notifications get 202 with no body.
export async function mcpHttp(req: Request, userId: string | null, headers: Record<string, string>) {
  let body: any;
  try { body = await req.json(); } catch (_) {
    return new Response(JSON.stringify(err(null, -32700, 'Parse error')), { status: 400, headers });
  }
  const batch = Array.isArray(body);
  const replies = (await Promise.all((batch ? body : [body]).slice(0, 20).map((m: any) => handle(m, userId)))).filter(Boolean);
  if (!replies.length) return new Response(null, { status: 202, headers });
  return new Response(JSON.stringify(batch ? replies : replies[0]), { status: 200, headers });
}
