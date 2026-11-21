/** @aiPurpose Run scoped Page scenarios against the root workspace public package graph. */
import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vitest/config';
const root = fileURLToPath(new URL('../../../../', import.meta.url));
export default defineConfig({root, test: {"include": ["packages/page/test/frames/*.test.ts", "packages/page/test/mount.test.ts", "packages/page/test/inspection-ui/control/*.test.ts"], "testTimeout": 10000, "maxWorkers": 1, "minWorkers": 1, "pool": "forks"}, resolve: {dedupe: ['react', 'react-dom']}});
