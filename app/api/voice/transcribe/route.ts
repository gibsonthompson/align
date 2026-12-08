import { hasSession } from '@/lib/auth';
import { vocabulary } from '@/lib/voice';

// Turns a voice recording from the Clyde button into text, with his own names
// (goals, sectors, SESH projects and businesses) given as spelling hints.

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function transcribe(file: Blob, name: string, model: string, prompt: string) {
  const form = new FormData();
  form.append('file', file, name);
  form.append('model', model);
  form.append('language', 'en');
  if (prompt) form.append('prompt', `Names that may come up: ${prompt}`);
  return fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: form,
    cache: 'no-store',
  });
}

export async function POST(req: Request) {
  if (!(await hasSession())) return Response.json({ error: 'Sign in again.' }, { status: 401 });
  if (!process.env.OPENAI_API_KEY) return Response.json({ error: 'Voice needs OPENAI_API_KEY set in Vercel.' }, { status: 500 });
  let file: File | null = null;
  try {
    const form = await req.formData();
    const f = form.get('audio');
    file = f instanceof File ? f : null;
  } catch {}
  if (!file || file.size < 1200) return Response.json({ error: 'That was too short to hear. Hold on a little longer and try again.' }, { status: 400 });
  if (file.size > 24 * 1024 * 1024) return Response.json({ error: 'That recording is too long. Keep it under a few minutes.' }, { status: 400 });

  const type = file.type || 'audio/webm';
  const name = type.includes('mp4') || type.includes('m4a') || type.includes('aac') ? 'speech.m4a' : type.includes('ogg') ? 'speech.ogg' : type.includes('wav') ? 'speech.wav' : 'speech.webm';
  const prompt = await vocabulary().catch(() => '');

  // The newest transcription model first; the older one if this key cannot use it.
  let res = await transcribe(file, name, process.env.ALIGN_TRANSCRIBE_MODEL || 'gpt-4o-transcribe', prompt);
  if (!res.ok && (res.status === 400 || res.status === 404)) res = await transcribe(file, name, 'whisper-1', prompt);
  if (!res.ok) {
    const msg = res.status === 401 ? 'OpenAI rejected the key. Check OPENAI_API_KEY in Vercel.' : res.status === 429 ? 'OpenAI is busy or out of credit. Try again shortly.' : 'Could not hear that. Try again.';
    return Response.json({ error: msg }, { status: 502 });
  }
  const j = (await res.json()) as { text?: string };
  const text = (j.text ?? '').trim();
  if (!text) return Response.json({ error: 'I did not catch anything. Try again a little closer to the mic.' }, { status: 422 });
  return Response.json({ text });
}
