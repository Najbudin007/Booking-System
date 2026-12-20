import { defineConfig } from 'vitest/config';
import { testDatabaseUrl } from './test/global-setup.js';

export default defineConfig({
  test: {
    globalSetup: ['./test/global-setup.ts'],
    // shared/db.ts reads DATABASE_URL, so this points the app code at the test database.
    env: { DATABASE_URL: testDatabaseUrl },
    // All test files share one database. Run in parallel, one file holding tickets would
    // change the counts another file is checking.
    fileParallelism: false,
  },
});
