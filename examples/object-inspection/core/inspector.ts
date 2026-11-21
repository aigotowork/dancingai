/** @aiPurpose Coordinate framework-independent objects, capabilities and revocable provider lifetimes. */
import {InspectionError, type ImageObservation, type Json, type Lease, type ObjectRef, type Observation, type Provider} from './contracts.js';
import {ReturnedObject} from './returns.js';
import {freezeJson} from './json.js';
let nextScope = 0;
interface Entry {provider: Provider; generation: number; highlights: Set<Lease>;}
/** @aiPurpose Inspect explicit providers through scoped object references. @aiUsage An isolated experimental instance; no Page globals, transport or application ownership. */
export function createInspector() {
  const scope = `objects-${Date.now()}-${++nextScope}`, entries = new Map<string, Entry>(); let generation = 0;
  function source(id: string) {const entry = entries.get(id); if (!entry || !entry.provider.isCurrent()) throw new InspectionError('STALE','原来源已结束。'); return entry;}
  function ref(entry: Entry, id: string): ObjectRef {return Object.freeze({scope, source: entry.provider.id, generation: entry.generation, id});}
  function resolve(value: ObjectRef) {
    if (value.scope !== scope) throw new InspectionError('STALE','对象来自其他检查范围。');
    const entry = source(value.source);
    if (entry.generation !== value.generation) throw new InspectionError('STALE','原来源代次已结束。');
    const subject = entry.provider.read(value.id);
    if (!subject) throw new InspectionError('NOT_FOUND','原对象已删除。');
    return {entry, subject};
  }
  function relationTarget(address: {source: string; id: string}) {
    const entry = entries.get(address.source);
    return entry?.provider.isCurrent() && entry.provider.read(address.id) ? ref(entry, address.id) : null;
  }
  function read(value: ObjectRef): Observation {
    const {subject} = resolve(value), capabilities = subject.capabilities ?? {};
    if (subject.relations.length > 200) throw new InspectionError('LIMIT','对象关系超过200条，请在adapter中按需分组。');
    const names = (['bounds','highlight','capture','captureScene','exportObject','operations'] as const).filter(key => key === 'operations' ? !!capabilities.operations?.length : !!capabilities[key]);
    return freezeJson({...(subject.description?{description:subject.description}:{}),ref: value,label: subject.label,type: subject.type,revision: subject.revision,capturedAt: new Date().toISOString(),data: subject.data,
      relations: subject.relations.map(item=>({type:item.type,address:item.target,target:relationTarget(item.target)})),capabilities: names,
      operations: (capabilities.operations ?? []).map(({id,label,effect,inputSchema,description,outputSchema})=>({id,label,effect,inputSchema,...(description?{description}:{}),...(outputSchema?{outputSchema}:{})})),gaps:subject.gaps});
  }
  return {
    register(provider: Provider) {
      if (entries.has(provider.id)) throw new InspectionError('CONFLICT','同名来源已注册。');
      const entry: Entry = {provider,generation:++generation,highlights:new Set()}; entries.set(provider.id,entry);
      return {sourceId: provider.id, dispose() {if (entries.get(provider.id) !== entry) return; entries.delete(provider.id); for (const lease of entry.highlights) lease.dispose(); entry.highlights.clear();}};
    },
    sources() {return [...entries.values()].filter(entry=>entry.provider.isCurrent()).map(({provider,generation})=>({id:provider.id,label:provider.label,generation,hitTest:!!provider.hitTest}));},
    query(sourceId: string, limit = 100) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new InspectionError('LIMIT','查询数量必须是1至200。');
      const entry = source(sourceId), result = entry.provider.list(limit);
      return freezeJson({items:result.items.slice(0,limit).map(item=>({...item,ref:ref(entry,item.id)})),truncated:result.truncated || result.items.length > limit});
    },
    read,
    getObject(value:ObjectRef){const {entry}=resolve(value);const object=entry.provider.getObject?.(value.id);if(!object)throw new InspectionError('UNAVAILABLE','该来源未提供原生对象访问。');return object;},
    describe(value:ObjectRef){const observation=read(value);return freezeJson({ref:observation.ref,label:observation.label,type:observation.type,description:observation.description??'',revision:observation.revision,capabilities:observation.capabilities,methods:observation.operations});},
    reference(sourceId:string,id:string){const value=ref(source(sourceId),id);resolve(value);return value;},
    hitTest(sourceId: string, point: {x:number;y:number}) {
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) throw new InspectionError('INVALID','坐标必须有限。');
      const entry = source(sourceId); if (!entry.provider.hitTest) throw new InspectionError('UNAVAILABLE','该来源没有画面命中能力。');
      const id = entry.provider.hitTest(point); if (!id) return null; const result = ref(entry,id); resolve(result); return result;
    },
    bounds(value: ObjectRef) {const {subject} = resolve(value); if (!subject.capabilities?.bounds) throw new InspectionError('UNAVAILABLE','该对象没有几何范围。'); return subject.capabilities.bounds();},
    highlight(value: ObjectRef): Lease {
      const {entry,subject} = resolve(value); if (!subject.capabilities?.highlight) throw new InspectionError('UNAVAILABLE','该对象没有高亮能力。');
      const native = subject.capabilities.highlight(); let active = true;
      const lease = {dispose() {if (!active) return; active=false; entry.highlights.delete(lease); native.dispose();}}; entry.highlights.add(lease); return lease;
    },
    async capture(value: ObjectRef, scope: 'object' | 'scene' = 'object'): Promise<Readonly<{ref:ObjectRef;image:ImageObservation}>> {
      const {subject} = resolve(value), capture = scope === 'scene' ? subject.capabilities?.captureScene : subject.capabilities?.capture;
      if (!capture) throw new InspectionError('UNAVAILABLE','该对象没有所请求范围的截图能力。');
      const image = await capture(); resolve(value);
      if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(image.dataUrl)) throw new InspectionError('INVALID','adapter未返回支持的实际图片。');
      return freezeJson({ref:value,image});
    },
    async exportObject(value: ObjectRef): Promise<Readonly<{ref:ObjectRef;image:ImageObservation}>> {
      const {subject}=resolve(value);
      if(!subject.capabilities?.exportObject)throw new InspectionError('UNAVAILABLE','该对象没有独立导出能力。');
      const image=await subject.capabilities.exportObject();resolve(value);
      if(image.purpose!=='object-export'||image.scope!=='object'||!/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(image.dataUrl))throw new InspectionError('INVALID','独立导出必须返回明确归属的PNG。');
      return freezeJson({ref:value,image});
    },
    async invoke(value: ObjectRef, operationId: string, input: Json, expectedRevision: string): Promise<Json> {
      const {subject} = resolve(value), operation = subject.capabilities?.operations?.find(item=>item.id === operationId);
      if (!operation) throw new InspectionError('UNAVAILABLE','该对象没有此方法。');
      if (subject.revision !== expectedRevision) throw new InspectionError('CONFLICT','对象已变化，请重新读取。');
      const frozenInput = freezeJson(input);
      let result: Json | ReturnedObject;
      try {result = await operation.execute(frozenInput,expectedRevision);} catch(error) {
        if (operation.effect === 'write' && !(error instanceof InspectionError)) throw new InspectionError('OUTCOME_UNKNOWN','写入执行异常，结果待核对；勿自动重试。');
        throw error;
      }
      try {resolve(value);} catch(error) {if (operation.effect === 'write') throw new InspectionError('OUTCOME_UNKNOWN','执行后对象或来源结束，不能确认写入结果；请核对业务状态，勿自动重试。'); throw error;}
      if(result instanceof ReturnedObject){resolve(result.handle);return freezeJson({kind:'object',handle:result.handle}) as unknown as Json;}
      return freezeJson(result);
    },
  };
}
export type Inspector = ReturnType<typeof createInspector>;
