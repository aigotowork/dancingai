/** A single native FeedbackClient projection is shared by local IPC and HTTP review. */
import type {FeedbackClient} from '@dancingai/feedback/contract';
import {annotationDraftSchema, jsonObjectSchema} from '@dancingai/feedback/contract/schemas';
import {boundReadPresentation, presentAnnotations, presentRecord, presentResponses} from './reading-presentation.js';
import type {ReviewCalls} from './review-provider.js';

export class ContractReviewClient {
  constructor(private readonly client: FeedbackClient, private readonly relative: (path: string) => string | Promise<string>) {}
  call<K extends keyof ReviewCalls>(operation: K, input: ReviewCalls[K]['input']): Promise<ReviewCalls[K]['output']> {
    return this.execute({operation, input} as Request) as Promise<ReviewCalls[K]['output']>;
  }
  private async execute(request: Request): Promise<unknown> {
    const client = this.client;
    switch (request.operation) {
      case 'relative': return this.relative(request.input.path);
      case 'importMaterial': {
        const {directory, material} = request.input;
        if (Buffer.byteLength(material.text) > 1024 * 1024) throw new Error('Original material exceeds 1 MiB.');
        return client.resources.import({directory, name: material.name, source: jsonObjectSchema.parse(material.source), mediaType: 'text/plain', bytes: Array.from(Buffer.from(material.text, 'utf8'))});
      }
      case 'resources': return client.resources.list({owner: request.input.owner});
      case 'readMaterial': {
        const value = await client.resources.read({address: request.input.address, options: {owner: request.input.owner, maxBytes: 1024 * 1024}});
        if (!value.ok) throw new Error(value.error.message);
        if (value.value.state !== 'bytes') throw new Error('外部材料未下载；只能读取已保存原字节。');
        return {name: value.value.resource.record.metadata.name ?? '原材料', text: new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(Uint8Array.from(value.value.bytes)), source: value.value.resource.record.metadata.source};
      }
      case 'context': {
        const target = await this.relative(request.input.file);
        return boundReadPresentation({target, result: presentAnnotations(await client.records.summaries({selection: {kind: 'annotations', match: 'context', file: target}, ...(request.input.refresh ? {options: {refresh: 'force'}} : {})}))}, 0);
      }
      case 'project': return boundReadPresentation({target: '.', result: presentAnnotations(await client.records.summaries({selection: {kind: 'annotations', match: 'project'}}))}, 0);
      case 'all': return boundReadPresentation(presentAnnotations(await client.records.summaries({selection: {kind: 'annotations', match: 'all'}, options: {limit: request.input.limit, ...(request.input.refresh ? {refresh: 'force'} : {})}}), request.input.limit), 0);
      case 'read': {
        const root = await client.discussion.root({address: request.input.address});
        const address = root.ok ? root.value : request.input.address;
        const body = await client.records.read({address});
        const record = presentRecord(body), item = 'error' in record ? undefined : record.items[0];
        const embeddedResponses = presentResponses('error' in body ? body : {...body, items: body.embeddedResponses ?? []});
        return boundReadPresentation({address, ...(item?.state === 'valid' ? {handoff: await client.paths.handoff({address: item.record.address})} : {}), record, embeddedResponses}, 0);
      }
      case 'responses': return boundReadPresentation(presentResponses(await client.discussion.responses({to: request.input.address})), 0);
      case 'create': {
        const {draft, directory} = request.input, {metadata, content} = draft;
        if (metadata.schema === 'feedback-annotation') return client.annotations.create({directory, draft: annotationDraftSchema.parse({metadata, content})});
        if (metadata.schema === 'feedback-response') return client.discussion.reply({to: metadata.reply_to, content,
          ...(metadata.outputs === undefined ? {} : {outputs: metadata.outputs}),
          ...(metadata.author === undefined ? {} : {author: metadata.author}), ...(metadata.role === undefined ? {} : {role: metadata.role})});
        throw new Error('Editor creates only annotations and replies.');
      }
      case 'status': return client.records.setStatus(request.input);
    }
  }
}
type Request = {[K in keyof ReviewCalls]: {operation: K; input: ReviewCalls[K]['input']}}[keyof ReviewCalls];
