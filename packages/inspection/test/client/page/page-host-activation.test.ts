/** @aiPurpose Verify persisted opt-in, explicit disabling, storage failure and SSR-safe activation. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { isClientReviewPageHostActivation } from "../../../src/client/page/page-host-lifecycle.js";

const key = "dancingai.pageTools.enabled";
afterEach(() => vi.unstubAllGlobals());

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: vi.fn((name: string) => values.get(name) ?? null),
    setItem: vi.fn((name: string, value: string) => {
      values.set(name, value);
    }),
  };
}

describe("page-tool activation preference", () => {
  it("persists opt-in across query removal and other routes, then persists explicit off", () => {
    const storage = memoryStorage();
    expect(isClientReviewPageHostActivation("", storage)).toBe(false);
    expect(isClientReviewPageHostActivation("?filter=open&dancingai=true&page=2", storage)).toBe(
      true,
    );
    expect(storage.getItem(key)).toBe("true");
    expect(isClientReviewPageHostActivation("", storage)).toBe(true);
    expect(isClientReviewPageHostActivation("?tab=settings", storage)).toBe(true);
    expect(isClientReviewPageHostActivation("?tab=settings&dancingai=false", storage)).toBe(false);
    expect(storage.getItem(key)).toBe("false");
    expect(isClientReviewPageHostActivation("", storage)).toBe(false);
    expect(isClientReviewPageHostActivation("?dancingai=%74rue", storage)).toBe(true);
  });

  it.each(["?dancingai=true&dancingai=false", "?dancingai=false&dancingai=true"])(
    "gives explicit off precedence for %s",
    (search) => {
      const storage = memoryStorage();
      storage.setItem(key, "true");
      expect(isClientReviewPageHostActivation(search, storage)).toBe(false);
      expect(isClientReviewPageHostActivation("", storage)).toBe(false);
    },
  );

  it("leaves the preference alone for invalid, old and unrelated query values", () => {
    const storage = memoryStorage();
    for (const search of [
      "?dai-p=review",
      "?dancingai=TRUE",
      "?dancingai=",
      "?dancingai=%E0%A4%A",
      "?other=true",
      "/?dancingai=true",
      "?dancingai=true#fragment",
    ]) {
      expect(isClientReviewPageHostActivation(search, storage)).toBe(false);
      storage.setItem(key, "true");
      expect(isClientReviewPageHostActivation(search, storage)).toBe(true);
      storage.setItem(key, "false");
    }
    storage.setItem(key, "1");
    expect(isClientReviewPageHostActivation("", storage)).toBe(false);
  });

  it("honors explicit off over old enabled storage even when writes fail", () => {
    const storage = {
      getItem: () => "true",
      setItem: () => {
        throw new Error("quota");
      },
    };
    expect(isClientReviewPageHostActivation("?dancingai=false", storage)).toBe(false);
    expect(isClientReviewPageHostActivation("?dancingai=true", storage)).toBe(true);
  });

  it("contains denied storage getter/read failures without crashing the page", () => {
    const browser = {
      location: { search: "?dancingai=true" },
      get localStorage(): Storage {
        throw new Error("SecurityError");
      },
    };
    vi.stubGlobal("window", browser);
    expect(isClientReviewPageHostActivation()).toBe(true);
    browser.location.search = "?dancingai=false";
    expect(isClientReviewPageHostActivation()).toBe(false);
    browser.location.search = "";
    expect(isClientReviewPageHostActivation()).toBe(false);
    expect(
      isClientReviewPageHostActivation("", {
        getItem() {
          throw new Error("denied");
        },
        setItem() {},
      }),
    ).toBe(false);
  });

  it("reads browser defaults lazily and supports explicit persistence denial", () => {
    const storage = memoryStorage();
    const browser = { location: { search: "?dancingai=true" }, localStorage: storage };
    vi.stubGlobal("window", browser);
    expect(isClientReviewPageHostActivation()).toBe(true);
    browser.location.search = "";
    expect(isClientReviewPageHostActivation()).toBe(true);
    expect(isClientReviewPageHostActivation("", null)).toBe(false);
  });

  it("does not read browser-only globals during SSR", () => {
    vi.stubGlobal("window", undefined);
    const storageRead = vi.fn(() => {
      throw new Error("SSR storage access");
    });
    const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", { configurable: true, get: storageRead });
    try {
      expect(isClientReviewPageHostActivation()).toBe(false);
      expect(storageRead).not.toHaveBeenCalled();
    } finally {
      if (original) Object.defineProperty(globalThis, "localStorage", original);
      else Reflect.deleteProperty(globalThis, "localStorage");
    }
  });
});
