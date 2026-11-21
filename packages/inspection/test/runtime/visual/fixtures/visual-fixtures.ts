export type VisualFixtureKind = "flex" | "grid" | "scroll" | "fixed" | "hidden" | "multi-root";

export interface FakeStyleValues {
  readonly [property: string]: string;
}

export class FakeStyle {
  readonly #values: Record<string, string>;
  readonly #properties: string[];

  constructor(values: FakeStyleValues = {}) {
    this.#values = { ...values };
    this.#properties = Object.keys(this.#values);
  }

  get length(): number {
    return this.#properties.length;
  }

  item(index: number): string | null {
    return this.#properties[index] ?? null;
  }

  getPropertyValue(property: string): string {
    return this.#values[property] ?? "";
  }
}

export class FakeElement {
  readonly tagName: string;
  readonly id: string;
  readonly textContent: string;
  readonly className: string;
  readonly style: FakeStyle;
  readonly computedStyle: FakeStyle;
  readonly children: FakeElement[] = [];
  ownerDocument!: FakeDocument;
  parentElement: FakeElement | null = null;
  readonly #attributes: Record<string, string>;
  readonly #rect: { x: number; y: number; width: number; height: number };

  constructor(options: {
    tagName: string;
    id?: string;
    className?: string;
    textContent?: string;
    rect: { x: number; y: number; width: number; height: number };
    style?: FakeStyleValues;
    computed?: FakeStyleValues;
    attributes?: Record<string, string>;
  }) {
    this.tagName = options.tagName.toUpperCase();
    this.id = options.id ?? "";
    this.className = options.className ?? "";
    this.textContent = options.textContent ?? "";
    this.style = new FakeStyle(options.style);
    this.computedStyle = new FakeStyle({ ...options.computed, ...options.style });
    this.#attributes = {
      ...(this.id.length === 0 ? {} : { id: this.id }),
      ...(this.className.length === 0 ? {} : { class: this.className }),
      ...(options.attributes ?? {}),
    };
    this.#rect = options.rect;
  }

  append(...children: FakeElement[]): void {
    for (const child of children) {
      child.parentElement = this;
      child.ownerDocument = this.ownerDocument;
      this.children.push(child);
    }
  }

  getAttribute(name: string): string | null {
    return this.#attributes[name] ?? null;
  }

  matches(selector: string): boolean {
    const normalized = selector.trim();
    if (normalized.startsWith(".")) {
      return this.className.split(/\s+/u).includes(normalized.slice(1));
    }
    if (normalized.startsWith("#")) return this.id === normalized.slice(1);
    return normalized.toLowerCase() === this.tagName.toLowerCase();
  }

  getBoundingClientRect(): {
    x: number;
    y: number;
    width: number;
    height: number;
    left: number;
    top: number;
  } {
    return {
      ...this.#rect,
      left: this.#rect.x,
      top: this.#rect.y,
    };
  }
}

interface FakeRule {
  readonly selectorText: string;
  readonly style: FakeStyle;
}

interface FakeStyleSheet {
  readonly cssRules: FakeRule[];
}

export class FakeDocument {
  readonly documentElement = { clientWidth: 1024, clientHeight: 768 };
  readonly defaultView = {
    innerWidth: 1024,
    innerHeight: 768,
    devicePixelRatio: 2,
    getComputedStyle: (element: FakeElement) => element.computedStyle,
  };
  readonly styleSheets: FakeStyleSheet[];

  constructor(
    public readonly roots: readonly FakeElement[],
    rules: readonly FakeRule[] = [],
  ) {
    this.styleSheets = rules.length === 0 ? [] : [{ cssRules: [...rules] }];
    for (const root of roots) assignDocument(root, this);
  }
}

export interface VisualFixture {
  readonly kind: VisualFixtureKind;
  readonly document: FakeDocument;
  readonly roots: readonly FakeElement[];
  readonly resolver: {
    resolve: (target: unknown) => readonly FakeElement[];
    resolveComponent: (componentId: string) => readonly FakeElement[];
    resolveElement: (elementId: string) => FakeElement | undefined;
  };
}

export function createVisualFixture(kind: VisualFixtureKind): VisualFixture {
  const rootStyle: FakeStyleValues = {
    display: "block",
    position: "static",
    visibility: "visible",
    opacity: "1",
    overflow: "visible",
  };
  let roots: FakeElement[];
  let rules: FakeRule[] = [];
  switch (kind) {
    case "flex": {
      const root = element(
        "flex-root",
        "flex-shell",
        { ...rootStyle, display: "flex", gap: "12px" },
        { x: 10, y: 20, width: 400, height: 120 },
      );
      root.append(
        element(
          "flex-action",
          "button",
          rootStyle,
          { x: 20, y: 30, width: 100, height: 40 },
          "Save",
        ),
        element("flex-copy", "p", rootStyle, { x: 140, y: 30, width: 240, height: 40 }, "Details"),
      );
      roots = [root];
      rules = [
        { selectorText: ".flex-shell", style: new FakeStyle({ display: "flex", gap: "12px" }) },
      ];
      break;
    }
    case "grid": {
      const root = element(
        "grid-root",
        "grid-shell",
        { ...rootStyle, display: "grid", "grid-template-columns": "1fr 1fr" },
        { x: 10, y: 20, width: 420, height: 220 },
      );
      root.append(
        element("grid-card-a", "article", rootStyle, { x: 10, y: 20, width: 200, height: 90 }, "A"),
        element(
          "grid-card-b",
          "article",
          rootStyle,
          { x: 220, y: 20, width: 200, height: 90 },
          "B",
        ),
      );
      roots = [root];
      break;
    }
    case "scroll": {
      const root = element(
        "scroll-root",
        "section",
        { ...rootStyle, overflow: "auto", "overflow-y": "scroll" },
        { x: 0, y: 0, width: 320, height: 180 },
      );
      root.append(
        element(
          "scroll-content",
          "div",
          rootStyle,
          { x: 0, y: 0, width: 300, height: 600 },
          "Long content",
        ),
      );
      roots = [root];
      break;
    }
    case "fixed": {
      roots = [
        element(
          "fixed-root",
          "aside",
          { ...rootStyle, position: "fixed", "z-index": "20" },
          { x: 700, y: 8, width: 280, height: 100 },
        ),
      ];
      break;
    }
    case "hidden": {
      roots = [
        element(
          "hidden-root",
          "section",
          { ...rootStyle, display: "none" },
          { x: 10, y: 10, width: 300, height: 100 },
        ),
      ];
      break;
    }
    case "multi-root": {
      roots = [
        element("multi-a", "section", rootStyle, { x: 10, y: 10, width: 120, height: 80 }),
        element("multi-b", "section", rootStyle, { x: 200, y: 10, width: 160, height: 80 }),
      ];
      break;
    }
  }
  const document = new FakeDocument(roots, rules);
  const rootsByComponent = roots;
  return {
    kind,
    document,
    roots,
    resolver: {
      resolve: () => rootsByComponent,
      resolveComponent: () => rootsByComponent,
      resolveElement: (elementId) => rootsByComponent.find((root) => root.id === elementId),
    },
  };
}

function element(
  id: string,
  tagName: string,
  computed: FakeStyleValues,
  rect: { x: number; y: number; width: number; height: number },
  textContent = "",
): FakeElement {
  return new FakeElement({
    id,
    tagName,
    className: id.includes("root") ? id.replace("-root", "-shell") : "",
    computed,
    rect,
    textContent,
  });
}

function assignDocument(element: FakeElement, document: FakeDocument): void {
  element.ownerDocument = document;
  for (const child of element.children) assignDocument(child, document);
}
