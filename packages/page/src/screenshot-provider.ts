/** @aiPurpose Capture one requested development-page viewport/region through its host or DOM renderer. */
import {createBrowserId} from '@dancingai/ui/dom';

import type {
  ScreenshotCaptureRequest,
  ScreenshotProvider,
  ScreenshotProviderOutcome,
} from "@dancingai/inspection/visual";
import html2canvas from "html2canvas-pro";
import {paintScreenshotPlaceholders, snapshotScreenshotShadows, screenshotObserverRoots, screenshotSubjectRoot} from './screenshot/scene.js';

const channel = "harness:privileged-screenshot/1";
const maxBase64 = 262144;
const capturing = new WeakSet<Document>();

/** @aiPurpose Supply the Vite screenshotProviderEntry without mounting the page UI.
 * @aiUsage Select @dancingai/inspection-page/screenshot-provider explicitly in development. */
export async function captureDocumentScreenshot(document: Document, request: ScreenshotCaptureRequest): Promise<ScreenshotProviderOutcome> {
  if (capturing.has(document))
    return {
      status: "error",
      code: "capture-busy",
      message: "A screenshot is already being collected",
    };
  capturing.add(document);
  try {
    request.signal.throwIfAborted();
    const privileged = request.anchor.sampling?.kind === "component-full" || document.defaultView?.origin === "null"
      ? undefined : await captureFromExtension(request, document.defaultView!);
    if (privileged !== undefined) return privileged;
    return await captureDom(request, document);
  } catch (error) {
    return {
      status: "error",
      code: request.signal.aborted ? "capture-aborted" : "dom-capture-failed",
      message:
        error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
          ? error.message.slice(0, 512)
          : typeof error === 'string' ? error.slice(0,512)
          : "The page image could not be collected",
    };
  } finally {
    capturing.delete(document);
  }
}
const capture: ScreenshotProvider = Object.assign((request: ScreenshotCaptureRequest) => captureDocumentScreenshot(globalThis.document, request), {componentCapture: "full" as const});
export default capture;

function captureFromExtension(
  request: ScreenshotCaptureRequest,
  window: Window,
): Promise<ScreenshotProviderOutcome | undefined> {
  return new Promise((resolve) => {
    const requestId = createBrowserId();
    let settled = false;
    let accepted = false;
    const finish = (result?: ScreenshotProviderOutcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(absence);
      clearTimeout(deadline);
      window.removeEventListener("message", receive);
      request.signal.removeEventListener("abort", abort);
      resolve(result);
    };
    const abort = () =>
      finish({ status: "error", code: "capture-aborted", message: "Screenshot request ended" });
    const receive = (event: MessageEvent) => {
      if (
        event.source !== window ||
        event.origin !== window.origin ||
        event.data?.channel !== channel ||
        event.data.requestId !== requestId
      )
        return;
      if (event.data.operation === "accepted") {
        accepted = true;
        clearTimeout(absence);
        return;
      }
      if (event.data.operation !== "result") return;
      const result = event.data.result;
      if (
        result?.status === "unavailable" &&
        (result.code === "extension-capture-not-authorized" ||
          result.reason === "extension-capture-not-authorized")
      )
        finish();
      else
        finish(
          result ?? {
            status: "error",
            code: "invalid-provider-result",
            message: "The browser returned no image",
          },
        );
    };
    const absence = setTimeout(() => {
      if (!accepted) finish();
    }, 350);
    const deadline = setTimeout(
      () =>
        finish({
          status: "error",
          code: "screenshot-timeout",
          message: "The browser screenshot timed out",
        }),
      Math.max(0, request.deadlineAt - Date.now()),
    );
    window.addEventListener("message", receive);
    request.signal.addEventListener("abort", abort, { once: true });
    if (request.signal.aborted) {
      abort();
      return;
    }
    window.postMessage(
      {
        channel,
        operation: "capture",
        requestId,
        anchor: request.anchor,
        deadlineAt: request.deadlineAt,
      },
      window.origin,
    );
  });
}

