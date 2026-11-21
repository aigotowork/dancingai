import type {
  ContextCapture,
  ContextClient,
  ContextReadResult,
  ContextSnapshot,
  ContextVisual,
} from '../../src/context/index.js';

type Assert<T extends true> = T;
type IsEqual<A, B> = (<T>() => T extends A ? 1 : 2) extends
  (<T>() => T extends B ? 1 : 2) ? true : false;

export type CaptureBorrowsVisuals = Assert<
  IsEqual<NonNullable<ContextCapture['visual']>, readonly ContextVisual[]>
>;
export type CallerBorrowsVisuals = Assert<
  IsEqual<
    NonNullable<Parameters<ContextClient['importCapture']>[0]['capture']['visual']>,
    readonly ContextVisual[]
  >
>;
export type RetainedVisualLaneIsReadonly = Assert<
  IsEqual<Extract<ContextReadResult, {state: 'available'; lane: 'visual'}>['value'], readonly ContextVisual[]>
>;
export type OriginalBytesAreReadonly = Assert<
  IsEqual<Pick<ContextVisual, 'base64'>, {readonly base64: string}>
>;

/** A provider can return its original readonly images without taking mutable ownership. */
export function capturedVisuals(snapshot: ContextSnapshot, visual: readonly ContextVisual[]): ContextCapture {
  return {snapshot, visual};
}
