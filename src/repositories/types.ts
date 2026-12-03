import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';

import type * as schema from '@/db/schema';

/**
 * Any synchronous SQLite Drizzle database with our schema: expo-sqlite in the app,
 * sql.js in tests. Repositories depend on this type, never on a concrete driver.
 */
export type Db = BaseSQLiteDatabase<'sync', any, typeof schema>;
