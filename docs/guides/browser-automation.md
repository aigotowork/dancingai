# Automate the in-page DancingAI tools

DancingAI's injected page tools expose semantic DOM IDs on panels, controls, dialogs and list entries. These IDs name the action or region and do not change with the UI language or with a button's state. Use the host as the scope: the target application can have its own IDs, and each iframe has its own Document.

```js
const tools = page.locator('#dancingai-page-tools');
await tools.locator('#dancingai-toolbar-expand').click();
await tools.locator('#dancingai-toolbar-feedback').click();
await tools.locator('#dancingai-feedback-body').fill('Describe the change here');
```

If your integration starts with the toolbar expanded, skip the expand step. Wait for the control to be visible before acting: some panels retain hidden DOM, and some controls exist only when the current page supplies the corresponding capability.

| Area | Selector examples |
| --- | --- |
| Toolbar | `#dancingai-toolbar`, `#dancingai-toolbar-pick`, `#dancingai-toolbar-pick-text`, `#dancingai-toolbar-collapse` |
| Panels | `#dancingai-panel-html`, `#dancingai-panel-runtime`, `#dancingai-panel-css`, `#dancingai-panel-objects`, `#dancingai-panel-feedback`. Each has a `-heading`, `-focus` and `-close`. |
| HTML and Runtime | `#dancingai-html-pick`, `#dancingai-runtime-pick`, `#dancingai-html-tab-structure`, `#dancingai-runtime-tab-state`, `#dancingai-runtime-hooks` |
| CSS and objects | `#dancingai-css-scope-select`, `#dancingai-css-search`, `#dancingai-css-preview-open`, `#dancingai-objects-source`, `#dancingai-objects-search`, `#dancingai-canvas-pick` |
| Feedback | `#dancingai-feedback-body`, `#dancingai-feedback-add-material`, `#dancingai-feedback-settings-open`, `#dancingai-feedback-submit`, `#dancingai-feedback-history-open` |
| Connection | `#dancingai-feedback-connection-open`, `#dancingai-feedback-connection-dialog`, `#page-feedback-endpoint`, `#page-feedback-project-token`, `#page-feedback-connect` |

Playwright CSS locators cross the open Shadow DOM, including the nested feedback editor. With plain DOM APIs, query each root explicitly: for example, `document.getElementById('dancingai-page-tools').shadowRoot.getElementById('dancingai-toolbar')`. Switch to the target frame (for example with Playwright's `frameLocator`) before looking up its tools.

All these elements also expose their canonical name in `data-dancingai-id`, including controls whose older DOM IDs remain for compatibility. Prefer the attribute for an embedded Inspection Studio in ordinary DOM or when the host already uses the root ID. Scope first to the intended instance: multiple surfaces can expose the same semantic role with distinct DOM IDs.

```js
const subject = page.locator('#my-example').locator('[data-dancingai-id="dancingai-inspection-subject"]');
await subject.locator('[data-dancingai-id="dancingai-toolbar-html"]').click();
```

Repeated entries use their underlying key instead of their index or display text. For example, find a draft by its existing `data-idea-id` or by a selector beginning with `[data-dancingai-id^="dancingai-feedback-draft-item-"]`. Keys that are valid only in the current inspection session remain session scoped. Use browser roles and names for the business application's UI; this ID convention belongs to DancingAI's injected controls.

## Read the interface state

Use role and accessible name to operate a visible action when you do not know its ID. Use `aria-expanded` and `aria-controls` on toolbar buttons to find the active panel, and `aria-selected` to identify the selected inspection tab. Tabs support Left/Right (including wrap), Home, and End. A control can remain mounted but be hidden or disabled during picking, another task, or a pending request. Wait for the visible status/result or the relevant state transition after acting; do not infer that feedback was saved from the click alone.

## Discover a callable operation from the Console

If you need to inspect the host application or work with Notes, prefer the admitted Page API. The uppercase `window.DancingAI` is the browser loader; the lowercase `window.dancingai` namespace exposes the capabilities installed in the current Document.

```js
const api = window.dancingai?.page;
if (!api?.getStatus().current) throw new Error('No current DancingAI Page client in this frame');

console.table(api.describe().operations.map(({id, availability}) => ({id, status: availability.status})));
console.dir(api.describe({method: 'html.query'}).operations[0]); // input, output and metadata
const {items, truncated} = await api.invoke({
  method: 'html.query',
  input: {selector: 'main button', limit: 10},
});
console.log({items, truncated});
```

From Playwright, put the calls inside `page.evaluate()` or run them in the selected frame. See the [Page client](../../packages/page/docs/client.md) for readiness, operation schemas and request receipts. An integration may expose only `window.dancingai.inspection`; use the [object discovery guide](global-inspection.md) in that case. The Page query API inspects the host application; use the UI locators above to operate DancingAI's own controls.
