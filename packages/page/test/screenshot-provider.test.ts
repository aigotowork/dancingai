// @vitest-environment jsdom
import type { ScreenshotCaptureRequest } from "@dancingai/inspection/visual";
import html2canvas from "html2canvas-pro";
import { afterEach, expect, it, vi } from "vitest";
import capture, {captureDocumentScreenshot} from "../src/screenshot-provider.js";

vi.mock("html2canvas-pro", () => ({ default: vi.fn() }));
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

it.each(["Inter, sans-serif", "Times"])(
  "preserves the authored root font %s and empty textarea placeholders in the clone",
  async (fontFamily) => {
    vi.useFakeTimers();
    vi.stubGlobal("getComputedStyle", () => ({ fontFamily }));
    vi.stubGlobal("CSS", { supports: () => true });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(
      "data:image/png;base64,YQ==",
    );
    const original = document.createElement("textarea");
    original.placeholder = "Original hint";
    document.body.append(original);
    const iframe = document.createElement("iframe");
    document.body.append(iframe);
    const clone = iframe.contentDocument;
    if (!clone?.defaultView) throw new Error("Expected iframe Document");
    clone.body.innerHTML =
      '<textarea placeholder="An idea, a question"></textarea><textarea placeholder="Unused">Keep my words</textarea>';
    vi.spyOn(clone.defaultView, "getComputedStyle").mockReturnValue({
      color: "rgb(117, 117, 117)",
    } as CSSStyleDeclaration);
    vi.mocked(html2canvas).mockImplementation(async (_target, options) => {
      options?.onclone?.(clone, clone.documentElement);
      expect(clone.head.textContent?.includes("-webkit-body")).toBe(fontFamily === "Times");
      const controls = clone.querySelectorAll("textarea");
      expect(controls[0]?.value).toBe("An idea, a question");
      expect(controls[0]?.style.color).toBe("rgb(117, 117, 117)");
      expect(controls[1]?.value).toBe("Keep my words");
      return document.createElement("canvas");
    });
    const pending = capture(request(new AbortController().signal));
    await vi.advanceTimersByTimeAsync(351);
    expect(await pending).toMatchObject({ status: "captured" });
    expect(original.value).toBe("");
  },
);

function request(signal: AbortSignal): ScreenshotCaptureRequest {
  const rect = { x: 0, y: 0, width: innerWidth, height: innerHeight };
  return {
    signal,
    deadlineAt: Date.now() + 5000,
    anchor: {
      target: { type: "region", rect },
      rect,
      viewport: { width: innerWidth, height: innerHeight, deviceScaleFactor: 1 },
      visualRevision: 1,
      capturedAt: Date.now(),
    },
  };
}

it.each([false, true])("cleans the isolated renderer after capture (abort=%s)", async (aborted) => {
  vi.useFakeTimers();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,YQ==");
  const controller = new AbortController();
  let rendererSignal: AbortSignal | undefined;
  vi.mocked(html2canvas).mockImplementation(async (_target, options) => {
    const container = options?.iframeContainer as ShadowRoot;
    rendererSignal = options?.signal;
    expect(container.host.parentNode).toBe(document.body);
    expect(container.host.shadowRoot).toBeNull();
    expect(options?.ignoreElements?.(container.host)).toBe(true);
    container.append(document.createElement("iframe"));
    if (aborted) {
      return await new Promise((_resolve, reject) =>
        rendererSignal?.addEventListener("abort", () => reject(new Error("render aborted")), {
          once: true,
        }),
      );
    }
    return document.createElement("canvas");
  });
  const pending = capture(request(controller.signal));
  await vi.advanceTimersByTimeAsync(351);
  if (aborted) controller.abort();
  expect(await pending).toMatchObject({ status: aborted ? "error" : "captured" });
  expect(rendererSignal?.aborted).toBe(aborted);
  expect(document.querySelector("[data-dancingai-screenshot-sandbox]")).toBeNull();
});

