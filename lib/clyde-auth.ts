import 'server-only';
import { timingSafeEqual } from 'node:crypto';

// Clyde (the phone assistant on the VoiceAI Connect backend) signs every call
// with x-clyde-secret, the CLYDE_SECRET set on both sides.
export function clydeAuthorized(req: Request): boolean {
  const want = process.env.CLYDE_SECRET ?? '';
  const got = req.headers.get('x-clyde-secret') ?? '';
  if (want.length < 16 || got.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(want));
}
