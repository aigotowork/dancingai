/** @aiPurpose Run the scoped material lifecycle checks in the real product composition. */
import {defineConfig} from 'vitest/config';
export default defineConfig({test:{include:['workbench/test/service-feedback/material-loading.test.tsx'],environment:'jsdom',maxWorkers:1,minWorkers:1}});
