---
schema: document
description: Browser consumers inherit Node host dependencies through package-level declarations.
---

# Browser distribution boundary

The external-distribution Task (`products/.controller/distribution/task.md`) confirmed two consumers: the complete Page browser SDK and UI Preview's screenshot provider alone. The source package declares API and Feedback CLI packages; their browser subpaths are valid, but npm installs their entire Node dependency graphs, including Inspection Server, storage and xschema. This is installation overhead, not evidence that browser code starts those servers.

The product now bundles Page's prepared browser entries, retains Runtime package identities and React peers, and bundles their declarations. Its external SDK exposes compiled runtime entries, without the two maintainer source-instrumentation entries. UI Preview selects only the public screenshot entry. Source manifests/locks and fixed releases remain unchanged. An eventual source package split should keep browser contracts separate from executable hosts; do not move the DOM renderer into Runtime Visual's Shared-only boundary just to reduce installation size.

Actual external install/render/production and strict type checks are recorded in the Task evidence.
