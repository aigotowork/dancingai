/** Project executable contracts; the retired TypeScript-source schema extractor is not used here. */
import {describeContract, assertContractProjection} from '@dancingai/service-contract';
import {z} from 'zod';
import {mkdir, writeFile, readFile} from 'node:fs/promises';
// --source supports isolated verification with the scoped TypeScript source loader.
const {projectFeedbackContract} = await import(process.argv.includes('--source') ? '../src/feedback-service/project-wire.ts' : '../dist/feedback-service/project-wire.js');
const {ATTACHMENT_UPLOAD_PATH, ATTACHMENT_UPLOAD_HEADER, attachmentUploadMetadata, attachmentUploadResult, attachmentUploadLookup, uploadedAttachmentIdentity, FEEDBACK_ATTACHMENT_MAX_BYTES} =
  await import(process.argv.includes('--source') ? '../src/feedback-service/attachment-upload-contract.ts' : '../dist/feedback-service/attachment-upload-contract.js');
import {SERVICE_PROTOCOL} from '../dist/service/descriptor.js';
const description = describeContract(projectFeedbackContract);
assertContractProjection(description);
// HTTP policy projects binding.ts, not oRPC's wire envelope. These GET forms are
// transport conveniences; native procedures remain the only operation registry.
const jsonBody = schema => ({content: {'application/json': {schema}}});
const pointer = value => value.replaceAll('~', '~0').replaceAll('/', '~1');
const definitions = description.operations.flatMap(operation => [[operation.id + 'Input', operation.inputSchema], [operation.id + 'Output', operation.outputSchema]]);
const projectUploadResult = z.discriminatedUnion('state', attachmentUploadResult.options.map(schema =>
  schema.omit({spaceId: true}).extend({projectId: uploadedAttachmentIdentity.shape.spaceId})));
const projectUploadLookup = z.discriminatedUnion('state', [attachmentUploadLookup.options[0].extend({result: projectUploadResult}),
  attachmentUploadLookup.options[1], attachmentUploadLookup.options[2]]);
