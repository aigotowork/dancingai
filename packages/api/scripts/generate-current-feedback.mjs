/** Project the retained grant routes directly from executable Zod/oRPC declarations. */
import {readFile, writeFile} from 'node:fs/promises';
import {z} from 'zod';
import {currentFeedbackHttpContract as contract, currentFeedbackWireSchemas as schemas, currentFeedbackSchemaDocument} from '../dist/current-feedback/contract.js';
const checkOnly = process.argv.includes('--check');
async function output(path, value) {
  const url = new URL(path, import.meta.url), text = JSON.stringify(value, null, 2) + '\n';
  if (!checkOnly) return writeFile(url, text);
  if (await readFile(url, 'utf8') !== text) throw new Error('Stale executable current-feedback output: ' + url.pathname);
}
const document = currentFeedbackSchemaDocument();
const reference = schema => {
  const entry = Object.entries(schemas).find(([, value]) => value === schema);
  return entry ? {$ref: './current-feedback-schema.json#/$defs/' + entry[0]} : z.toJSONSchema(schema, {target: 'draft-07', unrepresentable: 'throw', io: 'input'});
};
const paths = Object.fromEntries(Object.entries(contract).map(([name, procedure]) => {
  const {route, inputSchema, outputSchema} = procedure['~orpc'];
  const operation = {operationId: name, description: procedure['~orpc'].meta.description, parameters: [{in: 'header', name: 'x-icomment-instance', required: name !== 'session', schema: {type: 'string'}}],
    ...(route.method === 'POST' ? {requestBody: {required: true, content: {'application/json': {schema: reference(inputSchema)}}}} : {}),
    responses: {200: {description: 'Original current-file result; no durable receipt', content: {'application/json': {schema: reference(outputSchema)}}},
      403: {description: 'Original grant refused before dispatch', content: {'application/json': {schema: {$ref: './current-feedback-schema.json#/$defs/CurrentFeedbackRejection'}}}},
      503: {description: 'No valid undispatched rejection means effect unknown; preserve the original intent and do not replay'}},
  };
  return [route.path, {[route.method.toLowerCase()]: operation}];
}));
await output('../protocol/current-feedback-schema.json', document);
await output('../protocol/current-feedback.json', {openapi: '3.1.0', info: {title: 'Current-file discussion', version: 'current-feedback/v2'}, paths});
if (checkOnly) process.stdout.write('Executable current-feedback projections are reproducible.\n');
