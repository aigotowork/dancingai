# Resource reading and discussion

The first complete slice is loaded-resource discovery → one exact resource's Annotation query → selected historical content/evidence → ordinary current discussion. Project-wide human verification is a distinct V1 scene and remains there; sharing its scope guard does not claim its common-workbench delivery.

```mermaid
flowchart LR
  V1[V1 resource Page] --> R[Feedback UI resources]
  Common[Common resource Page] --> R
  R --> Q[Canonical WorkbenchQueries]
  V1 --> A[Annotation history / DiscussionBlock]
  Common --> A
  A --> W[Workbench actions and journal]
```

## Ports and ownership

`@dancingai/feedback-ui/resources` provides loaded-resource grouping/navigation, per-resource metadata reads, coverage projections and current scope validation before selecting a historical basis. Its public entry links the declarations. Required ports are existing `WorkbenchQueries.getResource` and `getAnnotation`, supplied by an admitted Workbench session. Hosts use canonical Annotation catalogue/context and DiscussionBlock; no transport, query store or command model is introduced.

Resource identity is `(projectId, resourceId)`; labels, paths and aliases are display values. Metadata reads cover only supplied distinct IDs and retain individual failures. Annotation page coverage is independent of metadata coverage; loaded counts never claim project totals. A failed scope read never authorizes previous detail. Permission/snapshot failures suppress previously loaded catalogue rows.

The host owns URL selection, native links, focus, list/detail layout and area continuity. Current Annotation authority must match project, Annotation and optional resource before accepting a retained frozen basis. Current Thread/actions remain canonical; a later reply or workflow update cannot replace the chosen historical triple. Discussion owns unsent drafts and original-command recovery. A reply confirmation stays mounted when the list refreshes.

## Scene and state

| Input / event | Result and authority |
| --- | --- |
| Open all resources | Canonical fixed Annotation catalogue, then metadata for loaded IDs; no resource enumeration claim |
| Select resource | Fresh query with canonical ResourceId; clear incompatible selected Annotation |
| Select row / open link | Read current scope, then exact selected history; unavailable scope withholds history and actions |
| Metadata gap / more pages | Keep exact groups and independent coverage notices; explicit metadata retry / next page |
| Save reply | Existing prepare/execute/receipt flow; unknown result permits original-reference recovery only |
| Narrow select / return | Detail receives focus; local return retains URL/basis and restores original link or queue fallback |
| Switch area / return | Keep resource route and input; exact history remains selected |

Common URLs carry optional `resource` and a complete `annotation/version/revision` triple. V1 retains its existing object-only URLs and history-state basis. Both verify current scope before showing a retained basis; neither uses a URL as authorization. No providers, IDs, stored objects, journal references or immutable release products are changed.

## Extraction map

- V1 `features/resources/{metadata,navigation,index,resources.test,resources.stories}` → this package's `src/features/resources/` (single implementation, local public entries).
- Resource scope selection from V1 `pages/workspace/selection.ts` → shared `resources/selection.ts`; V1 retains Review authority and verification filter decisions.
- Loaded-row/coverage projections from V1 `ConnectedWorkspacePage` → shared `resources/read-state.ts`.
- V1 Pages consume public `/resources`; common `src/resources/` owns only host routing and composition.

Evidence and current limits belong to the [Task](../../../../.controller/tasks/v1-migration/feedback-resource-experience.md).
