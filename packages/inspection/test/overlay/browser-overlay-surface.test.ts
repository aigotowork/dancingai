import type { VisualContext } from "@dancingai/inspection-contracts/values";
import { describe, expect, it } from "vitest";
import { BrowserOverlaySurface, OVERLAY_VISUAL_LIMITS } from "../../src/overlay/browser/browser-overlay-surface.js";

describe("BrowserOverlaySurface", () => {
  it("mounts a pointer-transparent isolated root without wrapping business DOM", () => {
    const document = new FakeDocument();
    const application = document.createElement("main");
    document.body.append(application);

    const surface = new BrowserOverlaySurface({
      document: document as unknown as Document,
      mount: document.body as unknown as HTMLElement,
    });
    const root = surface.root as unknown as FakeElement;

    expect(document.body.children).toEqual([application, root]);
    expect(root.attributes.get("data-dancingai-overlay-root")).toBe("");
    expect(root.attributes.get("aria-hidden")).toBe("true");
    expect(root.style.cssText).toContain("position: fixed !important");
    expect(root.style.cssText).toContain("pointer-events: none !important");
    expect(root.shadowRoot).toBeDefined();

    surface.dispose();
    expect(document.body.children).toEqual([application]);
  });

  it("renders a bounded aria-hidden region preview without taking pointer ownership", () => {
    const document = new FakeDocument();
    const surface = new BrowserOverlaySurface({
      document: document as unknown as Document,
      mount: document.body as unknown as HTMLElement,
    });
    const layer = overlayLayer(surface);

    surface.showRegionSelection({ x: 20, y: 30, width: 100, height: 80 });
    expect(layer.attributes.get("data-dancingai-region-selection")).toBe("active");
    expect(layer.children).toHaveLength(1);
    expect(layer.children[0]?.attributes.get("data-dancingai-overlay-box")).toBe("region");
    expect(layer.children[0]?.style.cssText).toContain("border: 2px dashed #d14343");
    expect(layer.children[0]?.style.cssText).toContain("pointer-events: none");

    surface.highlightComponent({
      componentId: "component-card",
      boxes: [{ x: 1, y: 2, width: 30, height: 40 }],
    });
    expect(layer.attributes.get("data-dancingai-region-selection")).toBeUndefined();
    surface.dispose();
  });

  it("renders bounded viewport boxes and removes the root idempotently", () => {
    const document = new FakeDocument();
    const surface = new BrowserOverlaySurface({
      document: document as unknown as Document,
      mount: document.body as unknown as HTMLElement,
    });
    const root = surface.root as unknown as FakeElement;
    const layer = root.shadowRoot?.children[0];
    if (layer === undefined) throw new Error("Overlay layer was not mounted.");

    surface.highlightComponent({
      componentId: "component-card",
      label: "Card",
      boxes: [
        { x: 10, y: 20, width: 100, height: 50 },
        { x: 0, y: 0, width: 0, height: 10 },
      ],
    });

    expect(layer.children).toHaveLength(1);
    const box = layer.children[0];
    expect(box?.attributes.get("data-dancingai-component-id")).toBe("component-card");
    expect(box?.style.cssText).toContain("translate3d(10px, 20px, 0)");
    expect(box?.children[0]?.textContent).toBe("Card");

    surface.clear();
    expect(layer.children).toHaveLength(0);
    surface.dispose();
    surface.dispose();
    expect(root.removed).toBe(true);
    expect(() => surface.clear()).toThrowError("Browser overlay surface is disposed.");
  });

  it("renders evidenced visual and measurement layers with stable identities", () => {
    const document = new FakeDocument();
    const surface = new BrowserOverlaySurface({
      document: document as unknown as Document,
      window: { innerWidth: 800, innerHeight: 600 } as Window,
      mount: document.body as unknown as HTMLElement,
    });
    const layer = overlayLayer(surface);

    surface.highlightVisualContext({
      target: { type: "component", componentId: "component-card" },
      viewport: { width: 800, height: 600, deviceScaleFactor: 2 },
      componentBox: {
        id: "component-card-box",
        label: "Card",
        visible: true,
        x: 10,
        y: 20,
        width: 300,
        height: 200,
      },
      childBoxes: [
        {
          id: "child-title",
          label: "Title",
          visible: false,
          x: 20,
          y: 40,
          width: 80,
          height: 40,
        },
      ],
      domBoxes: [
        {
          id: "dom-button",
          label: "button",
          visible: true,
          x: 120,
          y: 40,
          width: 80,
          height: 40,
        },
      ],
      relations: [{ from: "child-title", to: "dom-button", type: "left", distance: 20 }],
      capturedAt: 101,
    });

    expect(layer.attributes.get("data-dancingai-visual-context-status")).toBe("ready");
    expect(layer.attributes.get("data-dancingai-rendered-box-count")).toBe("3");
    expect(layer.attributes.get("data-dancingai-rendered-measurement-count")).toBe("4");
    expect(layer.children).toHaveLength(4);

    const child = findByAttribute(layer.children, "data-dancingai-visual-box-id", "child-title");
    expect(child?.attributes.get("data-dancingai-visual-box-visible")).toBe("false");
    expect(child?.style.cssText).toContain("border: 2px dashed #00a870");
    expect(
      findByAttribute(child?.children ?? [], "data-dancingai-overlay-measurement", "size")
        ?.textContent,
    ).toBe("80 x 40");

    const dom = findByAttribute(layer.children, "data-dancingai-visual-box-id", "dom-button");
    expect(dom?.style.cssText).toContain("#d99a00");
    const distance = findByAttribute(
      layer.children,
      "data-dancingai-overlay-measurement",
      "distance",
    );
    expect(distance?.attributes.get("data-dancingai-relation-type")).toBe("left");
    expect(distance?.children[0]?.textContent).toBe("20");
    surface.dispose();
  });

  it("makes empty, invalid, partial, and viewport-mismatched evidence explicit", () => {
    const document = new FakeDocument();
    const surface = new BrowserOverlaySurface({
      document: document as unknown as Document,
      window: { innerWidth: 800, innerHeight: 600 } as Window,
      mount: document.body as unknown as HTMLElement,
    });
    const layer = overlayLayer(surface);
    const base = visualContext();

    surface.highlightVisualContext({ ...base, componentBox: undefined });
    expect(layer.attributes.get("data-dancingai-visual-context-status")).toBe("empty");
    expect(layer.children).toHaveLength(0);

    surface.highlightVisualContext({
      ...base,
      componentBox: { ...requiredComponentBox(base), width: 0 },
    });
    expect(layer.attributes.get("data-dancingai-visual-context-status")).toBe("invalid");

    surface.highlightVisualContext({
      ...base,
      childBoxes: [{ id: "invalid-child", visible: true, x: 0, y: 0, width: 0, height: 20 }],
    });
    expect(layer.attributes.get("data-dancingai-visual-context-status")).toBe("partial");
    expect(layer.attributes.get("data-dancingai-rendered-box-count")).toBe("1");

    surface.highlightVisualContext({
      ...base,
      childBoxes: Array.from({ length: OVERLAY_VISUAL_LIMITS.childBoxes + 1 }, (_, index) => ({
        id: `child-${index}`,
        visible: true,
        x: index,
        y: 100,
        width: 10,
        height: 10,
      })),
    });
    expect(layer.attributes.get("data-dancingai-visual-context-status")).toBe("partial");
    expect(layer.attributes.get("data-dancingai-rendered-box-count")).toBe(
      String(OVERLAY_VISUAL_LIMITS.childBoxes + 1),
    );

    surface.highlightVisualContext({
      ...base,
      viewport: { ...base.viewport, width: 801 },
    });
    expect(layer.attributes.get("data-dancingai-visual-context-status")).toBe("viewport-mismatch");
    expect(layer.children).toHaveLength(0);
    surface.dispose();
  });
});

