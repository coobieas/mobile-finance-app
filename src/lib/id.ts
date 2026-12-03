import { randomUUID } from 'expo-crypto';

/** UUID v4 generated on the device, so rows from different devices never collide after sync. */
export function newId(): string {
  return randomUUID();
}

/** Current moment as an ISO 8601 UTC string, the format used for all timestamps in the database. */
export function nowIso(date: Date = new Date()): string {
  return date.toISOString();
}
