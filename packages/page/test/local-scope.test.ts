// @vitest-environment jsdom
/** Initial pageshow must not withdraw the first local scope or its locator. */
import { afterEach, expect, it, vi } from "vitest";
import { createPageHtmlScope } from "../src/context-workspace/html/scope.js";

const cleanups: Array<() => void> = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  vi.restoreAllMocks();
});

function pageshow(persisted: boolean) {
  const event = new Event("pageshow");
  Object.defineProperty(event, "persisted", { value: persisted });
  window.dispatchEvent(event);
}

it("keeps the initial scope through the first pageshow", () => {
  const changed = vi.fn(),
    scope = createPageHtmlScope(document, changed);
  cleanups.push(() => scope.dispose());
  pageshow(false);
  expect(changed).not.toHaveBeenCalled();
  pageshow(true);
  expect(changed).toHaveBeenCalledOnce();
});

it("revokes both tool and subject scopes on navigation and keeps observing after either closes", () => {
  const href = location.href, push = history.pushState;
  const tool = createPageHtmlScope(document, vi.fn()), subjectChanged = vi.fn();
  const subject = createPageHtmlScope(document, subjectChanged);
  cleanups.push(() => {tool.dispose(); subject.dispose(); history.replaceState(null, '', href);});
  const originalTool = tool.current(), originalSubject = subject.current();
  history.pushState(null, '', '#/source-builds');
  expect(originalTool.isCurrent()).toBe(false);
  expect(originalSubject.isCurrent()).toBe(false);
  expect(tool.current().isCurrent()).toBe(true);
  tool.dispose();
  const previousSubject = subject.current();
  history.replaceState(null, '', '#/feedback');
  expect(previousSubject.isCurrent()).toBe(false);
  expect(subjectChanged).toHaveBeenLastCalledWith(subject.current());
  expect(subject.current().isCurrent()).toBe(true);
  subject.dispose();
  expect(history.pushState).toBe(push);
});
