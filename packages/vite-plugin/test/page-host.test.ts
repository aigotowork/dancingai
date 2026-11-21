import { describe, expect, it } from "vitest";
import {
  createPageHostMountLines,
  createPageHostPreparationLines,
  validateReviewPageHostEntry,
} from "../src/page-host/generated-source.js";

/** Execute generated browser lifecycle against a controlled async module loader and Client lease. */
function start(search = "?dancingai=true") {
  const state = { opens: 0, closes: 0, loads: 0, accepts: 0 };
  let accept: ((module: { default: unknown }) => void) | undefined;
  let prune: (() => void) | undefined;
  let resolve: (module: { default: unknown }) => void = () => {};
  const pending = new Promise<{ default: unknown }>((done) => {
    resolve = done;
  });
  const source = [
    ...createPageHostPreparationLines(),
    ...createPageHostMountLines("/host.ts", undefined),
  ]
    .join("\n")
    .replaceAll("import.meta.hot", "hot")
    .replace('await import("/host.ts")', "await load()");
  const execute = new (Object.getPrototypeOf(async () => {}).constructor)(
    "globalThis",
    "hot",
    "load",
    "setPageHostPruneHandler",
    "isClientReviewPageHostActivation",
    "__dancingaiInstallation",
    "__dancingaiEntryDisposed",
    source,
  );
  const done: Promise<void> = execute(
    { location: { search } },
    {
      accept: (_entry: string, callback: typeof accept) => {
        state.accepts++;
        accept = callback;
      },
    },
    () => {
      state.loads++;
      return pending;
    },
    (callback: () => void) => {
      prune = callback;
      return () => {};
    },
    (value: string) => value === "?dancingai=true",
    {
      openReviewPageHost: () => {
        state.opens++;
        let closed = false;
        return {
          close: () => {
            if (!closed) state.closes++;
            closed = true;
          },
        };
      },
    },
    false,
  );
  return {
    state,
    done,
    resolve,
    replace: (value: unknown) => accept?.({ default: value }),
    prune: () => prune?.(),
  };
}

describe("optional Review page host", () => {
  it("rejects non-application module forms and accepts explicit local/package entries", () => {
    for (const value of [
      "./host.ts",
      ".",
      "../host.ts",
      "/../host.ts",
      "//host.ts",
      "https://host/a",
      "/host.ts?raw",
      "/host.ts#x",
      " host",
      "",
    ]) {
      expect(() => validateReviewPageHostEntry(value)).toThrow(
        /root-relative module or installed package/,
      );
    }
    for (const value of [
      undefined,
      "/src/host.ts",
      "@dancingai/inspection-page",
      "my-host/entry",
    ]) {
      expect(() => validateReviewPageHostEntry(value)).not.toThrow();
    }
  });

  it("fences a late initial import after HMR and preserves a valid lease on malformed replacement", async () => {
    const run = start();
    run.replace(() => undefined);
    expect(run.state.opens).toBe(1);
    run.resolve({ default: () => undefined });
    await run.done;
    expect(run.state.opens).toBe(1);
    expect(() => run.replace(undefined)).toThrow(/default export/);
    expect(run.state.closes).toBe(0);
    run.replace(() => undefined);
    expect(run.state).toMatchObject({ opens: 2, closes: 1, loads: 1 });
    run.prune();
    run.prune();
    expect(run.state.closes).toBe(2);
  });

  it("does not mount an import completed after host prune", async () => {
    const run = start();
    run.prune();
    run.resolve({ default: () => undefined });
    await run.done;
    expect(run.state.opens).toBe(0);
  });

  it("never evaluates or accepts host HMR on an inert query", async () => {
    const run = start("?dancingai=false");
    await run.done;
    expect(run.state).toEqual({ opens: 0, closes: 0, loads: 0, accepts: 0 });
  });
});
