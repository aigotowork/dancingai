/** Shared React surface lifetime for the current presentation. */
export interface ReactSurfaceHandle {
  readonly element: HTMLElement;
  readonly portalTarget: HTMLElement;
  dispose(): void;
}
export interface ReactSurfaceOptions {
  readonly document?: Document;
  readonly restoreFocus?: HTMLElement | null;
}
