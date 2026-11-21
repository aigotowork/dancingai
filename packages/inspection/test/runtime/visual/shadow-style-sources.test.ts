// @vitest-environment jsdom
/** @aiPurpose Verify CSS evidence follows tree scope rather than matching unrelated outer selectors. */
import { afterEach, expect, it } from "vitest";
import { EvidencedStyleSourceResolver } from "../../../src/runtime/visual/index.js";

afterEach(() => { document.head.replaceChildren(); document.body.replaceChildren(); });

it.each(["open", "closed"] as const)("reads %s shadow styles and adopted sheets without outer-rule attribution", mode => {
  const outer = document.createElement("style");
  outer.textContent = ".target { color: red; display: none; }";
  document.head.append(outer);
  const host = document.createElement("section");
  document.body.append(host);
  const root = host.attachShadow({ mode });
  const target = document.createElement("button");
  target.className = "target";
  root.append(target);
  const local = new CSSStyleSheet();
  local.insertRule(".target { color: blue; }");
  const adopted = new CSSStyleSheet();
  adopted.insertRule(".target { display: grid; }");
  Object.defineProperty(root, "styleSheets", { value: [local] });
  Object.defineProperty(root, "adoptedStyleSheets", { value: [adopted, local] });
  const sources = new EvidencedStyleSourceResolver().resolveSync(target, { properties: ["color", "display"] });
  expect(sources.filter(source => source.type !== "unknown").map(source => source.declarations)).toEqual([
    { color: "blue" }, { display: "grid" },
  ]);
});

it("keeps unavailable shadow CSS unresolved instead of using matching outer rules", () => {
  const outer = document.createElement("style");
  outer.textContent = ".target { color: red; }";
  document.head.append(outer);
  const host = document.createElement("section");
  document.body.append(host);
  const root = host.attachShadow({ mode: "closed" });
  const target = document.createElement("button");
  target.className = "target";
  root.append(target);
  Object.defineProperty(root, "styleSheets", { get() { throw new Error("Unavailable CSSOM"); } });
  const sources = new EvidencedStyleSourceResolver().resolveSync(target, { properties: ["color"] });
  expect(sources).toEqual([expect.objectContaining({ type: "unknown", reason: "stylesheet-unavailable" })]);
});

it("includes adopted document sheets for light DOM", () => {
  const target = document.createElement("button");
  document.body.append(target);
  const adopted = new CSSStyleSheet();
  adopted.insertRule("button { color: green; }");
  Object.defineProperty(document, "adoptedStyleSheets", { configurable: true, value: [adopted] });
  try {
    expect(new EvidencedStyleSourceResolver().resolveSync(target, { properties: ["color"] }))
      .toEqual([expect.objectContaining({ declarations: { color: "green" }, provenance: "evidenced" })]);
  } finally { Reflect.deleteProperty(document, "adoptedStyleSheets"); }
});