async function captureDom(request: ScreenshotCaptureRequest, document: Document): Promise<ScreenshotProviderOutcome> {
  const { anchor, signal } = request;
  const window = document.defaultView!;
  const { width, height } = anchor.viewport;
  const { x, y, width: cropWidth, height: cropHeight } = anchor.rect;
  const fullComponent = anchor.target.type === "component" && anchor.sampling?.kind === "component-full";
  const renderWidth = fullComponent ? cropWidth : width;
  const renderHeight = fullComponent ? cropHeight : height;
  if (
    document.visibilityState !== "visible" ||
    width !== window.innerWidth ||
    height !== window.innerHeight ||
    !Number.isFinite(x) || !Number.isFinite(y) ||
    !Number.isFinite(cropWidth) || !Number.isFinite(cropHeight) ||
    cropWidth <= 0 ||
    cropHeight <= 0 ||
    (!fullComponent && (x < 0 || y < 0 || x + cropWidth > width || y + cropHeight > height))
  )
    return { status: "unavailable", code: "target-unavailable" };
  if (document.querySelectorAll("*").length > 12000)
    return {
      status: "error",
      code: "dom-limit",
      message: "This page is too large to collect a bounded image",
    };
  // Native capture above can paint closed roots. The DOM fallback cannot read
  // an inaccessible subject, so do not publish its empty host as an image.
  // Document surfaces explicitly render their subject in readable ordinary DOM.
  if ([...document.querySelectorAll(screenshotSubjectRoot)].some(host => !host.shadowRoot && !host.hasAttribute('data-dai-dom-surface')))
    return {status: 'unavailable', code: 'capture-unsupported'};
  const startUrl = window.location.href,
    startX = window.scrollX,
    startY = window.scrollY;
  const originalRootFont = window.getComputedStyle(document.documentElement).fontFamily;
  const usesBrowserStandardFont =
    originalRootFont === "Times" || originalRootFont === '"Times New Roman"';
  const scale = Math.min(1, 2048 / renderWidth, 2048 / renderHeight, Math.sqrt(4194304 / (renderWidth * renderHeight)));
  const restoreShadows = snapshotScreenshotShadows(document);
  const layoutWidth = document.documentElement.getBoundingClientRect().width;
  signal.throwIfAborted();
  // The renderer's cloned iframe is instrumentation, not a business DOM change.
  // Client recognizes only this isolated root's insertion/removal; its closed
  // shadow keeps the renderer's own mutations outside Document observation.
  const sandbox = document.createElement("div");
  sandbox.setAttribute("data-dancingai-screenshot-sandbox", "");
  sandbox.setAttribute("aria-hidden", "true");
  sandbox.inert = true;
  sandbox.style.cssText =
    "position:fixed;width:0;height:0;overflow:hidden;visibility:hidden;contain:strict";
  const iframeContainer = sandbox.attachShadow({ mode: "closed" });
  document.body.append(sandbox);
  let canvas: HTMLCanvasElement;
  try {
    canvas = await renderWithinDeadline(request, (renderSignal) =>
      html2canvas(document.documentElement, {
        x: startX + (fullComponent ? x : 0),
        y: startY + (fullComponent ? y : 0),
        width: renderWidth,
        height: renderHeight,
        scale,
        windowWidth: width,
        windowHeight: height,
        scrollX: startX,
        scrollY: startY,
        logging: false,
        useCORS: true,
        allowTaint: false,
        imageTimeout: Math.max(1, request.deadlineAt - Date.now()),
        removeContainer: true,
        iframeContainer,
        signal: renderSignal,
        ignoreElements: (element) => element.matches(screenshotObserverRoots),
        onclone: (cloned) => {
          renderSignal.throwIfAborted();
          // Keep subject styles scoped before layout/cropping. Flattening this
          // root leaks its reset into the page and moves real HTML targets.
          restoreShadows(cloned);
          // The private iframe has no scrollbar gutter. Keep the original
          // layout width so headings wrap at the same point before cropping.
          if (document.documentElement.clientWidth < width) cloned.documentElement.style.width = `${layoutWidth}px`;
          // Chromium can report Times for its configured standard font. Limit
          // this fallback to that original default: an unlayered rule would
          // otherwise override authored fonts from Tailwind's cascade layers.
          if (usesBrowserStandardFont && window.CSS.supports("font-family", "-webkit-body")) {
            const standardFont = cloned.createElement("style");
            standardFont.textContent = ":where(html) { font-family: -webkit-body; }";
            cloned.head.prepend(standardFont);
          }
          // The renderer reads textarea.value but omits its empty placeholder.
          // Project only that painted text into the private clone; never replace
          // an entered value or mutate the original form control.
          paintScreenshotPlaceholders(cloned);
        },
      }),
    );
  } finally {
    sandbox.remove();
  }
  try {
    signal.throwIfAborted();
    if (
      Date.now() > request.deadlineAt ||
      window.location.href !== startUrl ||
      window.scrollX !== startX ||
      window.scrollY !== startY ||
      window.innerWidth !== width ||
      window.innerHeight !== height
    )
      return { status: "unavailable", code: "target-unavailable" };
    const cropped = document.createElement("canvas");
    try {
      cropped.width = Math.max(1, Math.round(cropWidth * scale));
      cropped.height = Math.max(1, Math.round(cropHeight * scale));
      const context = cropped.getContext("2d");
      if (!context) return { status: "unavailable", code: "capture-unsupported" };
      context.drawImage(
        canvas,
        (fullComponent ? 0 : x) * scale,
        (fullComponent ? 0 : y) * scale,
        cropWidth * scale,
        cropHeight * scale,
        0,
        0,
        cropped.width,
        cropped.height,
      );
      let data = cropped.toDataURL("image/png");
      for (const quality of [0.9, 0.75, 0.55]) {
        if (data.slice(data.indexOf(",") + 1).length <= maxBase64) break;
        data = cropped.toDataURL("image/webp", quality);
      }
      const base64 = data.slice(data.indexOf(",") + 1);
      if (base64.length > maxBase64)
        return {
          status: "error",
          code: "payload-limit-exceeded",
          message: "The page image exceeds the screenshot size limit",
        };
      return {
        status: "captured",
        artifact: {
          mimeType: data.startsWith("data:image/webp;") ? "image/webp" : "image/png",
          width: cropped.width,
          height: cropped.height,
          base64,
        },
      };
    } finally {
      cropped.width = 0;
      cropped.height = 0;
    }
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

async function renderWithinDeadline(
  request: ScreenshotCaptureRequest,
  render: (signal: AbortSignal) => Promise<HTMLCanvasElement>,
): Promise<HTMLCanvasElement> {
  const controller = new AbortController();
  let rejectAbort!: (error: Error) => void;
  const interrupted = new Promise<never>((_resolve, reject) => {
    rejectAbort = reject;
  });
  const abort = () => {
    controller.abort();
    rejectAbort(new Error("Screenshot rendering ended before completion"));
  };
  const timer = setTimeout(abort, Math.max(0, request.deadlineAt - Date.now()));
  request.signal.addEventListener("abort", abort, { once: true });
  if (request.signal.aborted) abort();
  const pending = Promise.resolve()
    .then(() => {
      controller.signal.throwIfAborted();
      return render(controller.signal);
    })
    .then((canvas) => {
      if (controller.signal.aborted) {
        canvas.width = 0;
        canvas.height = 0;
        throw new Error("Screenshot rendering was cancelled");
      }
      return canvas;
    });
  try {
    return await Promise.race([pending, interrupted]);
  } finally {
    clearTimeout(timer);
    request.signal.removeEventListener("abort", abort);
  }
}
