/** @aiPurpose Keep adapter behavior private while portable Canvas values derive from native schemas. */
import type {CanvasNodeValue, CanvasDetailValue, CanvasLibrary} from '@dancingai/inspection-contracts/context';

export type CanvasJson = CanvasDetailValue['properties'];
export type CanvasNode = Readonly<CanvasNodeValue>;
export type CanvasDetail = Readonly<Omit<CanvasDetailValue, 'gaps'> & {gaps: readonly string[]}>;
/** Borrow an existing scene. Never dispose/mutate business objects. */
export interface CanvasInspectionAdapter {
  readonly kind: CanvasLibrary;
  readonly element: HTMLElement;
  isCurrent(): boolean;
  inventory(): {nodes: readonly CanvasNode[]; truncated: boolean};
  read(id: string): CanvasDetail | undefined;
  /** Borrow the original library object; no copy, serialization or ownership transfer. */
  getObject?(id: string): object | undefined;
  hitTest(point: {x: number; y: number}): string | undefined;
  /** Whole-scene evidence; selected object is identified by snapshot and bounds. */
  screenshot(): string | Promise<string>;
  /** Render only this object's subtree on transparent pixels when the engine supports it. */
  exportObject?(id: string): string | Promise<string>;
}
export interface CanvasScene {
  readonly id: string;
  readonly label: string;
  readonly adapter: CanvasInspectionAdapter;
  isCurrent(): boolean;
}
