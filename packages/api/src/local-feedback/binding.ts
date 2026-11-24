/** @aiPurpose Bind finite origin/root/Document grants to public current-file services and ordered saves. */
import {createHash, randomUUID} from 'node:crypto';
import {lstat, readdir, realpath} from 'node:fs/promises';
import {basename, isAbsolute, posix, relative, resolve} from 'node:path';
import type {IncomingMessage, ServerResponse} from 'node:http';
import {createFeedback, type FileFeedbackOwner} from '@dancingai/feedback/node';
import {localFeedbackImportIntent, localFeedbackSaveIntent} from './resource-transfer.js';
import {fileFeedbackRef} from '@dancingai/feedback/storage/files';
import {persistedPage, projectSavedPage} from './saved-page.js';
import {currentRecordLocation, isFeedbackAddress, type CurrentWriteResult} from '@dancingai/feedback/model';
import {createFileFeedbackReadRecipe} from '@dancingai/cli/current-files';
import type {HostInspection} from '../host.js';
import type {LocalFeedbackApplicationOptions, LocalFeedbackHostBinding, LocalFeedbackRootOptions} from './node.js';
import type {LocalFeedbackBinding, LocalFeedbackMaterial, LocalFeedbackMutationResult, LocalFeedbackOperations, LocalFeedbackRequest, LocalFeedbackResponse, LocalFeedbackRoot, LocalFeedbackSavedPage, LocalFeedbackSaveInput, LocalFeedbackSubmitInput, LocalFeedbackSaveResult, LocalFeedbackSession} from './contract.js';
import {validateLocalFeedbackRequest, validateLocalFeedbackResponse} from './validators.js';
import {importBytes, importPageMaterial, readResourceWire} from './resources.js';
import {checkedPath, safeRelative} from './paths.js';
import {localFeedbackReadBudgets} from './read-budgets.js';
import {localFeedbackDomainServices} from './domain-services.js';
import {LocalConversations} from './conversations.js';
import {jsonObjectSchema} from '@dancingai/feedback/contract';
import {importResult as importResultSchema} from './schema/values.js';
import {checkedWireValue} from './schema/wire.js';
const prefix = '/api/v1/local-feedback/';
class Refused extends Error {}
type Root = {view: LocalFeedbackRoot; config: LocalFeedbackRootOptions; feedback: FileFeedbackOwner; lane: Promise<unknown>};
type Grant = {value: LocalFeedbackBinding; root: Root; origin: string; token: string | undefined; revoked: boolean};
const within = (file: string, directory: string) => directory === '.' || file === directory || file.startsWith(directory + '/');
/** @aiPurpose Acquire only explicitly configured roots and expose one binding for the common listener. @aiUsage No root registration, query initialization or hidden provider lifetime is performed. */
export async function createLocalFeedbackBinding(options: Omit<LocalFeedbackApplicationOptions, 'inspection'> & {inspection?: HostInspection}, origin: () => string | undefined, instanceId = randomUUID()): Promise<LocalFeedbackHostBinding> {
  if (!options.roots.length || options.roots.length > 64) throw new TypeError('Configure 1..64 local roots');
  const roots: Root[] = [], extensions = new Set(options.extensionOrigins ?? []);
  try {
  for (const supplied of options.roots) {
    const config = {...supplied, pageOrigins: [...supplied.pageOrigins ?? []]};
    if (!isAbsolute(config.directory)) throw new TypeError('Local roots must be explicit absolute directories');
    const directory = await realpath(config.directory);
    if (!(await lstat(directory)).isDirectory() || roots.some(root => root.view.workspace === directory)) throw new TypeError('Root must be a distinct existing directory');
    for (const value of config.pageOrigins ?? []) {const url = new URL(value); if (url.origin !== value || !['http:', 'https:'].includes(url.protocol)) throw new TypeError('Page origins must be exact HTTP origins');}
    const feedback = await createFeedback({storage: {kind: 'files'}, ...config.feedback, cwd: directory, workspaceRoot: directory, budgets: localFeedbackReadBudgets});
    roots.push({view: {rootId: randomUUID(), label: config.label ?? basename(directory), workspace: directory, writable: config.writable !== false}, config, feedback, lane: Promise.resolve()});
  }
  } catch (error) {await Promise.allSettled(roots.map(root => root.feedback.close())); throw error;}
  let stopped = false, disposed: Promise<void> | undefined;
  const grants = new Map<string, Grant>(), running = new Set<Promise<void>>();
  const attempts = new Map<string, {encoded: string; result: Promise<unknown>; state: 'pending'|'returned'|'unknown'; value?:unknown}>();
  function allowed(root: Root, caller: string) {return caller === origin() || (root.config.pageOrigins ?? []).includes(caller) || extensions.has(caller) && root.config.allowExtensions !== false;}
  function rootFor(rootId: string, caller: string) {const root = roots.find(item => item.view.rootId === rootId); if (stopped || !root || !allowed(root, caller)) throw new Refused('Original root is unavailable for this origin'); return root;}
  const rootToken=(root:Root)=>root.config.admit?root.config.admit():'static-root';
  async function check(grant: Grant, write = false) {
    if (stopped || grant.revoked || !grant.token || rootToken(grant.root)!==grant.token || !allowed(grant.root, grant.origin) || write && !grant.value.writable) throw new Refused('Directory or Document permission was withdrawn');
    await checkedPath(grant.root.view.workspace, grant.value.directory);
    if (grant.value.document && grant.root.config.admitDocument && !await grant.root.config.admitDocument({origin: grant.origin, document: structuredClone(grant.value.document), directory: grant.value.directory})) {grant.revoked = true; throw new Refused('Original Document is no longer admitted');}
    if (stopped || grant.revoked || rootToken(grant.root)!==grant.token) throw new Refused('Original binding was withdrawn');
  }
  function address(root: Root, value: string) {
    if (!isFeedbackAddress(value)) throw new Refused('An exact canonical file address is required');
    const file = currentRecordLocation(value).file, scan = root.feedback.readingScope;
    if (!safeRelative(file) || !scan.include.some(dir => within(file, dir)) || scan.exclude.some(dir => within(file, dir))) throw new Refused('Address is outside the original host scan');
    return value;
  }
  async function exactRead(grant: Grant, value: string) {await check(grant); address(grant.root, value); const result = await grant.root.feedback.service.queries.read(value); await check(grant); return result;}
  function attempt<T>(grant: Grant, method: string, input: {requestId: string}, run: () => Promise<T>): Promise<T> {
    if (!input.requestId || input.requestId.length > 200) throw new Refused('Bounded original requestId is required');
    const key = grant.value.bindingId + ':' + input.requestId, encoded = createHash('sha256').update(JSON.stringify({method, input})).digest('hex'), previous = attempts.get(key);
    if (previous) {if (previous.encoded !== encoded) throw new Refused('Request ID already belongs to another immutable intent'); return previous.result as Promise<T>;}
    if (attempts.size >= 2048) throw new Refused('Attempt capacity reached; inspect original results before reconnecting');
    const result = grant.root.lane.then(run),entry:{encoded:string;result:Promise<unknown>;state:'pending'|'returned'|'unknown';value?:unknown}={encoded,result,state:'pending'};
    grant.root.lane = result.catch(() => undefined); attempts.set(key,entry);void result.then(value=>{entry.value=value;entry.state='returned';},()=>{entry.state='unknown';});return result;
  }

  function importScope(grant: Grant) {
    const base = posix.dirname(grant.root.feedback.paths.place({directory: grant.value.directory, name: 'resource', format: 'yaml'}));
    const scan = grant.root.feedback.readingScope;
    if (!safeRelative(base) || !scan.include.some(dir => within(base, dir)) || scan.exclude.some(dir => within(base, dir) || within(dir, base))) throw new Refused('Resource import requires the complete selected storage directory in the host scan');
  }
  async function resourceLinks(grant: Grant, owner: string) {
    const found = await exactRead(grant, owner);
    const item = 'error' in found ? undefined : found.items.find(item => item.state === 'valid');
    if (item?.state === 'valid') {
      const metadata = item.record.metadata;
      const refs = metadata.schema === 'feedback-annotation' ? metadata.resources : metadata.schema === 'feedback-response' ? metadata.outputs : [];
      for (const ref of refs ?? []) address(grant.root, grant.root.feedback.paths.reference(owner, ref));
    }
    return grant.root.feedback.resources(owner);
  }
  async function importResource(grant: Grant, input: Parameters<LocalFeedbackOperations['importResource']>[0]): ReturnType<LocalFeedbackOperations['importResource']> {
    const originalRequest = localFeedbackImportIntent(input);
    return checkedWireValue(importResultSchema, await attempt(grant, 'importResource', input, async () => {
      let bytes: Uint8Array;
      try {await check(grant, true); importScope(grant); bytes = importBytes(input); await check(grant, true);}
      catch (error) {return {state: 'refused', effect: 'none', originalRequest, message: (error as Error).message};}
      try {
        const result = await grant.root.feedback.importResource({directory: grant.value.directory, name: input.name, mediaType: input.mediaType, bytes, ...(input.source === undefined ? {} : {source: input.source})});
        return {state: 'returned', originalRequest, result};
      } catch {return {state: 'unknown', originalRequest};}
    }));
  }
  async function association(grant: Grant, method: 'attachResource' | 'detachResource', input: Parameters<LocalFeedbackOperations['attachResource']>[0]): Promise<LocalFeedbackMutationResult> {
    address(grant.root, input.address); address(grant.root, input.resource);
    return attempt(grant, method, input, async () => {
      try {await check(grant, true);} catch (error) {return {state: 'refused', effect: 'none', message: (error as Error).message};}
      try {
        const result = await grant.root.feedback[method](input.address, input.resource);
        return result.ok ? {state: 'saved', address: result.value.address, nativeResult: result} : result.effect === 'none' ? {state: 'refused', effect: 'none', message: result.error.message} : {state: 'unknown', originalRequest: structuredClone(input), requestId: input.requestId, address: input.address};
      } catch {return {state: 'unknown', originalRequest: structuredClone(input), requestId: input.requestId, address: input.address};}
    });
  }
  async function save(grant: Grant, input: LocalFeedbackSaveInput | LocalFeedbackSubmitInput): Promise<LocalFeedbackSaveResult> {
    const original = structuredClone(input), materials: LocalFeedbackMaterial[] = [], gaps: string[] = [];
    const observation = 'observation' in original ? original.observation : undefined;
    if (observation && !grant.value.document) throw new Refused('Page saving requires an exact Document binding');
    if ((!input.content.trim() && !input.resources?.length && !input.materials?.some(item => item.purpose === 'content')) || input.content.length > 262144 || (input.materials?.length ?? 0) > 12 || input.author !== undefined && (!input.author.trim() || input.author.length > 200)) throw new Refused('Supply a bounded comment and at most twelve materials');
    if (observation && !Number.isFinite(Date.parse(observation.capturedAt)) || input.materials?.some(item => !item.name.trim() || item.name.length > 200 || item.state === 'unavailable' && (!item.reason.trim() || item.reason.length > 1000))) throw new Refused('Supply bounded material names and observed capture time');
    return attempt(grant, observation ? 'save' : 'submitFeedback', original, async () => {
      let annotationStarted = false, target: string | undefined;
      try {
        await check(grant, true);
        const id = randomUUID(), files = grant.root.feedback;
        address(grant.root, files.paths.place({directory: grant.value.directory, name: 'comment-' + id, content: input.content}));
        if (observation || input.materials?.some(item => item.state === 'available')) importScope(grant);
        const inputs = [...(observation ? [{name: 'observation', purpose: 'evidence' as const, state: 'available' as const, mediaType: 'application/json', base64: Buffer.from(JSON.stringify({document: grant.value.document, ...observation}, null, 2)).toString('base64')}] : []), ...input.materials ?? []];
        for (const item of inputs) {
          await check(grant, true);
          const material = await importPageMaterial(files, grant.value.directory, item, observation ? 'page-material' : 'feedback-material');
          materials.push(material); if (material.state !== 'saved') gaps.push(`${material.name}: ${material.reason}`);
        }
        await check(grant, true);
        const resources: string[] = [...input.resources ?? []];
        await existingResources(grant, input.resources);
        const contentResources: string[] = [...input.resources ?? []];
        if (observation) {
          target = files.paths.place({directory: grant.value.directory, name: 'page-' + id, format: 'yaml'});
          address(grant.root, target);
          const resource = await files.service.create(target, {metadata: {schema: 'feedback-resource', location: {uri: grant.value.document!.url}, description: 'Original page selection', pageDocument: grant.value.document!, observation: checkedWireValue(jsonObjectSchema, observation)}, content: 'Page target and original observation; current discussion belongs to the Annotation.'});
          if (!resource.ok) {gaps.push(`Page Resource ${target}: ${resource.error.message} (effect ${resource.effect})`); return {state: 'refused', effect: 'none', message: 'Page Resource could not be published; Annotation was not written', target, materials, gaps};}
          resources.push(target);
        }
        for (let i = 0; i < materials.length; i++) {
          const material = materials[i]!; if (material.state !== 'saved') continue;
          resources.push(material.resource);
          if (inputs[i]?.purpose === 'content') contentResources.push(material.resource);
        }
        await check(grant, true);
        if (!input.content.trim() && !contentResources.length) throw new Refused('No user-added content Resource was saved; automatic evidence does not create an empty comment');
        const pageFeedback = observation && target ? checkedWireValue(jsonObjectSchema, persistedPage(target, {document: grant.value.document!, observation, gaps})) : undefined;
        annotationStarted = true;
        const written = await files.createAnnotation({directory: grant.value.directory, name: 'comment-' + id, draft: {metadata: {schema: 'feedback-annotation', target: target ? {kind: 'resource', ref: target} : {kind: 'directory', ref: grant.value.directory}, status: 'open', ...(input.author ? {author: input.author} : {}), resources, ...(pageFeedback ? {pageFeedback} : {})}, content: input.content}});
        const location = target ? {target} : {};
        if (!written.ok) return written.effect === 'none' ? {state: 'refused', effect: 'none', message: written.error.message, ...location, materials, gaps} : {state: 'unknown', originalRequest: await localFeedbackSaveIntent(original), ...(written.error.address ? {address: written.error.address} : {}), ...location, materials, gaps};
        const recipe = createFileFeedbackReadRecipe({workspace: grant.root.view.workspace, address: written.value.address});
        // The v2 wire keeps the original executable literal for older clients. Only the command prefix differs.
        return {state: 'saved', address: written.value.address, ...location, materials, gaps,
          recipe: {...recipe, executable: 'icomment', command: recipe.command.replace(/^dancingai /, 'icomment ')}};
      } catch (error) {
        if (!annotationStarted) return {state: 'refused', effect: 'none', message: error instanceof Error ? error.message : 'Save refused before Annotation publication', ...(target ? {target} : {}), materials, gaps};
        return {state: 'unknown', originalRequest: await localFeedbackSaveIntent(original), ...(target ? {target} : {}), materials, gaps};
      }
    });
  }
  async function existingResources(grant: Grant, resources: string[] = []) {
    if (resources.length > 50 || new Set(resources).size !== resources.length) throw new Refused('Select at most fifty distinct Resource addresses');
    for (const resource of resources) {
      const read = await exactRead(grant, resource);
      if ('error' in read || !read.items.some(item => item.state === 'valid' && item.record.metadata.schema === 'feedback-resource')) throw new Refused('Selected Resource is unavailable: ' + resource);
    }
  }
  async function createAnnotation(grant: Grant, input: Parameters<LocalFeedbackOperations['createAnnotation']>[0]): Promise<LocalFeedbackMutationResult> {
    if (input.content.length > 262144 || !input.content.trim() && !input.resources?.length || input.author !== undefined && (!input.author.trim() || input.author.length > 200)) throw new Refused('Supply comment text or at least one Resource');
    const target = (input.target ?? {kind: 'directory' as const, ref: grant.value.directory}) as import('@dancingai/feedback/model').CurrentTarget;
    if (target.kind === 'directory') {if (!safeRelative(target.ref)) throw new Refused('Use a canonical directory target');} else address(grant.root, target.ref);
    address(grant.root, grant.root.feedback.paths.place({directory: grant.value.directory, name: 'comment', content: input.content}));
    return attempt(grant, 'createAnnotation', input, async () => {
      try {await check(grant, true); await existingResources(grant, input.resources); await check(grant, true);} catch (error) {return {state: 'refused', effect: 'none', message: (error as Error).message};}
      try {
        const result = await grant.root.feedback.createAnnotation({directory: grant.value.directory, draft: {metadata: {schema: 'feedback-annotation', status: 'open', target, ...(input.author ? {author: input.author} : {}), ...(input.resources ? {resources: input.resources} : {})}, content: input.content}});
        return result.ok ? {state: 'saved', address: result.value.address, nativeResult: result} : result.effect === 'none' ? {state: 'refused', effect: 'none', message: result.error.message} : {state: 'unknown', originalRequest: structuredClone(input), requestId: input.requestId, ...(result.error.address ? {address: result.error.address} : {})};
      } catch {return {state: 'unknown', originalRequest: structuredClone(input), requestId: input.requestId};}
    });
  }
  async function mutation(grant: Grant, method: 'reply' | 'setStatus', input: {requestId: string; address: string; content?: string | undefined; author?: string | undefined; status?: string | undefined; resources?: string[] | undefined}): Promise<LocalFeedbackMutationResult> {
    address(grant.root, input.address);
    if (method === 'reply' && (input.content === undefined || input.content.length > 262144 || !input.content.trim() && !input.resources?.length) || method === 'setStatus' && (!input.status?.trim() || input.status.length > 200)) throw new Refused('Supply a bounded reply or status');
    if (input.author !== undefined && (!input.author.trim() || input.author.length > 200)) throw new Refused('Author must be bounded descriptive text');
    return attempt(grant, method, structuredClone(input), async () => {
      try {await check(grant, true);} catch (error) {return {state: 'refused', effect: 'none', message: (error as Error).message};}
      let result: CurrentWriteResult<{address: string}>;
      try {
        if (method === 'setStatus') result = await grant.root.feedback.service.setStatus(input.address, input.status!);
        else {
          const target = await exactRead(grant, input.address);
          if ('error' in target || !target.items.some(item => item.state === 'valid')) return {state: 'refused', effect: 'none', message: 'Original reply target is unavailable'};
          await check(grant, true);
          await existingResources(grant, input.resources); await check(grant, true);
          result = await grant.root.feedback.createReply({to: input.address, content: input.content!, ...(input.author ? {author: input.author} : {}), ...(input.resources ? {outputs: input.resources} : {})});
        }
        return result.ok ? {state: 'saved', address: result.value.address, nativeResult: result} : result.effect === 'none' ? {state: 'refused', effect: 'none', message: result.error.message} : {state: 'unknown', originalRequest: structuredClone(input), requestId: input.requestId, ...(result.error.address ? {address: result.error.address} : {})};
      } catch {return {state: 'unknown', originalRequest: structuredClone(input), requestId: input.requestId, address: input.address};}
    });
  }
  async function dispatch(request: IncomingMessage, response: ServerResponse) {
    const caller = request.headers.origin;
    if (stopped || !origin() || request.headers.host !== new URL(origin()!).host || typeof caller !== 'string' || !roots.some(root => allowed(root, caller)) || request.url?.includes('?') || request.headers.range || request.method !== 'POST') throw new Refused('Original local host and configured Origin are required');
    const raw = await body(request);
    if (request.url === prefix + 'session') {
      if (!raw || typeof raw !== 'object' || Object.keys(raw).length) throw new Refused('Session request must be empty');
      const session: LocalFeedbackSession = {protocol: 'local-feedback/v2', instanceId, roots: roots.filter(root => allowed(root, caller)).map(root => ({...root.view})), ...(options.inspection ? {inspection: {clientPath: '/client' as const}} : {})}; send(response, session); return;
    }
    if (request.url !== prefix + 'rpc' || !validateLocalFeedbackRequest(raw)) throw new Refused('Invalid local-file request');
    const input = raw as LocalFeedbackRequest;
    if (input.instanceId !== instanceId || !input.callId || input.callId.length > 200) throw new Refused('Original local host instance changed; reconnect explicitly');
    let result: unknown;
    if (input.method === 'runtimeSessions') {if (options.inspection && !options.inspection.listSessions) throw new Refused('Local Runtime session discovery is unavailable'); result = options.inspection?.listSessions?.() ?? [];}
    else if (input.method === 'directories' || input.method === 'bind') {
      const root = rootFor(input.input.rootId, caller), directory = input.input.directory;
      const absolute = await checkedPath(root.view.workspace, directory);
      if (!(await lstat(absolute)).isDirectory()) throw new Refused('Select an existing local directory');
      if (input.method === 'directories') {
        const entries = (await readdir(absolute, {withFileTypes: true})).filter(item => item.isDirectory() && !item.isSymbolicLink() && !item.name.startsWith('.') && item.name !== 'node_modules').map(item => posix.join(directory, item.name)).sort();
        result = {directory, entries: entries.slice(0, 200), truncated: entries.length > 200};
      } else {
        if (grants.size >= 1024) throw new Refused('Binding capacity reached');
        const document = input.input.document;
        if (document) {const url = new URL(document.url); if (!document.documentId || document.documentId.length > 256 || !['http:', 'https:'].includes(url.protocol) || !extensions.has(caller) && caller !== origin() && url.origin !== caller) throw new Refused('Document identity differs from the admitted page');}
        const value: LocalFeedbackBinding = {...input.input, bindingId: randomUUID(), instanceId, writable: root.view.writable && input.input.access!=='read'};
        const grant: Grant = {value, root, origin: caller, token:rootToken(root), revoked: false}; await check(grant); grants.set(value.bindingId, grant); result = value;
      }
    } else {
      const grant = grants.get(input.bindingId);
      if (!grant || grant.origin !== caller || input.documentId !== grant.value.document?.documentId) throw new Refused('Original directory and Document binding are required');
      if (input.method === 'revoke') {grant.revoked = true; result = {revoked: true};}
      else {
        await check(grant);
        const domain = localFeedbackDomainServices({feedback: grant.root.feedback, scope: grant.value, check: write => check(grant, write), address: value => address(grant.root, value), attempt: (method, value, run) => attempt(grant, method, value, run)});
        const conversations = new LocalConversations({feedback: grant.root.feedback, scope: grant.value, check: write => check(grant, write), address: value => address(grant.root, value), attempt: (method, value, run) => attempt(grant, method, value, run)});
        if (input.method === 'submitConversations') result = await conversations.submit(input.input);
        else if (input.method === 'lookupSubmission') result = await conversations.lookup(input.input);
        else if (input.method === 'readConversation') result = await conversations.read(input.input);
        else if (input.method === 'listConversations') result = await conversations.list(input.input);
        else if (input.method === 'createReview') result = await domain.createReview(input.input);
        else if (input.method === 'setReviewMembers') result = await domain.setReviewMembers(input.input);
        else if (input.method === 'reviewMembers') {limit(input.input.limit); result = await domain.reviewMembers(input.input);}
        else if (input.method === 'previewShare') result = await domain.previewShare(input.input);
        else if (input.method === 'submitShare') result = await domain.submitShare(input.input);
        else if (input.method === 'readShare') result = await domain.readShare(input.input);
        else if (input.method === 'readShareAsset') result = await domain.readShareAsset(input.input);
        else if (input.method === 'observeDecision') result = await domain.observeDecision(input.input);
        else if (input.method === 'readHandling') result = await domain.readHandling(input.input);
        else if (input.method === 'compareDecision') result = await domain.compareDecision(input.input);
        else if (input.method === 'reportHandling') result = await domain.reportHandling(input.input);
        else if (input.method === 'decideHandling') result = await domain.decideHandling(input.input);
        else if (input.method === 'importResource') result = await importResource(grant, input.input);
        else if (input.method === 'attachResource' || input.method === 'detachResource') result = await association(grant, input.method, input.input);
        else if (input.method === 'createAnnotation') result = await createAnnotation(grant, input.input);
        else if (input.method === 'save' || input.method === 'submitFeedback') result = await save(grant, input.input);
        else if (input.method === 'reply' || input.method === 'setStatus') result = await mutation(grant, input.method, input.input);
        else if (input.method === 'list') {
          limit(input.input.limit); result = await grant.root.feedback.listDirectory({directory: grant.value.directory, schema: 'feedback-annotation', recursive: input.input.scope === 'subtree', ...(input.input.limit === undefined ? {} : {limit: input.input.limit}), ...(input.input.scope === 'subtree' && input.input.refresh ? {refresh: input.input.refresh} : {})});
        } else if (input.method === 'target') {
          if (!safeRelative(input.input.file)) throw new Refused('Target is outside the root'); limit(input.input.limit);
          result = await grant.root.feedback.service.queries.summaries({kind: 'annotations', match: input.input.includeAncestors ? 'context' : 'file', file: input.input.file}, {...(input.input.limit === undefined ? {} : {limit: input.input.limit}), ...(input.input.refresh ? {refresh: input.input.refresh} : {})});
        } else if (input.method === 'read') result = await exactRead(grant, input.input.address);
        else if (input.method === 'discussion' || input.method === 'responses') {address(grant.root, input.input.address); limit(input.input.limit); result = await grant.root.feedback.service.queries[input.method](input.input.address, {...(input.input.limit === undefined ? {} : {limit: input.input.limit}), ...(input.input.refresh ? {refresh: input.input.refresh} : {})});}
        else if (input.method === 'resources') result = await resourceLinks(grant, input.input.address);
        else if (input.method === 'readResource') {
          address(grant.root, input.input.address); address(grant.root, input.input.resource);
          const description = await grant.root.feedback.describeResource(input.input.resource);
          if (description.ok && description.value.location.kind === 'file') address(grant.root, description.value.location.file);
          const read = await readResourceWire(grant.root.feedback, input.input.address, input.input.resource);
          if (read.ok) {
            if (read.value.state === 'bytes' && 'file' in read.value) address(grant.root, read.value.file);
            const links = await resourceLinks(grant, input.input.address);
            if (!links.ok || !links.value.items.some(item => item.address === input.input.resource && item.resource)) throw new Refused('Original Resource relationship was withdrawn');
          }
          result = read;
        }
        else if (input.method === 'materials') {
          const found = await exactRead(grant, input.input.address);
          const record = 'error' in found ? undefined : found.items.find(item => item.state === 'valid');
          const page = record?.state === 'valid' ? await projectSavedPage(grant.root.feedback, record.record, target => exactRead(grant, target)) : null;
          result = page;
        }
        if (!['submitConversations', 'save', 'submitFeedback', 'createAnnotation', 'reply', 'setStatus', 'importResource', 'attachResource', 'detachResource', 'createReview', 'setReviewMembers', 'submitShare', 'reportHandling', 'decideHandling'].includes(input.method)) await check(grant);
      }
    }
    const answer = {protocol: 'local-feedback/v2', callId: input.callId, method: input.method, result} as LocalFeedbackResponse;
    if (!validateLocalFeedbackResponse(answer)) throw new Error('Provider returned invalid local-file result');
    send(response, answer);
  }
  function stopAdmission() {stopped = true; for (const grant of grants.values()) grant.revoked = true;}
  async function whenDrained() {await Promise.allSettled([...running]); await Promise.allSettled(roots.map(root => root.lane));}
  return {routes: [{path: prefix, match: 'prefix'}], allowsOrigin: value => roots.some(root => allowed(root, value)), stopAdmission, whenDrained,
    async contextResources(input) {
      const workspace = await realpath(input.rootDirectory);
      const root = roots.find(item => item.view.workspace === workspace);
      if (stopped || !root || !root.view.writable || input.directory === '.' || !safeRelative(input.directory)) throw new Refused('Configure a writable original root and dedicated context directory');
      await checkedPath(workspace, input.directory);
      const base = posix.dirname(root.feedback.paths.place({directory: input.directory, name: 'context', format: 'yaml'}));
      if (!within(base, input.directory)) throw new Refused('Context storage placement must remain within its dedicated directory');
      const scan = root.feedback.readingScope;
      if (!scan.include.some(dir => within(base, dir)) || scan.exclude.some(dir => within(base, dir) || within(dir, base))) throw new Refused('Context directory must be completely in the original root scan');
      const token = rootToken(root);
      async function selected(value: string) {
        if (!token || rootToken(root!) !== token) throw new Refused('Original context root was withdrawn');
        address(root!, value);
        const file = currentRecordLocation(value).file;
        if (!within(file, input.directory)) throw new Refused('Resource is outside the context directory');
        await checkedPath(workspace, file);
      }
      return {
        importResource(value) {
          const original = {...value, bytes: new Uint8Array(value.bytes)};
          const result = root.lane.then(async () => {
            if (original.directory !== input.directory || !token || rootToken(root) !== token) throw new Refused('Original context directory was withdrawn');
            await checkedPath(workspace, input.directory);
            return root.feedback.importResource(original);
          });
          root.lane = result.catch(() => undefined); return result;
        },
        async readResource(value, options) {
          await selected(value);
          const description = await root.feedback.describeResource(value);
          if (!description.ok) return description;
          if (description.value.location.kind !== 'file') throw new Refused('Context requires local original bytes');
          await selected(description.value.location.file);
          const result = await root.feedback.readResource(value, options);
          await selected(value); return result;
        },
      };
    },
    async locateCurrent(input) {
      if (stopped || !origin() || !isAbsolute(input.workspace) || !isFeedbackAddress(input.address)) return undefined;
      const source = currentRecordLocation(input.address);
      if (!safeRelative(source.file) || await realpath(input.workspace).catch(() => undefined) !== input.workspace) return undefined;
      const absolute = resolve(input.workspace, source.file);
      for (const root of roots) {
        if (!allowed(root, input.origin)) continue;
        const file = relative(root.view.workspace, absolute), mapped = file + (input.address.includes('#') ? input.address.slice(input.address.indexOf('#')) : '');
        try {
          address(root, mapped); await checkedPath(root.view.workspace, file);
          const directory = root.feedback.handoff(mapped).directory;
          await checkedPath(root.view.workspace, directory);
          if (stopped || !origin() || !allowed(root, input.origin)) return undefined;
          return {origin: origin()!, instanceId, rootId: root.view.rootId, workspace: root.view.workspace, directory, address: mapped};
        } catch { /* This root does not admit the original carrier; try another configured root. */ }
      }
      return undefined;
    },
    dispose() {stopAdmission(); return disposed ??= (async () => {
      await whenDrained();
      const closed = await Promise.allSettled(roots.map(root => root.feedback.close()));
      attempts.clear(); grants.clear();
      const failures = closed.flatMap(result => result.status === 'rejected' ? [result.reason] : []);
      if (failures.length) throw new AggregateError(failures, 'Local Feedback owners could not close');
    })();},
    async handle(request, response) {
      if (!request.url?.startsWith(prefix)) return false;
      const pending = dispatch(request, response).catch(error => {request.resume(); if (error instanceof Refused) {response.statusCode = 403; send(response, {protocol: 'local-feedback/v2', admitted: false, message: error.message});} else {response.statusCode = 503; send(response, {message: 'Original operation reply unavailable; inspect current files before any new intent'});}});
      running.add(pending); try {await pending;} finally {running.delete(pending);} return true;
    },
  };
}
function limit(value?: number) {if (value !== undefined && (!Number.isSafeInteger(value) || value < 1 || value > 500)) throw new Refused('limit must be 1..500');}
async function body(request: IncomingMessage): Promise<unknown> {
  if (!request.headers['content-type']?.startsWith('application/json')) throw new Refused('JSON required');
  const chunks: Buffer[] = []; let length = 0;
  for await (const chunk of request) {length += Buffer.byteLength(chunk); if (length > 20 * 1024 * 1024) throw new Refused('Request exceeds 20 MiB'); chunks.push(Buffer.from(chunk));}
  try {return JSON.parse(Buffer.concat(chunks).toString('utf8'));} catch {throw new Refused('Invalid JSON');}
}
function send(response: ServerResponse, value: unknown) {
  if (response.headersSent || response.destroyed) return;
  const encoded = JSON.stringify(value); if (Buffer.byteLength(encoded) > 20 * 1024 * 1024) throw new Error('Response exceeds 20 MiB');
  response.setHeader('content-type', 'application/json'); response.setHeader('cache-control', 'no-store'); response.end(encoded);
}
