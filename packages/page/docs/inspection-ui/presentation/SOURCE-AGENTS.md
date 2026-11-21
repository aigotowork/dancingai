# Inspection React presentation

Read [Inspection](../AGENTS.md), [usage and lifetime](README.md), and the [bound Task](../../../.controller/tasks/v1-migration/inspection-page-host.md). Preserve the existing experience and exact authority from the public controller; no copied task machine or private V1 dependency.

- `src/index.ts`: public closed-shadow renderer and cached snapshot adapter.
- `src/page/`: Pick/Review task presentation, pure state projection, local modal/navigation visibility and page styles.
- `src/foundation/index.ts`: shared public primitives, surface contracts and scoped style/focus lifecycle used by standalone and page renderers.
- `test/`: owning presentation regression evidence. Use the existing composed browser fixture for actual host/lifecycle changes.
- `src/experience/`: opt-in TargetSummary and ObservationViewer via `/experience`; uses the neutral `@dancingai/ui` foundation. Keep display identity, live admission, original observation and Feedback persistence distinct. No reads/capture on mount; the host owns URLs, styles, navigation and any clipboard effect. See README and the current [experience Task](../../../products/.controller/inspection-feedback-experience/tasks/inspection.md).

React/ReactDOM stay peer dependencies and external in library builds. A renderer removes only its own surface/resources; the application owns controller, transport and sibling element. Navigation labels enable actions only when a host supplies a semantic navigation binding. Reuse existing primitives; apply the installed [shadcn guidance](../../../.agent-guides/skills/shadcn/SKILL.md) when designing new components. No new component or design-system migration is implied by structural maintenance.
