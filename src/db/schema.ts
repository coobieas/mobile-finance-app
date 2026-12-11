import { index, integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Local-first schema. Rules that keep a later cloud sync simple:
 * - primary keys are UUIDs generated on the device;
 * - every row has created_at / updated_at / deleted_at (soft delete);
 * - every user-owned row has user_id (the anonymous Supabase user later on).
 * Timestamps are ISO 8601 strings in UTC.
 */
const base = {
  id: text('id').primaryKey(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  deletedAt: text('deleted_at'),
};

export const sexValues = ['male', 'female'] as const;
export const activityValues = ['sedentary', 'light', 'moderate', 'high', 'very_high'] as const;
export const goalValues = ['lose', 'maintain', 'gain'] as const;
export const foodSourceValues = ['user', 'off', 'usda', 'recipe'] as const;
export const mealValues = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export const entryMethodValues = ['manual', 'quick', 'search', 'barcode', 'photo'] as const;

/** Small key-value store for app state, e.g. the local user id before cloud sign-in. */
export const appMeta = sqliteTable('app_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export const profiles = sqliteTable('profiles', {
  ...base,
  userId: text('user_id').notNull().unique(),
  sex: text('sex', { enum: sexValues }).notNull(),
  birthDate: text('birth_date').notNull(),
  heightCm: real('height_cm').notNull(),
  activityLevel: text('activity_level', { enum: activityValues }).notNull(),
  goal: text('goal', { enum: goalValues }).notNull(),
  targetKcal: integer('target_kcal').notNull(),
  proteinG: integer('protein_g').notNull(),
  fatG: integer('fat_g').notNull(),
  carbsG: integer('carbs_g').notNull(),
  /** true when the user edited macros by hand; then we stop recalculating them. */
  macrosCustom: integer('macros_custom', { mode: 'boolean' }).notNull().default(false),
  /** Weight the person aims for, kg; null when none is set or the goal is to maintain. */
  targetWeightKg: real('target_weight_kg'),
  /**
   * true: calories burned in logged activities are added to the day's norm. Off by default,
   * because the activity level of the norm already counts the usual workouts.
   */
  activityToTarget: integer('activity_to_target', { mode: 'boolean' }).notNull().default(false),
  /** Daily water goal, ml; null when the person has not set one. */
  waterGoalMl: integer('water_goal_ml'),
  /** What one tap on the diary's water card adds, ml (one of GLASS_SIZES_ML). */
  waterGlassMl: integer('water_glass_ml').notNull().default(250),
});

export const weightLogs = sqliteTable(
  'weight_logs',
  {
    ...base,
    userId: text('user_id').notNull(),
    /** YYYY-MM-DD in the user's time zone at the moment of logging. */
    localDate: text('local_date').notNull(),
    weightKg: real('weight_kg').notNull(),
  },
  (t) => [index('weight_logs_user_date_idx').on(t.userId, t.localDate)],
);

export const foods = sqliteTable(
  'foods',
  {
    ...base,
    userId: text('user_id'),
    source: text('source', { enum: foodSourceValues }).notNull(),
    /** Id in the source system, e.g. the Open Food Facts barcode or USDA fdcId. */
    sourceRef: text('source_ref'),
    /** Normalised GTIN-13. */
    barcode: text('barcode'),
    name: text('name').notNull(),
    brand: text('brand'),
    /** Lower-cased name and brand with ё → е, for case-insensitive search (SQLite LIKE is ASCII-only). */
    searchName: text('search_name').notNull().default(''),
    /** Nutrition per 100 g (per 100 ml when isLiquid). */
    kcal100: real('kcal_100').notNull(),
    protein100: real('protein_100').notNull(),
    fat100: real('fat_100').notNull(),
    carbs100: real('carbs_100').notNull(),
    /** Fiber, sugars and salt per 100 g; null when the label or the person did not give them. */
    fiber100: real('fiber_100'),
    sugar100: real('sugar_100'),
    salt100: real('salt_100'),
    isLiquid: integer('is_liquid', { mode: 'boolean' }).notNull().default(false),
    /** Recipes only: weight of the finished dish, g (cooking changes it); null = sum of items. */
    yieldGrams: real('yield_grams'),
    /** Recipes only: how many servings the dish makes, if the person said. */
    servings: integer('servings'),
  },
  (t) => [index('foods_barcode_idx').on(t.barcode)],
);

export const foodPortions = sqliteTable('food_portions', {
  ...base,
  foodId: text('food_id')
    .notNull()
    .references(() => foods.id),
  /** Human label, e.g. "1 шт." or "1 ст. л.". */
  label: text('label').notNull(),
  grams: real('grams').notNull(),
});

export const recipeItems = sqliteTable('recipe_items', {
  ...base,
  /** A recipe is a row in foods with source = 'recipe'. */
  recipeId: text('recipe_id')
    .notNull()
    .references(() => foods.id),
  /** builtin:<id> or food:<uuid>, see FoodRef. */
  foodRef: text('food_ref').notNull(),
  grams: real('grams').notNull(),
  /** Order of the ingredient in the recipe. */
  position: integer('position').notNull().default(0),
});

export const diaryEntries = sqliteTable(
  'diary_entries',
  {
    ...base,
    userId: text('user_id').notNull(),
    /** YYYY-MM-DD in the user's time zone; day totals are grouped by this. */
    localDate: text('local_date').notNull(),
    /** Exact moment in UTC. */
    eatenAt: text('eaten_at').notNull(),
    meal: text('meal', { enum: mealValues }).notNull(),
    /** null for "quick calories" without a product. */
    foodRef: text('food_ref'),
    /** Snapshot of the name and nutrition at the moment of logging. */
    name: text('name').notNull(),
    grams: real('grams'),
    kcal: real('kcal').notNull(),
    protein: real('protein').notNull().default(0),
    fat: real('fat').notNull().default(0),
    carbs: real('carbs').notNull().default(0),
    /** Fiber, sugars and salt, g; null when unknown (not zero). */
    fiber: real('fiber'),
    sugar: real('sugar'),
    salt: real('salt'),
    method: text('method', { enum: entryMethodValues }).notNull(),
  },
  (t) => [index('diary_entries_user_date_idx').on(t.userId, t.localDate)],
);

export const favorites = sqliteTable(
  'favorites',
  {
    ...base,
    userId: text('user_id').notNull(),
    foodRef: text('food_ref').notNull(),
    useCount: integer('use_count').notNull().default(0),
    lastUsedAt: text('last_used_at').notNull(),
  },
  (t) => [index('favorites_user_idx').on(t.userId, t.lastUsedAt)],
);

/** One row per glass or bottle, so the last one can be taken back and two phones never clash. */
export const waterLogs = sqliteTable(
  'water_logs',
  {
    ...base,
    userId: text('user_id').notNull(),
    /** YYYY-MM-DD in the user's time zone. */
    localDate: text('local_date').notNull(),
    ml: integer('ml').notNull(),
  },
  (t) => [index('water_logs_user_date_idx').on(t.userId, t.localDate)],
);

/** A workout or other activity of a day, with the calories it burned (from a watch or by hand). */
export const activityLogs = sqliteTable(
  'activity_logs',
  {
    ...base,
    userId: text('user_id').notNull(),
    /** YYYY-MM-DD in the user's time zone. */
    localDate: text('local_date').notNull(),
    name: text('name').notNull(),
    kcal: integer('kcal').notNull(),
    minutes: integer('minutes'),
  },
  (t) => [index('activity_logs_user_date_idx').on(t.userId, t.localDate)],
);

/** A saved set of foods ("my usual breakfast") that goes into a meal with one tap. */
export const mealSets = sqliteTable(
  'meal_sets',
  {
    ...base,
    userId: text('user_id').notNull(),
    name: text('name').notNull(),
    /** Last time the set was added to the diary (or saved); the list starts with it. */
    lastUsedAt: text('last_used_at').notNull(),
  },
  (t) => [index('meal_sets_user_idx').on(t.userId, t.lastUsedAt)],
);

/** One food of a set: a snapshot of a diary entry, like the entries themselves. */
export const mealSetItems = sqliteTable(
  'meal_set_items',
  {
    ...base,
    setId: text('set_id').notNull(),
    position: integer('position').notNull(),
    foodRef: text('food_ref'),
    name: text('name').notNull(),
    grams: real('grams'),
    kcal: real('kcal').notNull(),
    protein: real('protein').notNull().default(0),
    fat: real('fat').notNull().default(0),
    carbs: real('carbs').notNull().default(0),
    fiber: real('fiber'),
    sugar: real('sugar'),
    salt: real('salt'),
    method: text('method', { enum: entryMethodValues }).notNull(),
  },
  (t) => [index('meal_set_items_set_idx').on(t.setId)],
);

/** Body measurements of a day, cm: one row per day, a measurement not taken stays null. */
export const measurements = sqliteTable(
  'measurements',
  {
    ...base,
    userId: text('user_id').notNull(),
    /** YYYY-MM-DD in the user's time zone. */
    localDate: text('local_date').notNull(),
    waistCm: real('waist_cm'),
    hipsCm: real('hips_cm'),
    chestCm: real('chest_cm'),
  },
  (t) => [index('measurements_user_date_idx').on(t.userId, t.localDate)],
);

/**
 * A fast of intermittent fasting: from the last meal (`started_at`) until it is ended, with
 * the planned length. At most one is open (no `ended_at`) at a time.
 */
export const fasts = sqliteTable(
  'fasts',
  {
    ...base,
    userId: text('user_id').notNull(),
    /** ISO UTC. */
    startedAt: text('started_at').notNull(),
    /** ISO UTC; null while the fast goes on. */
    endedAt: text('ended_at'),
    targetHours: integer('target_hours').notNull(),
    /** Whether a notification is scheduled for the moment the target is reached. */
    notify: integer('notify', { mode: 'boolean' }).notNull().default(false),
  },
  (t) => [index('fasts_user_started_idx').on(t.userId, t.startedAt)],
);

/** A note to a diary day: how the person felt, what was unusual. One per day. */
export const dayNotes = sqliteTable(
  'day_notes',
  {
    ...base,
    userId: text('user_id').notNull(),
    /** YYYY-MM-DD in the user's time zone. */
    localDate: text('local_date').notNull(),
    text: text('text').notNull(),
  },
  (t) => [index('day_notes_user_date_idx').on(t.userId, t.localDate)],
);

/**
 * A diary day the person marked as logged only in part (a forgotten dinner, a day out). One
 * live row per day; unmarking soft-deletes it. Such days stay in the diary but are left out
 * of the statistics' averages, as their totals are lower than what was eaten.
 */
export const incompleteDays = sqliteTable(
  'incomplete_days',
  {
    ...base,
    userId: text('user_id').notNull(),
    /** YYYY-MM-DD in the user's time zone. */
    localDate: text('local_date').notNull(),
  },
  (t) => [index('incomplete_days_user_date_idx').on(t.userId, t.localDate)],
);

export type Profile = typeof profiles.$inferSelect;
export type WeightLog = typeof weightLogs.$inferSelect;
export type Food = typeof foods.$inferSelect;
export type FoodPortion = typeof foodPortions.$inferSelect;
export type RecipeItem = typeof recipeItems.$inferSelect;
export type DiaryEntry = typeof diaryEntries.$inferSelect;
export type Favorite = typeof favorites.$inferSelect;
export type WaterLog = typeof waterLogs.$inferSelect;
export type ActivityLog = typeof activityLogs.$inferSelect;
export type MealSet = typeof mealSets.$inferSelect;
export type MealSetItem = typeof mealSetItems.$inferSelect;
export type Measurement = typeof measurements.$inferSelect;
export type Fast = typeof fasts.$inferSelect;
export type DayNote = typeof dayNotes.$inferSelect;
export type IncompleteDay = typeof incompleteDays.$inferSelect;
export type Meal = (typeof mealValues)[number];
export const isMeal = (value: unknown): value is Meal =>
  typeof value === 'string' && (mealValues as readonly string[]).includes(value);
export type EntryMethod = (typeof entryMethodValues)[number];
