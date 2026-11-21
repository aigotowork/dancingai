/** @aiPurpose Run scoped Page scenarios against the root workspace public package graph. */
import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vitest/config';
const root = fileURLToPath(new URL('../../../../', import.meta.url));
export default defineConfig({root, test: {"include": ["packages/page/test/css-workspace/*.test.ts", "packages/page/test/portable/workspace.test.tsx"], "setupFiles": ["packages/page/test/portable/setup.ts"], "testTimeout": 10000, "maxWorkers": 1, "minWorkers": 1, "pool": "forks"}, resolve: {alias: {'@dancingai/inspection/overlay': fileURLToPath(new URL('../../../inspection/src/overlay/index.ts', import.meta.url))}, dedupe: ['react', 'react-dom']}});
