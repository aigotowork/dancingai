/** @aiPurpose Check the finite launcher flow without selecting retired Sidebar scenarios. */
import {defineConfig} from 'vitest/config';
export default defineConfig({test:{include:['src/**/*.test.ts'],maxWorkers:1,minWorkers:1}});
