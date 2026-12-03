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
