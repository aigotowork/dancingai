/** @aiPurpose Define the sole current-file owner's query policy and lifecycle. */
import type {ContextHint, ContextLimits, ContextSpec, MaintainedQueryContext, ReconcileResult} from '@icomment/xschema/contexts';
import type {CurrentFileFeedback, CurrentFileFeedbackInput} from './file-composition.js';
import type {CurrentQueryObservation} from '../../services/contracts.js';

/** @aiPurpose Configure the lazy xschema index independently of exact source reads. @aiUsage Required-facts, reference evidence and partition accounting are fixed by Feedback; no alternate full-source execution path is exposed. */
export type CurrentFileIndexOptions = {limits?: Partial<ContextLimits>; discovery?: ContextSpec['discovery']; sourceCache?: ContextSpec['sourceCache'];
  /** Feedback's request-triggered cadence, mapped to per-call indexed maintenance. Nonnegative safe integer; explicit undefined selects manual maintenance. */
  refresh?: {intervalMs: number};
  /** Reuse the workspace index by default; memory selects an isolated process lifetime. Registered providers own their semantic revisions. */
  index?: ContextSpec['index']};
/** @aiPurpose Own one current-file composition and its lazy query resources. @aiUsage Close in finally. Rebind to observe host configuration changes; replacing configuration revokes earlier facades. Direct reads do not wait for index work. */
export type CurrentFileFeedbackOwner = CurrentFileFeedback & {
  bind(input: CurrentFileFeedbackInput, observed?: (view: string, observation: CurrentQueryObservation, maintained: boolean) => void): Promise<CurrentFileFeedback>;
  invalidate(hint?: ContextHint): Promise<void>;
  reconcile(options?: Parameters<MaintainedQueryContext['reconcile']>[0]): Promise<ReconcileResult | {kind: 'unobserved'}>;
  readInputs(...args: Parameters<MaintainedQueryContext['readInputs']>): Promise<ReturnType<MaintainedQueryContext['readInputs']>>;
  exportInputs(...args: Parameters<MaintainedQueryContext['exportInputs']>): Promise<ReturnType<MaintainedQueryContext['exportInputs']>>;
  close(): Promise<void>;
  /** End pending reads; admitted writes retain their original completion and unknown-effect semantics. */
  terminateReads(): Promise<void>;
};
