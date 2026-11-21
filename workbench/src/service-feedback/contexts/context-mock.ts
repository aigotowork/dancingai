/** @aiPurpose Supply a factory-scoped, runtime-validated native Context read Mock with deterministic reset and explicit missing/unavailable scenarios. */
import {feedbackServiceContract, type FeedbackContextListInput, type FeedbackContextReadInput} from '@dancingai/api/feedback';
import {createContextFixture, type ContextFixture} from './context-fixture';
import type {ContextClientPort, ContextSource} from './context-view.contract';

export type ContextMockScenario = 'default' | 'empty' | 'partial' | 'unavailable';
export type ContextMockCall =
  | {method: 'listContexts'; generation: number; input: FeedbackContextListInput}
  | {method: 'readContext'; generation: number; input: FeedbackContextReadInput};
export type ContextMock = ContextSource & {
  readonly fixture: ContextFixture;
  readonly calls: readonly ContextMockCall[];
  reset(scenario?: ContextMockScenario): void;
};

/** @aiPurpose Construct usable default supply through the exact two native methods. @aiUsage Create once per preview lifetime, pass {generation,client} to ContextBrowser, and rerender after reset. No external service, write operation, persistent data or production authentication is simulated. */
export function createContextMock(options: {scenario?: ContextMockScenario} = {}): ContextMock {
  let fixture = createContextFixture(), generation = 0, scenario = options.scenario ?? 'default';
  const calls: ContextMockCall[] = [];
  const list = feedbackServiceContract.listContexts, read = feedbackServiceContract.readContext;
  // Validate the whole default supply, including all six result branches, once per construction/reset.
  function validateFixture() {
    fixture.catalogue = list['~orpc'].outputSchema!.parse(fixture.catalogue);
    fixture.reads = fixture.reads.map(result => read['~orpc'].outputSchema!.parse(result));
  }
  function checkSignal(signal?: AbortSignal) {signal?.throwIfAborted();}
  const client: ContextClientPort = {
    async listContexts(input, options) {
      checkSignal(options?.signal);
      const parsed = list['~orpc'].inputSchema!.parse(input);
      calls.push({method: 'listContexts', generation, input: structuredClone(parsed)});
      if (parsed.spaceId !== fixture.spaceId) throw new Error('Context Mock: space is not admitted');
      let result = structuredClone(fixture.catalogue);
      if (scenario === 'empty') result = {items: [], complete: true, unavailable: 0};
      else if (scenario === 'partial') result = {items: result.items.slice(0, 4), complete: false, unavailable: 1};
      else if (scenario === 'unavailable') throw new Error('Context Mock: catalogue observation unavailable');
      if (parsed.limit !== undefined && result.items.length > parsed.limit) result = {...result, items: result.items.slice(0, parsed.limit), complete: false};
      return list['~orpc'].outputSchema!.parse(result);
    },
    async readContext(input, options) {
      checkSignal(options?.signal);
      const parsed = read['~orpc'].inputSchema!.parse(input), lane = parsed.lane ?? 'summary';
      calls.push({method: 'readContext', generation, input: structuredClone(parsed)});
      if (parsed.spaceId !== fixture.spaceId) throw new Error('Context Mock: space is not admitted');
      const found = scenario === 'empty' ? undefined : fixture.reads.find(result => result.resourceAddress === parsed.resourceAddress && result.lane === lane);
      const result = scenario === 'unavailable'
        ? {state: 'unavailable' as const, resourceAddress: parsed.resourceAddress, lane, message: '原材料暂不可读取；未以其他材料替代。'}
        : found ?? {state: 'not-found' as const, resourceAddress: parsed.resourceAddress, lane, message: '所选资源不存在；没有回退到目录第一项。'};
      return read['~orpc'].outputSchema!.parse(structuredClone(result));
    },
  };
  validateFixture();
  return {
    client,
    get generation() {return generation;},
    get fixture() {return structuredClone(fixture);},
    get calls() {return structuredClone(calls);},
    reset(next = 'default') {generation++; scenario = next; fixture = createContextFixture(); calls.length = 0; validateFixture();},
  };
}
