/** @aiPurpose Compose round organization and explicit handling through canonical public services. */
import {open} from 'node:fs/promises';
import {resolve} from 'node:path';
import {publishLocalOutput} from './local-output.js';
import {isCurrentDecisionBasis, CURRENT_DECISION_LIMITS} from '@dancingai/feedback/model/decisions';
import {decodeShareResponses, SHARE_RESPONSES_LIMITS} from '@dancingai/feedback/sharing/responses';
import type {FileRuntime} from './client.js';
import type {FileInvocation} from './arguments.js';

type Runtime = FileRuntime;
/** @aiPurpose Run a previously validated round, submission or handling invocation. @aiUsage The caller drains this operation before closing its borrowed owner; no automatic write retry occurs. */
export async function runReviewHandling(invocation: FileInvocation, runtime: Runtime, address: (value: string) => Promise<string>, signal: AbortSignal): Promise<{result: unknown; code: number}> {
  const {command, operands, values} = invocation;
  const value = (name: string) => values[name] as string;
  const fixedPath = (path: string) => runtime.paths.relative(runtime.connectionMode === 'remote' ? resolve(runtime.workspace.root, path) : resolve(path));
  const members = () => Promise.all(((values.member as string[] | undefined) ?? []).map(address));
  let result;
  signal.throwIfAborted();
  if (command === 'review create') {
    result = await runtime.service.create(await address(operands[0]!), {metadata: {schema: 'feedback-review', members: await members(), ...(values.title === undefined ? {} : {title: value('title')})}, content: value('body') ?? ''});
  } else if (command === 'review members') {
    result = await runtime.service.setMembers(await address(operands[0]!), await members());
  } else if (command === 'review get') {
    const record = await runtime.service.queries.read(await address(operands[0]!));
    const members = await runtime.service.queries.reviewMembers(await address(operands[0]!), invocation.limit === undefined ? {} : {limit: invocation.limit});
    return {result: {record, members}, code: 'error' in record || 'error' in members ? 1 : !record.coverage.complete || !members.coverage.complete || members.coverage.truncated ? 2 : 0};
  } else if (command.startsWith('share ')) {
    const service = runtime.sharing;
    if (command.startsWith('share responses-')) {
      const text = await readBoundedInput(value('input'), SHARE_RESPONSES_LIMITS.inputBytes);
      const responses = runtime.responses;
      const input = {share: runtime.storage.kind === "sqlite" ? operands[0]! : await fixedPath(operands[0]!), response: decodeShareResponses(text), author: value('author'), destinations: await Promise.all((values.destination as string[]).map(address))};
      signal.throwIfAborted();
      const result = command === 'share responses-preview' ? await responses.preview(input) : await responses.import({...input, expectedVersion: value('expected-version')});
      return {result, code: result.ok ? 'kind' in result.value && result.value.kind === 'invalid' ? 1 : 0 : effectExit(result)};
    }
    const selection = values.review === undefined ? {kind: 'addresses' as const, addresses: await members()} : {kind: 'review' as const, address: await address(value('review'))};
    if (command === 'share preview') result = await service.preview(selection);
    else result = await service.submit({selection, destination: runtime.storage.kind === "sqlite" ? value("output") : await fixedPath(value('output')), title: value('title'),
      ...(values.author === undefined ? {} : {author: value('author')}), ...(values['expected-version'] === undefined ? {} : {expectedVersion: value('expected-version')})});
    return {result, code: !result.ok ? effectExit(result) : ('share' in result.value ? result.value.share.content : result.value.content).coverage.complete ? 0 : 2};
  } else {
    const service = runtime.decisions;
    if (command === 'handling read') result = await service.read(await address(operands[0]!));
    else if (command === 'handling observe') {
      result = await service.observe({feedback: await address(operands[0]!), ...(values.processing === undefined ? {} : {processing: await address(value('processing'))}), materials: await Promise.all(((values.material as string[] | undefined) ?? []).map(address))});
      if (result.ok) {
        signal.throwIfAborted();
        return publishLocalOutput(resolve(value('output')), JSON.stringify(result.value, null, 2) + '\n', result.value, 0);
      }
    } else {
      const basis: unknown = JSON.parse(await readBoundedInput(value('basis'), 4 * CURRENT_DECISION_LIMITS.basisChars));
      if (!isCurrentDecisionBasis(basis)) throw new TypeError('--basis must contain an exact public basis from handling observe');
      signal.throwIfAborted();
      if (command === 'handling compare') result = await service.compare(basis);
      else {
        const input = {basis, address: await address(value('path')), author: value('author'), explanation: value('body')};
        result = command === 'handling report' ? await service.report(input) : await service.decide({...input, choice: value('choice') as 'confirm' | 'reopen'});
      }
    }
  }
  if (!result) throw new TypeError(`Unsupported command ${command}`);
  return {result, code: result.ok ? 'kind' in result.value && result.value.kind === 'invalid' ? 1 : 0 : effectExit(result)};
}
function effectExit(result: {ok: false; effect?: string}): number {return result.effect === 'unknown' ? 3 : result.effect === 'partial' ? 2 : 1;}

async function readBoundedInput(path: string, maxBytes: number): Promise<string> {
  const file = await open(resolve(path), 'r');
  try {
    if (!(await file.stat()).isFile()) throw new TypeError('Input must select an ordinary file');
    const buffer = Buffer.alloc(maxBytes + 1);
    let size = 0;
    while (size < buffer.length) {
      const {bytesRead} = await file.read(buffer, size, buffer.length - size, size);
      if (bytesRead === 0) break;
      size += bytesRead;
    }
    if (size > maxBytes) throw new TypeError('Input exceeds the public byte limit');
    return new TextDecoder('utf-8', {fatal: true}).decode(buffer.subarray(0, size));
  } finally {await file.close();}
}
