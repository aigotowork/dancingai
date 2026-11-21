# Project guidance

This directory is owned by the consuming project. Maintain project-specific constraints, scenarios, domain methods and references here. Product updates preserve existing files in this directory.

Follow [shared guidance](../AGENTS.md); use this entry to route additional guidance by situation. Resolve each guide's relative links against that guide's own directory.

For product UI, treat this as a primary principle: **Avoid unnecessary secondary labels and descriptions. Let the layout do the explaining.** Establish project/page structure and Layouts before business Blocks; design state feedback, visual assets and motion deliberately, then refine the complete composition together. Preserve necessary labels, consequences and recovery guidance.

| Situation | Read / action |
| --- | --- |
| Designing, implementing or reviewing product UI, including layout, state expression, visual resources, microinteractions or effects | Read [Interaction and visual craft](./domains/interaction-visual-craft.md) alongside the shared interface requirements. It specializes this project's design priorities and concentrated refinement pass; apply only the affected decisions for bounded changes. |
| Implementing an accepted UI prototype, extracting its Layouts/UI Blocks, or comparing its visual fidelity | Read `uiux docs design-system/prototype-workflow`, `uiux docs design-system/visual-comparison`, `uiux docs design-system/prototype-data` and `uiux docs compare`. UIUX owns the methods; keep only product mappings and evidence here. |
| Acting as this project's coder, independently or under an assignment | Read the shared [Coder](../roles/coder.md); it composes the shared implementation role and applicable development scenarios. |
| Defining business-component props and prototype Mock supply, designing domain/data models, service interfaces or native oRPC + Zod contracts, or building their SDK, client, CLI, HTTP or MCP surfaces | Read the shared [Domain and contract designer and builder](../roles/domain-contracts.md); it composes native modeling and agent-facing projection methods, with explicit enforcement and consumer boundaries. |
| Designing or building a product prototype to resolve an experience question | Read the shared [Product prototyper](../roles/prototyper.md); it composes product, interface, prototyping and interaction methods. |
| Designing, building or reviewing a design system, its Layouts, shared UI components, semantic tokens, style switching or documentation/indexes | Read the shared [Design-system designer and builder](../roles/design-system.md) and [System architecture and stewardship](../domains/webdevelopment/design-system-stewardship.md), run `uiux docs design-system` when adopted, then select relevant topics with `uiux docs`. Preserve canonical source ownership and existing native resources, and follow the installed tool's CSF route for new React catalogues. Do not create parallel implementations or duplicate discovery. |
| Producing a static visual composition, poster or PNG/PDF artwork | Read the shared [canvas-design skill](../skills/canvas-design/SKILL.md). Its artwork workflow applies to the scoped asset; product prototypes retain their interaction and usability requirements. |
| Exploring unfamiliar code, callers, dependencies or change impact with codebase-memory | Read the shared [codebase-memory skill](../skills/codebase-memory/SKILL.md) and its [runtime and interface guide](../skills/codebase-memory/README.md). For a known-file edit or a simple text lookup, use direct reads or `rg` without requiring an index. |

When this project adopts a different home for a Roadmap, Proposal or model entry, register its actual location and purpose in the owning `.xmeta` artifacts and route readers there. Keep shared field definitions and methods in the installed guidance rather than copying them into local instructions.

General constraints belong in the project AGENTS.md. A local method that changes a shared default must identify the affected situation, referenced guide and intended difference; it never expands authorization. Module-specific guidance can remain beside that module and be linked from its entry. Same filenames do not imply automatic overrides.
