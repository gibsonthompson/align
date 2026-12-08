import 'server-only';
import { db } from '@/lib/db';
import { INSTRUCTIONS, TOOLS } from '@/lib/mcp/tools';
import { brainModel } from '@/lib/brain';
import { getSesh } from '@/lib/sesh';

// Clyde inside Align: Gibson speaks (or types), Clyde acts with the same tools
// ChatGPT uses on Align, then answers in a few spoken sentences. One turn =
// one request; the browser keeps the conversation and sends it back each time.

export class VoiceError extends Error {}

export type Turn = { role: 'user' | 'assistant'; content: string };
export interface VoiceAction {
  tool: string;
  label: string;
  subject: string | null;
  ok: boolean;
  error?: string;
  writes: boolean;
}

const MAX_STEPS = 10;
const voiceModel = () => (process.env.ALIGN_VOICE_MODEL || brainModel()).trim();

function nowEastern(): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date());
}

function system(): string {
  return `${INSTRUCTIONS}

# You are Clyde, by voice inside Align

You are Clyde, Gibson's British chief of staff. Here he talks to you from inside Align (his words reach you transcribed, so read past small transcription slips). Right now it is ${nowEastern()} Eastern.

How you work:
- Do it, do not describe it. Use the tools to act, then tell him what you did. Never say something is done unless the tool came back without an error.
- Find things before you change them: search_pages or get_page to find a goal or page he names, get_calendar for a day, get_progress for habits and measures.
- When something essential is missing (which day, how long, which goal), ask one short question instead of guessing. Sensible defaults are fine: a block with no length is an hour, "tomorrow morning" with no time is 9 AM.
- Before anything that removes or replaces his things (delete_block, archive_page, or changing many pages at once), say exactly what you are about to do and ask him to confirm. Only act after he says yes in his next message.
- Keep the plan's rules from above: real pages in the right sector, nothing invented, check SESH before turning a work item into a new Align page.

How you answer:
- One to three short sentences, read aloud to him, so plain spoken English: no lists, no markdown, no symbols, no em dashes.
- Say what changed, naming the actual page, day and time ("Gym is on for six thirty tomorrow, two hours"). If something failed, say so plainly and what would fix it.
- Composed and warm, never perky. Call him Gibson now and then. Never say "tackle", "tackling", "dive in", "circle back" or "leverage".`;
}

function toolSpecs() {
  return TOOLS.map((t) => ({
    type: 'function' as const,
    function: { name: t.name, description: t.description, parameters: t.inputSchema },
  }));
}

type ToolCall = { id: string; type: 'function'; function: { name: string; arguments: string } };
type Msg =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

async function complete(messages: Msg[], effort: boolean): Promise<{ content: string | null; tool_calls?: ToolCall[] }> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new VoiceError('Voice needs OPENAI_API_KEY set in Vercel.');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 50_000);
  let res: Response;
  try {
    res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: voiceModel(),
        messages,
        tools: toolSpecs(),
        tool_choice: 'auto',
        ...(effort ? { reasoning_effort: 'low' } : {}),
      }),
      signal: controller.signal,
      cache: 'no-store',
    });
  } catch (e) {
    throw new VoiceError((e as Error).name === 'AbortError' ? 'That took too long. Try again.' : 'Could not reach OpenAI. Try again in a moment.');
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    let detail = '';
    let code = '';
    try {
      const j = (await res.json()) as { error?: { message?: string; code?: string; param?: string } };
      detail = j.error?.message ?? '';
      code = `${j.error?.code ?? ''} ${j.error?.param ?? ''}`;
    } catch {}
    // A model that does not take a reasoning setting: ask again without it.
    if (effort && res.status === 400 && /reasoning/i.test(`${detail} ${code}`)) return complete(messages, false);
    if (res.status === 401) throw new VoiceError('OpenAI rejected the key. Check OPENAI_API_KEY in Vercel.');
    if (res.status === 429) throw new VoiceError('OpenAI is rate limiting or out of credit. Try again shortly.');
    if (/model_not_found/.test(code)) throw new VoiceError(`The model "${voiceModel()}" is not available on this OpenAI key. Set ALIGN_VOICE_MODEL in Vercel.`);
    throw new VoiceError(detail ? `OpenAI error: ${detail.slice(0, 200)}` : `OpenAI error (${res.status}). Try again.`);
  }
  const json = (await res.json()) as { choices?: { message?: { content?: string | null; tool_calls?: ToolCall[] } }[] };
  const m = json.choices?.[0]?.message;
  if (!m) throw new VoiceError('No answer came back. Try again.');
  return { content: m.content ?? null, tool_calls: m.tool_calls };
}

