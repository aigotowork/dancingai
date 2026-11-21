/** @aiPurpose Select the migrated state/transport/instrumentation checks without legacy workspaces. */
import {defineConfig} from 'vitest/config';
export default defineConfig({test: {include: ['packages/**/test/**/*.test.ts', 'packages/**/test/**/*.test.tsx'], testTimeout: 15000, maxWorkers: 2, minWorkers: 1, pool: 'forks'}});
