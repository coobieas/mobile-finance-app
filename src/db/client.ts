import { drizzle } from 'drizzle-orm/expo-sqlite';
import { openDatabaseSync } from 'expo-sqlite';

import * as schema from './schema';

/** Single SQLite file with the user's data. The built-in food base will be a separate read-only file. */
export const DATABASE_NAME = 'calories.db';

const expoDb = openDatabaseSync(DATABASE_NAME, { enableChangeListener: true });

export const db = drizzle(expoDb, { schema });

export type Database = typeof db;
