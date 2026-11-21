/** @aiPurpose Verify independently composed features keep their own scoped CSS and release only owned styles. */
// @vitest-environment jsdom
import { expect, it } from "vitest";
import { installDocumentStyles, installShadowStyles } from "../../../src/inspection-ui/presentation/foundation/style-lease.js";
it("installs different document contributions, shares identical text and releases independently", () => {
  const original = document.createElement("style"); original.textContent = ".existing {}"; document.head.append(original);
  const one = installDocumentStyles(document, ".review { display: grid; }", "review");
  const same = installDocumentStyles(document, ".review { display: grid; }");
  const two = installDocumentStyles(document, ".investigation { display: flex; }", "investigation");
  expect(document.head.querySelectorAll("style")).toHaveLength(3);
  one.dispose(); one.dispose(); expect(document.getElementById("review")).not.toBeNull();
  two.dispose(); expect(document.getElementById("investigation")).toBeNull();
  same.dispose(); expect(document.head.querySelectorAll("style")).toHaveLength(1);
  expect(original.isConnected).toBe(true); original.remove();
});
it("keeps different shadow contributions and different roots independent", () => {
  const a = document.createElement("div").attachShadow({ mode: "open" });
  const b = document.createElement("div").attachShadow({ mode: "open" });
  const one = installShadowStyles(a, ".one {}"), two = installShadowStyles(a, ".two {}"), other = installShadowStyles(b, ".one {}");
  expect(a.querySelectorAll("style")).toHaveLength(2);
  one.dispose(); expect(a.querySelectorAll("style")).toHaveLength(1); expect(b.querySelectorAll("style")).toHaveLength(1);
  two.dispose(); other.dispose(); expect(a.childNodes).toHaveLength(0); expect(b.childNodes).toHaveLength(0);
});
