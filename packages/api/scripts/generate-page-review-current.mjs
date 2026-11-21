/** Derive finite migration-reading HTTP schemas and validators from canonical TypeScript declarations. */
import {schemasFromTypes} from './type-schemas.mjs';
import {fileURLToPath} from 'node:url';
import {readFile, writeFile} from 'node:fs/promises';
import Ajv from 'ajv';
import standalone from 'ajv/dist/standalone/index.js';
import {build} from 'esbuild';
const names = ['RetainedReadingRequest', 'RetainedFeedbackSession', 'RetainedFeedbackMaterial', 'RecoveryReadingRequest', 'RecoveryReadingResult', 'PageReviewHistoryRequest', 'PageReviewHistoryResult', 'RetainedCatalogueRequest'];
const document = schemasFromTypes(fileURLToPath(new URL('../src/page-review/reading-contract.ts', import.meta.url)), names, 'urn:harness:page-review-reading:1', {typeRoots: [fileURLToPath(new URL('../../../node_modules/@types', import.meta.url))], paths: {'@icomment/sources/browser/project': [fileURLToPath(new URL('../../capture/browser/src/project-contract.ts', import.meta.url))]}});
const ajv = new Ajv({strict: false, inlineRefs: false, code: {source: true, esm: true}}); ajv.addSchema(document);
const generated = await build({stdin: {contents: standalone(ajv, Object.fromEntries(names.map(name => ['validate' + name, document.$id + '#/$defs/' + name]))), resolveDir: fileURLToPath(new URL('..', import.meta.url))}, bundle: true, write: false, platform: 'browser', format: 'esm', minify: true});
const outputs = {'../src/page-review/reading-validators.ts': '// @ts-nocheck\n/** @aiPurpose Generated migration-reading validators; run node scripts/generate-page-review-current.mjs. */\n' + generated.outputFiles[0].text,
  '../protocol/page-review-current-schema.json': JSON.stringify(document, null, 2) + '\n'};
const ref = name => ({$ref: './page-review-current-schema.json#/$defs/' + name});
const response = schema => ({200: {description: 'Read-only observation; absence never authorizes replay', content: {'application/json': {schema}}}, 400: {description: 'Original read unavailable or malformed'}, 403: {description: 'Origin not admitted'}, 503: {description: 'Reader closing or at capacity'}});
const body = schema => ({required: true, content: {'application/json': {schema}}});
const paths = {'/api/v1/retained-feedback/session': {get: {operationId: 'retainedFeedbackSession', responses: response(ref('RetainedFeedbackSession'))}}, '/api/v1/retained-feedback/prepare': {post: {operationId: 'prepareRetainedFeedback', requestBody: body(ref('RetainedReadingRequest')), responses: response(ref('RetainedFeedbackMaterial'))}}};
const dereference = schema => schema.$ref ? dereference(document.$defs[schema.$ref.split('/').at(-1)]) : schema;
const requestVariants = dereference(document.$defs.RecoveryReadingRequest).anyOf;
const responseVariants = dereference(document.$defs.RecoveryReadingResult).anyOf;
for (const action of ['session', 'bind', 'receipt', 'read', 'evidence']) {
  const unwrap = variants => variants.map(dereference).find(schema => schema.properties.action.const === action);
  const external = value => JSON.parse(JSON.stringify(value).replaceAll('#/$defs/', './page-review-current-schema.json#/$defs/'));
  paths['/api/v1/browser-recovery/' + action] = {post: {operationId: 'browserRecovery' + action[0].toUpperCase() + action.slice(1), requestBody: body(external(unwrap(requestVariants).properties.input)), responses: response(external(unwrap(responseVariants).properties.value))}};
}
const originalRequests = dereference(document.$defs.PageReviewHistoryRequest).anyOf.map(dereference), originalResults = dereference(document.$defs.PageReviewHistoryResult).anyOf.map(dereference);
const matches = (schema, action) => {const value = dereference(schema.properties.action); return value.const === action || value.anyOf?.some(item => item.const === action);};
const external = value => JSON.parse(JSON.stringify(value).replaceAll('#/$defs/', './page-review-current-schema.json#/$defs/'));
for (const action of ['session', 'list', 'inspect', 'observe']) {
  const result = external(originalResults.find(schema => matches(schema, action)).properties.value);
  paths['/api/v1/page-review-history/' + action] = {[action === 'session' ? 'get' : 'post']: {operationId: 'pageReviewHistory' + action[0].toUpperCase() + action.slice(1),
    ...(action === 'session' ? {} : {requestBody: body(external(originalRequests.find(schema => matches(schema, action)).properties.input))}), responses: response(result)}};
}
const catalogueRequests = dereference(document.$defs.RetainedCatalogueRequest).anyOf.map(dereference);
for (const action of ['sessions', 'issues', 'trace', 'screenshot', 'reference-image']) {
  paths['/api/v1/retained-feedback/' + action] = {post: {operationId: 'retainedInspection' + action.replace(/(^|-)([a-z])/g, (_match, _prefix, letter) => letter.toUpperCase()),
    requestBody: body(external(catalogueRequests.find(schema => matches(schema, action)).properties.input)),
    responses: response({type: 'object', 'x-canonical-type': 'RetainedCatalogueResults[' + JSON.stringify(action) + '] in src/page-review/current/catalogue-contract.ts', 'x-runtime-validator': 'src/page-review/current/catalogue-validation.ts and @dancingai/protocol'})}};
}
outputs['../protocol/page-review-current.json'] = JSON.stringify({openapi: '3.1.0', info: {title: 'Retained continuation and original Browser recovery reads', version: '1'}, paths}, null, 2) + '\n';
for (const [path, content] of Object.entries(outputs)) {
  const url = new URL(path, import.meta.url);
  if (process.argv.includes('--check')) {if (await readFile(url, 'utf8') !== content) throw new Error('Stale migration reading output: ' + path);}
  else await writeFile(url, content);
}
