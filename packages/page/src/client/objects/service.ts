/** @aiPurpose Route common object tasks through original native clients and Canvas adapters without copying domain policy. */
import {canvasDetailSchema, canvasNodeSchema} from '@dancingai/inspection-contracts/context';
import {readInspectionPage} from '@icomment/sources/browser/context';
import {captureCanvasResource, captureCanvasImage} from '../../canvas/capture.js';
import {readFrameContext} from '../../frames/context.js';
import {encodeBytes} from '../resources.js';
import type {PromptResourceInput} from '../../feedback-ui/context-composer/contracts.js';
import {promptResourceInputSchema} from '../../feedback-ui/context-composer/native-contract.js';
import {objectImageSchema} from './contract.js';
import type {ObjectClient, ObjectHandle, ObjectDescriptor, ObjectSourceRef} from './contract.js';
import {createObjectSources, sameSource, objectMethods, objectError, type ObjectPorts, type ResolvedSource} from './sources.js';

/** @aiPurpose Implement the native object contract. @aiUsage Host clients supply native validation, original state and lifecycle; no library object crosses this boundary. */
export function createObjectService(ports: ObjectPorts): ObjectClient {
  const sources = createObjectSources(ports);
  const handle = (source: ObjectSourceRef, id: string): ObjectHandle => ({...source, id});
  const target = (value: ObjectHandle) => ({kind: value.kind === 'html' ? 'html' as const : 'component' as const, id: value.id, scopeId: value.scopeId});
  const descriptor = (source: ObjectSourceRef, node: {id: string; label: string; type?: string; parentId?: string; box?: ObjectDescriptor['box']}): ObjectDescriptor => ({handle: handle(source, node.id), label: node.label, ...(node.type ? {type: node.type} : {}), ...(node.parentId ? {parent: handle(source, node.parentId)} : {}), ...(node.box ? {box: node.box} : {}), methods: objectMethods(source.kind)});
  async function resourceInventory() {
    const items = []; let offset: number | null = 0;
    do {const page = await ports.client().resources.list({offset, limit: 100}); items.push(...page.items); offset = page.nextOffset;} while (offset !== null && items.length < 1000);
    return {items, truncated: offset !== null};
  }
  async function nodes(source: ResolvedSource, selector?: string): Promise<{items: ObjectDescriptor[]; truncated: boolean; gaps: string[]}> {
    const api = ports.client(), ref = source.ref;
    if (selector && ref.kind !== 'html') objectError('UNSUPPORTED', 'CSS selectors apply only to HTML sources');
    switch (ref.kind) {
      case 'html': {
        const result = await api.html.query({selector: selector ?? '*', limit: 1000});
        return {items: result.items.map(item => {const element = ports.html().resolveElement(item.target.id), parent = element?.parentElement; return descriptor(ref, {id: item.target.id, label: item.text || item.tag, type: item.tag, ...(parent ? {parentId: ports.html().registerElement(parent)} : {})});}), truncated: result.truncated, gaps: ['HTML query inventory is bounded to 1000 matching elements.']};
      }
      case 'component': {
        const result = await api.runtime.rpc.get_component_exploration({sessionId: source.runtime!.session.id, params: {kind: 'inventory', technical: true}});
        if (result.kind !== 'inventory') objectError('NOT_FOUND', 'Native Runtime did not return its inventory');
        return {items: result.components.map(item => descriptor(ref, {id: item.id, label: item.displayName, type: 'React', parentId: item.parentId, box: result.boxes.find(box => box.componentId === item.id)?.box})), truncated: result.truncated, gaps: []};
      }
      case 'local-component': {
        const result = await api.runtime.local.list({});
        if (result.scopeId !== ref.scopeId) objectError('STALE_SCOPE', 'Local observer scope changed');
        return {items: result.snapshot.components.map(item => descriptor(ref, {...item, label: item.displayName, type: 'React (local)', box: result.snapshot.boxes.find(box => box.componentId === item.id)?.box})), truncated: false, gaps: result.snapshot.reason ? [result.snapshot.reason] : ['Local React cannot supply source identity or public operations.']};
      }
      case 'canvas-object': {
        const result = source.scene!.adapter.inventory(), values = canvasNodeSchema.array().max(2000).parse(result.nodes);
        return {items: values.map(item => descriptor(ref, item)), truncated: result.truncated, gaps: ['Viewport boxes are observations; native library hit testing determines hits.']};
      }
      case 'state-source': {
        const result = await api.runtime.rpc.get_state_sources({sessionId: source.runtime!.session.id, params: {}});
        if (result.generation !== source.generation) objectError('STALE_SCOPE', 'State context changed while reading sources');
        return {items: result.sources.map(item => descriptor(ref, {id: item.id, label: item.label ?? item.id, type: item.kind})), truncated: false, gaps: []};
      }
      case 'resource': {
        const result = await resourceInventory();
        return {items: result.items.map(item => descriptor(ref, {id: item.id, label: item.name, type: item.mediaType})), truncated: result.truncated, gaps: ['Frozen materials are listed without transferring their bytes.']};
      }
    }
  }
  async function assertHandle(value: ObjectHandle) {
    const source = await sources.resolve(value), api = ports.client();
    switch (value.kind) {
      case 'html': await api.html.readBox({target: target(value)}); break;
      case 'component': await api.runtime.rpc.get_component_summary({sessionId: source.runtime!.session.id, params: {componentId: value.id}}); break;
      case 'local-component': await api.runtime.local.read({scopeId: value.scopeId, id: value.id}); break;
      case 'canvas-object': if (!source.scene!.adapter.read(value.id)) objectError('NOT_FOUND', 'Original Canvas object was removed'); break;
      case 'state-source': {
        const listing = await api.runtime.rpc.get_state_sources({sessionId: source.runtime!.session.id, params: {}});
        if (listing.generation !== source.generation) objectError('STALE_SCOPE', 'State context changed');
        if (!listing.sources.some(item => item.id === value.id)) objectError('NOT_FOUND', 'Original state source was removed'); break;
      }
      case 'resource': await api.resources.stat({id: value.id}); break;
    }
    await sources.resolve(value); return source;
  }
  const service: ObjectClient = {
    listSources: () => sources.list(),
    async query({source: ref, parent, selector, text, offset = 0, limit = 50}) {
      const source = await sources.resolve(ref);
      if (parent) {if (!sameSource(parent, ref)) objectError('STALE_SCOPE', 'Parent belongs to another object source'); if (['state-source', 'resource'].includes(ref.kind)) objectError('UNSUPPORTED', 'This source has no parent-child relation'); await assertHandle(parent);}
      const result = await nodes(source, selector), query = text?.toLocaleLowerCase();
      const filtered = result.items.filter(item => (!parent || item.parent?.id === parent.id) && (!query || `${item.label} ${item.type ?? ''} ${item.handle.id}`.toLocaleLowerCase().includes(query)));
      const items = filtered.slice(offset, offset + limit), more = offset + limit < filtered.length;
      await sources.resolve(ref);
      return {items, nextOffset: more ? offset + limit : null, truncated: more || result.truncated, gaps: [...result.gaps, ...(result.truncated ? ['Native inventory is truncated; no continuation beyond its budget is implied.'] : [])]};
    },
    async describe({handle: value}) {
      const source = await assertHandle(value), result = await nodes(source);
      const item = result.items.find(item => item.handle.id === value.id);
      if (!item) objectError('NOT_FOUND', 'Original object is absent from the bounded inventory');
      await sources.resolve(value); return item;
    },
    async read({handle: value}) {
      const source = await assertHandle(value), api = ports.client(), observation = {handle: value, capturedAt: new Date().toISOString()};
      let result: Awaited<ReturnType<ObjectClient['read']>>;
      switch (value.kind) {
        case 'html': result = {...observation, kind: value.kind, value: await api.html.readTarget({target: target(value)})}; break;
        case 'component': {
          const input = {sessionId: source.runtime!.session.id};
          const [detail, state] = await Promise.all([api.runtime.rpc.get_component_exploration({...input, params: {kind: 'detail', componentId: value.id}}), api.runtime.rpc.get_component_state({...input, params: {componentId: value.id}})]);
          result = {...observation, kind: value.kind, value: {detail, state}}; break;
        }
        case 'local-component': result = {...observation, kind: value.kind, value: await api.runtime.local.read({scopeId: value.scopeId, id: value.id})}; break;
        case 'canvas-object': result = {...observation, kind: value.kind, value: canvasDetailSchema.parse(source.scene!.adapter.read(value.id))}; break;
        case 'state-source': result = {...observation, kind: value.kind, value: await api.runtime.rpc.get_global_state({sessionId: source.runtime!.session.id, params: {sourceId: value.id, generation: source.generation!}})}; break;
        case 'resource': result = {...observation, kind: value.kind, value: await api.resources.stat({id: value.id})}; break;
      }
      await assertHandle(value); return result;
    },
    async capture({handle: value, screenshot}) {
      const source = await assertHandle(value), api = ports.client();
      if (value.kind === 'resource') objectError('UNSUPPORTED', 'Resource is already frozen; use resources.read/readBytes');
      let resource: PromptResourceInput;
      if (value.kind === 'canvas-object') resource = await captureCanvasResource(source.scene!, value.id, {screenshot});
      else if (value.kind === 'local-component') resource = await api.runtime.local.capture({scopeId: value.scopeId, id: value.id});
      else {
        const snapshot = screenshot !== false && value.kind === 'html' ? await api.html.capture({target: target(value)}) : screenshot !== false && value.kind === 'component' ? await api.runtime.capture({target: target(value)}) : await service.read({handle: value});
        resource = {source: 'file', name: `${value.kind}-observation.json`, mediaType: 'application/json', base64: encodeBytes(new TextEncoder().encode(JSON.stringify(snapshot))), page: {...readInspectionPage(ports.document), frame: readFrameContext(ports.document)}, capturedAt: new Date().toISOString(), gaps: ['Bounded original observation; no cross-source atomic snapshot is implied.']};
      }
      const observation = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(resource.base64), byte => byte.charCodeAt(0))));
      const material = {...resource, base64: encodeBytes(new TextEncoder().encode(JSON.stringify({handle: value, capturedAt: resource.capturedAt, observation})))};
      await assertHandle(value); return promptResourceInputSchema.parse(material);
    },
    async captureImage({handle: value}) {
      const source = await assertHandle(value), api = ports.client();
      if (!['html', 'component', 'local-component', 'canvas-object'].includes(value.kind)) objectError('UNSUPPORTED', 'This object kind has no live image provider');
      let image: PromptResourceInput;
      try {
        if (value.kind === 'canvas-object') image = await captureCanvasImage(source.scene!, value.id);
        else if (value.kind === 'local-component') image = await ports.captureLocalImage(value.id);
        else {
          const capture = value.kind === 'html' ? await api.html.capture({target: target(value)}) : await api.runtime.capture({target: target(value)});
          const selected = capture.visual?.find(image => image.role === 'selected');
          if (!selected) objectError('UNAVAILABLE', 'Original capture did not provide selected-object pixels; no image was produced');
          const extension = selected.mediaType === 'image/jpeg' ? 'jpg' : selected.mediaType === 'image/webp' ? 'webp' : 'png';
          image = {source: 'file', name: `${value.kind}-${value.id}.${extension}`, mediaType: selected.mediaType, base64: selected.base64, page: capture.snapshot.page, capturedAt: selected.capturedAt};
        }
      } catch (error) {
        await assertHandle(value);
        objectError('UNAVAILABLE', error instanceof Error ? error.message : 'Original image acquisition failed');
      }
      await assertHandle(value);
      return objectImageSchema.parse(image);
    },
    async getAtPoint({source: ref, x, y}) {
      const source = await sources.resolve(ref), api = ports.client(); let id: string | undefined;
      if (ref.kind === 'html') id = (await api.html.getTargetAtPoint({x, y})).target?.id;
      else if (ref.kind === 'component') id = (await api.runtime.rpc.get_component_at_point({sessionId: source.runtime!.session.id, params: {x, y}})).componentId ?? undefined;
      else if (ref.kind === 'local-component') {const hit = await api.runtime.local.getAtPoint({x, y}); if (hit.scopeId !== ref.scopeId) objectError('STALE_SCOPE', 'Local observer changed during native hit testing'); id = hit.id ?? undefined;}
      else if (ref.kind === 'canvas-object') id = source.scene!.adapter.hitTest({x, y});
      else objectError('UNSUPPORTED', 'Selected source has no native point resolver');
      const result = id ? handle(ref, id) : null; if (result) await assertHandle(result); else await sources.resolve(ref);
      return {handle: result};
    },
    async getOperations({handle: value}) {
      const source = await assertHandle(value);
      if (value.kind !== 'component') return {handle: value, status: 'unsupported', reason: 'This object kind has no registered public-operation protocol'};
      const discovery = await ports.client().runtime.rpc.get_component_operations({sessionId: source.runtime!.session.id, params: {componentId: value.id}});
      await sources.resolve(value); return {handle: value, status: 'supported', discovery};
    },
    async invokeOperation({handle: value, operation}) {
      const source = await assertHandle(value);
      if (value.kind !== 'component') objectError('UNSUPPORTED', 'This object kind has no public-operation provider; arbitrary function invocation is unavailable');
      return ports.client().runtime.rpc.invoke_component_operation({sessionId: source.runtime!.session.id, params: {...operation, componentId: value.id}});
    },
  };
  return service;
}
