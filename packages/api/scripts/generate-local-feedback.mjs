/** Project the retained grant routes directly from executable Zod/oRPC declarations. */
import {readFile, writeFile} from 'node:fs/promises';
import {z} from 'zod';
import {localFeedbackHttpContract as contract, localFeedbackWireSchemas as schemas, localFeedbackSchemaDocument} from '../dist/local-feedback/contract.js';
const checkOnly = process.argv.includes('--check');
async function output(path, value) {
  const url = new URL(path, import.meta.url), text = JSON.stringify(value, null, 2) + '\n';
  if (!checkOnly) return writeFile(url, text);
  if (await readFile(url, 'utf8') !== text) throw new Error('Stale executable local-feedback output: ' + url.pathname);
}
const document = localFeedbackSchemaDocument();
const reference = schema => {
  const entry = Object.entries(schemas).find(([, value]) => value === schema);
  return entry ? {$ref: './local-feedback-schema.json#/$defs/' + entry[0]} : z.toJSONSchema(schema, {target: 'draft-07', unrepresentable: 'throw', io: 'input'});
};
const paths = Object.fromEntries(Object.entries(contract).map(([name, procedure]) => {
  const {route, inputSchema, outputSchema} = procedure['~orpc'];
  const operation = {operationId: name, description: procedure['~orpc'].meta.description,
    ...(route.method === 'POST' ? {requestBody: {required: true, content: {'application/json': {schema: reference(inputSchema)}}}} : {}),
    responses: {200: {description: 'Original native-file result; material and comment effects are independent', content: {'application/json': {schema: reference(outputSchema)}}},
      403: {description: 'Original grant refused before dispatch', content: {'application/json': {schema: {$ref: './local-feedback-schema.json#/$defs/LocalFeedbackRejection'}}}},
      503: {description: 'No valid undispatched rejection means effect unknown; preserve the original intent and do not replay'}},
  };
  return [route.path, {[route.method.toLowerCase()]: operation}];
}));
await output('../protocol/local-feedback-schema.json', document);
await output('../protocol/local-feedback.json', {openapi: '3.1.0', info: {title: 'Directory-bound native Feedback', version: 'local-feedback/v2'}, paths});
if (checkOnly) process.stdout.write('Executable local-feedback projections are reproducible.\n');
