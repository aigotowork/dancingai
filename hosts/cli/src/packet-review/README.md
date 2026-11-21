# Offline Packet review implementation

The local command resolves explicit arguments, consumes only the public Sources inspector, renders verified facts, and publishes one create-only HTML file. The renderer never reads paths or acquires providers. Sources remains the authority for bundle format, integrity and original Markdown. Public usage is in ../../docs/packet-review.md.

Composition: summary and filters → ordered navigation → selected annotation, identity, frozen thread and evidence details. The page owns only filter and selection state. Keep resource names as text; never derive executable URLs or markup from bundle values. Small semantic CSS tokens and native controls supply focus, selection, warning, narrow layout and reduced-motion behavior without a UI framework.

Implementation homes: index.ts owns verified presentation and bounded publication; view.ts composes inert HTML and local interactions; local/packet-review.ts resolves the CLI. Focused tests live in ../../test/packet-review/. Add no parallel integrity format or Sources-private dependency.
