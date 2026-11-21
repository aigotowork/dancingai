/** @aiPurpose Run scoped Page scenarios against the root workspace public package graph. */
import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vitest/config';
const root = fileURLToPath(new URL('../../../../', import.meta.url));
export default defineConfig({root, test: {"setupFiles": ["packages/page/test/portable/setup.ts"], "include": ["packages/page/test/portable/*.test.tsx", "packages/page/test/inspection-retention.test.tsx", "packages/page/test/v2-investigation.test.tsx"], "testTimeout": 10000, "maxWorkers": 1, "minWorkers": 1, "pool": "forks"}, resolve: {dedupe: ['react', 'react-dom']}});
