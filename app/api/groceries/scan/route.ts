import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { hasSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { readReceipt, ReceiptError, RECEIPT_BUCKET, removeReceipts, sweepPendingReceipts } from '@/lib/grocery-data';

// Reads a receipt from one to four photos. The photos are kept in a pending
// folder so they can be attached to the trip once it is reviewed and saved.

export const maxDuration = 120;
export const dynamic = 'force-dynamic';

const MAX_PHOTOS = 4;
const MAX_BYTES = 10 * 1024 * 1024;
const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

function fail(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function POST(request: Request) {
  if (!(await hasSession())) return fail('You were signed out. Reload to enter your PIN.', 401);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail('The photos did not come through. Try again.');
  }
  const files = form.getAll('images').filter((f): f is File => typeof f === 'object' && f !== null && 'arrayBuffer' in f);
  if (!files.length) return fail('Add a photo of the receipt.');
  if (files.length > MAX_PHOTOS) return fail(`Up to ${MAX_PHOTOS} photos per receipt.`);
  for (const f of files) {
    if (!TYPES[f.type]) return fail('Photos must be JPG, PNG or WebP.');
    if (f.size > MAX_BYTES) return fail('One of the photos is too large.');
  }

  await sweepPendingReceipts();

  const scanId = randomUUID();
  const images: { mime: string; data: Buffer }[] = [];
  const paths: string[] = [];
  const store = db().storage.from(RECEIPT_BUCKET);
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const data = Buffer.from(await f.arrayBuffer());
    images.push({ mime: f.type, data });
    const path = `pending/${scanId}/${i + 1}.${TYPES[f.type]}`;
    const { error } = await store.upload(path, data, { contentType: f.type, upsert: false });
    if (!error) paths.push(path);
  }

  try {
    const draft = await readReceipt(images);
    if (!paths.length) draft.warnings.push('The photo could not be stored, so this trip will be saved without it.');
    return NextResponse.json({ ok: true, draft, paths });
  } catch (e) {
    await removeReceipts(paths);
    return fail(e instanceof ReceiptError ? e.message : 'Could not read the receipt. Try again.', 502);
  }
}