function visualContext(): VisualContext {
  return {
    target: { type: "component", componentId: "component-card" },
    viewport: { width: 800, height: 600, deviceScaleFactor: 2 },
    componentBox: {
      id: "component-card-box",
      visible: true,
      x: 10,
      y: 20,
      width: 100,
      height: 50,
    },
    capturedAt: 101,
  };
}

function requiredComponentBox(context: VisualContext): NonNullable<VisualContext["componentBox"]> {
  if (context.componentBox === undefined) throw new Error("Fixture component box is required.");
  return context.componentBox;
}

function overlayLayer(surface: BrowserOverlaySurface): FakeElement {
  const root = surface.root as unknown as FakeElement;
  const layer = root.shadowRoot?.children[0];
  if (layer === undefined) throw new Error("Overlay layer was not mounted.");
  return layer;
}

function findByAttribute(
  elements: readonly FakeElement[],
  name: string,
  value: string,
): FakeElement | undefined {
  return elements.find((element) => element.attributes.get(name) === value);
}

class FakeDocument {
  readonly documentElement = new FakeElement(this);
  readonly body = new FakeElement(this);

  createElement(_tagName: string): FakeElement {
    return new FakeElement(this);
  }
}

class FakeElement {
  readonly attributes = new Map<string, string>();
  readonly children: FakeElement[] = [];
  readonly style = { cssText: "" };
  shadowRoot: FakeElement | undefined;
  parent: FakeElement | undefined;
  textContent = "";
  removed = false;

  constructor(readonly ownerDocument: FakeDocument) {}

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  append(...children: FakeElement[]): void {
    for (const child of children) {
      child.parent = this;
      this.children.push(child);
    }
  }

  replaceChildren(...children: FakeElement[]): void {
    for (const child of this.children) child.parent = undefined;
    this.children.splice(0);
    this.append(...children);
  }

  attachShadow(): FakeElement {
    this.shadowRoot = new FakeElement(this.ownerDocument);
    return this.shadowRoot;
  }

  remove(): void {
    const parent = this.parent;
    if (parent !== undefined) {
      const index = parent.children.indexOf(this);
      if (index >= 0) parent.children.splice(index, 1);
      this.parent = undefined;
    }
    this.removed = true;
  }
}
