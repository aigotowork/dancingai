# Portable focused-test source resolution

Current keyboard work and outcomes: [shortcut evidence](../../../products/.controller/context-workspace/evidence/portable-context/shortcut.md).

The affected `test/portable/interactions.test.tsx -t 'current foreground availability'` did not collect through the existing `test/portable/vitest.config.ts`. Running the local Vitest binary from Page first reported the present `capabilities/ui/src/dom/index.ts` missing while evaluating the existing `vi.mock` original module. Running from `.tools/inspection-development` instead resolved the present selected panel source as `/apps/inspection-page/src/context-workspace/inspection-panel.tsx` and failed before test execution. Both files exist; no source assertion failed. Page no-emit typecheck passes.

No dependency/config workaround or broader passing-suite rerun was made. The final native Page keyboard driver is `test/inspection-shortcut.browser.mjs`; controller adopts the selected final examples before that gate. Owner should fix the existing portable runner's source/mock resolution under its intended invocation without changing product admission or assertions.