definitions.push(
  ['uploadAttachmentMetadata', z.toJSONSchema(attachmentUploadMetadata.omit({spaceId: true}))],
  ['uploadAttachmentOutput', z.toJSONSchema(projectUploadResult)],
  ['lookupAttachmentUploadOutput', z.toJSONSchema(projectUploadLookup)],
);
// Each projected schema has its own local root. Rebase its fragment references
// when embedding it; leaving #/$defs unchanged would point at the document root.
function embedSchema(value, root) {
  if (Array.isArray(value)) return value.map(item => embedSchema(item, root));
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key,
    key === '$ref' && typeof item === 'string' && item.startsWith('#') ? root + item.slice(1) : embedSchema(item, root),
  ]));
}
const schemaReference = (operation, direction) => ({$ref: '#/components/schemas/' + pointer(operation.id + direction)});
const errorSchema = {type: 'object', required: ['error'], properties: {error: {type: 'string'}}, additionalProperties: false};
const errorResponses = Object.fromEntries(Object.entries({
  400: 'Invalid JSON, content type/encoding, body budget or executable input validation; no operation dispatched.',
  401: 'Missing or withdrawn actor authority. A write may already have effects; reconcile its original request.',
  403: 'Operation or observation permission denied, or the selected project is no longer admitted. Inspect the error code.',
  404: 'The selected object or operation is unavailable. Admission to other objects is unaffected.',
  404: 'Original object is absent or unavailable in the admitted project.',
  409: 'Server, project or actor identity changed, or the observation basis changed. Inspect the error code; do not replay a write.',
  503: 'Original operation unavailable; retain the original request and lookup without replay.',
}).map(([status, text]) => [status, {description: text, ...jsonBody(errorSchema)}]));
function projectHttp(operation, method) {
  const readGet = method === 'get', name = operation.route.path.split('/').at(-1), write = operation.metadata.effect === 'write';
  const parameters = [
    ...(!readGet && name !== 'discovery' ? [{in: 'header', name: 'x-feedback-server-id', required: true, description: 'Exact server.id returned by discovery; identity fence, not authentication.', schema: {type: 'string'}}] : []),
    {in: 'header', name: 'x-feedback-actor-id', required: false, description: 'Pin the actor.id observed during discovery; does not authenticate the caller.', schema: {type: 'string'}},
    ...(readGet ? Object.keys(operation.inputSchema.properties ?? {}).map(name => ({in: 'query', name, required: operation.inputSchema.required?.includes(name) ?? false, schema: {$ref: schemaReference(operation, 'Input').$ref + '/properties/' + pointer(name)}})) : []),
  ];
  return {
    operationId: operation.id + (readGet ? 'Get' : ''), summary: operation.metadata.description,
    description: [operation.metadata.description, 'Ordinary JSON HTTP, not an oRPC envelope.', ...(operation.metadata.projectionNotes ?? []).map(note => note.message)].join('\n\n'),
    tags: [write ? 'Feedback writes' : 'Feedback reads'],
    'x-dancingai-effect': operation.metadata.effect, 'x-dancingai-permissions': operation.metadata.permissions,
    'x-dancingai-project-access': operation.metadata.projectAccess,
    ...(write ? {'x-dancingai-request-identity': operation.metadata.requestIdentity} : {}),
    security: [{}, {feedbackBearer: []}], parameters,
    ...(!readGet ? {requestBody: {required: true, ...jsonBody(schemaReference(operation, 'Input'))}} : {}),
    responses: {200: {
      description: 'Original domain result. HTTP 200 or state=returned does not imply completed effects; preserve partial/unknown and look up the original request.',
      ...(readGet && operation.metadata.httpGet === 'bytes' ? {content: {'application/octet-stream': {schema: {type: 'string', format: 'binary'}}}} : jsonBody(schemaReference(operation, 'Output'))), headers: {
        'x-feedback-actor-id': {description: 'Authenticated actor when available; omitted for unauthenticated public GET reads.', schema: {type: 'string'}},
        ...(write ? {'x-feedback-request-id': {description: 'The original requestId; compare with the saved request.', schema: {type: 'string'}}} : {}),
      },
    }, ...errorResponses},
  };
}
const uploadLookupDescription = 'Read the original upload receipt for this authenticated actor and project. Unknown is never permission to repeat an upload.';
const uploadDescription = 'Retain the exact original bytes of one attachment before creating Feedback. Choose a distinct request ID for each upload and Feedback operation within the project.';
function attachmentHttp(write) {
  return {
    operationId: write ? 'uploadAttachment' : 'lookupAttachmentUpload', summary: write ? uploadDescription : uploadLookupDescription,
    'x-dancingai-effect': write ? 'write' : 'read', 'x-dancingai-project-access': 'submit',
    security: [{feedbackBearer: []}], parameters: [
      {in: 'header', name: 'x-feedback-server-id', required: true, schema: {type: 'string'}},
      {in: 'header', name: 'x-feedback-actor-id', required: false, schema: {type: 'string'}},
      write ? {in: 'header', name: ATTACHMENT_UPLOAD_HEADER, required: true,
        description: 'encodeURIComponent(JSON.stringify(metadata)) where metadata follows #/components/schemas/uploadAttachmentMetadata. The project comes from the request path.', schema: {type: 'string', maxLength: 4096}}
        : {in: 'query', name: 'requestId', required: true, schema: z.toJSONSchema(uploadedAttachmentIdentity.shape.requestId)},
    ],
    ...(write ? {requestBody: {required: true, content: {'application/octet-stream': {schema: {type: 'string', format: 'binary'},
      'x-dancingai-max-bytes': FEEDBACK_ATTACHMENT_MAX_BYTES}}}} : {}),
    responses: {200: {description: 'Original upload outcome or lookup receipt.',
      ...jsonBody({$ref: '#/components/schemas/' + (write ? 'uploadAttachmentOutput' : 'lookupAttachmentUploadOutput')}),
      headers: {'x-feedback-actor-id': {schema: {type: 'string'}}, 'x-feedback-request-id': {schema: {type: 'string'}}}},
      ...errorResponses, ...(write ? {
        413: {description: 'Attachment exceeds the byte budget.', ...jsonBody(errorSchema)},
        415: {description: 'Expected unencoded application/octet-stream.', ...jsonBody(errorSchema)},
      } : {}),
    },
  };
}
const document = {openapi: '3.1.0', info: {
  title: 'Portable Feedback', version: SERVICE_PROTOCOL,
  description: 'Set the server base URL to the exact project endpoint, such as /projects/acme/ on an independent service or /dancingai/ when embedded. Independent projects require a project Bearer credential. Discover identity and capabilities before use. JSON Schema cannot enforce every executable refinement or authorization rule.',
}, components: {
  securitySchemes: {feedbackBearer: {type: 'http', scheme: 'bearer', description: 'Use only an HTTP credential supplied by this host; never a WebSocket ticket or operator secret. Hosts may instead configure session/public/custom authority.'}},
  schemas: Object.fromEntries(definitions.map(([name, schema]) => [name, embedSchema(schema, '#/components/schemas/' + pointer(name))])),
}, paths: {...Object.fromEntries(description.operations.map(operation => [operation.route.path, {
  post: projectHttp(operation, 'post'), ...(operation.metadata.httpGet ? {get: projectHttp(operation, 'get')} : {}),
}])), ['/' + ATTACHMENT_UPLOAD_PATH]: {post: attachmentHttp(true), get: attachmentHttp(false)}}};
const target = new URL('../protocol/feedback-service.json', import.meta.url), content = JSON.stringify(document, null, 2) + '\n';
if (process.argv.includes('--check')) {if (await readFile(target, 'utf8') !== content) throw new Error('Stale executable Feedback projection');} else await writeFile(target, content);
const schemas = {$schema: 'https://json-schema.org/draft/2020-12/schema', $defs: Object.fromEntries(definitions.map(([name, schema]) => [name, embedSchema(schema, '#/$defs/' + pointer(name))]))};
const schemaTarget = new URL('../protocol/feedback-service-schema.json', import.meta.url), schemaContent = JSON.stringify(schemas, null, 2) + '\n';
if (process.argv.includes('--check')) {if (await readFile(schemaTarget, 'utf8') !== schemaContent) throw new Error('Stale executable Feedback schemas');} else await writeFile(schemaTarget, schemaContent);
// The docs artifact is a byte-identical projection, never a second editable spec.
const docsTarget = new URL('../../../docs/api/feedback.openapi.json', import.meta.url);
if (process.argv.includes('--check')) {if (await readFile(docsTarget, 'utf8') !== content) throw new Error('Stale docs Feedback OpenAPI');}
else {await mkdir(new URL('./', docsTarget), {recursive: true}); await writeFile(docsTarget, content);}
const table = '# Feedback HTTP operations\n\nGenerated from the native Feedback contract by `pnpm generate`; do not edit this table. [Usage and HTTP semantics](feedback.md).\n\n| Native operation | HTTP route (relative to service endpoint) | Effect | Meaning |\n| --- | --- | --- | --- |\n' + description.operations.map(operation => {
  const path = operation.route.path, methods = operation.metadata.httpGet ? 'POST / GET' : 'POST';
  return `| \`${operation.id}\` | ${methods} \`${path}\` | ${operation.metadata.effect} | ${operation.metadata.description.replaceAll('|', '\\|')} |`;
}).join('\n') + '\n' +
  '| `uploadAttachment` | POST `/' + ATTACHMENT_UPLOAD_PATH + '` | write | ' + uploadDescription + ' |\n' +
  '| `lookupAttachmentUpload` | GET `/' + ATTACHMENT_UPLOAD_PATH + '` | read | ' + uploadLookupDescription + ' |\n';
const tableTarget = new URL('../../../docs/api/feedback-operations.md', import.meta.url);
if (process.argv.includes('--check')) {if (await readFile(tableTarget, 'utf8') !== table) throw new Error('Stale docs Feedback operations');}
else await writeFile(tableTarget, table);
