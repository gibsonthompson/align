import 'server-only';
import { AsyncLocalStorage } from 'node:async_hooks';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SESSION_COOKIE, verifySession } from '@/lib/session';

// Every server read and write calls this first. No valid PIN session, no data.
export async function requireSession(): Promise<void> {
  const store = await cookies();
  const session = await verifySession(store.get(SESSION_COOKIE)?.value);
  if (!session.valid) redirect('/lock');
}

// Server code that has already checked its own secret (Clyde's routes) runs
// Align's actions inside this, so they work without a PIN cookie. It is a
// plain server function, not an action, so no browser can call it.
const trusted = new AsyncLocalStorage<string>();
export function asTrustedCaller<T>(who: string, fn: () => Promise<T>): Promise<T> {
  return trusted.run(who, fn);
}

// For server actions: returns false instead of redirecting, so the action can answer cleanly.
export async function hasSession(): Promise<boolean> {
  if (trusted.getStore()) return true;
  const store = await cookies();
  const session = await verifySession(store.get(SESSION_COOKIE)?.value);
  return session.valid;
}
