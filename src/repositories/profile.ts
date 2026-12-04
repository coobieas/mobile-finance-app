import { and, eq, isNull } from 'drizzle-orm';

import { profiles, type Profile } from '@/db/schema';
import { newId, nowIso } from '@/lib/id';

import type { Db } from './types';

/** A profile to save; a missing target weight or activity setting keeps the stored one. */
export type ProfileInput = Omit<
  Profile,
  'id' | 'createdAt' | 'updatedAt' | 'deletedAt' | 'targetWeightKg' | 'activityToTarget'
> & { targetWeightKg?: number | null; activityToTarget?: boolean };

export async function getProfile(db: Db, userId: string): Promise<Profile | null> {
  const row = await db
    .select()
    .from(profiles)
    .where(and(eq(profiles.userId, userId), isNull(profiles.deletedAt)))
    .get();
  return row ?? null;
}

/** Creates the profile or updates the existing one for this user. */
export async function saveProfile(
  db: Db,
  input: ProfileInput,
  now: Date = new Date(),
): Promise<Profile> {
  const ts = nowIso(now);
  const existing = await db.select().from(profiles).where(eq(profiles.userId, input.userId)).get();
  if (existing) {
    await db
      .update(profiles)
      .set({ ...input, updatedAt: ts, deletedAt: null })
      .where(eq(profiles.id, existing.id));
  } else {
    await db.insert(profiles).values({ ...input, id: newId(), createdAt: ts, updatedAt: ts });
  }
  const saved = await getProfile(db, input.userId);
  if (!saved) throw new Error('Profile was not saved');
  return saved;
}

/** Whether calories burned in activities are added to the day's norm. */
export async function setActivityToTarget(
  db: Db,
  userId: string,
  on: boolean,
  now: Date = new Date(),
): Promise<void> {
  await db
    .update(profiles)
    .set({ activityToTarget: on, updatedAt: nowIso(now) })
    .where(eq(profiles.userId, userId));
}