it('keeps the inspected Composer and its shadow styles scoped in the rendered clone', async () => {
  vi.useFakeTimers();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({drawImage: vi.fn()} as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,YQ==');
  const subject = document.createElement('div'); subject.setAttribute('data-inspection-page-subject', '');
  subject.attachShadow({mode: 'open'}).innerHTML = '<div data-harness-context-composer><textarea placeholder="Actual subject hint"></textarea></div>';
  document.body.append(subject);
  const iframe = document.createElement('iframe'); document.body.append(iframe);
  const cloned = iframe.contentDocument!;
  cloned.body.innerHTML = '<div data-inspection-page-subject><style>h2 {margin:0}</style><div data-harness-context-composer><textarea placeholder="Actual subject hint"></textarea></div></div><h2>Page heading</h2>';
  vi.spyOn(cloned.defaultView!, 'getComputedStyle').mockReturnValue({color: 'rgb(117, 117, 117)'} as CSSStyleDeclaration);
  vi.mocked(html2canvas).mockImplementation(async (_target, options) => {
    const observer = document.createElement('div'); observer.setAttribute('data-dancingai-page-tools', '');
    expect(options?.ignoreElements?.(observer)).toBe(true);
    expect(options?.ignoreElements?.(subject.shadowRoot!.querySelector('[data-harness-context-composer]')!)).toBe(false);
    options?.onclone?.(cloned, cloned.documentElement);
    const host = cloned.querySelector('[data-inspection-page-subject]')!;
    expect(host.childNodes).toHaveLength(0);
    expect(host.shadowRoot?.querySelector('style')?.textContent).toBe('h2 {margin:0}');
    expect(host.shadowRoot?.querySelector('textarea')?.value).toBe('Actual subject hint');
    expect(cloned.querySelector('h2')?.textContent).toBe('Page heading');
    return document.createElement('canvas');
  });
  const pending = capture(request(new AbortController().signal));
  await vi.advanceTimersByTimeAsync(351);
  expect(await pending).toMatchObject({status: 'captured'});
  expect(subject.shadowRoot!.querySelector('textarea')!.value).toBe('');
});

it('reports an inaccessible subject instead of publishing a blank DOM fallback', async () => {
  vi.useFakeTimers();
  const subject = document.createElement('div'); subject.setAttribute('data-inspection-page-subject', '');
  subject.attachShadow({mode: 'closed'}).innerHTML = '<p>Real closed subject</p>';
  document.body.append(subject);
  const pending = capture(request(new AbortController().signal));
  await vi.advanceTimersByTimeAsync(351);
  expect(await pending).toEqual({status: 'unavailable', code: 'capture-unsupported'});
  expect(html2canvas).not.toHaveBeenCalled();
});

it('captures an explicitly ordinary DOM subject without requiring a shadow root', async () => {
  vi.useFakeTimers();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({drawImage: vi.fn()} as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,YQ==');
  const subject = document.createElement('div');
  subject.setAttribute('data-inspection-page-subject', '');
  subject.setAttribute('data-dai-dom-surface', 'ordinary-subject');
  subject.innerHTML = '<p>Actual ordinary subject</p>';
  document.body.append(subject);
  vi.mocked(html2canvas).mockImplementation(async (target, options) => {
    expect(target).toBe(document.documentElement);
    expect(options?.ignoreElements?.(subject)).toBe(false);
    expect(subject.shadowRoot).toBeNull();
    return document.createElement('canvas');
  });
  const pending = capture(request(new AbortController().signal));
  await vi.advanceTimersByTimeAsync(351);
  expect(await pending).toMatchObject({status: 'captured', artifact: {base64: 'YQ=='}});
  expect(html2canvas).toHaveBeenCalledOnce();
});

// A long selected component must include its offscreen end at the original layout width.
// Region capture remains bounded to the visible viewport; cancellation uses the same cleanup path.
it.each([0, 450])('renders complete component bounds at page scroll %s without scrolling the live page', async (pageY) => {
  vi.useFakeTimers();
  vi.stubGlobal('scrollY', pageY);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({drawImage: vi.fn()} as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,YQ==');
  const rect = {x: 100, y: 320 - pageY, width: 600, height: 1800};
  vi.mocked(html2canvas).mockImplementation(async (_target, options) => {
    expect(options).toMatchObject({x: 100, y: 320, width: 600, height: 1800, windowWidth: innerWidth, windowHeight: innerHeight, scrollY: pageY});
    return document.createElement('canvas');
  });
  const input = request(new AbortController().signal);
  const result = await capture({...input, anchor: {...input.anchor, target: {type: 'component', componentId: 'reader'}, rect,
    sampling: {kind: 'component-full', componentRect: rect, rect, viewport: input.anchor.viewport}}});
  expect(result).toMatchObject({status: 'captured', artifact: {width: 600, height: 1800}});
  expect(scrollY).toBe(pageY);
  expect(document.querySelector('[data-dancingai-screenshot-sandbox]')).toBeNull();
});

it("captures an admitted iframe Document in its own viewport even when the module runs in its parent", async () => {
  vi.useFakeTimers();
  const frame = document.createElement('iframe'); document.body.append(frame);
  const child = frame.contentDocument!, view = child.defaultView!;
  Object.defineProperty(view, 'innerWidth', {configurable: true, value: 320});
  Object.defineProperty(view, 'innerHeight', {configurable: true, value: 240});
  Object.defineProperty(child, 'visibilityState', {configurable: true, value: 'visible'});
  vi.spyOn(view.HTMLCanvasElement.prototype, 'getContext').mockReturnValue({drawImage: vi.fn()} as unknown as CanvasRenderingContext2D);
  vi.spyOn(view.HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,YQ==');
  vi.mocked(html2canvas).mockResolvedValue(child.createElement('canvas'));
  const original = request(new AbortController().signal), rect = {x: 0, y: 0, width: 320, height: 240};
  const pending = captureDocumentScreenshot(child, {...original, anchor: {...original.anchor, rect, viewport: {...original.anchor.viewport, width: 320, height: 240}}});
  await vi.advanceTimersByTimeAsync(351);
  expect(await pending).toMatchObject({status: 'captured', artifact: {width: 320, height: 240}});
  expect(html2canvas).toHaveBeenCalledWith(child.documentElement, expect.objectContaining({windowWidth: 320, windowHeight: 240}));
});
