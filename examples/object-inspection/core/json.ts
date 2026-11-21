/** @aiPurpose Freeze bounded JSON values without invoking application getters or toJSON methods. */
import {InspectionError, type Json} from './contracts.js';
export function freezeJson<T>(input: T): T {
  let count = 0, characters = 0;
  const ancestors = new Set<object>();
  function clone(value: unknown, depth: number): Json {
    if (++count > 10000 || depth > 24) throw new InspectionError('LIMIT', '观察数据超过节点或深度预算。');
    if (value === null || typeof value === 'boolean') return value;
    if (typeof value === 'string') {characters += value.length; if (characters > 6_000_000) throw new InspectionError('LIMIT','观察数据超过字节预算。'); return value;}
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value !== 'object' || !value || ancestors.has(value)) throw new InspectionError('INVALID','adapter必须显式提供无循环的JSON数据。');
    if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) throw new InspectionError('INVALID','不接受原引擎实例。');
    if (Array.isArray(value) && value.length > 10000) throw new InspectionError('LIMIT','数组超过节点预算。');
    ancestors.add(value);
    try {
      const descriptors = Object.getOwnPropertyDescriptors(value), output: Record<string, Json> = Object.create(null);
      for (const [key, descriptor] of Object.entries(descriptors)) {
        if (Array.isArray(value) && key === 'length') continue;
        if (!descriptor.enumerable) continue;
        if (!('value' in descriptor)) throw new InspectionError('INVALID','观察数据不能包含访问器。');
        output[key] = clone(descriptor.value, depth+1);
      }
      return Object.freeze(Array.isArray(value) ? Array.from({length: value.length}, (_, index) => output[String(index)] ?? null) : output);
    } finally {ancestors.delete(value);}
  }
  return clone(input, 0) as T;
}
