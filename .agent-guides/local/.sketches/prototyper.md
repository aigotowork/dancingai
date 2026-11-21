---
schema: document
description: Method selection and consumer-path validation for the product prototyping role
---

# Product prototyping role basis

The user wants a reusable role for product prototypes, composed from the existing
guidance and informed by a search for design-canvas skills. The role must produce
a reviewable experience that answers a product question, rather than assuming a
static image, polished screen or implemented component validates a user journey.

`npx skills find 'design canvas'` located `anthropics/skills@canvas-design` and
`kensaurus/skills@design-canvas`. Full source inspection shows that both concern
static visual artwork, not interactive product behavior. The latter is another
canvas-art workflow, not a prototype canvas runtime. The official Anthropic
skill's popularity is discovery evidence, not evidence of fit for interaction.
The repository listing command for kensaurus was also attempted; its clone did
not provide additional decision-changing evidence, so use the actual fetched
skill sources instead of waiting on catalog transport.

Select the existing product-design, prototyping, interface requirements and
interaction-modeling guides as the primary method. They already own complete
outcome slices, fidelity choices, reproducible fixtures, simulation boundaries,
states, recovery, review and the distinction between expert inspection and user
research. Conditional routes supply workbench, management-product, mock,
responsive, motion and implementation depth. Do not create a duplicate prototype
skill or impose a specific framework or a document set on each assignment.

Adopt `anthropics/skills/skills/canvas-design` unchanged at commit
`1780c5e5a552fd4d1c9d6a7b0cab26b0c2bef064`, including its Apache-2.0 license and
bundled fonts/licenses. It is optional for a requested static poster, artwork or
other scoped asset; its PNG/PDF-only output and art philosophy apply only to that
asset task. They do not govern product copy, functional UI, prototype fidelity or
the final prototype format. User constraints and project guidance retain priority.
Do not adopt promotional craft claims as verification results. Keep attribution
and the source revision here, and keep actionable boundaries in the role.

Use `.agent-guides/local/roles/prototyper.md` for the professional role and a short
workspace-root entry in `.agentx/roles/prototyper.toml`. Register the unchanged
skill through a project `.agents/skills/canvas-design` symlink. Keep the existing
controller default and Codex model profile. Neither installing a skill nor
creating a role starts an Agent or authorizes publishing, real service mutations,
extra workers or another host integration.

From the user's perspective, the role should turn a requested task into an
appropriate runnable, clickable or static candidate, with entry/reset instructions,
simulation limits and actionable findings. From the Agent's perspective, it must
recover the decision and existing product context, choose relevant methods,
establish the layout and behavior, build within the actual host, and stop when the
selected question has usable bounded evidence. A known visual correction can
reuse current decisions rather than restart discovery. Static asset requests
select canvas-design without expanding into a prototype application.

Validate the actual role/profile preview, project skill discovery, unchanged
upstream payload including fonts, and local guide paths. Walk the normal
prototype path, a state/recovery case, a static-art-only request and a bounded UI
edit. These establish routing and installation; they do not establish an executed
prototype or behavioral adherence by a future model.

## Observed validation

Installed the official skill with the GitHub skill installer at the pinned
revision. All 83 installed files match their upstream Git blob hashes, including
fonts and licenses; skill metadata validation passed. New local guide links and
the discovery symlink resolve. Agentx dry-run resolves `prototyper` to Codex with
`gpt-6.1-sol` and `high`; no Agent was started. Codex's prompt-input diagnostic
lists both project skills and continues to exclude personal global skills.

Static consumer walkthroughs retain a continuous task path for interactive work,
an explicit simulation/reset/recovery boundary for stateful candidates, the
asset-only scope for canvas-design, and existing context reuse for small UI edits.
These are role/routing checks; no prototype execution or user research was claimed.
