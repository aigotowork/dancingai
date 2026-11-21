import {defineConfig} from 'vitest/config';
export default defineConfig({test:{include:['examples/object-inspection/test/*.test.ts'],maxWorkers:1,minWorkers:1}});
