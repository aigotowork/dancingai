/** Derive the retained HTTP Context projection from the same executable schemas as the Provider. */
import {describeContract, assertContractProjection} from '@dancingai/service-contract';
import {contextHttpContract} from '../dist/context/contract.js';
import {writeFile, readFile} from 'node:fs/promises';
const description = describeContract(contextHttpContract); assertContractProjection(description);
const paths = Object.fromEntries(description.operations.map(operation => [operation.route.path, {[operation.route.method.toLowerCase()]: {operationId: operation.id,
  ...(operation.route.method === 'GET' ? {parameters: Object.entries(operation.inputSchema.properties).map(([name, schema]) => ({in: 'query', name, required: operation.inputSchema.required?.includes(name) ?? false, schema}))} : {requestBody: {required: true, content: {'application/json': {schema: operation.inputSchema}}}}),
  responses: {200: {description: 'Original Context result', content: {'application/json': {schema: operation.outputSchema}}}},
}}]));
const target = new URL('../protocol/context.json', import.meta.url), content = JSON.stringify({openapi: '3.1.0', info: {title: 'Context HTTP projection', version: '1'}, paths}, null, 2) + '\n';
if (process.argv.includes('--check')) {if (await readFile(target, 'utf8') !== content) throw new Error('Stale Context contract projection');} else await writeFile(target, content);
