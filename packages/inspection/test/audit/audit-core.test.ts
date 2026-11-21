// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import {
  type AuditReport,
  buildElementLocator,
  DEFAULT_AUDIT_LIMITS,
  runAudit,
} from "../../src/audit/index.js";

function createDocument(html: string): Document {
  return new DOMParser().parseFromString(html, "text/html") as Document & { location?: Location };
}

const cleanHtml = `<!doctype html>
<html lang="en"><head>
  <title>Example product page</title>
  <meta name="description" content="A sufficiently long description that explains the example product page for search engines and readers.">
  <link rel="canonical" href="https://example.test/page">
  <meta property="og:title" content="Example product page">
  <meta property="og:description" content="Example description">
  <meta property="og:image" content="https://example.test/image.png">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="icon" href="/favicon.ico">
</head><body>
  <header><nav aria-label="Primary"><a href="/">Home</a></nav></header>
  <main><h1>Example product</h1><p>Details</p><img alt="Product" src="/product.png"><button aria-label="Buy">Buy</button>
    <label for="quantity">Quantity</label><input id="quantity" type="number">
  </main>
</body></html>`;

const noisyHtml = `<!doctype html><html><head><meta name="viewport" content="user-scalable=no"></head><body>
  <h1>One</h1><h3>Skipped</h3><h1>Two</h1><button></button><img src="x"><nav></nav><main><input></main>
  <font style="color:red">legacy</font><a href="#">empty</a>
</body></html>`;

function jsonBytes(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).byteLength;
}

describe("runAudit", () => {
  it("returns deterministic, bounded findings for the same document", () => {
    const document = createDocument(noisyHtml);
    const first = runAudit(document);
    const second = runAudit(document);

    expect(first).toEqual(second);
    expect(first.status).toBe("found");
    expect(first.findings.length).toBeGreaterThan(0);
    expect(first.findings.every((finding) => finding.id.length > 0)).toBe(true);
    expect(jsonBytes(first)).toBeLessThanOrEqual(DEFAULT_AUDIT_LIMITS.maxSerializedBytes);
    expect(JSON.stringify(first)).not.toContain("HTMLInputElement");
  });

  it("distinguishes unavailable, empty, clean, and noisy outcomes", () => {
    const unavailable = runAudit(undefined as unknown as Document);
    const empty = runAudit(
      createDocument("<!doctype html><html><head></head><body></body></html>"),
    );
    const clean = runAudit(createDocument(cleanHtml));
    const noisy = runAudit(createDocument(noisyHtml));

    expect(unavailable.status).toBe("unavailable");
    expect(empty.status).toBe("empty");
    expect(clean.status).toBe("empty");
    expect(clean.findings).toEqual([]);
    expect(noisy.status).toBe("found");
    expect(noisy.scores.overall).toBeLessThan(100);
  });

  it("bounds findings and serialized output with explicit truncation", () => {
    const report = runAudit(createDocument(noisyHtml), {
      maxFindings: 2,
      maxSerializedBytes: 1_200,
      maxSelectorsPerFinding: 1,
      maxSelectorDepth: 2,
      maxTextLength: 8,
    });

    expect(report.status).toBe("truncated");
    expect(report.truncated).toBe(true);
    expect(report.findings.length).toBeLessThanOrEqual(2);
    expect(report.limitations.map((item) => item.code)).toContain("finding-limit");
    expect(report.limitations.map((item) => item.code)).toContain("locator-limit");
    expect(report.limitations.map((item) => item.code)).toContain("selector-depth");
    expect(report.limitations.map((item) => item.code)).toContain("text-limit");
    expect(jsonBytes(report)).toBeLessThanOrEqual(1_200);
  });

  it("keeps locator selectors, depth and text bounded", () => {
    const document = createDocument(
      `<html><body><div id="a"><section><article><button>${"long text ".repeat(50)}</button></article></section></div></body></html>`,
    );
    const button = document.querySelector("button");
    expect(button).not.toBeNull();
    const result = buildElementLocator([button as Element], {
      maxSelectorsPerFinding: 1,
      maxSelectorDepth: 2,
      maxSelectorLength: 40,
      maxTextLength: 12,
    });

    expect(result.locator?.selectors).toHaveLength(1);
    expect(result.locator?.selectors[0]?.length).toBeLessThanOrEqual(40);
    expect(result.locator?.textSnippet?.length).toBeLessThanOrEqual(12);
    expect(result.depthTruncated).toBe(true);
    expect(result.textTruncated).toBe(true);
  });

  it("returns JSON-safe report records only", () => {
    const report: AuditReport = runAudit(createDocument(noisyHtml));
    const visit = (value: unknown): void => {
      if (!value || typeof value !== "object") return;
      expect(value).not.toBeInstanceOf(Element);
      for (const child of Object.values(value)) visit(child);
    };
    visit(report);
  });
});
