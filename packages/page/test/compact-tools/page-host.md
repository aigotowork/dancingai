# Page compact inspection tools

Task: [compact-tools](../../../../products/.controller/context-workspace/compact-tools.md). Page source is ready for controller-owned builds and full Runtime integration.

## Behavior

HTML, Runtime and CSS retain their original mounted tools through expanded/compact transitions. The compact shell is a single row with source identity, tool actions, expand and close; HTML uses Code and Runtime uses Layers. Shared structure controls move to the supplied compact slot. Compact/picking suspends selected-object state/native/HTML details. HTML picking disables the same explorer instead of disposing it. Runtime preserves the same exploration surface until close/scope withdrawal.

CSS borrows the original HTML/Runtime picker handles without opening a full inspector. Selection activates selected CSS exactly once, including the same target; ordinary selection synchronization preserves the current tab. Cancellation preserves the prior CSS target and returns focus to the CSS picker. Picker availability updates through `setPickers`, preserving the CSS root, tab, search and owned preview. Compact preserves previews; close disposes and restores owned values. HTML CSS rows consume Capture's public `formatCssPropertyDetails`; hosts perform no CSSOM scan.

## Changed files

Page implementation only:

- `src/context-workspace/interaction.ts`
- `src/context-workspace/html/panel.tsx`
- `src/context-workspace/inspection-panel.tsx`
- `src/context-workspace/css/panel.tsx`
- `src/context-workspace/css/observations.ts`
- `src/v2/component-layout.ts`
- `src/v2/workspace.tsx`
- `src/v2/layouts/two-panel-layout.tsx`

Focused verification:

- `test/portable/html-explorer.test.tsx`
- `test/portable/interactions.test.tsx`
- `test/portable/workspace.test.tsx`
- `test/portable/css-panel.test.tsx`
- `test/portable/setup.ts`
- `test/portable/vitest.config.ts`
- `test/portable/tsconfig.json`
- `test/compact-tools/host-browser.mjs`

## Verification

Passed 26 tests in four focused files:

```sh
apps/inspection-page/node_modules/.bin/vitest run --config apps/inspection-page/test/portable/vitest.config.ts apps/inspection-page/test/portable/html-explorer.test.tsx apps/inspection-page/test/portable/interactions.test.tsx apps/inspection-page/test/portable/css-panel.test.tsx apps/inspection-page/test/portable/workspace.test.tsx
apps/inspection-page/node_modules/.bin/tsc --noEmit --project apps/inspection-page/tsconfig.json
node apps/inspection-page/test/compact-tools/host-browser.mjs
```

The Page package typecheck passed against the integration-prepared public dependencies. An earlier supplemental source check reached an unrelated existing `capabilities/capture/browser/src/resolve.ts:153` exact-optional `history` error; Page source had no reported errors. The final normal package check passed.

Chromium source fixture passed in a fresh headless browser context; no server, installed profile, dependency install, lock mutation or package output was created. Its source bundling is in memory. The fixture uses the actual Page Workspace, closed ShadowRoot, real HTML provider, picker, CSS reader/preview and shared exploration. Runtime controller/transport observations are supplied fixture inputs, so this result establishes host integration and detail-read deferral, not native Runtime lease/transport acceptance.

Actual evidence: [result](../../.local/compact-host-1793587503902/result.json), [wide HTML](../../.local/compact-host-1793587503902/wide-html-compact.png), [wide CSS](../../.local/compact-host-1793587503902/wide-css-compact.png), [narrow Runtime](../../.local/compact-host-1793587503902/narrow-runtime-compact.png), [narrow CSS Runtime target](../../.local/compact-host-1793587503902/narrow-css-runtime-compact.png). All four screenshots were inspected.

| Checkpoint | Viewport | Tool geometry | Result |
| --- | --- | --- | --- |
| HTML compact after pick/depth/focus | 1440×900 | 270×46 | Same explorer, retained focus/depth, no automatic Feedback capture |
| CSS compact after preview and cancelled pick | 1440×900 | 322×44 | Element-local preview retained, picker focus returned |
| Runtime compact after selection | 390×760 | 270×46 | In viewport, no state/native-detail reads |
| CSS direct Runtime pick, Runtime inspector closed | 390×760 | 322×44 | Target updated, cancel retained it, focus returned, no detail reads |

The fixture waits for the host's picking state before sending keyboard cancellation. It retains semantic panel geometry and supplied Runtime request state alongside actual screenshots in `result.json`; no retained Feedback or capture operation occurs. Browser/context cleanup completed. A pre-existing esbuild warning about a side-effect-free workspace chunk appeared; the fixture reported no page errors.

Shared overlay/Capture source, package builds, real Runtime lease checks, overall browser adoption and final task evidence remain controller-owned. Shared-tree changes were preserved.
