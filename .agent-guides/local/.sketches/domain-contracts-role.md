---
schema: document
description: Scope, method composition and usability basis for the domain-contracts AgentX role
---

# Domain and contracts role design

The user wants a reusable product-development role for domain modeling, data
modeling, interface design, oRPC + Zod definitions and derived SDK, CLI, client,
HTTP and MCP capabilities. The result of this task is a professional entry and
local AgentX definition, following the existing coder, prototyper and design-system
pattern. It does not create a product backend or change the controller default.

## Scope and method

Use `domain-contracts` for the cohesive responsibility: preserve domain meaning
through executable contracts and actual caller boundaries. A generic architect
label would hide both data-design and implementation responsibilities; a backend
label would obscure browser/CLI/MCP consumers and encourage storage-first design.
The role can design and build within its task, without requiring another coder
handoff for every adapter. Product priorities and UI presentation keep their owners.

The shared consumable-contracts method already connects scenarios, objects,
native definitions and caller supply. Data/state modeling owns invariants and
representation differences; engineering design owns composition and Service
boundaries; agent-facing systems owns source chains and projection policies;
API/SDK and CLI scenarios own their detailed surface methods. Compose these
owners rather than copy their full methods or create a new Skill.

The local role makes the requested oRPC + Zod stack explicit for this scope while
retaining version/provider verification and existing project boundaries. Shared
guidance also supports other stacks; this specialization does not prescribe a
stack migration for unrelated work. Persistent modeling includes logical/physical
decisions only where needed by the assignment, with query-based indexes, consistency
and existing-data evolution. Public Zod schemas do not become database records.

The useful sequence is scenario and current baseline → responsibility and data
model → native schemas and operations → selected projections → complete caller
path. Reuse established earlier results for a bounded change. Design, declarations,
runnable Mock and production integration are distinct possible assignments, not a
mandatory delivery pipeline. This prevents a role launch from silently authorizing
production effects or forcing all six surfaces into a small task.

## User and Agent walkthroughs

| Input situation | Expected choice and usable result |
| --- | --- |
| Design a resource capability with SDK, CLI and MCP callers | Identify identity, invariants, lifecycle and complete caller inputs; author native schemas/procedures; derive selected bindings with explicit error/effect mapping and actual consumer examples. No automatic HTTP/OpenAPI surface. |
| Add persistence for an existing modeled capability | Read owned storage/query contracts; derive durable facts, keys, consistency, indexes and migration from real operations; preserve domain versus storage versus public-wire meanings. |
| Change one optional patch field | Reuse current model, preserve omission/null/false semantics and inspect impacted projections; do not restart domain discovery or generate every surface. |
| Produce declarations for a frontend prototype | Deliver typed contracts, caller choreography and explicit enforcement/supply gaps; implement a runnable Mock only when that delivery is in scope. |
| Lose a reply after a mutation | Retain unknown outcome and operation identity; expose observation/reconciliation semantics instead of turning transport failure into a domain rejection or automatic redispatch. |
| MCP integration requires incompatible oRPC peers | Inspect actual package versions and official support; choose a compatible provider or narrow official-SDK adapter without imposing an unrelated beta upgrade. |
| Adjust visual layout only | Use prototyper/design-system or applicable UI guidance; this role's model/transport workflow is unnecessary. |

The runtime prompt reaches the local role from the workspace root; the local
entry routes direct user work as well as delegated work. The role loads a small
core and selects detailed methods before each kind of work. Missing context,
tools and supply are named rather than inferred. The host uses the existing
`codex-gpt-6-1-sol-high` profile, with no new default or global role changes.

These walkthroughs support interpretable choices and plausible usability only.
No product implementation or observed specialist task is claimed by a role file.
Structural validation checks TOML parsing, AgentX resolution, local references and
metadata.

## Observed validation

- Python 3 TOML parsing and role metadata checks passed; all 26 local Markdown
  links and referenced heading anchors in the changed guidance resolve.
- `agentx roles show domain-contracts --json` resolves the local role and literal
  prompt. `agentx launch --role domain-contracts --dry-run --json` selects the
  existing `codex-gpt-6-1-sol-high` profile with `gpt-6.1-sol` and high reasoning.
- The controller remains the sole default role. No Agent was launched.
- Static walkthroughs above cover new capability composition, persistence,
  bounded patches, declarations-only supply, unknown effects, incompatible
  providers and an excluded UI task. Actual domain-task effectiveness and
  generated/provider behavior remain unobserved until the role is used.
