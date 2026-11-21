/** Owned real Inspection producer fixture, consumed through its public package exports. */
import {build} from 'esbuild';
import {createLocalInspectionBinding} from '@dancingai/api/inspection/node';
export async function inspectionFixture(root) {
  const bundle = await build({stdin: {contents: `import {installDebugTools} from '@dancingai/inspection/client';globalThis.inspection=installDebugTools({serverUrl:'ws://'+location.host+'/runtime',projectId:'recording-network',appName:'recording-network'});`, resolveDir: new URL('../../../../capabilities/inspection/client', import.meta.url).pathname}, bundle: true, write: false, format: 'iife', platform: 'browser'});
  const binding = createLocalInspectionBinding({projectId: 'recording-network', storageMode: 'persistent', storageDir: root}); await binding.open();
  let calls = 0;
  return {binding, get calls() {return calls;}, handle(request, response) {
    if (binding.handleRequest(request, response)) return true;
    if (request.url === '/inspection-entry.js') {response.writeHead(200, {'Content-Type': 'text/javascript'}); response.end(bundle.outputFiles[0].text); return true;}
    if (request.url === '/api/observed') {calls++; response.writeHead(202, {'Content-Type': 'application/json'}); response.end('{"ok":true}'); return true;}
    return false;
  }};
}
