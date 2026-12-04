import { eq } from 'drizzle-orm';

import { appMeta } from '@/db/schema';
import { newId } from '@/lib/id';

import type { Db } from './types';

const LOCAL_USER_KEY = 'local_user_id';

/**
 * Id of the person using this device. Until cloud sign-in exists it is a random UUID;
 * later it is replaced by the anonymous Supabase user id.
 */
export async function getOrCreateLocalUserId(
  db: Db,
  makeId: () => string = newId,
): Promise<string> {
  const row = await db.select().from(appMeta).where(eq(appMeta.key, LOCAL_USER_KEY)).get();
  if (row) return row.value;
  const id = makeId();
  await db.insert(appMeta).values({ key: LOCAL_USER_KEY, value: id }).onConflictDoNothing();
  const saved = await db.select().from(appMeta).where(eq(appMeta.key, LOCAL_USER_KEY)).get();
  return saved?.value ?? id;
}

/** A stored app setting, or null if it was never saved. */
export async function getMeta(db: Db, key: string): Promise<string | null> {
  const row = await db.select().from(appMeta).where(eq(appMeta.key, key)).get();
  return row?.value ?? null;
}

export async function setMeta(db: Db, key: string, value: string): Promise<void> {
  await db
    .insert(appMeta)
    .values({ key, value })
    .onConflictDoUpdate({ target: appMeta.key, set: { value } });
}
