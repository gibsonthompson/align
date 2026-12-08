import { hasSession } from '@/lib/auth';
import { voiceTurn, VoiceError, type Turn } from '@/lib/voice';

// One turn with Clyde inside Align: what Gibson said, plus the conversation so
// far, in; Clyde's spoken answer and what he did, out.

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function POST(req: Request) {
  if (!(await hasSession())) return Response.json({ error: 'Sign in again.' }, { status: 401 });
  let body: { text?: unknown; history?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'That request was not readable.' }, { status: 400 });
  }
  const text = typeof body.text === 'string' ? body.text : '';
  const history: Turn[] = Array.isArray(body.history)
    ? (body.history as unknown[])
        .filter((t): t is Turn => !!t && typeof t === 'object' && ((t as Turn).role === 'user' || (t as Turn).role === 'assistant') && typeof (t as Turn).content === 'string')
        .slice(-12)
    : [];
  try {
    const out = await voiceTurn(history, text, new URL(req.url).origin);
    return Response.json(out);
  } catch (e) {
    const msg = e instanceof VoiceError ? e.message : 'Something went wrong. Try again.';
    if (!(e instanceof VoiceError)) console.error('voice turn failed', e);
    return Response.json({ error: msg }, { status: 500 });
  }
}
