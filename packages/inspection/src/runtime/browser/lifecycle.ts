import type { DiagnosticReporter } from "./internal.js";

export type Cleanup = () => void;

export type LifecycleState = "idle" | "installing" | "installed" | "disposed";

/** Shared terminal lifecycle: failed installs roll back, successful disposal cannot restart. */
export class CollectorLifecycle {
  #state: LifecycleState = "idle";
  #cleanups: Cleanup[] = [];
  readonly #diagnostics: DiagnosticReporter;

  constructor(diagnostics: DiagnosticReporter) {
    this.#diagnostics = diagnostics;
  }

  get installed(): boolean {
    return this.#state === "installed";
  }

  get disposed(): boolean {
    return this.#state === "disposed";
  }

  install(acquire: (register: (cleanup: Cleanup) => void) => void): void {
    if (this.#state === "installed" || this.#state === "disposed") return;
    this.#state = "installing";
    const acquired: Cleanup[] = [];
    try {
      acquire((cleanup) => acquired.push(cleanup));
      this.#cleanups = acquired;
      this.#state = "installed";
    } catch (error) {
      this.#rollback(acquired);
      this.#state = "idle";
      throw error;
    }
  }

  dispose(): void {
    if (this.#state === "disposed") return;
    const cleanups = this.#cleanups;
    this.#cleanups = [];
    this.#state = "disposed";
    this.#rollback(cleanups);
  }

  #rollback(cleanups: Cleanup[]): void {
    for (const cleanup of cleanups.reverse()) {
      try {
        cleanup();
      } catch (error) {
        this.#diagnostics.report(error, "collector.cleanup");
      }
    }
  }
}