const subjectOf = (args: Record<string, unknown>): string | null => {
  for (const k of ['title', 'name', 'query', 'text', 'date', 'from']) {
    const v = args[k];
    if (typeof v === 'string' && v.trim()) return v.trim().slice(0, 80);
  }
  const blocks = args.blocks ?? args.pages ?? args.items;
  if (Array.isArray(blocks) && blocks.length) {
    const first = blocks[0] as Record<string, unknown>;
    const t = typeof first?.title === 'string' ? first.title : null;
    return t ? `${t}${blocks.length > 1 ? ` and ${blocks.length - 1} more` : ''}` : `${blocks.length} items`;
  }
  return null;
};

export async function voiceTurn(history: Turn[], text: string, origin: string): Promise<{ reply: string; actions: VoiceAction[] }> {
  const said = text.trim().slice(0, 4000);
  if (!said) throw new VoiceError('I did not catch anything. Try again.');
  const since = new Date().toISOString();
  const messages: Msg[] = [
    { role: 'system', content: system() },
    ...history.slice(-12).map((t) => ({ role: t.role, content: t.content.slice(0, 4000) }) as Msg),
    { role: 'user', content: said },
  ];
  const actions: VoiceAction[] = [];

  for (let step = 0; step < MAX_STEPS; step++) {
    const m = await complete(messages, true);
    const calls = m.tool_calls ?? [];
    if (!calls.length) {
      await retag(since, actions);
      return { reply: (m.content ?? '').trim() || 'Done.', actions };
    }
    messages.push({ role: 'assistant', content: m.content ?? null, tool_calls: calls });
    for (const call of calls) {
      const tool = TOOLS.find((t) => t.name === call.function.name);
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(call.function.arguments || '{}');
      } catch {}
      const writes = !!tool && !tool.annotations?.readOnlyHint;
      let out: unknown;
      if (!tool) {
        out = { error: `There is no tool called ${call.function.name}.` };
        actions.push({ tool: call.function.name, label: call.function.name, subject: null, ok: false, error: 'Unknown tool', writes: false });
      } else {
        try {
          out = await tool.run(args, { origin });
          actions.push({ tool: tool.name, label: tool.title ?? tool.name, subject: subjectOf(args), ok: true, writes });
        } catch (e) {
          const msg = (e as Error).message || 'That did not work.';
          out = { error: msg };
          actions.push({ tool: tool.name, label: tool.title ?? tool.name, subject: subjectOf(args), ok: false, error: msg, writes });
        }
      }
      messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(out).slice(0, 24_000) });
    }
  }
  await retag(since, actions);
  return { reply: 'I ran out of steps on that one. Tell me the next part and I will pick it up.', actions };
}

// The tools mark what they write as coming from ChatGPT. What Clyde does here
// is marked as Clyde in the activity feed, and his calendar blocks count as
// made in Align.
async function retag(since: string, actions: VoiceAction[]) {
  if (!actions.some((a) => a.ok && a.writes)) return;
  await Promise.all([
    db().from('align_activity').update({ via: 'clyde' }).gte('at', since).eq('via', 'chatgpt'),
    db().from('align_blocks').update({ source: 'align' }).gte('created_at', since).eq('source', 'chatgpt'),
  ]);
}

// Names worth spelling right when transcribing: his sectors and areas, the
// pages he is working on, and his SESH projects and businesses.
export async function vocabulary(): Promise<string> {
  const [sectors, nodes, sesh] = await Promise.all([
    db().from('align_sectors').select('name'),
    db().from('align_nodes').select('title').eq('archived', false).in('status', ['active', 'planned']).order('updated_at', { ascending: false }).limit(60),
    getSesh().catch(() => null),
  ]);
  const names = [
    'Align',
    'SESH',
    'Clyde',
    ...((sectors.data ?? []) as { name: string }[]).map((s) => s.name),
    ...((nodes.data ?? []) as { title: string }[]).map((n) => n.title),
    ...(sesh ? [...sesh.projects.map((p) => p.title), ...sesh.businesses] : []),
  ];
  return [...new Set(names.filter(Boolean))].join(', ').slice(0, 1500);
}
