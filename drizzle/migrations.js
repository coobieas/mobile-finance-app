// This file is required for Expo/React Native SQLite migrations - https://orm.drizzle.team/quick-sqlite/expo

import journal from './meta/_journal.json';
import m0000 from './0000_init.sql';
import m0001 from './0001_app_meta.sql';
import m0002 from './0002_food_search.sql';
import m0003 from './0003_recipes.sql';
import m0004 from './0004_target_weight.sql';
import m0005 from './0005_water.sql';
import m0006 from './0006_activity.sql';
import m0007 from './0007_meal_sets.sql';
import m0008 from './0008_measurements.sql';
import m0009 from './0009_fasting.sql';
import m0010 from './0010_day_notes.sql';
import m0011 from './0011_more_nutrients.sql';
import m0012 from './0012_water_goal.sql';
import m0013 from './0013_water_glass.sql';
import m0014 from './0014_incomplete_days.sql';

  export default {
    journal,
    migrations: {
      m0000,
m0001,
m0002,
m0003,
m0004,
m0005,
m0006,
m0007,
m0008,
m0009,
m0010,
m0011,
m0012,
m0013,
m0014
    }
  }
  