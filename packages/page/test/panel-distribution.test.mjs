import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';

test('supported Page browser entry graphs contain Studio and exclude the archived panel', async () => {
  const result = await build({
    entryPoints: ['packages/page/src/index.ts', 'packages/page/src/react/index.tsx', 'packages/page/src/browser/index.ts'],
    bundle: true, write: false, outdir: '/tmp/dancingai-panel-graph',
    platform: 'browser', format: 'esm', packages: 'external', metafile: true,
    logLevel: 'silent',
  });
  const paths = Object.keys(result.metafile.inputs);
  assert.ok(paths.some(path => path.endsWith('/v2/root.tsx')));
  const entries = Object.values(result.metafile.outputs).filter(output => output.entryPoint);
  assert.equal(entries.length, 3);
  for (const {entryPoint, inputs} of entries) {
    const modules = Object.keys(inputs);
    for (const owner of ['/v2/workspace.tsx', '/layouts/studio-layout.tsx', '/context-workspace/feedback-panel.tsx']) {
      assert.ok(modules.some(path => path.endsWith(owner)), `${entryPoint} must use Studio's ${owner}`);
    }
  }
  assert.deepEqual(paths.filter(path => /(?:^|\/)\.archived\/|page-control-(?:root|surface|feedback|styles|model)\.|\/frames\/(?:targets|cooperation|view)\.|\/local\/presentation\.tsx$/.test(path)), []);
});
