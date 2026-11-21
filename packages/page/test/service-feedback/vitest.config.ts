/** @aiPurpose Run scoped Page scenarios against the root workspace public package graph. */
import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vitest/config';
const root = fileURLToPath(new URL('../../../../', import.meta.url));
export default defineConfig({root, test: {"include": ["packages/page/test/service-feedback/page-markers.test.tsx","packages/page/test/copy-text.test.ts", "packages/page/test/local-location.test.ts", "packages/page/test/local-service.test.ts", "packages/page/test/service-feedback.test.ts", "packages/page/test/service-feedback-adapter.test.ts", "packages/page/test/service-feedback-composer.test.tsx"], "testTimeout": 10000, "maxWorkers": 1, "minWorkers": 1, "pool": "forks"}, resolve: {dedupe: ['react', 'react-dom'], alias: [
  {find: /^@dancingai\/api\/local-source$/, replacement: root + 'packages/api/src/local-source/client.ts'},
  {find: /^@dancingai\/api\/context$/, replacement: root + 'packages/api/src/context/client.ts'},
  {find: /^@dancingai\/api\/feedback$/, replacement: root + 'packages/api/src/feedback-service/client.ts'},
  {find: /^@dancingai\/api\/local-feedback$/, replacement: root + 'packages/api/src/local-feedback/client.ts'},
  {find: /^@dancingai\/api\/service$/, replacement: root + 'packages/api/src/service/index.ts'},
  {find: /^@dancingai\/feedback\/contract\/schemas$/, replacement: root + 'packages/feedback/src/contract/schemas/index.ts'},
  {find: /^@dancingai\/feedback\/model$/, replacement: root + 'packages/feedback/src/model/model/index.ts'},
  {find: /^@dancingai\/inspection-contracts\/values$/, replacement: root + 'packages/inspection-contracts/src/values/index.ts'},
  {find: /^@dancingai\/inspection-contracts\/protocol$/, replacement: root + 'packages/inspection-contracts/src/protocol/index.ts'},
  {find: /^@dancingai\/inspection-contracts\/context$/, replacement: root + 'packages/inspection-contracts/src/context/index.ts'},
  {find: /^@dancingai\/feedback\/contract$/, replacement: root + 'packages/feedback/src/contract/index.ts'},
  {find: /^@dancingai\/inspection-page\/feedback-ui\/ideas$/, replacement: root + 'packages/page/src/feedback-ui/ideas/index.ts'},
  {find: /^@dancingai\/inspection-page\/feedback-ui\/context-composer$/, replacement: root + 'packages/page/src/feedback-ui/context-composer/index.ts'},
]}});
