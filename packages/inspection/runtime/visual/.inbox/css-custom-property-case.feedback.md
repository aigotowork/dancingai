# Preserve custom-property case in style collectors

Observed while implementing [portable CSS observation](../../../../products/.controller/context-workspace/portable-context-task.md) through Capture's existing browser entry. Runtime Visual source is outside that worker's write scope.

`src/style/ComputedStyleCollector.ts::normalizeProperties` lowercases all requested properties, including custom properties when `includeCustomProperties` is true. `StyleSourceResolver.ts::readInlineDeclarations` also lowercases indexed names. Native CSSOM distinguishes `--Accent` and `--accent`; lowercasing can query the wrong token or erase declaration identity. The new real-Chrome fixture at `capabilities/capture/browser/test/css.browser.mjs` demonstrates independent names/resolved values.

Recommendation for the Runtime Visual owner: preserve custom-property spelling in normalization and inline declaration matching, with a focused positive/negative test through the public collector/resolver. Ordinary property normalization can retain lowercase. Existing source contracts also lack declaration priority/condition context and page-wide discovery; Capture therefore uses native CSSOM for its local CSS workspace instead of adding an incompatible runtime dependency. This feedback does not authorize a new Runtime port or change component/Document association.
