# Shared presentation foundation

Read [usage and component index](README.md) and the [owned design](../../products/.docs/inspection-feedback-experience/design-system.md). This package owns scoped tokens, React controls and presentation patterns; business authority, drafts, requests, navigation and connection lifetimes remain with consumers.

Author styles only in `src/styles/tokens.css` and `src/styles/components.css`. `npm run build` generates CSS and the ShadowRoot string from these sources. Never hand-edit generated output, import private Preview code or add global resets. All components require a `Surface`; dialogs stay in that DOM scope or an explicit local portal.

Use native accessible controls and the existing Radix Tabs mechanism. Keep state examples in `preview`, importing the public package. Consumer manifests and installs belong to their owners; this independent npm boundary never updates global/Inspection locks. See `test/browser.mjs` for the focused Chromium contract checks, including a closed ShadowRoot.
