import {fileURLToPath} from 'node:url';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {build} from 'esbuild';
const names = ['FeedbackRequest', 'FeedbackResponse', 'FeedbackRefusal', 'FeedbackUnknown'];
// The executable schema is bundled once for both saved-record browser and Node admission.
const compiled = await build({entryPoints: [fileURLToPath(new URL('../../src/hosted/validation-source.ts', import.meta.url))], bundle: true, write: false, platform: 'browser', format: 'esm', minify: true});
const declaration = await build({entryPoints: [fileURLToPath(new URL('../../src/hosted/contract.ts', import.meta.url))], bundle: true, write: false, platform: 'node', format: 'esm'});
const contractModule = await import('data:text/javascript;base64,' + Buffer.from(declaration.outputFiles[0].text).toString('base64'));
const {z} = await import('zod');
const schema = {$schema: 'https://json-schema.org/draft/2020-12/schema', $defs: Object.fromEntries(names.map(name => [name, z.toJSONSchema(contractModule[({FeedbackRequest: 'feedbackRequestSchema', FeedbackResponse: 'feedbackResponseSchema', FeedbackRefusal: 'feedbackRefusalSchema', FeedbackUnknown: 'feedbackUnknownSchema'})[name]], {unrepresentable: 'throw'})]))};
const json = value => JSON.stringify(value, null, 2) + '\n';
const body = name => ({content: {'application/json': {schema: {$ref: './feedback-schema.json#/$defs/' + name}}}});
const protocol = {openapi: '3.1.0', info: {title: 'Hosted Feedback', version: '1'}, components: {securitySchemes: {projectBearer: {type: 'http', scheme: 'bearer'}}}, security: [{projectBearer: []}], paths: {
  '/api/feedback/v1/projects/{projectId}/rpc': {parameters: [{in: 'path', name: 'projectId', required: true, schema: {type: 'string'}}], post: {requestBody: {required: true, ...body('FeedbackRequest')}, responses: {200: {description: 'Original native result, including partial/unknown domain effects', ...body('FeedbackResponse')}, 403: {description: 'Not dispatched', ...body('FeedbackRefusal')}, 503: {description: 'Do not replay a dispatched write', ...body('FeedbackUnknown')}}}},
  '/api/feedback/v1/projects/{projectId}/resource': {parameters: [{in: 'path', name: 'projectId', required: true, schema: {type: 'string'}}, ...['owner', 'address'].map(name => ({in: 'query', name, required: true, schema: {type: 'string'}}))], get: {responses: {200: {description: 'Verified original bytes; Content-Type preserves declared MIME; external URIs are never fetched'}, 404: {description: 'Unavailable or not linked to owner'}}}}
}};
protocol.paths['/api/records/inspection/{projectId}/{reviewSessionId}/{runtimeSessionId}/{issueId}'] = {
  parameters: ['projectId', 'reviewSessionId', 'runtimeSessionId', 'issueId'].map(name => ({in: 'path', name, required: true, schema: {type: 'string'}})),
  get: {operationId: 'readSavedInspection', parameters: [{in: 'query', name: 'referenceId', required: false, schema: {type: 'string'}}], responses: {
    200: {description: 'Original Inspection trace, or original authenticated screenshot bytes when referenceId is supplied', content: {
      'application/json': {schema: {type: 'object', required: ['domain', 'projectId', 'locator', 'result'], properties: {domain: {const: 'inspection'}, projectId: {type: 'string'}, locator: {type: 'object', required: ['reviewSessionId', 'runtimeSessionId', 'issueId'], properties: Object.fromEntries(['reviewSessionId', 'runtimeSessionId', 'issueId'].map(name => [name, {type: 'string'}]))}, result: {'x-canonical-type': '@dancingai/protocol:GetIssueTraceResult'}}}},
      'image/png': {schema: {type: 'string', format: 'binary'}}, 'image/webp': {schema: {type: 'string', format: 'binary'}},
    }}, 401: {description: 'Missing, expired or revoked project credential'}, 403: {description: 'Project or permission refused'}, 404: {description: 'Original record or screenshot unavailable'},
  }},
};
await mkdir(new URL('../../protocol/hosted/', import.meta.url), {recursive: true});
for (const [name, content] of [['src/hosted/validators.mjs', compiled.outputFiles[0].text], ['protocol/hosted/feedback-schema.json', json(schema)], ['protocol/hosted/openapi.json', json(protocol)]]) {
  const path = new URL('../../' + name, import.meta.url);
  if (process.argv.includes('--check')) {if (await readFile(path, 'utf8') !== content) throw Error('Stale generated ' + name);}
  else await writeFile(path, content);
}
console.log('Hosted Feedback schemas and validators are reproducible.');
